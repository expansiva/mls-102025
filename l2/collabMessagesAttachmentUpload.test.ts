/// <mls fileReference="_102025_/l2/collabMessagesAttachmentUpload.test.ts" enhancement="_blank" />

import test from 'node:test';
import assert from 'node:assert/strict';
import { uploadAttachmentsAndSend, type AttachmentUploadDeps } from './collabMessagesAttachmentUpload.js';

type Calls = { create: unknown[]; put: string[]; report: unknown[]; complete: unknown[] };

function makeDeps(opts: { putStatus?: number; createError?: string } = {}): { deps: AttachmentUploadDeps; calls: Calls } {
  const calls: Calls = { create: [], put: [], report: [], complete: [] };
  const deps = {
    create: async (a: { fileName: string }) => {
      calls.create.push(a);
      if (opts.createError) return { success: false, error: opts.createError };
      return {
        success: true,
        response: { attachmentId: `id-${a.fileName}`, storageKey: `key-${a.fileName}`, uploadUrl: `https://s3/${a.fileName}`, headers: { 'x-h': '1' } }
      };
    },
    report: async (a: unknown) => { calls.report.push(a); return { success: true }; },
    complete: async (a: unknown) => {
      calls.complete.push(a);
      return { success: true, response: { message: { messageId: 'm1', content: 'c' } } };
    },
    putFile: async (url: string) => { calls.put.push(url); return new Response(null, { status: opts.putStatus ?? 200 }); },
    isOnline: () => true,
    pageOrigin: 'https://app.test'
  } as unknown as AttachmentUploadDeps;
  return { deps, calls };
}

const base = { userId: 'u1', threadId: 't1', content: '' };
const file = (name: string) => new File(['x'], name, { type: 'image/png' });

void test('two files: 2 create, 2 PUT, 1 complete with both attachments, returns the message', async () => {
  const { deps, calls } = makeDeps();
  const message = await uploadAttachmentsAndSend({ ...base, files: [file('a.png'), file('b.png')] }, deps);
  assert.equal(calls.create.length, 2);
  assert.deepEqual(calls.put, ['https://s3/a.png', 'https://s3/b.png']);
  assert.equal(calls.complete.length, 1);
  const done = calls.complete[0] as { threadId: string; attachments: { fileName: string }[] };
  assert.equal(done.threadId, 't1');
  assert.deepEqual(done.attachments.map(a => a.fileName), ['a.png', 'b.png']);
  assert.equal((message as unknown as { messageId: string }).messageId, 'm1');
});

void test('PUT 500 reports http failure and throws without complete', async () => {
  const { deps, calls } = makeDeps({ putStatus: 500 });
  await assert.rejects(uploadAttachmentsAndSend({ ...base, files: [file('a.png')] }, deps), /Failed to upload attachment: a\.png/);
  assert.equal(calls.report.length, 1);
  const r = calls.report[0] as { failure: string; httpStatus: number; stage: string; pageOrigin: string };
  assert.equal(r.failure, 'http');
  assert.equal(r.httpStatus, 500);
  assert.equal(r.stage, 'storage_put');
  assert.equal(r.pageOrigin, 'https://app.test');
  assert.equal(calls.complete.length, 0);
});

void test('create refused throws the cm reason without PUT', async () => {
  const { deps, calls } = makeDeps({ createError: 'Attachment file is too large' });
  await assert.rejects(uploadAttachmentsAndSend({ ...base, files: [file('a.png')] }, deps), /Attachment file is too large/);
  assert.equal(calls.put.length, 0);
  assert.equal(calls.complete.length, 0);
});
