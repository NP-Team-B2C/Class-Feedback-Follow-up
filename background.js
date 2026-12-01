// Service worker: each person's run schedule, catch-up after missed runs, and the run itself.
import { DEFAULT_SLOTS } from './lib/config.js';
import { sheetsApi, gmail, currentAccount } from './lib/google.js';
import { createSites } from './lib/sites.js';
import { SheetStore } from './lib/sheet.js';
import { runOnce } from './lib/run.js';
import { lastSlot, nextSlot, slotsOf } from './lib/schedule.js';

const TICK_MINUTES = 15;
const LOCK_MAX_MS = 45 * 60 * 1000;

async function settings() {
    const s = await chrome.storage.local.get(['sheetId', 'autoRun', 'personal', 'lastScheduledSlot']);
    return { autoRun: s.autoRun !== false, ...s, slots: slotsOf(s.personal) };
}

async function setProgress(text) {
    await chrome.storage.session.set({ progress: text });
}

/** Run once. trigger: 'schedule' | 'manual'. Returns the summary. */
async function doRun(trigger) {
    const { running } = await chrome.storage.session.get('running');
    if (running && Date.now() - running < LOCK_MAX_MS) return { error: 'A run is already in progress.' };
    await chrome.storage.session.set({ running: Date.now(), progress: 'Starting' });
    chrome.action.setBadgeText({ text: '…' });

    let summary;
    const sites = createSites();
    try {
        const s = await settings();
        const me = await currentAccount();
        if (!me) throw new Error('Connect Google in the extension first (Setup).');
        if (!s.sheetId) throw new Error('Set the team sheet in the extension first (Setup).');
        summary = await runOnce({
            store: new SheetStore(sheetsApi, s.sheetId, me.email),
            metabase: sites.metabase,
            uplevel: sites.uplevel,
            gmail,
            me,
            personal: s.personal || {},
            onProgress: setProgress,
        });
    } catch (e) {
        summary = { at: new Date().toISOString(), error: String((e && e.message) || e), drafted: [], skipped: [], failed: [], problems: [], pendingDecisions: { added: 0, forMe: 0, waiting: 0 }, unplacedAdded: [], unplacedLow: [], noSender: [] };
    } finally {
        await sites.close();
        await chrome.storage.session.remove(['running', 'progress']);
    }
    summary.trigger = trigger;
    const { runs = [] } = await chrome.storage.local.get('runs');
    await chrome.storage.local.set({ lastRun: summary, runs: [summary, ...runs].slice(0, 15) });
    await updateBadge(summary);
    if (trigger === 'schedule' || summary.error) notify(summary);
    return summary;
}

async function updateBadge(summary) {
    if (summary.error) {
        chrome.action.setBadgeBackgroundColor({ color: '#b42318' });
        chrome.action.setBadgeText({ text: '!' });
    } else if (summary.pendingDecisions && summary.pendingDecisions.forMe) {
        chrome.action.setBadgeBackgroundColor({ color: '#b54708' });
        chrome.action.setBadgeText({ text: String(summary.pendingDecisions.forMe) });
    } else {
        chrome.action.setBadgeText({ text: '' });
    }
}

function notify(summary) {
    let message;
    if (summary.error) {
        message = summary.error;
    } else {
        const parts = [summary.mode === 'send' ? `${summary.drafted.length} email(s) sent from your Gmail` : `${summary.drafted.length} draft(s) created in your Gmail`];
        if (summary.failed.length) parts.push(`${summary.failed.length} failed`);
        if (summary.pendingDecisions.forMe) parts.push(`${summary.pendingDecisions.forMe} class(es) need you to pick a tab`);
        message = `${parts.join(', ')}.`;
    }
    chrome.notifications.create(`run-${Date.now()}`, {
        type: 'basic',
        iconUrl: 'icons/icon128.png',
        title: summary.error ? 'Class Feedback Follow-up: run stopped' : 'Class Feedback Follow-up',
        message,
        priority: summary.error ? 2 : 0,
    });
}

/** Run if a scheduled time has passed since the last scheduled run. */
async function maybeRunScheduled() {
    const s = await settings();
    const me = await currentAccount();
    if (!s.autoRun || !s.sheetId || !me) return;
    const slot = lastSlot(Date.now(), s.slots);
    if (s.lastScheduledSlot && s.lastScheduledSlot >= slot) return;
    await chrome.storage.local.set({ lastScheduledSlot: slot });
    await doRun('schedule');
}

async function ensureAlarm() {
    const a = await chrome.alarms.get('tick');
    if (!a) chrome.alarms.create('tick', { delayInMinutes: 1, periodInMinutes: TICK_MINUTES });
}

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
    if (reason === 'install') {
        // Start counting from now: don't run straight away for a slot that passed before install
        await chrome.storage.local.set({ lastScheduledSlot: lastSlot(Date.now(), DEFAULT_SLOTS), autoRun: true });
        chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html#setup') });
    }
    await ensureAlarm();
});

chrome.runtime.onStartup.addListener(async () => {
    await ensureAlarm();
    await maybeRunScheduled();
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
    if (alarm.name === 'tick') await maybeRunScheduled();
});

chrome.notifications.onClicked.addListener(() => {
    chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html#run') });
});

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    (async () => {
        if (msg.type === 'run') {
            const { running } = await chrome.storage.session.get('running');
            if (running && Date.now() - running < LOCK_MAX_MS) return { started: false, error: 'A run is already in progress.' };
            doRun('manual'); // not awaited: the pages follow progress through storage
            return { started: true };
        }
        if (msg.type === 'status') {
            const [{ running, progress }, local] = await Promise.all([
                chrome.storage.session.get(['running', 'progress']),
                chrome.storage.local.get(['lastRun', 'sheetId', 'autoRun', 'google', 'personal']),
            ]);
            return {
                running: !!running, progress: progress || '',
                lastRun: local.lastRun || null, sheetId: local.sheetId || '', autoRun: local.autoRun !== false,
                google: local.google || null, nextRun: nextSlot(Date.now(), slotsOf(local.personal)),
                mode: local.personal && local.personal.mode === 'send' ? 'send' : 'draft',
            };
        }
        if (msg.type === 'badge') {
            const { lastRun } = await chrome.storage.local.get('lastRun');
            if (lastRun) await updateBadge(lastRun);
            return { ok: true };
        }
        return { error: `unknown message ${msg.type}` };
    })().then(reply, (e) => reply({ error: String((e && e.message) || e) }));
    return true;
});
