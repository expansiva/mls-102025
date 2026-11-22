/// <mls fileReference="_102025_/l2/collabMessagesAgentDetailsCopy.ts" enhancement="_blank"/>

import type { AgentDetails, AgentDetailsLlmCall } from '/_102025_/l2/shared/interfaces.js';

type GroupId = 'request' | 'execution' | 'contextSent' | 'trace' | 'taskStep';

const GROUP_ORDER: GroupId[] = ['request', 'execution', 'contextSent', 'trace', 'taskStep'];

const SECRET_KEY = /token|apiKey|password|secret/i;
const SECRET_TEXT = /Bearer\s+\S+|sk-[A-Za-z0-9_-]+|\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g;

const text = {
    en: {
        title: 'Agent details',
        copy: 'Copy',
        copied: 'Copied',
        download: 'Download',
        notRecorded: 'not recorded',
        loading: 'Loading agent details…',
        unavailable: 'Agent details are unavailable.',
        refresh: 'Refresh',
        cancel: 'Cancel execution',
        includeSupport: 'Include details for support',
        groups: { request: 'Request', execution: 'Execution', contextSent: 'Context sent', trace: 'Trace', taskStep: 'Task step' },
        askedBy: 'Asked by', when: 'When', room: 'Room', agent: 'Agent',
        status: 'Status', reason: 'Interruption reason', promptVersion: 'Prompt version', cost: 'Cost',
        total: 'Total', model: 'Model', inTok: 'Input tokens', outTok: 'Output tokens', reasonTok: 'Reasoning tokens', ms: 'ms',
        web: 'Web search', requested: 'requested', notRequested: 'not requested', confidence: 'Confidence', sentence: 'Sentence',
        sections: 'Sections', history: 'History window', omissions: 'Omissions', sources: 'Sources', limits: 'Limits',
        systemPrompt: 'System prompt', envelope: 'Envelope',
    },
    pt: {
        title: 'Detalhes do agente',
        copy: 'Copiar',
        copied: 'Copiado',
        download: 'Baixar',
        notRecorded: 'não registrado',
        loading: 'Carregando detalhes do agente…',
        unavailable: 'Os detalhes do agente não estão disponíveis.',
        refresh: 'Atualizar',
        cancel: 'Cancelar execução',
        includeSupport: 'Incluir detalhes para o suporte',
        groups: { request: 'Pedido', execution: 'Execução', contextSent: 'Contexto enviado', trace: 'Trace', taskStep: 'Step da task' },
        askedBy: 'Quem pediu', when: 'Quando', room: 'Sala', agent: 'Agente',
        status: 'Status', reason: 'Motivo da interrupção', promptVersion: 'Versão do prompt', cost: 'Custo',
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
            `${copy.askedBy}: ${group.askedBy ?? ''}`,
            `${copy.when}: ${group.at ?? ''}`,
            `${copy.room}: ${group.threadId ?? ''}`,
            `${copy.agent}: ${group.agentUserId ?? ''}`,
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
            `${copy.systemPrompt}:\n${group.systemPrompt ?? ''}`,
            `${copy.envelope}:\n${group.envelope ?? ''}`,
        ].join('\n');
    }
    if (group.id === 'trace') return (group.lines ?? []).join('\n');
    return group.json ?? '';
}

function callLine(call: AgentDetailsLlmCall, copy: Copy): string {
    return `${copy.model}: ${call.model} · ${copy.inTok} ${call.inputTokens} · ${copy.outTok} ${call.outputTokens} · ${copy.reasonTok} ${call.reasoningTokens ?? ''} · ${call.ms ?? ''} ${copy.ms} · ${copy.cost} ${call.costUsd}`;
}


