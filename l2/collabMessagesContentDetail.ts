/// <mls fileReference="_102025_/l2/collabMessagesContentDetail.ts" enhancement="_102027_/l2/enhancementLit" />

import { html } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { StateLitElement } from '/_102029_/l2/stateLitElement.js';
import { environment } from '/_102036_/l2/environmentContract.js';

import '/_102025_/l2/collabMessagesRichPreviewText.js';

const text = {
    en: { copy: 'Copy', copied: 'Copied' },
    pt: { copy: 'Copiar', copied: 'Copiado' },
};

function contentDetailCopy(): { copy: string; copied: string } {
    const lang = (typeof document !== 'undefined' ? document.documentElement.lang : 'en') || 'en';
    return lang.toLowerCase().startsWith('pt') ? text.pt : text.en;
}

/** Title plus the response markdown, in that order, as written. */
function contentDetailCopyText(heading: string, body: string): string {
    return `${heading}\n\n${body}`;
}

@customElement('collab-messages-content-detail-102025')
export class CollabMessagesContentDetail102025 extends StateLitElement {

    // Not `title`: that is the native HTMLElement tooltip and would show over the whole panel.
    @property({ type: String }) heading = '';

    @property({ type: String }) text = '';

    @state() private copied = false;

    private copiedTimer = 0;

    disconnectedCallback(): void {
        window.clearTimeout(this.copiedTimer);
        super.disconnectedCallback();
    }

    render() {
        const copy = contentDetailCopy();
        return html`
            <div class="content-detail-bar">
                <div class="content-detail-title">${this.heading}</div>
                <button type="button" @click=${() => this.copyVisible()}>${this.copied ? copy.copied : copy.copy}</button>
            </div>
            <collab-messages-rich-preview-text-102025
                .text=${this.text}
                .collapseCodeBlocks=${false}>
            </collab-messages-rich-preview-text-102025>
        `;
    }

    private async copyVisible() {
        try {
            await navigator.clipboard.writeText(contentDetailCopyText(this.heading, this.text));
            this.copied = true;
            window.clearTimeout(this.copiedTimer);
            this.copiedTimer = window.setTimeout(() => { this.copied = false; }, 2000);
        } catch (error) {
            console.error('content detail copy failed', error);
        }
    }
}

export function openContentInDetails(input: { id: string; title: string; text: string }): Promise<boolean> {
    const element = document.createElement('collab-messages-content-detail-102025') as CollabMessagesContentDetail102025;
    element.heading = input.title;
    element.text = input.text;
    return environment.details.openContent({ id: input.id, title: input.title, element });
}
