/// <mls fileReference="_102025_/l2/collabMessagesApps.ts" enhancement="_102027_/l2/enhancementLit" />

import { html } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { CollabLitElement } from '/_102029_/l2/collabLitElement.js';
import {
    environment,
    type CollabProgramMenu,
    type CollabProgramMenuItem,
} from '/_102036_/l2/environmentContract.js';
import '/_102025_/l2/collabMessagesAppsMenu.js';

export const SITES_MENU_CHANGED = 'SitesMenuChanged';

const MENU_LEVELS = [0, 1, 2, 3, 4, 5, 6, 7] as mls.Level[];

/** Last menu for this page load. A new tab paints it before the refresh returns. */
let cachedMenu: CollabProgramMenu[] | undefined;
/** One getProgramMenu shared by every open Apps tab. */
let menuFlight: Promise<CollabProgramMenu[]> | null = null;
/** SitesMenuChanged during a flight becomes one follow-up fetch, not one per event. */
let menuQueued = false;

type MenuEvents = {
    addEventListener: (levels: mls.Level[], types: mls.events.TypeEvent[], listener: () => void) => void;
    removeEventListener: (
        levels: mls.Level[] | undefined,
        types: mls.events.TypeEvent[] | undefined,
        listener: () => void,
    ) => void;
};

function menuEvents(): MenuEvents | undefined {
    const events = (globalThis as { mls?: { events?: MenuEvents } }).mls?.events;
    if (!events?.addEventListener) return undefined;
    return events;
}

function loadSharedMenu(force: boolean): Promise<CollabProgramMenu[]> {
    if (menuFlight) {
        if (force) menuQueued = true;
        return menuFlight;
    }
    const flight = (async () => {
        let result: CollabProgramMenu[] = cachedMenu ?? [];
        do {
            menuQueued = false;
            try {
                result = await environment.apps.getProgramMenu();
                cachedMenu = result;
            } catch (err) {
                console.error('[appsMenu] reload failed', err);
                result = [];
            }
        } while (menuQueued);
        return result;
    })();
    menuFlight = flight;
    return flight.finally(() => {
        if (menuFlight === flight) menuFlight = null;
    });
}

@customElement('collab-messages-apps-102025')
export class CollabMessagesApps extends CollabLitElement {

    @state() menuModules: CollabProgramMenu[] | undefined = cachedMenu;

    /** Stable reference: mls.events removes a subscriber by identity. */
    private readonly onSitesMenuChanged = () => { void this.loadMenu(true); };

    connectedCallback(): void {
        super.connectedCallback();
        const events = menuEvents();
        if (!events) return;
        events.addEventListener(
            MENU_LEVELS,
            [SITES_MENU_CHANGED] as unknown as mls.events.TypeEvent[],
            this.onSitesMenuChanged,
        );
    }

    disconnectedCallback(): void {
        super.disconnectedCallback();
        menuEvents()?.removeEventListener(undefined, undefined, this.onSitesMenuChanged);
    }

    async firstUpdated(_changedProperties: Map<PropertyKey, unknown>) {
        super.firstUpdated(_changedProperties);
        await this.loadMenu(false);
    }

    private async loadMenu(force: boolean): Promise<void> {
        this.menuModules = await loadSharedMenu(force);
    }

    render() {
        return html`
            <div class="menu-container">
                <collab-messages-apps-menu-102025
                    .menuModules=${this.menuModules}
                    menuTitle="Modulos"
                    keyFavoritesLocalStorage="modulesMenuFavorites"
                    keyHistoryLocalStorage="modulesMenuHistory"
                    identifier="client-shell"
                    @menu-selected=${(e: CustomEvent) => this.handleMenuClick(e)}
                ></collab-messages-apps-menu-102025>
            </div>
        `;
    }

    private async handleMenuClick(ev: CustomEvent) {
        const item = ev.detail as CollabProgramMenuItem & { project?: number; module?: string; path?: string };
        await environment.apps.openProgram(item);
    }
}
