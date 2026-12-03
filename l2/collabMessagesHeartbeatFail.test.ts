import test from 'node:test';
import assert from 'node:assert/strict';
import { runHeartbeatOnceForTests, setHeartbeatForTests } from '/_102025_/l2/collabMessagesSyncNotifications.js';

const store = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
	value: {
		getItem: (key: string) => store.get(key) ?? null,
		setItem: (key: string, value: string) => { store.set(key, value); },
		removeItem: (key: string) => { store.delete(key); },
	},
	configurable: true,
});

function showPage(): void {
	if (typeof document === 'undefined') return;
	Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
}

async function withWarns(run: (warns: () => number) => Promise<void>): Promise<void> {
	showPage();
	let warns = 0;
	const orig = console.warn;
	console.warn = (...args: unknown[]) => {
		if (String(args[0] ?? '').includes('heartbeat failed')) warns++;
		orig.apply(console, args as []);
	};
	try {
		await run(() => warns);
	} finally {
		console.warn = orig;
		setHeartbeatForTests(null);
	}
}

test('three heartbeat failures warn once', async () => {
	let calls = 0;
	setHeartbeatForTests({
		getUserId: () => 'u1',
		post: async () => {
			calls++;
			throw new Error('net');
		},
	});
	await withWarns(async (warns) => {
		await runHeartbeatOnceForTests();
		await runHeartbeatOnceForTests();
		await runHeartbeatOnceForTests();
		assert.equal(calls, 3);
		assert.equal(warns(), 1);
	});
});

test('failure success failure warns twice', async () => {
	const steps = ['fail', 'ok', 'fail'];
	setHeartbeatForTests({
		getUserId: () => 'u1',
		post: async () => {
			const step = steps.shift();
			if (step === 'fail') throw new Error('net');
			return { statusCode: 200, pending: [] };
		},
	});
	await withWarns(async (warns) => {
		await runHeartbeatOnceForTests();
		await runHeartbeatOnceForTests();
		await runHeartbeatOnceForTests();
		assert.equal(warns(), 2);
	});
});

test('missing user id goes to the notification trace', async () => {
	const prev = (globalThis as { window?: { isTraceNotification?: boolean } }).window;
	(globalThis as { window?: { isTraceNotification?: boolean } }).window = { isTraceNotification: true };
	const infos: string[] = [];
	const orig = console.info;
	console.info = (...args: unknown[]) => {
		infos.push(args.map(String).join(' '));
	};
	setHeartbeatForTests({
		getUserId: () => null,
		post: async () => {
			throw new Error('should not post');
		},
	});
	try {
		showPage();
		await runHeartbeatOnceForTests();
		assert.ok(infos.some((line) => line.includes('heartbeat.noUser')));
	} finally {
		console.info = orig;
		(globalThis as { window?: { isTraceNotification?: boolean } }).window = prev;
		setHeartbeatForTests(null);
	}
});
