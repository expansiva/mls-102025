/// <mls fileReference="_102025_/l2/collabMessagesRoomReturn.test.ts" enhancement="_blank" />

import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { attachOpenRoomReturn } from '/_102025_/l2/collabMessagesSyncNotifications.js';

type Message = { threadId: string; createAt: string; senderId: string; content: string };

class Target {
    visibilityState: DocumentVisibilityState = 'visible';
    private listeners = new Map<string, Set<(event: Event) => void>>();

    addEventListener(type: string, listener: (event: Event) => void): void {
        const set = this.listeners.get(type) ?? new Set();
        set.add(listener);
        this.listeners.set(type, set);
    }

    removeEventListener(type: string, listener: (event: Event) => void): void {
        this.listeners.get(type)?.delete(listener);
    }

    emit(type: string, event: Event = new Event(type)): void {
        for (const listener of this.listeners.get(type) ?? []) listener(event);
    }
}

function pageShow(persisted: boolean): Event {
    const event = new Event('pageshow');
    Object.defineProperty(event, 'persisted', { value: persisted });
    return event;
}

test('open room hidden while another person writes: the message shows when the page is visible again, without reopening', async () => {
    const doc = new Target();
    const win = new Target();
    const shown: Message[] = [{ threadId: 'room-1', createAt: '1', senderId: 'me', content: 'earlier' }];
    let searches = 0;
    const detach = attachOpenRoomReturn(doc, win, async () => {
        searches += 1;
        shown.push({ threadId: 'room-1', createAt: '2', senderId: 'other', content: 'while you were away' });
    });

    doc.visibilityState = 'hidden';
    doc.emit('visibilitychange');
    assert.equal(searches, 0);

    doc.visibilityState = 'visible';
    doc.emit('visibilitychange');
    await new Promise((resolve) => setTimeout(resolve, 0));

    assert.equal(searches, 1);
    assert.equal(shown.find((message) => message.senderId === 'other')?.content, 'while you were away');

    const chat = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'collabMessagesChat.ts'), 'utf8');
    assert.match(chat, /attachOpenRoomReturn\(document, window, \(\) => this\.catchUpAfterPageReturn\(\)\)/);
    assert.match(chat, /await getThread\(open\.thread\.threadId\)/);
    assert.match(chat, /lastSync: local\?\.lastSync/);
    assert.match(chat, /updateThreadPendingsInBackground\(open\.thread\.threadId, synced\.response\.threadsPending\)/);
    assert.doesNotMatch(chat, /refreshOtherRoomsUnread/);
    assert.match(chat, /await this\.syncOpenThreadFromEntry\(threadInfo\)/);
    detach();
});

test('visibility, pageshow and online together run one catch-up', async () => {
    const doc = new Target();
    const win = new Target();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let searches = 0;
    attachOpenRoomReturn(doc, win, async () => {
        searches += 1;
        await gate;
    });

    doc.visibilityState = 'hidden';
    doc.emit('visibilitychange');
    doc.visibilityState = 'visible';
    doc.emit('visibilitychange');
    win.emit('pageshow', pageShow(true));
    win.emit('online');
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(searches, 1);
    release();
});

test('without the return listener the message stays missing', async () => {
    const doc = new Target();
    const win = new Target();
    const shown: string[] = [];
    const detach = attachOpenRoomReturn(doc, win, async () => {
        shown.push('arrived');
    });
    detach();

    doc.visibilityState = 'hidden';
    doc.emit('visibilitychange');
    doc.visibilityState = 'visible';
    doc.emit('visibilitychange');
    win.emit('pageshow', pageShow(true));
    win.emit('online');
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.deepEqual(shown, []);
});
