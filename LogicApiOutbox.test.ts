import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { LogicApiOutbox } from './LogicApiOutbox';

test('persists an unacknowledged event and resends it after restart', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gift-outbox-'));
    const path = join(dir, 'outbox.sqlite');
    let respond!: (response: Response) => void;
    const pending = new Promise<Response>(resolve => { respond = resolve; });
    const first = new LogicApiOutbox(path, 'http://localhost:8790', undefined, async () => pending);
    const event = { type: 'chat' as const, deliveryId: 'delivery-1', sender: '@fan', text: 'hello' };
    first.enqueue(event);
    first.close();
    respond(new Response(null, { status: 202 }));
    await new Promise(resolve => setImmediate(resolve));
    const sent: unknown[] = [];
    const second = new LogicApiOutbox(path, 'http://localhost:8790', undefined, async (_url, init) => {
        sent.push(JSON.parse(String(init?.body)));
        return new Response(null, { status: 202 });
    });
    second.start();
    await new Promise(resolve => setImmediate(resolve));
    second.close();
    assert.deepEqual(sent, [event]);
    rmSync(dir, { recursive: true, force: true });
});
