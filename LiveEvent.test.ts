import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeLiveEvent } from './LiveEvent';

test('normalizes chats, follows, and completed gift streaks without duplicates', () => {
    const user = { uniqueId: 'Fan', userId: '123' };
    const chat = normalizeLiveEvent({ type: 'WebcastChatMessage', data: { common: { msgId: 'chat-1' }, content: 'messi', user } });
    assert.deepEqual({ ...chat, deliveryId: '<id>' }, {
        type: 'chat', deliveryId: '<id>', eventId: 'chat-1', sender: '@Fan', userKey: 'id:123', text: 'messi',
    });
    const follow = normalizeLiveEvent({
        type: 'WebcastSocialMessage',
        data: { common: { msgId: 'follow-1', displayText: { key: 'follow' } }, user },
    });
    assert.deepEqual({ ...follow, deliveryId: '<id>' }, {
        type: 'follow', deliveryId: '<id>', eventId: 'follow-1', sender: '@Fan', userKey: 'id:123',
    });
    assert.equal(normalizeLiveEvent({
        type: 'WebcastSocialMessage',
        data: { common: { msgId: 'share-1', displayText: { key: 'share' } }, user },
    }), undefined);
    const gift = { common: { msgId: 'gift-1' }, gift: { name: 'Rosa', diamondCount: 10, type: 1 }, repeatCount: 3, user };
    assert.equal(normalizeLiveEvent({ type: 'WebcastGiftMessage', data: gift }), undefined);
    const complete = normalizeLiveEvent({ type: 'WebcastGiftMessage', data: { ...gift, repeatEnd: true } });
    assert.deepEqual({ ...complete, deliveryId: '<id>' }, {
        type: 'gift', deliveryId: '<id>', eventId: 'gift-1', sender: '@Fan', userKey: 'id:123', gift: 'Rosa', count: 3, diamonds: 30,
    });
});
