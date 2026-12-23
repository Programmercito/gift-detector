import { TokTikClient, type RealtimeStream } from '@toktikhq/sdk-js';
import { normalizeToktikEvent } from './ToktikEvents';
import { LogicApiOutbox } from './LogicApiOutbox';

const username = process.env.TIKTOK_USERNAME?.trim();
if (!username) throw new Error('TIKTOK_USERNAME must be set in .env');
const apiKey = process.env.TOKTIK_API_KEY?.trim();
if (!apiKey) throw new Error('TOKTIK_API_KEY must be set in .env');
const logicUrl = process.env.LOGIC_API_URL ?? 'http://127.0.0.1:8790';
const outbox = new LogicApiOutbox(
    process.env.DETECTOR_OUTBOX_PATH ?? './gift-detector-outbox.sqlite',
    logicUrl,
    process.env.LOGIC_API_TOKEN,
);
outbox.start();

let stream: RealtimeStream | undefined;
let stopped = false;
function stop(message: string): void {
    if (stopped) return;
    stopped = true;
    console.error(message);
    stream?.close();
    outbox.close();
    process.exitCode = 1;
}

try {
    const client = new TokTikClient({ apiKey });
    stream = await client.live.stream([username], {
        onStatus: frame => {
            if (frame.status === 'active') console.info(`Conectado al directo de @${username.replace(/^@/, '')}.`);
            else if (frame.status === 'queued') console.info('Esperando conexión con el directo...');
            else if (frame.status === 'offline' || frame.status === 'unavailable' || frame.status === 'unsubscribed') {
                stop(`Toktik no pudo conectar con el directo: ${frame.status}${frame.reason ? ` (${frame.reason})` : ''}.`);
            }
        },
        onEvent: frame => {
            if (stopped) return;
            const event = normalizeToktikEvent(frame);
            if (event) outbox.enqueue(event);
        },
        onError: error => stop(`Error de Toktik: ${error.message}`),
    }, { maxReconnectAttempts: 0 });
    if (stopped) stream.close();
} catch (error) {
    stop(`No se pudo iniciar Toktik: ${error instanceof Error ? error.message : String(error)}`);
}
