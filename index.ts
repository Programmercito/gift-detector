import { EulerStreamConnection } from './EulerStreamConnection';
import { normalizeLiveEvent } from './LiveEvent';
import { LogicApiOutbox } from './LogicApiOutbox';

const username = process.env.TIKTOK_USERNAME?.trim();
if (!username) throw new Error('TIKTOK_USERNAME must be set in .env');
const apiKey = process.env.API_KEY;
if (!apiKey) throw new Error('API_KEY must be set in .env');
const logicUrl = process.env.LOGIC_API_URL ?? 'http://127.0.0.1:8790';
const outbox = new LogicApiOutbox(
    process.env.DETECTOR_OUTBOX_PATH ?? './gift-detector-outbox.sqlite',
    logicUrl,
    process.env.LOGIC_API_TOKEN,
);
outbox.start();

const connection = new EulerStreamConnection(username, apiKey, event => {
    const normalized = normalizeLiveEvent(event);
    if (!normalized) return;
    if (!normalized.eventId) console.warn(`TikTok ${normalized.type} event has no ID; duplicate detection is limited.`);
    outbox.enqueue(normalized);
}, undefined, undefined, () => {
    outbox.close();
    process.exitCode = 1;
});
connection.connect();
