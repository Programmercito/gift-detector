import { DatabaseSync } from 'node:sqlite';
import type { LiveEvent } from './LiveEvent';

export class LogicApiOutbox {
    private readonly database: DatabaseSync;
    private running = false;
    private closed = false;
    private retry: ReturnType<typeof setTimeout> | undefined;
    private readonly abortController = new AbortController();

    constructor(
        path: string,
        private readonly url: string,
        private readonly token: string | undefined,
        private readonly fetchImpl: typeof fetch = fetch,
    ) {
        this.database = new DatabaseSync(path);
        this.database.exec(`
            PRAGMA journal_mode = WAL;
            CREATE TABLE IF NOT EXISTS outgoing_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                payload TEXT NOT NULL
            );
        `);
    }

    start(): void {
        void this.flush();
    }

    enqueue(event: LiveEvent): void {
        this.database.prepare('INSERT INTO outgoing_events (payload) VALUES (?)').run(JSON.stringify(event));
        if (!this.retry) void this.flush();
    }

    close(): void {
        this.closed = true;
        if (this.retry) clearTimeout(this.retry);
        this.abortController.abort();
        if (!this.running) this.database.close();
    }

    private async flush(): Promise<void> {
        if (this.running || this.closed) return;
        this.running = true;
        try {
            while (!this.closed) {
                const row = this.database.prepare('SELECT id, payload FROM outgoing_events ORDER BY id LIMIT 1').get() as
                    { id: number; payload: string } | undefined;
                if (!row) break;
                const event = JSON.parse(row.payload) as LiveEvent;
                const response = await this.fetchImpl(`${this.url.replace(/\/$/, '')}/events/${event.type}`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
                    },
                    body: row.payload,
                    signal: AbortSignal.any([AbortSignal.timeout(10_000), this.abortController.signal]),
                });
                if (!response.ok) throw new Error(`Logic API returned HTTP ${response.status}`);
                if (!this.closed) this.database.prepare('DELETE FROM outgoing_events WHERE id = ?').run(row.id);
            }
        } catch (error) {
            if (!this.closed) {
                console.error('Could not send event to logic API; retrying in 5 seconds:', error);
                this.retry = setTimeout(() => {
                    this.retry = undefined;
                    void this.flush();
                }, 5000);
            }
        } finally {
            this.running = false;
            if (this.closed) this.database.close();
        }
    }
}
