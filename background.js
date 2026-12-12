// Service worker: each person's run schedule, catch-up after missed runs, and the run itself.
import { DEFAULT_SLOTS, TEAM_SHEET_ID, UPDATE_CHECK_MINUTES } from './lib/config.js';
import { sheetsApi, gmail, currentAccount, hasGmailRead } from './lib/google.js';
import { followUps } from './lib/followups.js';
import { createSites } from './lib/sites.js';
import { SheetStore } from './lib/sheet.js';
import { runOnce, checkRange } from './lib/run.js';
import { lastSlot, nextSlot, slotsOf } from './lib/schedule.js';
import { latestVersion, compareVersions } from './lib/updater.js';

/** This copy's version; the team sheet's min_version and GitHub's latest are compared with it */
const VERSION = chrome.runtime.getManifest().version;

const TICK_MINUTES = 15;
const LOCK_MAX_MS = 45 * 60 * 1000;

async function settings() {
    const s = await chrome.storage.local.get(['autoRun', 'personal', 'lastScheduledSlot']);
    return { autoRun: s.autoRun !== false, ...s, sheetId: TEAM_SHEET_ID, slots: slotsOf(s.personal) };
}

async function setProgress(text) {
    await chrome.storage.session.set({ progress: text });
}

/**
 * Run once. trigger: 'schedule' | 'manual'. range: the dates a person chose for a manual run
 * ({days} or {from, to}); without it, the team's lookback. Returns the summary.
 */
// Claimed before anything is awaited, so two quick Run now clicks (or a click during a scheduled
// start) can't both start; the storage lock below covers the service worker restarting.
let claimed = false;
async function exclusive(fn) {
    if (claimed) return { error: 'A run is already in progress.' };
    claimed = true;
    try { return await fn(); } finally { claimed = false; }
}

const doRun = (trigger, range = null) => exclusive(() => runNow(trigger, range));

async function runNow(trigger, range = null) {
    const { running } = await chrome.storage.session.get('running');
    if (running && Date.now() - running < LOCK_MAX_MS) return { error: 'A run is already in progress.' };
    await chrome.storage.session.set({ running: Date.now(), progress: 'Starting', stopRequested: false });
    chrome.action.setBadgeText({ text: '…' });

    let summary;
    const sites = createSites();
    try {
        const s = await settings();
        const me = await currentAccount();
        if (!me) throw new Error('Connect Google in the extension first (Setup).');
        summary = await runOnce({
            store: new SheetStore(sheetsApi, s.sheetId, me.email),
            metabase: sites.metabase,
            uplevel: sites.uplevel,
            gmail,
            me,
            personal: s.personal || {},
            range,
            canReadGmail: await hasGmailRead(),
            version: VERSION,
            onProgress: async (text) => {
                // Once Stop is clicked the page keeps saying so until the run has wound down
                const { stopRequested } = await chrome.storage.session.get('stopRequested');
                if (!stopRequested) await setProgress(text);
            },
            shouldStop: async () => !!(await chrome.storage.session.get('stopRequested')).stopRequested,
        });
    } catch (e) {
        summary = { at: new Date().toISOString(), error: String((e && e.message) || e), drafted: [], skipped: [], failed: [], problems: [], pendingDecisions: { added: 0, forMe: 0, waiting: 0 }, unplacedAdded: [], unplacedLow: [], noSender: [] };
    } finally {
        await sites.close();
        await chrome.storage.session.remove(['running', 'progress', 'stopRequested']);
    }
    summary.trigger = trigger;
    const { runs = [] } = await chrome.storage.local.get('runs');
    await chrome.storage.local.set({ lastRun: summary, runs: [summary, ...runs].slice(0, 15) });
    await updateBadge(summary);
    if ((trigger === 'schedule' && !summary.stopped) || summary.error) notify(summary);
    return summary;
}

/** The Follow-ups page: every learner this person emailed recently, and where each one stands. */
async function followUpList() {
    const me = await currentAccount();
    if (!me) throw new Error('Connect Google in the extension first (Setup).');
    if (!(await hasGmailRead())) return { needsPermission: true, list: [] };
    const s = await settings();
    const sites = createSites();
    try {
        return await followUps({
            store: new SheetStore(sheetsApi, s.sheetId, me.email), gmail, uplevel: sites.uplevel, me, personal: s.personal || {}, allTopics: true,
        });
    } finally {
        await sites.close();
    }
}

/** Follow up now with the learners ticked on the Follow-ups page (by hand: no waiting for the days). */
const followUpNow = (keys) => exclusive(() => followUpNowLocked(keys));

async function followUpNowLocked(keys) {
    const { running } = await chrome.storage.session.get('running');
    if (running && Date.now() - running < LOCK_MAX_MS) return { error: 'A run is already in progress. Try again when it finishes.' };
    const me = await currentAccount();
    if (!me) return { error: 'Connect Google in the extension first (Setup).' };
    if (!(await hasGmailRead())) return { needsPermission: true, list: [], created: [], failed: [] };
    await chrome.storage.session.set({ running: Date.now(), progress: 'Starting follow-ups', stopRequested: false });
    chrome.action.setBadgeText({ text: '…' });
    const s = await settings();
    const sites = createSites();
    let out;
    try {
        out = await followUps({
            store: new SheetStore(sheetsApi, s.sheetId, me.email), gmail, uplevel: sites.uplevel, me, personal: s.personal || {},
            keys, force: true, create: true, allTopics: true, version: VERSION,
            onProgress: setProgress,
            shouldStop: async () => !!(await chrome.storage.session.get('stopRequested')).stopRequested,
        });
    } catch (e) {
        out = { error: String((e && e.message) || e), list: [], created: [], failed: [], problems: [] };
    } finally {
        await sites.close();
        await chrome.storage.session.remove(['running', 'progress', 'stopRequested']);
    }
    // Shown in Activity with the runs
    const entry = {
        at: new Date().toISOString(), trigger: 'followup', mode: s.personal && s.personal.mode === 'send' ? 'send' : 'draft',
        drafted: [], skipped: [], failed: [], problems: out.problems || [], error: out.error || null, stopped: !!out.stopped,
        pendingDecisions: { added: 0, forMe: 0, waiting: 0 }, unplacedAdded: [], unplacedLow: [], noSender: [],
        followUps: { created: out.created || [], failed: out.failed || [], checked: (out.list || []).length, error: out.error || null, needsPermission: !!out.needsPermission },
    };
    const { runs = [], lastRun } = await chrome.storage.local.get(['runs', 'lastRun']);
    await chrome.storage.local.set({ runs: [entry, ...runs].slice(0, 15) });
    await updateBadge(lastRun || entry);
    return out;
}

/** Is a newer version on GitHub (as of the last check)? */
const newer = (update) => !!(update && update.latest && compareVersions(update.latest, VERSION) > 0);

/** Look on GitHub for a newer version (every few hours, and when a page asks). Remembered in storage. */
async function checkForUpdate() {
    const { update } = await chrome.storage.local.get('update');
    try {
        const latest = await latestVersion((url, init) => fetch(url, init));
        await chrome.storage.local.set({ update: { latest, checkedAt: Date.now(), checkedFor: VERSION, error: '' } });
    } catch (e) {
        await chrome.storage.local.set({ update: { ...(update || {}), checkedAt: Date.now(), checkedFor: VERSION, error: String((e && e.message) || e) } });
    }
    const { lastRun } = await chrome.storage.local.get('lastRun');
    await updateBadge(lastRun || {});
}

async function updateBadge(summary) {
    const { update } = await chrome.storage.local.get('update');
    if (summary.error) {
        chrome.action.setBadgeBackgroundColor({ color: '#b42318' });
        chrome.action.setBadgeText({ text: '!' });
    } else if (summary.pendingDecisions && summary.pendingDecisions.forMe) {
        chrome.action.setBadgeBackgroundColor({ color: '#b54708' });
        chrome.action.setBadgeText({ text: String(summary.pendingDecisions.forMe) });
    } else if (newer(update)) {
        chrome.action.setBadgeBackgroundColor({ color: '#2563eb' });
        chrome.action.setBadgeText({ text: '↑' });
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
        const f = summary.followUps;
        if (f && f.created.length) parts.push(`${f.created.length} follow-up(s) ${summary.mode === 'send' ? 'sent' : 'drafted'}`);
        if (f && f.needsPermission) parts.push('follow-ups need you to click Allow follow-ups');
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
    if (!s.autoRun || !me) return;
    const slot = lastSlot(Date.now(), s.slots);
    if (s.lastScheduledSlot && s.lastScheduledSlot >= slot) return;
    await chrome.storage.local.set({ lastScheduledSlot: slot });
    await doRun('schedule');
}

async function ensureAlarm() {
    const a = await chrome.alarms.get('tick');
    if (!a) chrome.alarms.create('tick', { delayInMinutes: 1, periodInMinutes: TICK_MINUTES });
    if (!(await chrome.alarms.get('update-check'))) chrome.alarms.create('update-check', { delayInMinutes: 2, periodInMinutes: UPDATE_CHECK_MINUTES });
}

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
    if (reason === 'install') {
        // Start counting from now: don't run straight away for a slot that passed before install
        await chrome.storage.local.set({ lastScheduledSlot: lastSlot(Date.now(), DEFAULT_SLOTS), autoRun: true });
        chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html#setup') });
    }
    // Reloaded or updated: open the dashboard again after Update → Reload, and look at GitHub afresh
    // (the last look was made by the version before, so its "newer version" may be this one)
    if (reason === 'update') {
        const { justUpdated } = await chrome.storage.local.get('justUpdated');
        if (justUpdated && Date.now() - justUpdated.at < 10 * 60 * 1000) chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html#overview') });
        await checkForUpdate();
    }
    await ensureAlarm();
});

chrome.runtime.onStartup.addListener(async () => {
    await ensureAlarm();
    await maybeRunScheduled();
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
    if (alarm.name === 'tick') await maybeRunScheduled();
    if (alarm.name === 'update-check') await checkForUpdate();
});

chrome.notifications.onClicked.addListener(() => {
    chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html#run') });
});

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    (async () => {
        if (msg.type === 'run') {
            const { running } = await chrome.storage.session.get('running');
            if (running && Date.now() - running < LOCK_MAX_MS) return { started: false, error: 'A run is already in progress.' };
            let range = null;
            if (msg.range) {
                try { range = checkRange(msg.range); } catch (e) { return { started: false, error: e.message }; }
            }
            doRun('manual', range); // not awaited: the pages follow progress through storage
            return { started: true };
        }
        if (msg.type === 'followups:list') return followUpList();
        if (msg.type === 'followups:send') return followUpNow(Array.isArray(msg.keys) ? msg.keys : []);
        if (msg.type === 'stop') {
            const { running } = await chrome.storage.session.get('running');
            if (!running) return { stopped: false, error: 'No run is going.' };
            await chrome.storage.session.set({ stopRequested: true, progress: 'Finishing the email in hand' });
            return { stopped: true };
        }
        if (msg.type === 'update:check') {
            await checkForUpdate();
            const { update } = await chrome.storage.local.get('update');
            return { version: VERSION, update: update || null, updateAvailable: newer(update) };
        }
        if (msg.type === 'status') {
            const [{ running, progress, stopRequested }, local] = await Promise.all([
                chrome.storage.session.get(['running', 'progress', 'stopRequested']),
                chrome.storage.local.get(['lastRun', 'autoRun', 'google', 'personal', 'update']),
            ]);
            return {
                running: !!running, progress: progress || '', stopping: !!(running && stopRequested),
                lastRun: local.lastRun || null, sheetId: TEAM_SHEET_ID, autoRun: local.autoRun !== false,
                google: local.google || null, nextRun: nextSlot(Date.now(), slotsOf(local.personal)),
                mode: local.personal && local.personal.mode === 'send' ? 'send' : 'draft',
                version: VERSION, update: local.update || null, updateAvailable: newer(local.update),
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
