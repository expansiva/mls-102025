/// <mls fileReference="_102025_/l2/collabMessagesApps.test.ts" enhancement="_blank"/>

import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import type { CollabProgramMenu } from '/_102036_/l2/environmentContract.js';

type Listener = () => void;

type AppsModule = {
    CollabMessagesApps: new () => {
        connectedCallback(): void;
        disconnectedCallback(): void;
        firstUpdated(changed: Map<PropertyKey, unknown>): Promise<void> | void;
        menuModules: CollabProgramMenu[] | undefined;
    };
    SITES_MENU_CHANGED: string;
};

type MenuModule = {
    CollabMessagesAppsMenu: new () => {
        menuModules: { name: string; menu: unknown[] }[] | undefined;
        menuTitle: string;
        activeFilter: 'all' | 'favorites' | 'history';
        render(): string;
    };
};

function menu(name: string): CollabProgramMenu {
    return { name } as CollabProgramMenu;
}

function installApps(getProgramMenu: () => Promise<CollabProgramMenu[]>) {
    (globalThis as { __appsEnvironment?: unknown }).__appsEnvironment = {
        apps: { getProgramMenu, openProgram: async () => undefined },
    };
}

function installEvents() {
    const added: { levels: unknown; types: string[]; listener: Listener }[] = [];
    const removed: Listener[] = [];
    const g = globalThis as { mls?: { events?: unknown } };
    const previous = g.mls;
    g.mls = {
        events: {
            addEventListener: (levels: unknown, types: string[], listener: Listener) => {
                added.push({ levels, types, listener });
            },
            removeEventListener: (_levels: unknown, _types: unknown, listener: Listener) => {
                removed.push(listener);
            },
        },
    };
    return { added, removed, restore: () => { g.mls = previous; } };
}

async function loadApps(): Promise<AppsModule> {
    const source = readFileSync(new URL('./collabMessagesApps.ts', import.meta.url), 'utf8')
        .replace(/import[\s\S]*?collabMessagesAppsMenu\.js';\s*/, '')
        .replace(/@customElement\([^)]*\)\s*/, '')
        .replace(/@state\(\)\s*/, '');
    const header = [
        'class CollabLitElement { connectedCallback() {} disconnectedCallback() {} firstUpdated(_c) {} }',
        'const html = () => undefined;',
        'const environment = new Proxy({}, { get: (_t, key) => globalThis.__appsEnvironment[key] });',
    ].join('\n');
    const js = ts.transpileModule(header + '\n' + source, {
        compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
    }).outputText;
    const file = join(mkdtempSync(join(tmpdir(), 'apps-menu-')), 'collabMessagesApps.mjs');
    writeFileSync(file, js);
    return import(pathToFileURL(file).href) as Promise<AppsModule>;
}

async function loadMenu(): Promise<MenuModule> {
    const source = readFileSync(new URL('./collabMessagesAppsMenu.ts', import.meta.url), 'utf8')
        .replace(/import[\s\S]*?collabMessagesAppsIcon\.js';\s*/, '')
        .replace(/@customElement\([^)]*\)\s*/, '')
        .replace(/@state\(\)\s*/g, '')
        .replace(/@property\(\)\s*/g, '');
    const header = [
        'const html = (strings, ...values) => strings.reduce((acc, s, i) => acc + s + stringify(values[i]), "");',
        'function stringify(v) {',
        '  if (v == null || v === false) return "";',
        '  if (Array.isArray(v)) return v.join("");',
        '  return String(v);',
        '}',
        'const nothing = "";',
        'const unsafeSVG = (s) => s;',
        'const loadLucideArtwork = async () => () => undefined;',
        'const menuEntryIconSvg = () => undefined;',
        'class StateLitElement { getMessageKey() { return "en"; } firstUpdated() {} updated() {} requestUpdate() {} }',
    ].join('\n');
    const js = ts.transpileModule(header + '\n' + source, {
        compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
    }).outputText;
    const file = join(mkdtempSync(join(tmpdir(), 'apps-menu-ui-')), 'collabMessagesAppsMenu.mjs');
    writeFileSync(file, js);
    return import(pathToFileURL(file).href) as Promise<MenuModule>;
}

describe('apps menu listens for SitesMenuChanged', { concurrency: 1 }, () => {

test('subscribes to SitesMenuChanged while connected', async () => {
    const { CollabMessagesApps, SITES_MENU_CHANGED } = await loadApps();
    const events = installEvents();
    installApps(async () => [menu('a')]);
    const el = new CollabMessagesApps();
    el.connectedCallback();
    assert.equal(events.added.length, 1);
    assert.deepEqual(events.added[0].types, [SITES_MENU_CHANGED]);
    assert.deepEqual(events.added[0].levels, [0, 1, 2, 3, 4, 5, 6, 7]);
    el.disconnectedCallback();
    assert.deepEqual(events.removed, [events.added[0].listener]);
    events.restore();
});

test('the listener loads the menu again', async () => {
    const { CollabMessagesApps } = await loadApps();
    const events = installEvents();
    const served = [[menu('a')], [menu('b')]];
    let calls = 0;
    installApps(async () => served[calls++] ?? [menu('missing')]);
    const el = new CollabMessagesApps();
    el.connectedCallback();
    events.added[0].listener();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(calls, 1);
    assert.equal((el.menuModules[0] as { name: string }).name, 'a');
    events.added[0].listener();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(calls, 2);
    assert.equal((el.menuModules[0] as { name: string }).name, 'b');
    el.disconnectedCallback();
    events.restore();
});

test('three fires during a slow load run at most two fetches', async () => {
    const { CollabMessagesApps } = await loadApps();
    const events = installEvents();
    let calls = 0;
    let release: (value: CollabProgramMenu[]) => void = () => undefined;
    installApps(() => {
        calls += 1;
        if (calls === 1) return new Promise((resolve) => { release = resolve; });
        return Promise.resolve([menu('next')]);
    });
    const el = new CollabMessagesApps();
    el.connectedCallback();
    events.added[0].listener();
    events.added[0].listener();
    events.added[0].listener();
    assert.equal(calls, 1);
    release([menu('slow')]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(calls, 2);
    assert.equal((el.menuModules[0] as { name: string }).name, 'next');
    el.disconnectedCallback();
    events.restore();
});

test('menuModules starts unset until the menu arrives', async () => {
    const { CollabMessagesApps } = await loadApps();
    let release: (value: CollabProgramMenu[]) => void = () => undefined;
    installApps(() => new Promise((resolve) => { release = resolve; }));
    const el = new CollabMessagesApps();
    const pending = el.firstUpdated(new Map());
    assert.equal(el.menuModules, undefined);
    release([]);
    await pending;
    assert.deepEqual(el.menuModules, []);
});

test('two instances mounted together call getProgramMenu once', async () => {
    const { CollabMessagesApps } = await loadApps();
    let calls = 0;
    let release: (value: CollabProgramMenu[]) => void = () => undefined;
    installApps(() => {
        calls += 1;
        return new Promise((resolve) => { release = resolve; });
    });
    const first = new CollabMessagesApps();
    const second = new CollabMessagesApps();
    const pendingFirst = first.firstUpdated(new Map());
    const pendingSecond = second.firstUpdated(new Map());
    assert.equal(calls, 1);
    release([menu('shared')]);
    await pendingFirst;
    await pendingSecond;
    assert.equal(calls, 1);
    assert.equal((first.menuModules[0] as { name: string }).name, 'shared');
    assert.equal((second.menuModules[0] as { name: string }).name, 'shared');
});

test('a second instance is born with the first menu, not loading', async () => {
    const { CollabMessagesApps } = await loadApps();
    let calls = 0;
    installApps(async () => {
        calls += 1;
        return [menu('cached')];
    });
    const first = new CollabMessagesApps();
    await first.firstUpdated(new Map());
    assert.equal(calls, 1);
    const second = new CollabMessagesApps();
    assert.equal((second.menuModules[0] as { name: string }).name, 'cached');
    const pending = second.firstUpdated(new Map());
    assert.equal((second.menuModules[0] as { name: string }).name, 'cached');
    await pending;
    assert.equal(calls, 2);
});

test('a failed refresh does not replace the last good menu for new instances', async () => {
    const { CollabMessagesApps } = await loadApps();
    let fail = false;
    installApps(async () => {
        if (fail) throw new Error('menu down');
        return [menu('good')];
    });
    const first = new CollabMessagesApps();
    await first.firstUpdated(new Map());
    fail = true;
    await new CollabMessagesApps().firstUpdated(new Map());
    const third = new CollabMessagesApps();
    assert.equal((third.menuModules?.[0] as { name: string }).name, 'good');
});

test('a failed getProgramMenu leaves an empty menu', async () => {
    const { CollabMessagesApps } = await loadApps();
    installApps(async () => { throw new Error('menu down'); });
    const el = new CollabMessagesApps();
    await el.firstUpdated(new Map());
    assert.deepEqual(el.menuModules, []);
});

test('connects when mls.events is missing', async () => {
    const { CollabMessagesApps } = await loadApps();
    const g = globalThis as { mls?: { events?: unknown } };
    const previous = g.mls;
    g.mls = { events: {} };
    installApps(async () => []);
    const el = new CollabMessagesApps();
    el.connectedCallback();
    el.disconnectedCallback();
    g.mls = previous;
});

});

describe('apps menu loading vs empty', { concurrency: 1 }, () => {

test('before the menu arrives the All tab shows In progress…', async () => {
    const { CollabMessagesAppsMenu } = await loadMenu();
    const el = new CollabMessagesAppsMenu();
    el.menuTitle = 'Modulos';
    const out = el.render();
    assert.match(out, /In progress…/);
    assert.doesNotMatch(out, /Nothing found/);
});

test('an empty menu shows Nothing found', async () => {
    const { CollabMessagesAppsMenu } = await loadMenu();
    const el = new CollabMessagesAppsMenu();
    el.menuTitle = 'Modulos';
    el.menuModules = [];
    const out = el.render();
    assert.match(out, /Nothing found/);
    assert.doesNotMatch(out, /In progress…/);
});

test('a loaded module is listed by name', async () => {
    const { CollabMessagesAppsMenu } = await loadMenu();
    const el = new CollabMessagesAppsMenu();
    el.menuTitle = 'Modulos';
    el.menuModules = [{ name: 'Sales', menu: [] }];
    const out = el.render();
    assert.match(out, /Sales/);
    assert.doesNotMatch(out, /Nothing found/);
    assert.doesNotMatch(out, /In progress…/);
});

test('favorites wait on the same loading text until modules arrive', async () => {
    const { CollabMessagesAppsMenu } = await loadMenu();
    const el = new CollabMessagesAppsMenu();
    el.activeFilter = 'favorites';
    const out = el.render();
    assert.match(out, /In progress…/);
});

});
