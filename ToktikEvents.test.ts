import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeToktikEvent } from './ToktikEvents';

test('counts only completed Toktik gifts, with their name and total diamonds', () => {
    const data = {
        gift: { giftName: 'Rosa', giftType: 1, diamondCount: 5 },
        repeatCount: 3,
        user: { uniqueId: 'fan' },
    };
    assert.equal(normalizeToktikEvent({ event: 'gift', eventId: 'gift-1', data: { decoded: { ...data, isCompleted: false } } }), undefined);
    const gift = normalizeToktikEvent({ event: 'gift', eventId: 'gift-1', data: { decoded: { ...data, isCompleted: true } } });
    assert.deepEqual({ ...gift, deliveryId: '<id>' }, {
        type: 'gift', deliveryId: '<id>', eventId: 'gift-1', sender: '@fan', userKey: 'handle:fan',
        gift: 'Rosa', count: 3, diamonds: 15,
    });
});

test('normalizes comments and follows but not shares', () => {
    const user = { uniqueId: 'fan' };
    const comment = normalizeToktikEvent({ event: 'chat', eventId: 'chat-1', data: { decoded: { user, comment: 'hola' } } });
    assert.deepEqual({ ...comment, deliveryId: '<id>' }, {
        type: 'chat', deliveryId: '<id>', eventId: 'chat-1', sender: '@fan', userKey: 'handle:fan', text: 'hola',
    });
    const follow = normalizeToktikEvent({ event: 'social', eventId: 'follow-1', data: { decoded: { user, socialType: 'follow' } } });
    assert.equal(follow?.type, 'follow');
    assert.equal(normalizeToktikEvent({ event: 'social', eventId: 'share-1', data: { decoded: { user, socialType: 'share' } } }), undefined);
});
