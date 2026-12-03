/// <mls fileReference="_102025_/l2/collabMessagesHelper.ts" enhancement="_blank" />

import {
    msgGetUserUpdate,
    msgUpdateUserDetails,
    msgAddMessage,
    msgAddThread,
    msgAddParticipantToThread,
    setIdentityRefusedHandler,
    setThreadNotFoundHandler
} from '/_102025_/l2/shared/api.js';

import {
    notifyMessageSendChange,
    notifyThreadChange,
    notifyThreadCreate,
} from '/_102025_/l2/collabMessagesEvents.js';

import { addThread, clearAllLocalData, deleteAllMessagesFromThread, deleteThread, listThreads, updateThread } from '/_102025_/l2/collabMessagesIndexedDB.js';
import { msgEnsureHumanDm } from '/_102025_/l2/collabMessagesHumanDmApi.js';
import type { HumanDmGroup } from '/_102025_/l2/collabMessagesHumanDmApi.js';
import { environment } from '/_102036_/l2/environmentContract.js';
import {
    isNotificationPermissionDenied,
    MLS_LIB_RETRIES,
    MLS_LIB_RETRY_MS,
} from '/_102025_/l2/notificationsRuntime.js';

import * as msg from '/_102025_/l2/shared/interfaces.js';
import { getMessageKey } from '/_102029_/l2/libCommom.js';

/// **collab_i18n_start** 
const message_pt = {
    updatedToday: 'atualizado hoje',
    updated: 'atualizado',
    on: 'em',
    days: 'dias',
    day: 'dia',
    ago: 'atrás',
    jan: 'Jan',
    feb: 'Fev',
    mar: 'Mar',
    apr: 'Abr',
    may: 'Mai',
    june: 'Jun',
    july: 'Jul',
    aug: 'Ago',
    sept: 'Set',
    oct: 'Out',
    nov: 'Nov',
    dec: 'Dez',
}

const message_en = {
    updatedToday: 'updated today',
    updated: 'updated',
    on: 'on',
    days: 'days',
    day: 'day',
    ago: 'ago',
    jan: 'Jan',
    feb: 'Feb',
    mar: 'Mar',
    apr: 'Apr',
    may: 'May',
    june: 'June',
    july: 'July',
    aug: 'Aug',
    sept: 'Sept',
    oct: 'Oct',
    nov: 'Nov',
    dec: 'Dec',
}

type MessageType = typeof message_en;

const messages: { [key: string]: MessageType } = {
    'en': message_en,
    'pt': message_pt
}
/// **collab_i18n_end**

const lang = getMessageKey(messages)
const i18n: MessageType = messages[lang];


const LS_KEY_OLD = 'collabChatPreferences';
const LOCAL_STORAGE_KEY = 'serviceCollabMessages';
export const AGENTDEFAULT = 'agentPlanner1';

async function waitForDefinedSubscription() {
    let subscription = await environment.notifications.getPushSubscriptionForBackend();
    let left = MLS_LIB_RETRIES;
    while (subscription === undefined && left > 0) {
        left -= 1;
        await new Promise<void>((resolve) => setTimeout(resolve, MLS_LIB_RETRY_MS));
        subscription = await environment.notifications.getPushSubscriptionForBackend();
    }
    return subscription;
}

/** Subscription already on this browser. Never asks for permission and never waits for the service worker to install. */
export async function existingPushForOpening(): Promise<{ deviceId: string; subscription: msg.PushSubscriptionData } | null> {
    try {
        if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return null;
        const sw = navigator.serviceWorker;
        if (!sw || typeof sw.getRegistration !== 'function') return null;
        const reg = await sw.getRegistration();
        if (!reg?.pushManager) return null;
        const sub = await reg.pushManager.getSubscription();
        const json = sub?.toJSON();
        const p256dh = json?.keys?.p256dh;
        const auth = json?.keys?.auth;
        if (!json?.endpoint || !p256dh || !auth) return null;
        let deviceId = loadNotificationDeviceId();
        if (!deviceId) {
            deviceId = crypto.randomUUID();
            saveNotificationDeviceId(deviceId);
        }
        return {
            deviceId,
            subscription: { endpoint: json.endpoint, expirationTime: json.expirationTime ?? null, keys: { p256dh, auth } },
        };
    } catch (err: unknown) {
        console.warn('Could not read the existing push subscription.', err);
        return null;
    }
}

/** User load on chat open. Sends the subscription the browser already has; the server writes it only when it is missing. */
export async function fetchOpeningUser(name: string): Promise<msg.User> {
    const push = await existingPushForOpening();
    const result = await msgGetUserUpdate({
        userId: '',
        name,
        ...(push ? { deviceId: push.deviceId, subscription: push.subscription } : {}),
    });
    if (!result.success || !result.response?.user) {
        throw new Error(result.error || 'Failed to fetch user');
    }
    if (push) saveNotificationToken(push.subscription.endpoint, result.response.user.userId);
    return result.response.user;
}

export async function registerToken() {
    const subscription = await waitForDefinedSubscription();

    if (subscription == null) {
        if (isNotificationPermissionDenied()) {
            saveNotificationPreferences('denied');
        }
        return subscription ?? null;
    }

    // The shortcut holds only for the user the endpoint was registered for: an endpoint saved for another user (or by an older format, with no
    // user saved) is registered again.
    const lastToken = loadNotificationToken();
    const currentUserId = getUserId();
    if (lastToken === subscription.endpoint && currentUserId && loadNotificationTokenUserId() === currentUserId) return subscription;

    try {
        const deviceId = loadNotificationDeviceId() || crypto.randomUUID();
        saveNotificationDeviceId(deviceId);

        const userResult = await msgGetUserUpdate({ userId: "" });
        if (!userResult.success || !userResult.response?.user) {
            throw new Error(userResult.error || 'Failed to fetch user data');
        }

        const user = userResult.response.user;

        const updateResult = await msgUpdateUserDetails({
            userId: user.userId,
            avatar_url: user.avatar_url,
            name: user.name,
            status: user.status,
            deviceId,
            subscription
        });

        if (!updateResult.success) {
            throw new Error(updateResult.error || 'Failed to update user details');
        }

        // Saved only after the server accepted it: a failure leaves the next call to try again.
        saveNotificationToken(subscription.endpoint, user.userId);
        saveNotificationPreferences('granted');
        return subscription;

    } catch (err: any) {
        throw new Error('Error on register token: ' + err.message);
    }
}

export async function addMessage(threadId: string, messageContent: string, contextToBot?: msg.ToolsBeforeSendMessage) {

    const userId = getUserId() || '';
    if (!userId) throw new Error('Invalid user id');

    const context = getTemporaryContext(threadId, userId, messageContent);

    if (!messageContent.startsWith('@@')) {

        const result = await msgAddMessage({
            content: messageContent,
            threadId,
            userId,
            contextToBot,
            senderDeviceId: loadNotificationDeviceId() || undefined
        });

        if (!result.success || !result.response?.message) {
            throw new Error(result.error || 'Failed to send message');
        }

        notifyMessageSendChange({
            message: result.response.message,
            task: undefined,
            isTest: false
        });

        return;
    }

    const agentName = extractAgentName(messageContent) || AGENTDEFAULT;
    await environment.agents.executeAgent(agentName, context);
    return context;
}

export async function getArgsToBots(): Promise<Record<string, any>> {
    const data = {}
    return data;
}

export async function getBotsContext(thread: msg.Thread, prompt: string, context: msg.ExecutionContext): Promise<Record<string, any>> {

    const argsToBot = await getArgsToBots();
    const botsVarsBefore = await environment.bots.getBotContextVarsBeforeMessageSend(thread, prompt);
    const botsVarsBefore2 = await environment.bots.getBotContextVarsBeforeMessageSend2(botsVarsBefore, argsToBot);
    const auxContextToBot: Record<string, any>[] = []
    for await (let bot of botsVarsBefore2) {
        try {
            const moduleBot = await environment.agents.loadAgent(bot.toolName) as any;
            if (moduleBot && moduleBot.beforeBot && typeof moduleBot.beforeBot === 'function') {
                const argsBot: Record<string, any> = await moduleBot.beforeBot(context, prompt, botsVarsBefore2)
                auxContextToBot.push(argsBot);
            }
        } catch (err: any) {
            console.error(err.message);
            continue;
        }

    }

    const merged = auxContextToBot.reduce((acc, curr) => {
        return { ...acc, ...curr }
    }, {})

    return merged;
}



export function saveNotificationDeviceId(deviceId: string) {
    let dataLocal: CollabMessagesLS | undefined = loadLocalStorage();
    if (!dataLocal) dataLocal = { deviceId }
    else dataLocal.deviceId = deviceId;
    saveLocalStorage(dataLocal);
}

export function loadNotificationDeviceId(): string | null {
    const lsData = loadLocalStorage();
    if (lsData && lsData.deviceId) return lsData.deviceId;
    return null;
}

export function saveNotificationToken(tokenFCM: string, userId?: string) {
    let dataLocal: CollabMessagesLS | undefined = loadLocalStorage();
    if (!dataLocal) dataLocal = { tokenFCM }
    else dataLocal.tokenFCM = tokenFCM;
    if (userId) dataLocal.tokenUserId = userId;
    else delete dataLocal.tokenUserId;
    saveLocalStorage(dataLocal);
}

/** The user the saved endpoint was registered for (none for an endpoint saved before this was recorded). */
export function loadNotificationTokenUserId(): string | null {
    const lsData = loadLocalStorage();
    if (lsData && lsData.tokenUserId) return lsData.tokenUserId;
    return null;
}

export function loadNotificationToken(): string | null {
    const lsData = loadLocalStorage();
    if (lsData && lsData.tokenFCM) return lsData.tokenFCM;
    return null;
}

export function saveNotificationPreferences(notificationPreference: NotificationPermission) {
    let dataLocal: CollabMessagesLS | undefined = loadLocalStorage();
    if (!dataLocal) dataLocal = { notificationPreference }
    else dataLocal.notificationPreference = notificationPreference;
    saveLocalStorage(dataLocal);
}

export function loadNotificationPreferences(): NotificationPermission | null {
    const lsData = loadLocalStorage();
    if (lsData && lsData.notificationPreference) return lsData.notificationPreference;
    return null;
}

export function saveNotificationPreferencesAudio(enable: boolean) {
    let dataLocal: CollabMessagesLS | undefined = loadLocalStorage();
    if (!dataLocal) dataLocal = { notificationAudio: enable }
    else dataLocal.notificationAudio = enable;
    saveLocalStorage(dataLocal);
}

export function loadNotificationPreferencesAudio(): boolean {
    const lsData = loadLocalStorage();
    if (lsData && typeof lsData.notificationAudio === 'boolean') return lsData.notificationAudio;
    return true;
}

export function saveLastAlertTime(time: number) {
    let dataLocal: CollabMessagesLS | undefined = loadLocalStorage();
    if (!dataLocal) dataLocal = { lastNotificationAlertTime: time }
    else dataLocal.lastNotificationAlertTime = time;
    saveLocalStorage(dataLocal);
}

export function loadLastAlertTime(): number | undefined {
    const lsData = loadLocalStorage();
    if (lsData && lsData.lastNotificationAlertTime) return lsData.lastNotificationAlertTime;
    return undefined;
}

export function saveLastTab(lastTab: string) {
    let dataLocal: CollabMessagesLS | undefined = loadLocalStorage();
    if (!dataLocal) dataLocal = { lastTab }
    else dataLocal.lastTab = lastTab;
    saveLocalStorage(dataLocal);
}

export function loadLastTab(): string {
    const lsData = loadLocalStorage();
    if (lsData && lsData.lastTab) return lsData.lastTab;
    return 'CRM';
}

type MessagesTab = 'CRM' | 'CONNECT' | 'MOMENTS' | 'APPS' | 'SETTINGS';

export function toMessagesTab(value: string | undefined): MessagesTab {
    if (value === 'CRM' || value === 'CONNECT' || value === 'MOMENTS' || value === 'APPS' || value === 'SETTINGS') return value;
    return 'CRM';
}

export function normalizeIncomingTab(value: string | undefined): MessagesTab | 'Loading' | 'Add' {
    if (value === 'Loading' || value === 'Add') return value;
    return toMessagesTab(value);
}

export function saveUserId(userId: string) {
    let dataLocal: CollabMessagesLS | undefined = loadLocalStorage();
    if (!dataLocal) dataLocal = { userId };
    else dataLocal.userId = userId;
    saveLocalStorage(dataLocal);
}

export function getUserId(): string | null {
    const savedOld = localStorage.getItem('collabMessages_userId');
    if (savedOld) {
        saveUserId(savedOld);
        localStorage.removeItem('collabMessages_userId');
    }
    const lsData = loadLocalStorage();
    if (lsData && lsData.userId) return lsData.userId;
    return null;
}

let ensureUserIdInFlight: Promise<string> | undefined;

async function defaultFetchUserId(): Promise<string> {
    if (!environment.config?.getApiUrl) {
        throw new Error('collab_messages_environment_not_ready');
    }
    const result = await msgGetUserUpdate({
        userId: '',
        name: environment.config.getDefaultUserName?.() ?? '',
    });
    if (!result.success) {
        throw new Error(result.error ?? '');
    }
    const userId = result.response?.user?.userId;
    if (!userId) {
        throw new Error(result.error ?? 'Failed to fetch user');
    }
    return userId;
}

/**
 * The cm refused the saved user (the person of the token is another one, e.g. the database of the cm started empty): what the browser keeps for the
 * old user is dropped (saved id, push endpoint, the local chat database, unread rooms included: they were the old user's) and the id of the
 * person of the token is fetched and saved. Registered below as the handler of `post`; an error is logged by `post` and the original error goes up.
 */
export async function replaceStaleIdentity(clearLocalData: () => Promise<void> = clearAllLocalData): Promise<string> {
    await dropLocalUserState(clearLocalData);
    const id = await defaultFetchUserId();
    saveUserId(id);
    return id;
}

/** Drops what the browser keeps for a user who is gone: saved id, push endpoint and its user, and the local chat database (unread rooms included). */
export async function dropLocalUserState(clearLocalData: () => Promise<void> = clearAllLocalData): Promise<void> {
    const dataLocal = loadLocalStorage();
    if (dataLocal) {
        delete dataLocal.userId;
        delete dataLocal.tokenFCM;
        delete dataLocal.tokenUserId;
        saveLocalStorage(dataLocal);
    }
    await clearLocalData();
}

/**
 * The chat loaded and the cm answered with a user: that is the user from now on. No saved id: it is saved. The same: nothing changes. Another one:
 * the local state belongs to somebody else, so it is dropped (a warning says so) before the new id is saved. A failure while emptying the local
 * database is logged and the new id is saved anyway: the chat has to open.
 */
export async function adoptUserId(newId: string, clearLocalData: () => Promise<void> = clearAllLocalData): Promise<void> {
    const saved = getUserId();
    if (!saved) {
        saveUserId(newId);
        return;
    }
    if (saved === newId) return;
    console.warn(`The cm answered with user ${newId}, not the saved ${saved}: dropping the local chat state of the saved one.`);
    try {
        await dropLocalUserState(clearLocalData);
    } catch (error: unknown) {
        console.error('Could not empty the local chat database for the previous user.', error);
    }
    saveUserId(newId);
}

setIdentityRefusedHandler(() => replaceStaleIdentity());

/**
 * The cm answered "Thread not found" for a room the browser still holds: it is a copy of a room that no longer exists (e.g. the database of the cm
 * started empty). Its messages and the room leave the local database, with a warning. There is no event that takes a room off the list without
 * moving it to the deleted ones, so the list loses it on the next load; the room is not read again from the server meanwhile.
 */
export async function dropGoneThread(
    threadId: string,
    drop: { deleteMessages: (id: string) => Promise<void>; deleteRoom: (id: string) => Promise<void> } = {
        deleteMessages: deleteAllMessagesFromThread,
        deleteRoom: deleteThread,
    }
): Promise<void> {
    console.warn(`The cm does not know the room ${threadId}: removing it and its messages from the local copy.`);
    await drop.deleteMessages(threadId);
    await drop.deleteRoom(threadId);
}

setThreadNotFoundHandler((threadId) => dropGoneThread(threadId));

export function ensureUserId(fetchUser: () => Promise<string> = defaultFetchUserId): Promise<string> {
    const saved = getUserId();
    if (saved) return Promise.resolve(saved);
    if (!ensureUserIdInFlight) {
        ensureUserIdInFlight = (async () => {
            try {
                const id = await fetchUser();
                saveUserId(id);
                ensureUserIdInFlight = undefined;
                return id;
            } catch (err: unknown) {
                ensureUserIdInFlight = undefined;
                const cause = err instanceof Error ? err.message : String(err);
                throw new Error('collab_messages_user_unavailable: ' + cause);
            }
        })();
    }
    return ensureUserIdInFlight;
}

export function loadChatPreferences(): IChatPreferences {
    const savedOld = localStorage.getItem(LS_KEY_OLD);
    if (savedOld) {
        try {
            const data = JSON.parse(savedOld);
            saveChatPreferences(data);
            localStorage.removeItem(LS_KEY_OLD);
        } catch (e) {
            localStorage.removeItem(LS_KEY_OLD);
            console.warn('Invalid preferences in localStorage');
        }
    }

    const lsData = loadLocalStorage();
    if (lsData && lsData.chatPreferences) return lsData.chatPreferences;
    return loadDefaultPreferences();
}

export function saveChatPreferences(chatPreferences: IChatPreferences) {
    let dataLocal: CollabMessagesLS | undefined = loadLocalStorage();
    if (!dataLocal) {
        dataLocal = { chatPreferences }
    } else {
        dataLocal.chatPreferences = chatPreferences;
    }
    saveLocalStorage(dataLocal);
}

export async function loadOpenClawIntegrations(): Promise<msg.IOpenClawIntegration[]> {
    return environment.getIntegrationsOpenClaw()
}

export async function saveOpenClawIntegrations(integrations: msg.IOpenClawIntegration[]) {
    return environment.setIntegrationsOpenClaw(integrations)
}

function saveLocalStorage(data: CollabMessagesLS) {
    try {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(data));
    } catch (e) {
        console.error('Erro ao salvar no localStorage:', e);
    }
}

function loadLocalStorage() {

    let dataLocal: CollabMessagesLS | undefined;
    try {
        const stored = localStorage.getItem(LOCAL_STORAGE_KEY);
        if (stored) dataLocal = JSON.parse(stored);
        return dataLocal;
    } catch (e) {
        console.error('Erro ao carregar do localStorage:', e);
    }
}

function loadDefaultPreferences(): IChatPreferences {
    return {
        language: document.documentElement?.lang?.split('-')?.shift() || 'en',
        translationMode: 'icon',
        threadMaintenance: ''
    }
}

function extractAgentName(str: string) {
    const match = str.match(/^@@([a-zA-Z][a-zA-Z0-9]*)/);
    if (!match) return undefined;
    const name = match[1];
    if (name.toLowerCase().startsWith('agent')) {
        return name;
    }
    return 'agent' + name[0].toUpperCase() + name.slice(1);
}

export async function checkThreadAlreadyExist(threadName: string) {
    const userId = getUserId();
    if (!userId) throw new Error('No find user id');


}

export async function getDmThreadByUsers(userId1: string, userId2: string): Promise<msg.ThreadPerformanceCache | undefined> {

    const allThreads = await listThreads();

    return allThreads.find(thread => {
        if (!thread.name.startsWith('@')) return false;
        if (thread.users.length !== 2) return false;

        const userIds = thread.users.map(u => u.userId);
        return userIds.includes(userId1) && userIds.includes(userId2);
    });
}

export async function createThread(
    threadName: string,
    languages: string[],
    visibility: msg.ThreadVisibility,
    avatar_url: string = ''
): Promise<msg.ThreadPerformanceCache | undefined> {

    const userId = getUserId();
    if (!userId) throw new Error('No find user id');

    try {
        const result = await msgAddThread({
            name: threadName,
            group: 'CONNECT',
            languages,
            userId,
            visibility,
            status: 'active',
            avatar_url
        });

        if (!result.success || !result.response?.thread) {
            throw new Error(result.error || 'Failed to create thread');
        }

        const thread = result.response.thread;

        const thr = await addThread(thread);
        notifyThreadCreate(thr);

        return thread;

    } catch (err: any) {
        console.error(err);
        throw new Error(err.message);
    }
}


export async function createThreadDM(
    threadName: string,
    dmUser: string,
    group: msg.ThreadGroup
) {
    const userId = getUserId();
    if (!userId) throw new Error('User not found');

    const alreadyExistThread = await getDmThreadByUsers(userId, dmUser);
    if (alreadyExistThread) {
        throw new Error('A direct message thread with this user already exists.');
    }

    try {
        // 1. Create thread
        const threadResult = await msgAddThread({
            name: threadName,
            group,
            languages: [],
            userId,
            visibility: 'private',
            status: 'active',
            avatar_url: ''
        });

        if (!threadResult.success || !threadResult.response?.thread) {
            throw new Error(threadResult.error || 'Failed to create thread');
        }

        const thread = threadResult.response.thread;

        const thr = await addThread(thread);
        notifyThreadCreate(thr);

        // 2. Add participant
        const participantResult = await msgAddParticipantToThread({
            auth: 'admin',
            userIdOrName: dmUser,
            threadId: thr.threadId,
            userId
        });

        if (participantResult.success && participantResult.response?.thread) {
            await updateThread(thread.threadId, participantResult.response.thread);
            notifyThreadChange(participantResult.response.thread);
            return participantResult.response.thread;
        }

        // fallback
        return thread;

    } catch (err: any) {
        console.error(err);
        throw new Error(err.message || 'Failed to create DM thread');
    }
}

/** DM humana idempotente. Só grava cache depois do ok; falha não persiste nada. */
export async function ensureHumanDmThread(
    userId: string,
    recipientUserId: string,
    group: HumanDmGroup
): Promise<msg.ThreadPerformanceCache> {
    const result = await msgEnsureHumanDm({ userId, recipientUserId, group });
    if (!result.ok) {
        throw new Error(result.message);
    }

    const thr = await addThread(result.thread as msg.Thread);
    notifyThreadCreate(thr);
    return thr;
}

export function formatTimestamp(timestamp: string) {
    if (!timestamp || timestamp.length < 14) {
        return;
    }
    const year = timestamp.slice(0, 4);
    const month = timestamp.slice(4, 6);
    const day = timestamp.slice(6, 8);
    const hour = timestamp.slice(8, 10);
    const minute = timestamp.slice(10, 12);
    const second = timestamp.slice(12, 14);
    const utcDate = new Date(Date.UTC(
        parseInt(year),
        parseInt(month) - 1,
        parseInt(day),
        parseInt(hour),
        parseInt(minute),
        parseInt(second)
    ));

    const localYear = utcDate.getFullYear();
    const localMonth = (utcDate.getMonth() + 1).toString().padStart(2, '0');
    const localDay = utcDate.getDate().toString().padStart(2, '0');
    const localHour = utcDate.getHours().toString().padStart(2, '0');
    const localMinute = utcDate.getMinutes().toString().padStart(2, '0');
    const localSecond = utcDate.getSeconds().toString().padStart(2, '0');

    const date = `${localYear}-${localMonth}-${localDay}`;
    const time = `${localHour}:${localMinute}:${localSecond}`;
    const timeShort = `${localHour}:${localMinute}`;

    const dateFull = `${date} ${time}`;
    return { dateFull, date, time, timeShort };
}

export function getDateFormated(dt: string): string {

    let lastUpdated: string;

    const dateToday = new Date();
    const dtLastWrite = new Date(dt);
    const _MS_PER_DAY = 1000 * 60 * 60 * 24;

    // a and b are javascript Date objects
    function dateDiffInDays(a: Date, b: Date) {
        // Discard the time and time-zone information.
        const utc1 = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
        const utc2 = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
        return Math.floor((utc2 - utc1) / _MS_PER_DAY);
    }

    const diffDays = dateDiffInDays(dtLastWrite, dateToday);
    const moreThanTwoDays = diffDays > 1;

    if (diffDays === 0) {

        lastUpdated = i18n.updatedToday;

    } else if (diffDays < 30) {

        lastUpdated = `${i18n.updated} ${diffDays} ${moreThanTwoDays ? i18n.days : i18n.day} ${i18n.ago}`;

    } else {

        const lastWriteYear = dtLastWrite.getFullYear();
        const lastWriteMounth = dtLastWrite.getMonth();
        const lastWriteDay = dtLastWrite.getDate();
        const mounthFilter: any = {
            0: i18n.jan,
            1: i18n.feb,
            2: i18n.mar,
            3: i18n.apr,
            4: i18n.may,
            5: i18n.june,
            6: i18n.july,
            7: i18n.aug,
            8: i18n.sept,
            9: i18n.oct,
            10: i18n.nov,
            11: i18n.dec,
        };

        lastUpdated = `${i18n.updated} ${i18n.on} ${lastWriteYear}, ${lastWriteDay} ${mounthFilter[lastWriteMounth]} `;

    }

    return lastUpdated;

}

export const getTemporaryContext = (threadId: string, userId: string, prompt: string): msg.ExecutionContext => {
    // create temporary context

    const now = new Date();
    const formattedDate = now.getUTCFullYear().toString()
        + String(now.getUTCMonth() + 1).padStart(2, '0')
        + String(now.getUTCDate()).padStart(2, '0')
        + String(now.getUTCHours()).padStart(2, '0')
        + String(now.getUTCMinutes()).padStart(2, '0')
        + String(now.getUTCSeconds()).padStart(2, '0')
        + "." + Math.floor(1000 + Math.random() * 9000);

    const context: msg.ExecutionContext = {
        task: undefined,
        message: {
            threadId: threadId,
            orderAt: "",
            createAt: formattedDate,
            senderId: userId,
            content: prompt.trim(),
        },
        isTest: false
    };
    return context;
};

export async function findAgentInIntegrationsByUserId(collabUserId: string) {
    try {
        const integrations = await loadOpenClawIntegrations();

        for (const integration of integrations) {
            const agent = integration.agents?.find(
                a => a.collabUserId === collabUserId
            );

            if (agent) {
                return {
                    name: agent.name,
                    agentId: agent.id,
                    connectorId: integration.connectorId
                };
            }
        }

        return null; 

    } catch (err) {
        console.error('Error on search user in integrations:', err);
        return null;
    }
}

export function generateUUIDv7(): string {
    const timestamp = Date.now();
    const timestampHex = timestamp.toString(16).padStart(12, '0');
    const randomBytes = new Uint8Array(10);
    crypto.getRandomValues(randomBytes);
    randomBytes[0] = (randomBytes[0] & 0x0f) | 0x70;
    randomBytes[2] = (randomBytes[2] & 0x3f) | 0x80;
    const randomHex = Array.from(randomBytes).map(b => b.toString(16).padStart(2, '0')).join('');
    return `${timestampHex.slice(0, 8)}-${timestampHex.slice(8, 12)}-${randomHex.slice(0, 4)}-${randomHex.slice(4, 8)}-${randomHex.slice(8, 20)}`;
}

export function generateAgentAvatar(name: string): string {
    const colors = ['#FF6B6B', '#4ECDC4', '#45B7D1', '#96CEB4', '#FFEAA7', '#DDA0DD', '#98D8C8', '#F7DC6F', '#BB8FCE', '#85C1E9'];
    const colorIndex = name.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0) % colors.length;
    const bgColor = colors[colorIndex];
    const initials = name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
    return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="${bgColor}"/><text x="40" y="40" font-family="Arial" font-size="28" fill="white" text-anchor="middle" dy=".35em">${initials}</text></svg>`)}`;
}

function isCrossOriginIconSrc(src: string): boolean {
    if (!src || src.startsWith('data:') || src.startsWith('/')) return false;
    try {
        const origin = typeof location !== 'undefined' ? location.origin : '';
        if (!origin) return false;
        return new URL(src, origin).origin !== origin;
    } catch {
        return false;
    }
}

function traceBadge(event: string, fields?: Record<string, unknown>): void {
    try {
        const enabled = (typeof window !== 'undefined' && (window as { isTraceNotification?: boolean }).isTraceNotification)
            || (typeof localStorage !== 'undefined' && localStorage.getItem('collabTraceNotification') === 'true');
        if (!enabled) return;
        console.info(`[NOTIFICATION] ${event}`, fields ?? '');
    } catch {
        // private mode / missing storage
    }
}

export async function changeFavIcon(notification: boolean) {
    try {
        const link: HTMLLinkElement | null = document.querySelector("[rel~='icon']");
        if (!link) {
            traceBadge('badge.skipped', { reason: 'no-icon-link' });
            return;
        }

        if (!notification) {
            link.href = link.dataset.original || link.href;
            return;
        }

        if (!link.dataset.original) {
            link.dataset.original = link.href;
        }

        const img = new Image();
        const src = link.dataset.original;
        if (isCrossOriginIconSrc(src)) img.crossOrigin = 'anonymous';

        await new Promise<void>((resolve, reject) => {
            img.onload = () => resolve();
            img.onerror = () => reject(new Error('favicon-load-failed'));
            img.src = src;
        });

        const size = 64;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.drawImage(img, 0, 0, size, size);
        const radius = size * 0.2;

        ctx.beginPath();
        ctx.arc(size - radius, radius, radius, 0, Math.PI * 2);
        ctx.fillStyle = '#FF0000';
        ctx.fill();

        ctx.lineWidth = 2;
        ctx.strokeStyle = '#FFF';
        ctx.stroke();

        try {
            link.href = canvas.toDataURL('image/png');
        } catch (err) {
            const name = err instanceof Error ? err.name : undefined;
            traceBadge('badge.blocked', { reason: 'canvas-tainted', name });
        }
    } catch (err) {
        const name = err instanceof Error ? err.name : undefined;
        traceBadge('badge.blocked', { name });
    }
}


export type TranslateMode = "none" | "icon" | "text" | "iconText" | "trace"

export interface IChatPreferences {
    translationMode: TranslateMode
    language: string,
    threadMaintenance: string
}

export interface CollabMessagesLS {
    lastTab?: string,
    chatPreferences?: IChatPreferences,
    userId?: string,
    tokenFCM?: string,
    /** The user the endpoint in `tokenFCM` was registered for. */
    tokenUserId?: string,
    deviceId?: string,
    notificationPreference?: NotificationPermission
    notificationAudio?: boolean,
    lastNotificationAlertTime?: number

}

export interface IMessage extends msg.MessagePerformanceCache {
    context?: msg.ExecutionContext,
    lastChanged?: number,
    isSame?: boolean,
    isLoading?: boolean,
    isFailed?: boolean,
    isFailedError?: string,
}

export interface IThreadInfo {
    thread: msg.ThreadPerformanceCache,
    threadsPending?: string[],
    users: msg.User[],
    hasMore?: boolean | undefined,
    messages?: msg.Message[] | undefined
}
