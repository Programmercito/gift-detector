import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

test('competition starts without credits, filters real chats and forwards gifts', () => {
    const script = `
        const events = [];
        const logs = [];
        console.info = console.log = console.warn = console.error = (...args) => logs.push(args.join(' '));
        globalThis.fetch = async (_url, options) => {
            events.push(JSON.parse(options.body));
            return { ok: true };
        };
        class FakeSocket {
            static instance;
            listeners = {};
            constructor() { FakeSocket.instance = this; }
            addEventListener(type, listener) { this.listeners[type] = listener; }
            close() {}
            sendEvent(type, data) {
                this.listeners.message({ data: JSON.stringify({ type, data }) });
            }
        }
        globalThis.WebSocket = FakeSocket;
        await import('./index.ts');
        const flush = async () => { for (let i = 0; i < 10; i++) await new Promise(resolve => setImmediate(resolve)); };
        await flush();
        FakeSocket.instance.sendEvent('WebcastChatMessage', { content: 'hola', user: { uniqueId: 'other' } });
        FakeSocket.instance.sendEvent('WebcastGiftMessage', { common: { msgId: 'gift-1' }, gift: { name: 'Rosa', diamondCount: 10, type: 1 }, repeatCount: 3, repeatEnd: true, user: { uniqueId: 'fan' } });
        FakeSocket.instance.sendEvent('WebcastGiftMessage', { common: { msgId: 'gift-2' }, gift: { name: 'Rosa', diamondCount: 5 }, user: { uniqueId: 'fan' } });
        FakeSocket.instance.sendEvent('WebcastChatMessage', { content: 'hola', user: { uniqueId: 'fan' } });
        FakeSocket.instance.sendEvent('WebcastChatMessage', { content: 'Vamos MeSsI', user: { uniqueId: 'FAN' } });
        FakeSocket.instance.sendEvent('WebcastChatMessage', { content: 'CR7!', user: { uniqueId: 'fan2' } });
        FakeSocket.instance.sendEvent('WebcastChatMessage', { content: 'messi otra vez', user: { uniqueId: 'fan' } });
        await flush();
        process.stdout.write(JSON.stringify({ events, logs }));
    `;
    const result = spawnSync(process.execPath, ['--import=tsx', '--input-type=module', '--eval', script], {
        encoding: 'utf8',
        env: {
            ...process.env,
            APP_MODE: 'competition',
            COMPETITION_NAME_1: 'messi',
            COMPETITION_NAME_2: 'cr7',
            COMPETITION_MIN_INTERVAL_SECONDS: '1000',
            COMPETITION_MAX_INTERVAL_SECONDS: '1000',
            COMPETITION_PAUSE_SECONDS: '120',
            FREE_MESSAGES_ENABLED: 'false',
            MAX_VISIBLE_MESSAGES: '5',
            COMMENT_DURATION_SECONDS: '1',
            TELEGRAM_BOT_TOKEN: '',
            TELEGRAM_CHAT_ID: '',
            API_KEY: 'test',
            SQLITE_DATABASE_PATH: ':memory:',
        },
    });
    assert.equal(result.status, 0, result.stderr);
    const { events, logs } = JSON.parse(result.stdout) as {
        events: Array<{ action: string; sender?: string; text?: string; gift?: string; diamonds?: number; repetitions?: number }>;
        logs: string[];
    };
    assert.ok(logs.some(line => line.includes('[modo] COMPETENCIA')));
    assert.ok(logs.some(line => line.includes('[competencia] regalo real de @fan; simulacion pausada 120s')));
    assert.ok(!logs.some(line => line.includes('[credit]')));
    assert.deepEqual(events.filter(event => event.action === 'gift').map(event => [event.gift, event.diamonds]), [['Rosa', 30], ['Rosa', 5]]);
    assert.ok(events.filter(event => event.action === 'text').every(event => !('diamonds' in event)));
    assert.deepEqual(events.filter(event => event.action === 'text' && ['Vamos MeSsI', 'CR7!', 'messi otra vez'].includes(event.text ?? ''))
        .map(event => [event.text, event.repetitions]), [['Vamos MeSsI', 35], ['CR7!', 1], ['messi otra vez', 1]]);
    assert.ok(events.filter(event => event.action === 'text').every(event => typeof event.repetitions === 'number'));
    assert.ok(!events.some(event => event.text === 'hola'));
});
