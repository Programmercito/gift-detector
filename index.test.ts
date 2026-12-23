import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const fakeSocket = `
    class FakeSocket {
        static instance;
        constructor() { FakeSocket.instance = this; }
        send(message) { this.command = JSON.parse(message); }
        close() {}
        emit(frame) { this.onmessage({ data: JSON.stringify(frame) }); }
    }
    globalThis.WebSocket = FakeSocket;
`;
const env = {
    ...process.env, TIKTOK_USERNAME: 'test', TOKTIK_API_KEY: 'test',
    DETECTOR_OUTBOX_PATH: ':memory:', LOGIC_API_URL: 'http://127.0.0.1:8790', LOGIC_API_TOKEN: '',
};

test('exits without reconnecting when Toktik closes, even with a pending outbox request', () => {
    const script = `
        globalThis.fetch = async (url, options) => {
            if (String(url).endsWith('/v1/live/stream/token')) {
                return new Response(JSON.stringify({ token: 'test', wsUrl: 'wss://example.test' }));
            }
            return new Promise((_resolve, reject) => {
                options.signal.addEventListener('abort', () => reject(new Error('aborted')));
            });
        };
        ${fakeSocket}
        await import('./index.ts');
        FakeSocket.instance.onopen();
        FakeSocket.instance.emit({ type: 'event', event: 'chat', eventId: 'chat-1', data: {
            decoded: { comment: 'hola', user: { uniqueId: 'fan' } }
        } });
        await new Promise(resolve => setImmediate(resolve));
        FakeSocket.instance.onclose();
    `;
    const result = spawnSync(process.execPath, ['--import=tsx', '--input-type=module', '--eval', script], {
        encoding: 'utf8', timeout: 3000, env,
    });
    assert.ifError(result.error);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /Error de Toktik/);
    assert.doesNotMatch(result.stdout, /Conectado al directo/);
});

test('exits when Toktik reports that the live is offline', () => {
    const script = `
        globalThis.fetch = async () => new Response(JSON.stringify({ token: 'test', wsUrl: 'wss://example.test' }));
        ${fakeSocket}
        await import('./index.ts');
        FakeSocket.instance.onopen();
        FakeSocket.instance.emit({ type: 'status', status: 'offline', creatorId: 'test' });
    `;
    const result = spawnSync(process.execPath, ['--import=tsx', '--input-type=module', '--eval', script], {
        encoding: 'utf8', timeout: 3000, env,
    });
    assert.ifError(result.error);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /offline/);
    assert.doesNotMatch(result.stdout, /Conectado al directo/);
});

test('subscribes through Toktik and forwards gifts, follows and comments', () => {
    const script = `
        const sent = [];
        globalThis.fetch = async (url, options) => {
            if (String(url).endsWith('/v1/live/stream/token')) {
                return new Response(JSON.stringify({ token: 'test', wsUrl: 'wss://example.test' }));
            }
            sent.push([String(url), JSON.parse(options.body)]);
            return new Response(null, { status: 202 });
        };
        ${fakeSocket}
        await import('./index.ts');
        const socket = FakeSocket.instance;
        socket.onopen();
        socket.emit({ type: 'status', status: 'active', creatorId: 'test' });
        const emit = (event, eventId, decoded) => socket.emit({ type: 'event', event, eventId, data: { decoded } });
        emit('gift', 'gift-1', { isCompleted: true, gift: { giftName: 'Rosa', diamondCount: 2 }, user: { uniqueId: 'fan' } });
        emit('social', 'follow-1', { socialType: 'follow', user: { uniqueId: 'fan' } });
        emit('chat', 'chat-1', { comment: 'hola', user: { uniqueId: 'fan' } });
        for (let i = 0; i < 10; i++) await new Promise(resolve => setImmediate(resolve));
        process.stdout.write('RESULT:' + JSON.stringify({ command: socket.command, sent }));
    `;
    const result = spawnSync(process.execPath, ['--import=tsx', '--input-type=module', '--eval', script], {
        encoding: 'utf8', timeout: 3000, env,
    });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Conectado al directo de @test/);
    const output = JSON.parse(result.stdout.split('RESULT:')[1]) as {
        command: { type: string; creatorId: string };
        sent: Array<[string, { type: string; eventId: string; diamonds?: number; text?: string; sender?: string }]>;
    };
    assert.deepEqual(output.command, { type: 'subscribe', creatorId: 'test' });
    assert.deepEqual(output.sent.map(([url, event]) => [url, event.type, event.eventId]), [
        ['http://127.0.0.1:8790/events/gift', 'gift', 'gift-1'],
        ['http://127.0.0.1:8790/events/follow', 'follow', 'follow-1'],
        ['http://127.0.0.1:8790/events/chat', 'chat', 'chat-1'],
    ]);
    assert.equal(output.sent[0][1].diamonds, 2);
    assert.equal(output.sent[1][1].sender, '@fan');
    assert.equal(output.sent[2][1].text, 'hola');
});
