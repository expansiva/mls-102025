/// <mls fileReference="_102025_/l2/collabMessagesRichPreviewText.ts" enhancement="_102027_/l2/enhancementLit" />

import { html } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

import * as msg from '/_102025_/l2/shared/interfaces.js';
import { StateLitElement } from '/_102029_/l2/stateLitElement.js';
import { parseRichText } from '/_102025_/l2/collabMessagesRichTextParser.js';
import type { RichListItem, RichToken } from '/_102025_/l2/collabMessagesRichTextParser.js';

import '/_102025_/l2/collabMessagesTextCode.js';
import { openContentInDetails } from '/_102025_/l2/collabMessagesContentDetail.js';

/// **collab_i18n_start**
const message_pt = {
    loading: 'Carregando...',
    copy: 'Copiar',
    copied: 'Copiado',
    showMore: 'ver mais',
    showLess: 'ver menos',
    open: 'Abrir',
    code: 'Código',
}

const message_en = {
    loading: 'Loading...',
    copy: 'Copy',
    copied: 'Copied',
    showMore: 'show more',
    showLess: 'show less',
    open: 'Open',
    code: 'Code',
}

type MessageType = typeof message_en;
const messages: { [key: string]: MessageType } = {
    'en': message_en,
    'pt': message_pt
}
/// **collab_i18n_end**


@customElement('collab-messages-rich-preview-text-102025')
export class CollabMessagesRichPreviewText102025 extends StateLitElement {

    private msg: MessageType = messages['en'];

    @property() allHelpers: string[] = ['?help'];

    @property() allCommands: string[] = ['/command1'];

    @property() allThreads: msg.Thread[] = [];

    @property() allUsers: msg.User[] = [];

    @property({ type: String }) text = ``;

    @property({ type: Boolean }) showMarkers: boolean = false;

    @property({ type: Boolean }) collapseCodeBlocks = true;

    /** The chat message this text belongs to — lets "Open" on a ```BUG block reach its attachments. */
    @property({ attribute: false }) message?: msg.Message;

    @state() private expandedCodeBlocks: string[] = [];

    render() {
        const lang = this.getMessageKey(messages);
        this.msg = messages[lang];
        const tokens = parseRichText(this.text);
        return this.renderTokens(tokens, 'root');
    }

    private renderTokens(tokens: RichToken[], path: string): any {
        return html`${tokens.map((token, index) => this.renderToken(token, `${path}-${index}`))}`;
    }

    private renderMarker(marker?: string) {
        if (!this.showMarkers || !marker) return html``;
        return html`<span class="marker">${marker}</span>`;
    }

    private renderToken(token: RichToken, key: string) {
        switch (token.type) {
            case 'text': return this.renderText(token);
            case 'bold': return this.renderBold(token);
            case 'italic': return this.renderItalic(token);
            case 'strike': return this.renderStrike(token);
            case 'inline-code': return this.renderInlineCode(token);
            case 'code-block': return this.renderCodeBlock(token, key);
            case 'mention': return this.renderMention(token);
            case 'agent': return this.renderAgent(token);
            case 'channel': return this.renderChannel(token);
            case 'command': return this.renderCommand(token);
            case 'help': return this.renderHelp(token);
            case 'link': return this.renderLink(token);
            case 'raw-link': return this.renderRawLink(token);
            case 'heading': return this.renderHeading(token, key);
            case 'horizontal-rule': return html`<hr />`;
            case 'blockquote': return this.renderBlockquote(token, key);
            case 'list': return this.renderList(token, key);
            default:
                console.warn('Token não reconhecido:', token);
                return html``;

        }
    }

    private renderText(token: { value: string }) {
        const parts = token.value.split('\n');
        return html`
            ${parts.map((part, index) =>
            index === 0
                ? html`${part}`
                : html`<br />${part}`
        )}
        `;
    }

    private renderBold(token: { value: string; markerStart: string; markerEnd: string }) {
        return html`${this.renderMarker(token.markerStart)}<strong>${token.value}</strong>${this.renderMarker(token.markerEnd)}`;
    }

    private renderItalic(token: { value: string; markerStart: string; markerEnd: string }) {
        return html`${this.renderMarker(token.markerStart)}<em>${token.value}</em>${this.renderMarker(token.markerEnd)}`;
    }

    private renderStrike(token: { value: string; markerStart: string; markerEnd: string }) {
        return html`${this.renderMarker(token.markerStart)}<del>${token.value}</del>${this.renderMarker(token.markerEnd)}`;
    }

    private renderInlineCode(token: { value: string; markerStart: string; markerEnd: string }) {
        return html`${this.renderMarker(token.markerStart)}<code class="inline-code">${token.value}</code>${this.renderMarker(token.markerEnd)}`;
    }

    private renderCodeBlock(token: { language: string; value: string; markerStart: string; markerEnd: string }, key: string) {
        if (this.showMarkers) {
            return html`
                ${this.renderMarker(token.markerStart)}
                <code class="inline-code">${token.value}</code>
                ${this.renderMarker(token.markerEnd)}
            `;
        }

        const lines = token.value.split(/\r?\n/);
        const shouldCollapse = this.collapseCodeBlocks && lines.length > 3;
        const expanded = this.expandedCodeBlocks.includes(key);
        const visibleValue = shouldCollapse && !expanded ? lines.slice(0, 3).join('\n') : token.value;

        return html`
            <div class="collab-md-codeblock-card">
            <div class="collab-md-codeblock-header">
                <span class="collab-md-codeblock-lang">${token.language}</span>
                <div class="collab-md-codeblock-actions">
                ${shouldCollapse ? html`
                    <button
                    class="collab-md-codeblock-toggle"
                    @click=${() => this.onCodeBlockToggle(key, token)}
                    >
                    ${expanded ? this.msg.showLess : this.msg.showMore}
                    </button>
                ` : html``}
                ${token.language.toUpperCase() === 'BUG' ? html`
                    <button
                    class="collab-md-codeblock-copy"
                    @click=${() => this.openBugReport(token.value)}
                    >
                    ${this.msg.open}
                    </button>
                ` : html`
                    <button
                    class="collab-md-codeblock-copy"
                    title="Copiar código"
                    @click=${(e: MouseEvent) => this.copyToClipboard(e, token.value)}
                    >
                    ${this.msg.copy}
                    </button>
                `}
                </div>
            </div>

            <collab-messages-text-code-102025
                language="${token.language}"
                .text="${visibleValue}">
            </collab-messages-text-code-102025>
            </div>
        `;
    }

    private openBugReport(json: string) {
        // Handled by the host app's bug report, which opens the bug in view mode. The message's ids and
        // attachments go along so the report can show the screenshot sent as an attachment.
        const message = this.message;
        const source = message ? {
            threadId: message.threadId,
            messageId: message.orderAt || message.createAt,
            attachments: (message.attachments || []).map((a) => ({
                attachmentId: a.attachmentId,
                fileName: a.fileName,
                status: a.status,
            })),
        } : undefined;
        window.dispatchEvent(new CustomEvent('collab-bug-report-open', { detail: { json, source } }));
    }

    private async onCodeBlockToggle(key: string, token: { language: string; value: string }) {
        const expanded = this.expandedCodeBlocks.includes(key);
        if (!expanded) {
            try {
                const opened = await openContentInDetails({
                    id: 'detail',
                    title: token.language ? token.language.toUpperCase() : this.msg.code,
                    text: '```' + token.language + '\n' + token.value + '\n```',
                });
                if (opened) return;
            } catch (err) {
                console.error('Failed to open the code block in details; expanding in place.', err);
            }
        }
        this.toggleCodeBlock(key);
    }

    private toggleCodeBlock(key: string) {
        this.expandedCodeBlocks = this.expandedCodeBlocks.includes(key)
            ? this.expandedCodeBlocks.filter(item => item !== key)
            : [...this.expandedCodeBlocks, key];
    }

    private renderAgent(token: { value: string }) {
        return html`
            <span
            class="mention-agent"
            data-agent="${token.value}"
            >
            @@${token.value}
            </span>
        `;
    }

    private renderMention(token: { value: string; userId: string }) {
        const user = this.allUsers?.find(
            u => u.name.toLowerCase() === token.value.toLowerCase()
        );

        const isValid = Boolean(user);

        return html`
            <span
            class="mention ${isValid ? 'mention--valid' : 'mention--invalid'}"
            data-user-id="${user?.userId ?? ''}"
            data-username="${token.value}"

            @click=${(e: MouseEvent) => {
                if (!isValid) return;
                e.stopPropagation();
                this.dispatchEvent(new CustomEvent('mention-click', {
                    detail: { userId: user!.userId, element: e.target },
                    bubbles: true,
                    composed: true,
                }));
            }}
            >
            @${token.value}
            </span>
        `;
    }

    private renderChannel(token: { value: string }) {
        const channelName = `#${token.value}`;

        const thread = this.allThreads?.find(
            t => t.name === channelName
        );

        const isValid = Boolean(thread);

        return html`
            <span
            class="channel ${isValid ? 'channel--valid' : 'channel--invalid'}"
            data-channel="${token.value}"
            data-thread-id="${thread?.threadId ?? ''}"

            @click=${(ev: MouseEvent) => {
                if (!isValid) return;

                this.dispatchEvent(
                    new CustomEvent('channel-click', {
                        detail: { threadId: thread!.threadId, element: ev.target },
                        bubbles: true,
                        composed: true,
                    })
                );
            }}

            @mouseenter=${(ev: MouseEvent) => {
                if (!isValid) return;

                this.dispatchEvent(
                    new CustomEvent('channel-hover', {
                        detail: { threadId: thread!.threadId, element: ev.target },
                        bubbles: true,
                        composed: true,
                    })
                );
            }}

            @mouseleave=${(ev: MouseEvent) => {
                if (!isValid) return;

                this.dispatchEvent(
                    new CustomEvent('channel-leave', {
                        detail: { threadId: thread!.threadId, element: ev.target },
                        bubbles: true,
                        composed: true,
                    })
                );
            }}
            >
            #${token.value}
            </span>
        `;
    }

    private renderCommand(token: { value: string }) {
        const fullCommand = `/${token.value}`;
        const isValid = this.allCommands?.includes(fullCommand);

        return html`
            <span
            class="command ${isValid ? 'command--valid' : 'command--invalid'}"
            data-command="${token.value}"
            @click=${() => {
                if (!isValid) return;
                this.dispatchEvent(new CustomEvent('command-click', {
                    detail: { command: token.value },
                    bubbles: true,
                    composed: true,
                }));
            }}
            >
            ${fullCommand}
            </span>
        `;
    }

    private renderHelp(token: { value: string }) {
        const full = `?${token.value}`;
        const isValid = this.allHelpers?.includes(full);

        return html`
            <span
            class="help ${isValid ? 'help--valid' : 'help--invalid'}"
            data-help="${token.value}"
            >
            ${full}
            </span>
        `;
    }

    private renderLink(token: { text: string; url: string }) {
        const href = this.normalizeLinkHref(token.url);
        if (!href) return html`[${token.text}](${token.url})`;

        return html`
            <a href="${href}" target="_blank" rel="noopener noreferrer">
            ${token.text}
            </a>
        `;
    }

    private renderRawLink(token: { url: string }) {
        const href = this.normalizeLinkHref(token.url);
        if (!href) return html`${token.url}`;

        return html`
            <a href="${href}" target="_blank" rel="noopener noreferrer">
            ${token.url}
            </a>
        `;
    }

    private renderHeading(token: { level: number; children: RichToken[] }, key: string) {
        const content = this.renderTokens(token.children, `${key}-heading`);

        switch (token.level) {
            case 1: return html`<h1>${content}</h1>`;
            case 2: return html`<h2>${content}</h2>`;
            case 3: return html`<h3>${content}</h3>`;
            case 4: return html`<h4>${content}</h4>`;
            case 5: return html`<h5>${content}</h5>`;
            default: return html`<h6>${content}</h6>`;
        }
    }

    private renderBlockquote(token: { children: RichToken[] }, key: string) {
        return html`
            <blockquote>
            ${this.renderTokens(token.children, `${key}-quote`)}
            </blockquote>
        `;
    }

    private renderList(token: { ordered: boolean; items: RichListItem[] }, key: string) {
        return token.ordered
            ? html`
                <ol>
                ${token.items.map(
                (item, index) => html`<li>${this.renderTokens(item.children, `${key}-li-${index}`)}</li>`
            )}
                </ol>
            `
            : html`
                <ul>
                ${token.items.map(
                (item, index) => html`<li>${this.renderTokens(item.children, `${key}-li-${index}`)}</li>`
            )}
                </ul>
            `;
    }

    private normalizeLinkHref(url: string): string | undefined {
        const trimmed = url.trim();
        if (!trimmed || /[\s\u0000-\u001F]/.test(trimmed)) return undefined;

        const href = trimmed.startsWith('www.') ? `https://${trimmed}` : trimmed;
        if (!/^(https?:\/\/|mailto:)/i.test(href)) return undefined;

        try {
            const parsed = new URL(href);
            return parsed.href;
        } catch (_err) {
            return undefined;
        }
    }

    private copyToClipboard(e: MouseEvent, code: string) {
        if (navigator && navigator.clipboard) {
            navigator.clipboard.writeText(code);
        } else {
            const t = document.createElement('textarea');
            t.value = code; document.body.appendChild(t);
            t.select();
            document.execCommand('copy');
            document.body.removeChild(t);
        }

        if (e.target) (e.target as HTMLElement).innerText = `${this.msg.copied}!`; setTimeout(() => { (e.target as HTMLElement).innerText = `${this.msg.copy}`; }, 1200);
    }
}
