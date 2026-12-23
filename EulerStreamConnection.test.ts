import assert from 'node:assert/strict';
import test from 'node:test';
import { createEulerStreamWebSocketUrl, EulerStreamConnection } from './EulerStreamConnection';

test('builds the Community WebSocket URL with raw v3 frames', () => {
    const url = new URL(createEulerStreamWebSocketUrl('creator', 'test-api-key'));

    assert.equal(url.origin, 'wss://ws.eulerstream.com');
    assert.equal(url.searchParams.get('uniqueId'), 'creator');
    assert.equal(url.searchParams.get('apiKey'), 'test-api-key');
    assert.equal(url.searchParams.get('features.rawMessages'), 'true');
    assert.equal(url.searchParams.get('features.bundleEvents'), 'false');
    assert.equal(url.searchParams.get('features.schemaVersion'), 'v3');
});

test('does not reconnect after a close and notifies the application', async () => {
    const listeners = new Map<string, (event: any) => void>();
    let attempts = 0;
    let closed = false;
    const connection = new EulerStreamConnection(
        'creator',
        'test-api-key',
        () => {},
        () => {
            attempts++;
            return {
                binaryType: '',
                addEventListener(type: string, listener: (event: any) => void) { listeners.set(type, listener); },
                close() {},
            };
        },
        undefined,
        () => { closed = true; },
    );

    connection.connect();
    listeners.get('close')?.({ code: 4404 });
    await new Promise(resolve => setImmediate(resolve));

    assert.equal(attempts, 1);
    assert.equal(closed, true);
});

test('only announces a live connection after TikTok confirms it', async () => {
    const listeners = new Map<string, (event: any) => void>();
    const logs: string[] = [];
    const originalInfo = console.info;
    console.info = (message: string) => { logs.push(message); };
    try {
        const connection = new EulerStreamConnection('creator', 'test-api-key', () => {}, () => ({
            binaryType: '',
            addEventListener(type: string, listener: (event: any) => void) { listeners.set(type, listener); },
            close() {},
        }));
        connection.connect();
        listeners.get('open')?.({});
        listeners.get('message')?.({ data: JSON.stringify({ type: 'workerInfo' }) });
        await new Promise(resolve => setImmediate(resolve));
        assert.deepEqual(logs, []);
        listeners.get('message')?.({ data: JSON.stringify({ type: 'tiktok.connect' }) });
        await new Promise(resolve => setImmediate(resolve));
        assert.deepEqual(logs, ['Conectado al directo de @creator.']);
        connection.disconnect();
    } finally {
        console.info = originalInfo;
    }
});

test('decodes and dispatches messages in order', async () => {
    const listeners = new Map<string, (event: any) => void>();
    let actualUrl = '';
    const events: string[] = [];
    const socket = {
        binaryType: '',
        addEventListener(type: string, listener: (event: any) => void) {
            listeners.set(type, listener);
        },
        close() {},
    };

    const connection = new EulerStreamConnection(
        'creator',
        'test-api-key',
        event => { events.push(event.type); },
        url => { actualUrl = url; return socket; },
        async () => ({
            protoMessageFetchResult: {
                messages: [
                    { decodedData: { type: 'WebcastChatMessage', data: { content: 'hello' } } },
                    { decodedData: { type: 'WebcastGiftMessage', data: { giftId: '1' } } },
                ],
            },
        }),
    );

    connection.connect();
    listeners.get('message')?.({ data: new Uint8Array([1, 2, 3]).buffer });
    await new Promise(resolve => setImmediate(resolve));
    connection.disconnect();

    assert.equal(socket.binaryType, 'arraybuffer');
    assert.equal(new URL(actualUrl).searchParams.get('apiKey'), 'test-api-key');
    assert.deepEqual(events, ['WebcastChatMessage', 'WebcastGiftMessage']);
});
