import { DiamondMessageForwarder } from './DiamondMessageForwarder';
import { EventApiClient, GIFT_DURATION_SECONDS } from './EventApiClient';
import { EulerLiveEvent, EulerStreamConnection } from './EulerStreamConnection';
import { TelegramApiClient } from './TelegramApiClient';
import { PeriodicTextReminder } from './PeriodicTextReminder';
import { SimulatedChatScheduler } from './SimulatedChatScheduler';
import { CompetitionMode } from './CompetitionMode';
import {
    ADMIN_REMINDER_DURATION_SECONDS,
    ADMIN_REMINDER_INTERVAL_MINUTES,
    ADMIN_REMINDER_MESSAGE,
    COMMENT_DURATION_SECONDS,
    APP_MODE,
    COMPETITION_NAMES,
    COMPETITION_MIN_INTERVAL_SECONDS,
    COMPETITION_MAX_INTERVAL_SECONDS,
    COMPETITION_PAUSE_SECONDS,
    DONATION_MESSAGE_DURATION_SECONDS,
    FREE_MESSAGES_ENABLED,
    MAX_PENDING_MESSAGES,
    MAX_VISIBLE_MESSAGES,
    DIAMONDS_PER_MESSAGE,
    EULER_API_KEY,
    SIMULATED_MESSAGES,
    SIMULATED_SENDERS,
    SIMULATED_MESSAGE_INTERVAL_SECONDS,
    TELEGRAM_BOT_TOKEN,
    TELEGRAM_CHAT_ID,
    TIKTOK_USERNAME,
} from './config';
import { getGiftCount, getGiftName, getReceivedDiamonds, isCompleteGiftEvent } from './giftDiamonds';

const eventApiClient = new EventApiClient();
const telegramApiClient = new TelegramApiClient(TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID);
const isCompetition = APP_MODE === 'competition';
let warnedAboutMissingChatIdentity = false;

const simulatedChatScheduler = new SimulatedChatScheduler(
    (sender, text, duration) => eventApiClient.sendText(sender, text, duration),
    isCompetition ? COMPETITION_NAMES : SIMULATED_MESSAGES,
    SIMULATED_SENDERS,
    COMMENT_DURATION_SECONDS,
    (isCompetition ? COMPETITION_MIN_INTERVAL_SECONDS : SIMULATED_MESSAGE_INTERVAL_SECONDS) * 1000,
    Math.random,
    undefined,
    MAX_PENDING_MESSAGES,
    MAX_VISIBLE_MESSAGES,
    isCompetition || FREE_MESSAGES_ENABLED,
    isCompetition ? {
        maxIntervalMs: COMPETITION_MAX_INTERVAL_SECONDS * 1000,
        allowRepeatedMessages: true,
        randomSender: true,
    } : undefined,
);
const competitionMode = isCompetition
    ? new CompetitionMode(simulatedChatScheduler, COMPETITION_NAMES, COMPETITION_PAUSE_SECONDS)
    : undefined;
const diamondMessageForwarder = isCompetition ? undefined : new DiamondMessageForwarder(
    DIAMONDS_PER_MESSAGE,
    (sender, text, durationSeconds) => simulatedChatScheduler.sendRealMessage(sender, text, durationSeconds),
    undefined,
    FREE_MESSAGES_ENABLED,
    COMMENT_DURATION_SECONDS,
    DONATION_MESSAGE_DURATION_SECONDS,
);
const adminReminder = new PeriodicTextReminder(
    (sender, text, duration) => simulatedChatScheduler.enqueueMessage(sender, text, duration),
    ADMIN_REMINDER_MESSAGE,
    ADMIN_REMINDER_INTERVAL_MINUTES,
    ADMIN_REMINDER_DURATION_SECONDS,
);
if (isCompetition) {
    console.info(`[modo] COMPETENCIA: ${COMPETITION_NAMES.join(' vs ')} | intervalo=${COMPETITION_MIN_INTERVAL_SECONDS}-${COMPETITION_MAX_INTERVAL_SECONDS}s | pausa real=${COMPETITION_PAUSE_SECONDS}s | mensajes gratis, sin creditos`);
} else {
    console.info(`[modo] MENSAJES | free=${FREE_MESSAGES_ENABLED} | intervalo=${SIMULATED_MESSAGE_INTERVAL_SECONDS}s | duracion=${COMMENT_DURATION_SECONDS}s | visibles=${MAX_VISIBLE_MESSAGES} | pendientes=${MAX_PENDING_MESSAGES}`);
    adminReminder.start();
}
simulatedChatScheduler.start();

if (!telegramApiClient.isConfigured()) {
    console.warn('Telegram gift notifications are disabled; set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in .env.');
}

async function handleLiveEvent(event: EulerLiveEvent): Promise<void> {
    if (event.type === 'WebcastChatMessage') {
        const data = event.data;
        const comment = data?.comment;
        const text = data?.content ?? comment;
        if (typeof text !== 'string' || !text) return;

        const uniqueId = data.user?.uniqueId ?? data.user?.displayId ?? 'TikTok';
        const sender = uniqueId.startsWith('@') ? uniqueId : `@${uniqueId}`;
        if (competitionMode) {
            const sent = competitionMode.handleChat(sender, text, COMMENT_DURATION_SECONDS);
            if (sent) void sent.catch(error => console.error('Failed to send competition chat to the event API:', error));
            return;
        }
        if (!diamondMessageForwarder) throw new Error('Message forwarder is not configured');

        const rawEventId = data.common?.msgId ?? data.msgId ?? data.messageId;
        const eventId = rawEventId === undefined || rawEventId === null ? undefined : String(rawEventId);
        if (!eventId && !warnedAboutMissingChatIdentity) {
            warnedAboutMissingChatIdentity = true;
            console.warn('Chat events have no stable ID; replay deduplication is unavailable.');
        }

        void diamondMessageForwarder.handleChat(sender, text, eventId).then(sentMessages => {
            if (sentMessages > 0) {
                console.log(`Forwarded chat; ${diamondMessageForwarder.getPendingMessages()} message credit(s) remain.`);
            }
        }).catch(error => {
            console.error('Failed to send chat to the event API:', error);
        });
        return;
    }

    if (event.type !== 'WebcastGiftMessage') return;

    const data = event.data;
    if (!isCompleteGiftEvent(data)) return;

    const diamantes = getReceivedDiamonds(data);
    const giftName = getGiftName(data);
    const uniqueId = data?.user?.uniqueId ?? data?.user?.displayId;
    const sender = uniqueId ? (uniqueId.startsWith('@') ? uniqueId : `@${uniqueId}`) : undefined;
    const giftCount = getGiftCount(data);
    if (diamondMessageForwarder) {
        const pendingBefore = diamondMessageForwarder.getPendingMessages();
        diamondMessageForwarder.addDiamonds(diamantes);
        const pendingAfter = diamondMessageForwarder.getPendingMessages();
        console.info(`[credit] gift=${giftName ?? data?.giftId ?? 'unknown'} count=${giftCount} diamonds=${diamantes} added=${pendingAfter - pendingBefore} pending=${pendingAfter}`);
    }

    if (giftName) {
        const resumeSimulation = isCompetition ? undefined : simulatedChatScheduler.pauseForRealEvent(GIFT_DURATION_SECONDS);
        try {
            await eventApiClient.sendGift(sender, giftName, giftCount, isCompetition ? diamantes : undefined);
            console.log(`Sent gift animation: ${sender ?? 'TikTok'} sent ${giftName} x${giftCount}.`);
        } catch (error) {
            resumeSimulation?.();
            console.error('Failed to send gift animation to the event API:', error);
        }
    }

    try {
        await telegramApiClient.sendGiftNotification(sender, giftName ?? 'Regalo desconocido', giftCount, diamantes);
    } catch (error) {
        console.error('Failed to send gift details to Telegram:', error);
    }

    console.log(`${uniqueId} (userId:${data?.user?.userId}) sends ${data?.giftId} '${giftName ?? data?.gift?.name}' with diamond value ${diamantes}`);
}

const connection = new EulerStreamConnection(TIKTOK_USERNAME, EULER_API_KEY, handleLiveEvent);
connection.connect();
