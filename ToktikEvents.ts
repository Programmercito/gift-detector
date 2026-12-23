import { normalizeLiveEvent } from './LiveEvent';

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

export function normalizeToktikEvent(frame: { event: string; eventId: string; data: unknown }) {
    if (!isRecord(frame.data) || !isRecord(frame.data.decoded)) return undefined;
    const data = frame.data.decoded;
    const msgId = data.msgId ?? frame.eventId;

    if (frame.event === 'chat') {
        return normalizeLiveEvent({ type: 'WebcastChatMessage', data: { ...data, msgId } });
    }
    if (frame.event === 'social' && data.socialType === 'follow') {
        return normalizeLiveEvent({ type: 'WebcastSocialMessage', data: { ...data, msgId, displayType: 'follow' } });
    }
    if (frame.event === 'gift' && data.isCompleted === true && isRecord(data.gift)) {
        return normalizeLiveEvent({
            type: 'WebcastGiftMessage',
            data: { ...data, msgId, gift: { ...data.gift, type: 0, name: data.gift.giftName } },
        });
    }
    return undefined;
}
