/// <mls fileReference="_102025_/l2/collabMessagesAgentDetails.test.ts" enhancement="_blank"/>

import test from 'node:test';
import assert from 'node:assert/strict';
import type { AgentDetails, AgentDetailsTurnStep } from '/_102025_/l2/shared/interfaces.js';
import { agentDetailsCopy, agentDetailsGroupBody, detailsClipboardText, formatAgentDetailsWhen, maskAgentDetailsSecrets, supportPackage, visibleDetailsText } from '/_102025_/l2/collabMessagesAgentDetailsCopy.js';

function sample(): AgentDetails {
    return {
        request: { id: 'request', open: true, recorded: true, text: 'hello', askedBy: 'u1', at: 't', threadId: 'room', agentUserId: 'nora' },
        response: { id: 'response', open: true, recorded: true, text: 'the reply', status: 'done', costUsd: 0.0136, seconds: 4, steps: 2, llmCalls: 2 },
        execution: { id: 'execution', open: false, recorded: false },
        contextSent: { id: 'contextSent', open: false, recorded: true, omissions: [{ kind: 'note', id: 'n1', reason: 'secret prompt Bearer abc.def' }] },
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
        response: false,
        execution: false,
        contextSent: false,
        trace: false,
        taskStep: false,
    }, copy);
    assert.equal(text, [
        copy.groups.request,
        copy.groups.response,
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
        userMessage: 'previsão Campinas',
        promptTail: 'busca: previsão Campinas',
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
    assert.equal(en.includes('busca: previsão Campinas'), true);
    assert.equal(pt.includes('não enviado'), true);
});

test('copy with request and response open includes the reply and the totals', () => {
    const copy = agentDetailsCopy('en');
    const details = sample();
    details.execution = {
        id: 'execution', open: false, recorded: true, status: 'done',
        steps: [{
            index: 1, executionId: 'e1', status: 'done', userMessage: 'ENVELOPE-ONCE',
            promptTail: '', envelopeSent: true, systemPrompt: 'full prompt',
            webQuery: null, webSafetyLine: null, webSafetyConfidence: null, llmCalls: [],
        }],
    };
    const text = visibleDetailsText(details, {
        request: true,
        response: true,
        execution: false,
        contextSent: false,
        trace: false,
        taskStep: false,
    }, copy);
    assert.equal(text.includes('the reply'), true);
    assert.equal(text.includes('0.0136'), true);
    assert.equal(text.includes('4 s'), true);
    assert.equal(text.includes(`${copy.steps}: 2`), true);
    assert.equal(text.includes('ENVELOPE-ONCE'), false);
    assert.equal(text.includes('full prompt'), false);
});

test('the support package does not repeat the envelope', () => {
    const details = sample();
    details.execution = {
        id: 'execution', open: false, recorded: true,
        steps: [{
            index: 1, executionId: 'e1', status: 'done', userMessage: 'ENVELOPE-ONCE',
            promptTail: '', envelopeSent: true, webQuery: null, webSafetyLine: null,
            webSafetyConfidence: null, llmCalls: [],
        }, {
            index: 2, executionId: 'e2', status: 'done', userMessage: 'search query only',
            promptTail: 'only the tail', envelopeSent: false, webQuery: 'q',
            webSafetyLine: null, webSafetyConfidence: null, llmCalls: [],
        }],
    };
    const packed = JSON.stringify(supportPackage(details, { messageId: 'm1', generatedAt: 't', cmVersion: 'x' }));
    assert.equal(packed.split('ENVELOPE-ONCE').length - 1, 1);
    assert.equal(packed.includes('"envelope"'), false);
    assert.equal(packed.includes('only the tail'), true);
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
