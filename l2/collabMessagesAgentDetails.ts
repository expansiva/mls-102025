/// <mls fileReference="_102025_/l2/collabMessagesAgentDetails.ts" enhancement="_102027_/l2/enhancementLit" />

import { html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { post } from '/_102025_/l2/shared/api.js';
import type { AgentDetails, RequestCancelE01Execution, RequestGetAgentDetails, ResponseAgentDetails } from '/_102025_/l2/shared/interfaces.js';
import { StateLitElement } from '/_102029_/l2/stateLitElement.js';
import { environment } from '/_102036_/l2/environmentContract.js';
import { agentDetailsCopy, agentDetailsGroupBody, supportPackage, visibleDetailsText } from '/_102025_/l2/collabMessagesAgentDetailsCopy.js';

type GroupId = 'request' | 'execution' | 'contextSent' | 'trace' | 'taskStep';
const GROUP_ORDER: GroupId[] = ['request', 'execution', 'contextSent', 'trace', 'taskStep'];

@customElement('collab-messages-agent-details-102025')
export class CollabMessagesAgentDetails102025 extends StateLitElement {
    @property({ type: String }) userId = '';
    @property({ type: String }) threadId = '';
    @property({ type: String }) messageId = '';
    @property({ type: Boolean }) support = false;

    @state() private phase: 'loading' | 'ready' | 'error' = 'loading';
    @state() private error = '';
    @state() private details?: AgentDetails;
    @state() private cmVersion: string | null = null;
    @state() private open: Partial<Record<GroupId, boolean>> = {};
    @state() private copied = false;

    private copiedTimer = 0;

    connectedCallback(): void {
        super.connectedCallback();
        void this.load();
    }

    disconnectedCallback(): void {
        window.clearTimeout(this.copiedTimer);
        super.disconnectedCallback();
    }

    render() {
        const copy = agentDetailsCopy();
        return html`
            <div class="agent-details-bar">
                <span class="agent-details-title">${copy.title}</span>
                <button type="button" @click=${() => this.copyVisible()}>${this.copied ? copy.copied : copy.copy}</button>
            </div>
            ${this.phase === 'loading' ? html`<p role="status">${copy.loading}</p>` : nothing}
            ${this.phase === 'error' ? html`<p role="alert">${this.error || copy.unavailable}<button type="button" @click=${() => this.load()}>${copy.refresh}</button></p>` : nothing}
            ${this.phase === 'ready' && this.details ? this.renderGroups(copy) : nothing}
            ${this.support && this.details ? html`
                <div class="agent-details-support">
                    <span>${copy.includeSupport}</span>
                    <button type="button" @click=${() => this.copySupport()}>${copy.copy}</button>
                    <button type="button" @click=${() => this.downloadSupport()}>${copy.download}</button>
                </div>
            ` : nothing}
        `;
    }

    private renderGroups(copy: ReturnType<typeof agentDetailsCopy>) {
        const details = this.details!;
        return html`${GROUP_ORDER.map((id) => {
            const shown = this.open[id] ?? details[id].open;
            return html`
                <section class="agent-details-group">
                    <button type="button" aria-expanded=${shown ? 'true' : 'false'} @click=${() => this.toggle(id)}>
                        ${copy.groups[id]}
                    </button>
                    ${shown ? html`<pre>${agentDetailsGroupBody(details, id, copy)}</pre>` : nothing}
                </section>
            `;
        })}
        ${details.execution.cancel && details.execution.cancel.ownerUserId === this.userId
            ? html`<button type="button" class="agent-details-cancel" @click=${() => this.cancel(details.execution.cancel!.executionId)}>${copy.cancel}</button>`
            : nothing}`;
    }

    private toggle(id: GroupId) {
        const current = this.open[id] ?? this.details?.[id].open ?? false;
        this.open = { ...this.open, [id]: !current };
    }

    private async load() {
        this.phase = 'loading';
        this.error = '';
        try {
            const response = await post<ResponseAgentDetails>({
                action: 'getAgentDetails',
                userId: this.userId,
                threadId: this.threadId,
                messageId: this.messageId,
            } as RequestGetAgentDetails);
            if (response.statusCode !== 200 || !response.details) {
                this.phase = 'error';
                this.error = response.msg || agentDetailsCopy().unavailable;
                return;
            }
            this.details = response.details;
            this.cmVersion = response.cmVersion;
            this.phase = 'ready';
        } catch (error) {
            this.phase = 'error';
            this.error = (error as Error).message || agentDetailsCopy().unavailable;
        }
    }

    private async cancel(executionId: string) {
        try {
            await post({
                action: 'cancelE01Execution',
                userId: this.userId,
                threadId: this.threadId,
                executionId,
            } as RequestCancelE01Execution);
            await this.load();
        } catch (error) {
            this.phase = 'error';
            this.error = (error as Error).message || agentDetailsCopy().unavailable;
        }
    }

    private async copyVisible() {
        if (!this.details) return;
        await navigator.clipboard?.writeText(visibleDetailsText(this.details, this.open, agentDetailsCopy()));
        this.flashCopied();
    }

    private packageJson(): string {
        return JSON.stringify(supportPackage(this.details!, {
            messageId: this.messageId,
            generatedAt: new Date().toISOString(),
            cmVersion: this.cmVersion,
        }), null, 2);
    }

    private async copySupport() {
        await navigator.clipboard?.writeText(this.packageJson());
        this.flashCopied();
    }

    private downloadSupport() {
        const blob = new Blob([this.packageJson()], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `agent-details-${this.messageId.replace(/[\\/]/g, '_')}.json`;
        link.click();
        URL.revokeObjectURL(url);
    }

    private flashCopied() {
        this.copied = true;
        window.clearTimeout(this.copiedTimer);
        this.copiedTimer = window.setTimeout(() => { this.copied = false; }, 2000);
    }
}

export function openAgentDetails(input: { userId: string; threadId: string; messageId: string; support?: boolean }): Promise<boolean> {
    const element = document.createElement('collab-messages-agent-details-102025') as CollabMessagesAgentDetails102025;
    element.userId = input.userId;
    element.threadId = input.threadId;
    element.messageId = input.messageId;
    element.support = input.support === true;
    const title = agentDetailsCopy().title;
    return environment.details.openContent({ id: `agent-details-${input.messageId}`, title, element });
}
