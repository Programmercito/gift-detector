import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

test('exits on connection failure even with an outbox request in progress', () => {
    const script = `
        globalThis.fetch = (_url, options) => new Promise((_resolve, reject) => {
            options.signal.addEventListener('abort', () => reject(new Error('aborted')));
        });
        class FakeSocket {
            static instance;
            listeners = {};
            constructor() { FakeSocket.instance = this; }
            addEventListener(type, listener) { this.listeners[type] = listener; }
            close() {}
        }
        globalThis.WebSocket = FakeSocket;
        await import('./index.ts');
        FakeSocket.instance.listeners.message({ data: JSON.stringify({
            type: 'WebcastChatMessage',
            data: { common: { msgId: 'chat-1' }, content: 'hola', user: { uniqueId: 'fan' } },
        }) });
        await new Promise(resolve => setImmediate(resolve));
        FakeSocket.instance.listeners.close({ code: 4404 });
    `;
    const result = spawnSync(process.execPath, ['--import=tsx', '--input-type=module', '--eval', script], {
        encoding: 'utf8',
        timeout: 3000,
        env: {
            ...process.env, TIKTOK_USERNAME: 'test', API_KEY: 'test',
            DETECTOR_OUTBOX_PATH: ':memory:', LOGIC_API_URL: 'http://127.0.0.1:8790', LOGIC_API_TOKEN: '',
        },
    });
    assert.ifError(result.error);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /4404/);
    assert.doesNotMatch(result.stdout, /Conectado al directo/);
});

test('detector connects to TikTok and forwards normalized events to the logic API', () => {
    const script = `
        const sent = [];
        globalThis.fetch = async (url, options) => {
            sent.push([String(url), JSON.parse(options.body)]);
            return { ok: true };
        };
        class FakeSocket {
            static instance;
            listeners = {};
            constructor() { FakeSocket.instance = this; }
            addEventListener(type, listener) { this.listeners[type] = listener; }
            close() {}
            send(type, data) { this.listeners.message({ data: JSON.stringify({ type, data }) }); }
        }
        globalThis.WebSocket = FakeSocket;
        await import('./index.ts');
        FakeSocket.instance.send('WebcastGiftMessage', {common:{msgId:'gift-1'}, gift:{name:'Rosa', diamondCount:2}, user:{uniqueId:'fan'}});
        FakeSocket.instance.send('WebcastSocialMessage', {common:{msgId:'follow-1', displayText:{key:'follow'}}, user:{uniqueId:'fan'}});
        FakeSocket.instance.send('WebcastChatMessage', {common:{msgId:'chat-1'}, content:'hola', user:{uniqueId:'fan'}});
        for (let i = 0; i < 10; i++) await new Promise(resolve => setImmediate(resolve));
        process.stdout.write(JSON.stringify(sent));
    `;
    const result = spawnSync(process.execPath, ['--import=tsx', '--input-type=module', '--eval', script], {
        encoding: 'utf8',
        env: {
            ...process.env, TIKTOK_USERNAME: 'test', API_KEY: 'test',
            DETECTOR_OUTBOX_PATH: ':memory:', LOGIC_API_URL: 'http://127.0.0.1:8790', LOGIC_API_TOKEN: '',
        },
    });
    assert.equal(result.status, 0, result.stderr);
    const sent = JSON.parse(result.stdout) as Array<[string, { type: string; eventId: string; diamonds?: number; text?: string; sender?: string }]>;
    assert.deepEqual(sent.map(([url, event]) => [url, event.type, event.eventId]), [
        ['http://127.0.0.1:8790/events/gift', 'gift', 'gift-1'],
        ['http://127.0.0.1:8790/events/follow', 'follow', 'follow-1'],
        ['http://127.0.0.1:8790/events/chat', 'chat', 'chat-1'],
    ]);
    assert.equal(sent[0][1].diamonds, 2);
    assert.equal(sent[1][1].sender, '@fan');
    assert.equal(sent[2][1].text, 'hola');
});
