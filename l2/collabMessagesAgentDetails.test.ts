/// <mls fileReference="_102025_/l2/collabMessagesAgentDetails.test.ts" enhancement="_blank"/>

import test from 'node:test';
import assert from 'node:assert/strict';
import type { AgentDetails, AgentDetailsTurnStep } from '/_102025_/l2/shared/interfaces.js';
import { agentDetailsCopy, agentDetailsGroupBody, detailsClipboardText, formatAgentDetailsWhen, maskAgentDetailsSecrets, supportPackage, visibleDetailsText } from '/_102025_/l2/collabMessagesAgentDetailsCopy.js';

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

test('copied text ends with the masked package', () => {
    const details = sample();
    const meta = { messageId: 'm1', generatedAt: 't', cmVersion: 'x' };
    const text = detailsClipboardText(details, { request: true, contextSent: false }, meta, agentDetailsCopy('en'));
    const packed = JSON.stringify(supportPackage(details, meta), null, 2);
    assert.equal(text.endsWith(packed), true);
    assert.equal(text.includes('hello'), true);
    assert.equal(packed.includes('Bearer'), false);
    assert.equal(packed.includes('***'), true);
});

test('the request date is formatted in pt and in en', () => {
    const details = sample();
    details.request.atIso = '2026-11-22T18:00:00.000Z';
    details.request.askedByName = 'Wagner';
    details.request.threadName = 'Nora';
    details.request.agentName = 'Nora';
    const en = agentDetailsGroupBody(details, 'request', agentDetailsCopy('en'));
    const pt = agentDetailsGroupBody(details, 'request', agentDetailsCopy('pt'));
    assert.equal(en.includes(formatAgentDetailsWhen(details.request.atIso, details.request.at, agentDetailsCopy('en'))), true);
    assert.equal(pt.includes(formatAgentDetailsWhen(details.request.atIso, details.request.at, agentDetailsCopy('pt'))), true);
    assert.notEqual(
        formatAgentDetailsWhen(details.request.atIso, details.request.at, agentDetailsCopy('en')),
        formatAgentDetailsWhen(details.request.atIso, details.request.at, agentDetailsCopy('pt')),
    );
    assert.equal(en.includes('Wagner'), true);
    assert.equal(en.includes('u1'), false);
});

test('a search step shows the query and the envelope as not sent', () => {
    const step: AgentDetailsTurnStep = {
        index: 2,
        executionId: 'e2',
        status: 'done',
        human: 'previsão Campinas',
        envelopeSent: false,
        webQuery: 'previsão Campinas',
        webSafetyLine: 'web query safe: p=0.98',
        webSafetyConfidence: 0.98,
        llmCalls: [],
    };
    const details = sample();
    details.execution = { id: 'execution', open: true, recorded: true, status: 'done', steps: [step] };
    const en = agentDetailsGroupBody(details, 'execution', agentDetailsCopy('en'));
    const pt = agentDetailsGroupBody(details, 'execution', agentDetailsCopy('pt'));
    assert.equal(en.includes('not sent'), true);
    assert.equal(en.includes('previsão Campinas'), true);
    assert.equal(pt.includes('não enviado'), true);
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
