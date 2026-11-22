/// <mls fileReference="_102025_/l2/collabMessagesAgentDetailsCopy.ts" enhancement="_blank"/>

import type { AgentDetails, AgentDetailsLlmCall, AgentDetailsTurnStep } from '/_102025_/l2/shared/interfaces.js';

type GroupId = 'request' | 'response' | 'execution' | 'contextSent' | 'trace' | 'taskStep';

const GROUP_ORDER: GroupId[] = ['request', 'response', 'execution', 'contextSent', 'trace', 'taskStep'];

const SECRET_KEY = /token|apiKey|password|secret/i;
const SECRET_TEXT = /Bearer\s+\S+|sk-[A-Za-z0-9_-]+|\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g;

const text = {
    en: {
        title: 'Agent details',
        copy: 'Copy',
        copied: 'Copied',
        notRecorded: 'not recorded',
        notSent: 'not sent',
        step: 'Step',
        human: 'User message',
        query: 'Query',
        safety: 'Safety',
        loading: 'Loading agent details…',
        unavailable: 'Agent details are unavailable.',
        refresh: 'Refresh',
        cancel: 'Cancel execution',
        groups: { request: 'Request', response: 'Response', execution: 'Execution', contextSent: 'Context sent', trace: 'Trace', taskStep: 'Task step' },
        askedBy: 'Asked by', when: 'When', room: 'Room', agent: 'Agent',
        status: 'Status', reason: 'Interruption reason', promptVersion: 'Prompt version', cost: 'Cost',
        totalCost: 'Total cost', totalTime: 'Total time', steps: 'Steps', modelCalls: 'Model calls',
        promptTail: 'Prompt tail',
        total: 'Total', model: 'Model', inTok: 'Input tokens', outTok: 'Output tokens', reasonTok: 'Reasoning tokens', ms: 'ms',
        web: 'Web search', requested: 'requested', notRequested: 'not requested', confidence: 'Confidence', sentence: 'Sentence',
        sections: 'Sections', history: 'History window', omissions: 'Omissions', sources: 'Sources', limits: 'Limits',
        systemPrompt: 'System prompt', envelope: 'Envelope',
    },
    pt: {
        title: 'Detalhes do agente',
        copy: 'Copiar',
        copied: 'Copiado',
        notRecorded: 'não registrado',
        notSent: 'não enviado',
        step: 'Passo',
        human: 'Mensagem de usuário',
        query: 'Consulta',
        safety: 'Segurança',
        loading: 'Carregando detalhes do agente…',
        unavailable: 'Os detalhes do agente não estão disponíveis.',
        refresh: 'Atualizar',
        cancel: 'Cancelar execução',
        groups: { request: 'Pedido', response: 'Resposta', execution: 'Execução', contextSent: 'Contexto enviado', trace: 'Trace', taskStep: 'Step da task' },
        askedBy: 'Quem pediu', when: 'Quando', room: 'Sala', agent: 'Agente',
        status: 'Status', reason: 'Motivo da interrupção', promptVersion: 'Versão do prompt', cost: 'Custo',
        totalCost: 'Custo total', totalTime: 'Tempo total', steps: 'Passos', modelCalls: 'Chamadas ao modelo',
        promptTail: 'Trecho final do prompt',
        total: 'Total', model: 'Modelo', inTok: 'Tokens de entrada', outTok: 'Tokens de saída', reasonTok: 'Tokens de raciocínio', ms: 'ms',
        web: 'Busca na web', requested: 'pedida', notRequested: 'não pedida', confidence: 'Confiança', sentence: 'Frase',
        sections: 'Seções', history: 'Janela de histórico', omissions: 'Omissões', sources: 'Fontes', limits: 'Limites',
        systemPrompt: 'System prompt', envelope: 'Envelope',
    },
};

type Copy = typeof text.en;

export function agentDetailsCopy(lang?: string): Copy {
    const value = (lang ?? (typeof document !== 'undefined' ? document.documentElement.lang : 'en') ?? 'en').toLowerCase();
    return value.startsWith('pt') ? text.pt : text.en;
}

/** A secret-named field, except the plural counters (`inputTokens`, `maxOutputTokens`) that are not secrets. */
function isSecretKey(key: string): boolean {
    return SECRET_KEY.test(key) && !/tokens$/i.test(key);
}

/** Replaces secret-shaped strings and secret-named fields with `***`. */
export function maskAgentDetailsSecrets<T>(value: T): T {
    return maskValue(value) as T;
}

function maskValue(value: unknown): unknown {
    if (typeof value === 'string') return value.replace(SECRET_TEXT, '***');
    if (Array.isArray(value)) return value.map(maskValue);
    if (value && typeof value === 'object') {
        const out: Record<string, unknown> = {};
        for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
            out[key] = isSecretKey(key) ? '***' : maskValue(nested);
        }
        return out;
    }
    return value;
}

/** Plain text of the panel: an open group includes its body; a closed group contributes only its title. */
export function visibleDetailsText(details: AgentDetails, open: Partial<Record<GroupId, boolean>>, copy: Copy = text.en): string {
    return GROUP_ORDER.map((id) => {
        const title = copy.groups[id];
        const shown = open[id] ?? details[id].open;
        if (!shown) return title;
        return `${title}\n${agentDetailsGroupBody(details, id, copy)}`;
    }).join('\n\n');
}

/** What Copy writes: the visible panel, then the masked support package. */
export function detailsClipboardText(
    details: AgentDetails,
    open: Partial<Record<GroupId, boolean>>,
    meta: { messageId: string; generatedAt: string; cmVersion: string | null },
    copy: Copy = text.en,
): string {
    const packed = JSON.stringify(supportPackage(details, meta), null, 2);
    return `${visibleDetailsText(details, open, copy)}\n\n${packed}`;
}

/** `atIso` in the reader's language. Falls back to the compact stamp when the instant is missing. */
export function formatAgentDetailsWhen(atIso: string | undefined, at: string | undefined, copy: Copy): string {
    if (!atIso) return at ?? '';
    const date = new Date(atIso);
    if (Number.isNaN(date.getTime())) return atIso;
    const locale = copy.when === text.pt.when ? 'pt-BR' : 'en-US';
    return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(date);
}

export function supportPackage(details: AgentDetails, meta: { messageId: string; generatedAt: string; cmVersion: string | null }) {
    return maskAgentDetailsSecrets({
        messageId: meta.messageId,
        generatedAt: meta.generatedAt,
        cmVersion: meta.cmVersion,
        details,
    });
}

export function agentDetailsGroupBody(details: AgentDetails, id: GroupId, copy: Copy = text.en): string {
    const group = details[id];
    if (!group.recorded) return copy.notRecorded;
    if (group.id === 'request') {
        return [
            group.text ?? '',
            `${copy.askedBy}: ${group.askedByName ?? group.askedBy ?? ''}`,
            `${copy.when}: ${formatAgentDetailsWhen(group.atIso, group.at, copy)}`,
            `${copy.room}: ${group.threadName ?? group.threadId ?? ''}`,
            `${copy.agent}: ${group.agentName ?? group.agentUserId ?? ''}`,
        ].join('\n');
    }
    if (group.id === 'response') {
        return [
            group.text ?? '',
            `${copy.status}: ${group.status ?? ''}`,
            `${copy.totalCost}: ${group.costUsd ?? ''}`,
            `${copy.totalTime}: ${group.seconds ?? ''} s`,
            `${copy.steps}: ${group.steps ?? ''}`,
            `${copy.modelCalls}: ${group.llmCalls ?? ''}`,
        ].join('\n');
    }
    if (group.id === 'execution') {
        const lines = [
            `${copy.status}: ${group.status ?? ''}`,
            `${copy.reason}: ${group.terminalReason ?? ''}`,
            `${copy.promptVersion}: ${group.promptVersion ?? ''}`,
            `${copy.cost}: ${group.costUsd ?? ''}`,
        ];
        for (const call of group.llmCalls ?? []) lines.push(callLine(call, copy));
        if (group.llmTotals) {
            const total = group.llmTotals;
            lines.push(`${copy.total}: ${total.inputTokens} / ${total.outputTokens} / ${total.reasoningTokens} / ${total.ms ?? ''} ${copy.ms} / ${total.costUsd}`);
        }
        const web = group.webSearch;
        if (web) {
            const asked = web.requested === null ? copy.notRecorded : web.requested ? copy.requested : copy.notRequested;
            lines.push(`${copy.web}: ${asked}`, `${copy.confidence}: ${web.confidence ?? ''}`, `${copy.sentence}: ${web.sentence ?? ''}`);
        }
        for (const step of group.steps ?? []) lines.push(stepLines(step, copy));
        return lines.join('\n');
    }
    if (group.id === 'contextSent') {
        const sections = (group.sections ?? []).map((item) => `${item.name}: ${item.bytes}`).join(', ');
        const omissions = (group.omissions ?? []).map((item) => `${item.kind}: ${item.id} — ${item.reason}`).join('\n');
        const sources = (group.sources ?? []).map((item) => `${item.kind}: ${item.ref}`).join('\n');
        const limits = group.limits
            ? `${group.limits.maxOutputTokens} tokens · ${group.limits.deadlineMs} ms · ${group.limits.maxCostUsd}`
            : '';
        return [
            `${copy.sections}: ${sections}`,
            `${copy.history}: ${(group.historyIds ?? []).join(', ')}`,
            `${copy.omissions}:\n${omissions}`,
            `${copy.sources}:\n${sources}`,
            `${copy.limits}: ${limits}`,
        ].join('\n');
    }
    if (group.id === 'trace') return (group.lines ?? []).join('\n');
    return group.json ?? '';
}

function stepLines(step: AgentDetailsTurnStep, copy: Copy): string {
    const lines = [
        `${copy.step} ${step.index}: ${step.status}`,
        `${copy.human}: ${step.userMessage}`,
    ];
    if (step.systemPrompt) lines.push(`${copy.systemPrompt}:\n${step.systemPrompt}`);
    if (step.promptTail) lines.push(`${copy.promptTail}:\n${step.promptTail}`);
    if (step.webQuery) lines.push(`${copy.query}: ${step.webQuery}`);
    if (!step.envelopeSent) lines.push(`${copy.envelope}: ${copy.notSent}`);
    if (step.webSafetyLine) lines.push(`${copy.safety}: ${step.webSafetyLine}`);
    for (const call of step.llmCalls) lines.push(callLine(call, copy));
    return lines.join('\n');
}

function callLine(call: AgentDetailsLlmCall, copy: Copy): string {
    return `${copy.model}: ${call.model} · ${copy.inTok} ${call.inputTokens} · ${copy.outTok} ${call.outputTokens} · ${copy.reasonTok} ${call.reasoningTokens ?? ''} · ${call.ms ?? ''} ${copy.ms} · ${copy.cost} ${call.costUsd}`;
}


