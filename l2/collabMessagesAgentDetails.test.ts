/// <mls fileReference="_102025_/l2/collabMessagesAgentDetails.test.ts" enhancement="_blank"/>

import test from 'node:test';
import assert from 'node:assert/strict';
import type { AgentDetails } from '/_102025_/l2/shared/interfaces.js';
import { agentDetailsCopy, maskAgentDetailsSecrets, supportPackage, visibleDetailsText } from '/_102025_/l2/collabMessagesAgentDetailsCopy.js';

function sample(): AgentDetails {
    return {
        request: { id: 'request', open: true, recorded: true, text: 'hello', askedBy: 'u1', at: 't', threadId: 'room', agentUserId: 'nora' },
        execution: { id: 'execution', open: true, recorded: false },
        contextSent: { id: 'contextSent', open: false, recorded: true, systemPrompt: 'secret prompt Bearer abc.def', envelope: 'env' },
        trace: { id: 'trace', open: true, recorded: false },
        taskStep: { id: 'taskStep', open: false, recorded: false },
    };
}

test('mask replaces bearer, sk-, jwt and secret-named fields', () => {
    const masked = maskAgentDetailsSecrets({
        note: 'call Bearer eyJabc.def.ghi then sk-live_key',
        jwt: 'eyJhbGci.eyJzdWI.SflKxw',
        apiKey: 'keep-me',
        token: 'keep-me',
        password: 'keep-me',
        secret: 'keep-me',
        accessToken: 'keep-me',
        inputTokens: 12,
        nested: { userPassword: 'nope', plain: 'ok', maxOutputTokens: 800 },
    });
    assert.equal(masked.note, 'call *** then ***');
    assert.equal(masked.jwt, '***');
    assert.equal(masked.apiKey, '***');
    assert.equal(masked.token, '***');
    assert.equal(masked.password, '***');
    assert.equal(masked.secret, '***');
    assert.equal(masked.nested.userPassword, '***');
    assert.equal(masked.nested.plain, 'ok');
    assert.equal(masked.accessToken, '***');
    assert.equal(masked.inputTokens, 12);
    assert.equal(masked.nested.maxOutputTokens, 800);
});

test('copy of closed groups keeps only the title', () => {
    const copy = agentDetailsCopy('en');
    const text = visibleDetailsText(sample(), {
        request: false,
        execution: false,
        contextSent: false,
        trace: false,
        taskStep: false,
    }, copy);
    assert.equal(text, [
        copy.groups.request,
        copy.groups.execution,
        copy.groups.contextSent,
        copy.groups.trace,
        copy.groups.taskStep,
    ].join('\n\n'));
    assert.equal(text.includes('secret prompt'), false);
    assert.equal(text.includes('hello'), false);
});

test('support package keeps cmVersion from the response', () => {
    const response = { cmVersion: 'x', details: sample() };
    const packed = supportPackage(response.details, { messageId: 'm1', generatedAt: 't', cmVersion: response.cmVersion });
    assert.equal(packed.cmVersion, 'x');
});

test('an open group includes its body and a closed one stays a title', () => {
    const copy = agentDetailsCopy('en');
    const details = sample();
    const text = visibleDetailsText(details, { request: true, contextSent: false }, copy);
    assert.equal(text.includes('hello'), true);
    assert.equal(text.includes(copy.groups.contextSent), true);
    assert.equal(text.includes('env'), false);
    assert.equal(text.includes('secret prompt'), false);
});
