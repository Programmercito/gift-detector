import { randomUUID } from 'node:crypto';
import type { EulerLiveEvent } from './EulerStreamConnection';
import { getGiftCount, getGiftName, getReceivedDiamonds, isCompleteGiftEvent } from './giftDiamonds';

export type LiveEvent =
    | { type: 'chat'; deliveryId: string; eventId?: string; sender: string; userKey?: string; text: string }
    | { type: 'follow'; deliveryId: string; eventId?: string; sender: string; userKey?: string }
    | { type: 'gift'; deliveryId: string; eventId?: string; sender?: string; userKey?: string; gift?: string; count: number; diamonds: number };

export function normalizeLiveEvent(event: EulerLiveEvent): LiveEvent | undefined {
    const isFollow = event.type === 'WebcastSocialMessage'
        && [
            event.data.displayType,
            event.data.common?.displayText?.key,
            event.data.common?.displayText?.defaultPattern,
        ].some(value => typeof value === 'string' && value.toLowerCase().includes('follow'));
    if (event.type !== 'WebcastChatMessage' && event.type !== 'WebcastGiftMessage' && !isFollow) return undefined;
    const data = event.data;
    const id = data.common?.msgId ?? data.msgId ?? data.messageId;
    const eventId = id === undefined || id === null || !String(id).trim() ? undefined : String(id);
    const user = data.user;
    const handle = user?.uniqueId ?? user?.displayId;
    const sender = typeof handle === 'string' && handle.trim()
        ? (handle.startsWith('@') ? handle : `@${handle}`) : undefined;
    const rawUserId = user?.userId;
    const userKey = rawUserId !== undefined && rawUserId !== null && String(rawUserId).trim() && String(rawUserId) !== '0'
        ? `id:${String(rawUserId)}`
        : typeof handle === 'string' && handle.trim() ? `handle:${handle.trim().replace(/^@/, '').toLowerCase()}` : undefined;
    if (isFollow) {
        return { type: 'follow', deliveryId: randomUUID(), eventId, sender: sender ?? '@TikTok', userKey };
    }
    if (event.type === 'WebcastChatMessage') {
        const text = data.content ?? data.comment;
        if (typeof text !== 'string' || !text) return undefined;
        return { type: 'chat', deliveryId: randomUUID(), eventId, sender: sender ?? '@TikTok', userKey, text };
    }
    if (!isCompleteGiftEvent(data)) return undefined;
    return {
        type: 'gift', deliveryId: randomUUID(), eventId, sender, userKey,
        gift: getGiftName(data), count: getGiftCount(data), diamonds: getReceivedDiamonds(data),
    };
}
