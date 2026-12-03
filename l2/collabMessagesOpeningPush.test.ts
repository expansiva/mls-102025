/// <mls fileReference="_102025_/l2/collabMessagesOpeningPush.test.ts" enhancement="_blank" />

import assert from 'node:assert/strict';
import test from 'node:test';

import { fetchOpeningUser, loadNotificationDeviceId, loadNotificationToken, loadNotificationTokenUserId } from '/_102025_/l2/collabMessagesHelper.js';

const ENDPOINT = 'https://push.example/ep';
const KEYS = { p256dh: 'p256', auth: 'authkey' };

function installMemoryStorage(): void {
    const store = new Map<string, string>();
    (globalThis as { localStorage?: Storage }).localStorage = {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => { store.set(key, value); },
        removeItem: (key: string) => { store.delete(key); },
        clear: () => store.clear(),
        key: (index: number) => [...store.keys()][index] ?? null,
        get length() { return store.size; },
    } as Storage;
}

type Sent = { action?: string; userId?: string; name?: string; deviceId?: string; subscription?: { endpoint?: string } };

function installFakeCm(): Sent[] {
    const sent: Sent[] = [];
    (globalThis as { fetch?: unknown }).fetch = async (_url: string, init: { body: string }) => {
        const body = JSON.parse(init.body) as Sent;
        sent.push(body);
        return {
            status: 200,
            statusText: 'OK',
            json: async () => ({ statusCode: 200, user: { userId: 'user-1', name: body.name ?? '' } }),
        };
    };
    return sent;
}

function setPermission(permission: NotificationPermission): { asks: number } {
    const state = { asks: 0 };
    (globalThis as { Notification?: unknown }).Notification = {
        permission,
        requestPermission: async () => {
            state.asks += 1;
            return 'granted';
        },
    };
    return state;
}

function setRegistration(reg: { pushManager?: { getSubscription: () => Promise<unknown> } } | undefined, ready?: () => Promise<unknown>): void {
    const sw: { getRegistration: () => Promise<unknown>; ready?: Promise<unknown> } = {
        getRegistration: async () => reg,
    };
    if (ready) {
        Object.defineProperty(sw, 'ready', { get: () => ready() });
    }
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: sw });
}

test('granted plus an existing subscription sends deviceId and subscription, and records the endpoint', async () => {
    installMemoryStorage();
    const sent = installFakeCm();
    const asks = setPermission('granted');
    let readyCalls = 0;
    setRegistration({
        pushManager: {
            getSubscription: async () => ({ toJSON: () => ({ endpoint: ENDPOINT, expirationTime: null, keys: KEYS }) }),
        },
    }, () => {
        readyCalls += 1;
        return new Promise(() => undefined);
    });

    const user = await fetchOpeningUser('Ada');

    assert.equal(user.userId, 'user-1');
    assert.equal(sent.length, 1);
    assert.equal(sent[0].action, 'getUserUpdate');
    assert.equal(sent[0].userId, '');
    assert.equal(sent[0].name, 'Ada');
    assert.equal(typeof sent[0].deviceId, 'string');
    assert.equal((sent[0].deviceId ?? '').length > 0, true);
    assert.deepEqual(sent[0].subscription, { endpoint: ENDPOINT, expirationTime: null, keys: KEYS });
    assert.equal(loadNotificationDeviceId(), sent[0].deviceId);
    assert.equal(loadNotificationToken(), ENDPOINT);
    assert.equal(loadNotificationTokenUserId(), 'user-1');
    assert.equal(asks.asks, 0);
    assert.equal(readyCalls, 0);
});

test('default or denied sends the user update without push fields and does not ask permission', async () => {
    for (const permission of ['default', 'denied'] as const) {
        installMemoryStorage();
        const sent = installFakeCm();
        const asks = setPermission(permission);
        setRegistration({
            pushManager: {
                getSubscription: async () => ({ toJSON: () => ({ endpoint: ENDPOINT, expirationTime: null, keys: KEYS }) }),
            },
        });

        await fetchOpeningUser('Ada');

        assert.equal(sent.length, 1);
        assert.equal(sent[0].deviceId, undefined);
        assert.equal(sent[0].subscription, undefined);
        assert.equal(asks.asks, 0);
        assert.equal(loadNotificationToken(), null);
    }
});

test('without a service worker the user update goes out without push fields and does not wait', async () => {
    installMemoryStorage();
    const sent = installFakeCm();
    setPermission('granted');
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: undefined });

    await fetchOpeningUser('Ada');

    assert.equal(sent.length, 1);
    assert.equal(sent[0].deviceId, undefined);
    assert.equal(sent[0].subscription, undefined);
});
