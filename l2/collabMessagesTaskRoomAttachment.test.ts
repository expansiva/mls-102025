/// <mls fileReference="_102025_/l2/collabMessagesTaskRoomAttachment.test.ts" enhancement="_blank" />

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

type Sent = { messageId: string; senderId: string; content: string; createAt: string };
type Room = {
  roomThread: { threadId: string } | undefined;
  userId: string;
  messages: Sent[];
  error: string;
  cacheRoomThread: () => Promise<void>;
  scrollMessagesToBottom: () => Promise<void>;
  sendMessage(content: string, options: { replyTo?: string; attachments?: File[] }): Promise<void>;
};
type Stubs = {
  msgAddMessage: (a: { threadId: string; content: string }) => Promise<unknown>;
  uploadAttachmentsAndSend: (a: { threadId: string; content: string; files: File[] }) => Promise<Sent>;
};

const STUBBED = [
  'msgAddMessage', 'msgCompleteAttachmentUpload', 'msgCreateAttachmentUpload', 'msgEnsureTaskRoom', 'msgGetThreadUpdates',
  'msgReportAttachmentUploadFailure', 'uploadAttachmentsAndSend', 'loadNotificationDeviceId', 'addMessage', 'addMessages',
  'addThread', 'getMessagesByThreadId', 'getThread', 'getCompactUTC', 'updateThread', 'updateUsers', 'clearTaskNotification',
  'markThreadReadLocally',
];

async function loadRoom(): Promise<new () => Room> {
  const source = readFileSync(new URL('./collabMessagesTaskRoom.ts', import.meta.url), 'utf8')
    .replace(/^import [^;]*;\s*$/gm, '')
    .replace(/@customElement\([^)]*\)\s*/, '')
    .replace(/@(property|state)\(\)\s*/g, '')
    .replace(/@query\([^)]*\)\s*/g, '');
  const header = [
    'const html = () => undefined; const nothing = undefined; const msg = {};',
    'class StateLitElement { connectedCallback() {} disconnectedCallback() {} }',
    'const getCurrentUserId = () => globalThis.__room.currentUserId;',
    'globalThis.window = { location: { origin: "https://app.test" } };',
    ...STUBBED.map(n => `const ${n} = (...a) => (globalThis.__room.stubs.${n} ?? (async () => undefined))(...a);`),
  ].join('\n');
  const js = ts.transpileModule(header + '\n' + source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  const file = join(mkdtempSync(join(tmpdir(), 'task-room-')), 'collabMessagesTaskRoom.mjs');
  writeFileSync(file, js);
  const mod = await import(pathToFileURL(file).href) as { CollabMessagesTaskRoom: new () => Room };
  return mod.CollabMessagesTaskRoom;
}

async function newRoom(stubs: Partial<Stubs>): Promise<Room> {
  (globalThis as unknown as { __room: unknown }).__room = { currentUserId: 'u1', stubs: { addMessage: async () => undefined, ...stubs } };
  const RoomClass = await loadRoom();
  const room = new RoomClass();
  room.roomThread = { threadId: 'room-1' };
  room.userId = 'u1';
  room.cacheRoomThread = async () => undefined;
  room.scrollMessagesToBottom = async () => undefined;
  return room;
}

const sent = (content: string): Sent => ({ messageId: 'm1', senderId: 'u1', content, createAt: '2026-12-07T10:00:00.000Z' });
const image = () => new File(['x'], 'print.png', { type: 'image/png' });

void test('image without text goes through the shared upload with the room thread and enters the room', async () => {
  const calls: { threadId: string; content: string; files: File[] }[] = [];
  let added = 0;
  const room = await newRoom({
    uploadAttachmentsAndSend: async a => { calls.push(a); return sent(''); },
    msgAddMessage: async () => { added += 1; return undefined; },
  });
  await room.sendMessage('', { attachments: [image()] });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].threadId, 'room-1');
  assert.equal(calls[0].files.length, 1);
  assert.equal(added, 0);
  assert.equal(room.messages.length, 1);
  assert.equal(room.error, '');
});

void test('text without file still goes through msgAddMessage', async () => {
  let uploaded = 0;
  const room = await newRoom({
    uploadAttachmentsAndSend: async () => { uploaded += 1; return sent('x'); },
    msgAddMessage: async a => ({ success: true, response: { message: sent(a.content) } }),
  });
  await room.sendMessage('hello', {});
  assert.equal(uploaded, 0);
  assert.equal(room.messages[0].content, 'hello');
});

void test('no text and no file sends nothing', async () => {
  let calls = 0;
  const room = await newRoom({
    uploadAttachmentsAndSend: async () => { calls += 1; return sent(''); },
    msgAddMessage: async () => { calls += 1; return undefined; },
  });
  await room.sendMessage('  ', { attachments: [] });
  assert.equal(calls, 0);
  assert.equal(room.messages.length, 0);
});

void test('a refused attachment throws the cm reason to the prompt and leaves the room error empty', async () => {
  const room = await newRoom({
    uploadAttachmentsAndSend: async () => { throw new Error('Attachment file is too large'); },
  });
  await assert.rejects(room.sendMessage('', { attachments: [image()] }), /Attachment file is too large/);
  assert.equal(room.error, '');
  assert.equal(room.messages.length, 0);
});
