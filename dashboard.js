// Dashboard controller: state, data loading, routing, shared actions. Pages live in ui/page-*.js.
import { TEAM_SHEET_ID, UNPLACED_STATUS } from './lib/config.js';
import { connect, disconnect, currentAccount, sheetsApi, allowGmailRead, hasGmailRead } from './lib/google.js';
import { followUpPrefs } from './lib/followups.js';
import { cleanFilter, DEFAULT_FILTER } from './lib/stats.js';
import { createSites } from './lib/sites.js';
import { SheetStore } from './lib/sheet.js';
import { normKey, istToday, addDays } from './lib/text.js';
import { currentSubject } from './lib/template.js';
import { checkRange, MAX_RUN_DAYS } from './lib/run.js';
import { myRoles, diffRoles, absorbOwnChange } from './lib/roles.js';
import { nextSlot, lastSlot, slotsOf, cleanSlots, isDefaultSlots } from './lib/schedule.js';
import { pendingUpdates, appliedAlready } from './lib/topic-sync.js';
import { seedForSheet, choiceNow, tabChoiceNow } from './lib/renames.js';
import { placesOf, entriesAt, needsNewDecision } from './lib/routing.js';
import { html, mount, icon, avatar, nameOf, toast, confirmDialog, confirmDiscard, busy, whenLong, openLayer, segmented, plural, GUIDE_URL, relative } from './ui/kit.js';
import { NEW_TAB, hasLow } from './ui/page-new-topics.js';
import * as overview from './ui/page-overview.js';
import * as topics from './ui/page-topics.js';
import * as decisions from './ui/page-decisions.js';
import * as activity from './ui/page-activity.js';
import * as email from './ui/page-email.js';
import * as settings from './ui/page-settings.js';
import { startUpdate, chooseFolder, savedFolder, announceUpdate } from './ui/update.js';
import * as followups from './ui/page-followups.js';

const PAGES = { overview, topics, decisions, followups, activity, email, settings };
const NAV = [
    ['overview', 'Overview', 'home', 'hue-blue'],
    ['topics', 'Topics', 'tag', 'hue-violet'],
    ['decisions', 'Decisions', 'signpost', 'hue-orange'],
    ['followups', 'Follow-ups', 'reply', 'hue-indigo'],
    ['activity', 'Activity', 'clock', 'hue-teal'],
    ['email', 'Email', 'mail', 'hue-pink'],
    ['settings', 'Settings', 'sliders', 'hue-graphite'],
];
const $ = (id) => document.getElementById(id);
const local = (keys) => chrome.storage.local.get(keys);
const save = (obj) => chrome.storage.local.set(obj);

const state = {
    me: null, sheetId: TEAM_SHEET_ID, store: null, model: null, loadError: null, loading: false,
    personal: {}, status: {}, runs: [], snapshot: null, autoRun: true,
    seed: null, seedDismissed: '',
    sites: { metabase: null, uplevel: null, at: 0 },
    // "N follow-ups due" from the last time they were checked (kept between visits)
    followupsDue: null,
    // The Email page has changes that aren't saved: asked before leaving it
    emailDirty: false,
    route: 'overview',
    topics: { tab: '', filter: 'all', query: '' },
    newTopics: { selected: new Set() },
    activity: { open: null },
    gmailRead: false,
    updateFolderChosen: false,
    followups: { loading: false, data: null, error: null, selected: new Set(), filter: '', checkedAt: null, lastResult: null },
    emailTab: 'first',
    overviewFilter: { ...DEFAULT_FILTER },
};
let derived = null;

// ---------- Derived data ----------

function teamEmails(m, me) {
    const count = new Map();
    const add = (e) => { if (e) count.set(e, (count.get(e) || 0) + 1); };
    for (const t of m.tabs) {
        for (const d of t.defaults.values()) { add(d.sender); d.cc.forEach(add); }
        for (const e of t.entries) { add(e.ownSender); e.ownCc.forEach(add); }
    }
    m.changes.forEach((c) => add(c.who));
    m.decisions.list.forEach((d) => add(d.decidedBy.toLowerCase()));
    if (me) add(me);
    return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([e]) => e).filter((e) => /@/.test(e));
}

function derive() {
    const m = state.model;
    const me = state.me && state.me.email;
    const noUpdates = { tabs: [], added: 0, merged: 0, linked: 0, retired: 0, fresh: 0, renamed: 0, moved: 0 };
    const empty = { roles: {}, diffs: [], pending: [], pendingForMe: [], team: me ? [me] : [], senderOf: () => '', candidates: () => [], updates: noUpdates, updatesDismissed: false, unplaced: [], notEmailed: [] };
    if (!m || !me) return empty;
    // Once a topic list is applied, later edits in the sheet are the team's: only a newer list is offered
    const updates = state.seed && !appliedAlready(m.settings.topic_list_version, state.seed.version) ? pendingUpdates(seedForSheet(state.seed, m.renames, m.programTabs), m.tabs) : noUpdates;
    const updatesDismissed = !!state.seed && state.seedDismissed === `${state.sheetId}|${state.seed.version}`;
    const roles = myRoles(m.tabs, me);
    const snapOk = state.snapshot && state.snapshot.email === me && state.snapshot.sheetId === state.sheetId;
    const diffs = snapOk ? diffRoles(state.snapshot.roles, roles) : [];
    // place: a tab, or "Tab › Section" when the tab lists the topic in more than one section
    const senderOf = (place, topic) => {
        const e = entriesAt(m.index.get(normKey(topic)) || [], place)[0];
        return e ? e.sender : '';
    };
    // Where a class could go, from the sheet as it is now (falls back to what was recorded)
    const candidates = (d) => {
        const es = m.index.get(normKey(d.topic)) || [];
        const recorded = d.candidates.split(',').map((x) => x.trim()).filter(Boolean);
        if (es.length < 2) return recorded;
        // The places the run offered (narrowed to the learners' programs), while the sheet still has them
        if (recorded.length > 1 && recorded.every((p) => entriesAt(es, p).length)) return recorded;
        return placesOf(es);
    };
    const pending = m.decisions.list.filter((d) => !d.tab || needsNewDecision(d, m.index));
    const pendingForMe = pending.filter((d) => candidates(d).some((t) => senderOf(t, d.topic) === me));
    // Topics in no tab; the ones with low ratings in the last run first
    const lowLast = new Map(((state.status.lastRun && state.status.lastRun.unplacedLow) || []).map((u) => [normKey(u.topic), u.learners]));
    const unplaced = m.unplaced.list.map((u) => ({ ...u, low: lowLast.get(normKey(u.topic)) || 0 }))
        .sort((a, b) => hasLow(b) - hasLow(a));
    return { roles, diffs, pending, pendingForMe, team: teamEmails(m, me), senderOf, candidates, updates, updatesDismissed, unplaced, notEmailed: m.unplaced.noEmails };
}

// ---------- Loading ----------

const snap = (roles) => ({ email: state.me.email, sheetId: state.sheetId, roles });

async function reload() {
    if (!(state.me && state.sheetId)) { state.model = null; state.store = null; state.loadError = null; return; }
    if (!state.store || state.store.id !== state.sheetId || state.store.me !== state.me.email) {
        state.store = new SheetStore(sheetsApi, state.sheetId, state.me.email);
    }
    state.loading = true;
    try {
        state.model = await state.store.load();
        state.loadError = null;
    } catch (e) {
        state.model = null;
        state.loadError = String((e && e.message) || e);
    } finally {
        state.loading = false;
    }
    if (state.model) {
        const s = state.snapshot;
        if (!s || s.email !== state.me.email || s.sheetId !== state.sheetId) {
            state.snapshot = snap(myRoles(state.model.tabs, state.me.email));
            await save({ snapshot: state.snapshot });
        }
        await followRenames();
    }
}

/**
 * Programs and topics renamed (by anyone): this person's follow-up choices, Overview filter and open
 * program follow the new names, so nothing they picked quietly stops matching.
 */
async function followRenames() {
    const m = state.model;
    if (!m.renames || !m.renames.length) return;
    const f = state.personal.followUps;
    if (f && Array.isArray(f.topics)) {
        const topics = [...new Set(f.topics.map((c) => choiceNow(c, m.renames, m.tabs)))];
        if (topics.join('\n') !== f.topics.join('\n')) {
            state.personal = { ...state.personal, followUps: { ...f, topics } };
            await save({ personal: state.personal });
        }
    }
    const topic = tabChoiceNow(state.overviewFilter.topic, m.renames, m.programTabs);
    if (topic !== state.overviewFilter.topic) {
        state.overviewFilter = { ...state.overviewFilter, topic };
        await save({ overviewFilter: state.overviewFilter });
    }
    if (state.topics.tab && !m.programTabs.includes(state.topics.tab)) state.topics.tab = tabChoiceNow(state.topics.tab, m.renames, m.programTabs);
}

async function refreshStatus() {
    state.status = (await chrome.runtime.sendMessage({ type: 'status' }).catch(() => null)) || state.status || {};
}

// ---------- Rendering ----------

function routeFromHash() {
    const r = location.hash.slice(1).split('?')[0];
    return PAGES[r] ? r : 'overview';
}

function renderSidebar() {
    const d = derived || derive();
    mount($('nav'), NAV.map(([r, label, ic, hue]) => {
        let badge = '';
        if (r === 'decisions') {
            if (d.pendingForMe.length) badge = html`<span class="badge alert" title="Waiting for you">${d.pendingForMe.length}</span>`;
            else if (d.pending.length) badge = html`<span class="badge">${d.pending.length}</span>`;
        }
        if (r === 'topics' && d.unplaced.length) {
            const low = d.unplaced.some(hasLow);
            badge = html`<span class="badge ${low ? 'alert' : ''}" title="New topics in no program">${d.unplaced.length}</span>`;
        }
        if (r === 'activity' && d.diffs.length) badge = html`<span class="badge accent" title="Changes to your topics">${d.diffs.length}</span>`;
        if (r === 'followups') {
            const due = state.followups.data ? (state.followups.data.list || []).filter((x) => x.status === 'due').length : (state.followupsDue ? state.followupsDue.count : 0);
            if (due) badge = html`<span class="badge" title="Follow-ups due">${due}</span>`;
        }
        if (r === 'overview' && !ctx.ready() && !state.loading) badge = html`<span class="nav-dot" title="Setup not finished"></span>`;
        if (r === 'overview' && state.status && state.status.running) badge = html`<span class="nav-running" title="${state.status.progress || 'A run is going'}"></span>`;
        return html`<a href="#${r}" class="${state.route === r ? 'active' : ''}" title="${label}" aria-current="${state.route === r ? 'page' : 'false'}"><span class="nav-tile ${hue}">${icon(ic)}</span><span class="lbl">${label}</span>${badge}</a>`;
    }));
    const me = state.me;
    const send = state.personal.mode === 'send';
    mount($('sidebar-foot'), html`
        ${me ? html`<a class="pill ${send ? 'warn' : ''} mode-chip" href="#settings" title="How your emails go out">${icon(send ? 'send' : 'inbox', 'xs')}<span class="lbl">${send ? 'Sending automatically' : 'Saving drafts'}</span></a>` : ''}
        ${me
        ? html`<a class="account" href="#settings">${avatar(me.email, 32)}<div class="account-text"><div class="account-name">${me.name || nameOf(me.email)}</div><div class="account-mail">${me.email}</div></div></a>`
        : html`<a class="account" href="#overview"><span class="row-icon gray">${icon('user')}</span><div class="account-text"><div class="account-name">Not connected</div><div class="account-mail">Connect Google on Overview</div></div></a>`}
        <a class="pill help-pill" href="${GUIDE_URL}" target="_blank" rel="noopener" title="How the extension works (opens the guide)">${icon('info', 'xs')}<span class="lbl">Help and guide</span></a>`);
}

// A link can point at one part of a page (data-anchor): scroll there once the page is drawn
function jumpToAnchor() {
    const id = state.anchor;
    state.anchor = null;
    const el = id && document.getElementById(id);
    if (!el) return false;
    el.scrollIntoView({ block: 'start' });
    el.classList.remove('flash');
    void el.offsetWidth;
    el.classList.add('flash');
    return true;
}

function render() {
    derived = derive();
    state.route = routeFromHash();
    // #topics?new (from the toolbar popup) opens New topics
    if (state.route === 'topics' && location.hash.split('?')[1] === 'new') {
        state.topics.tab = NEW_TAB;
        state.topics.query = '';
        history.replaceState(null, '', `${location.pathname}${location.search}#topics`);
    }
    renderSidebar();
    const page = PAGES[state.route];
    mount($('main'), page.render(ctx));
    if (page.after) page.after(ctx);
}

// ---------- Context shared with pages ----------

const ctx = {
    state,
    get d() { return derived || derive(); },
    me: () => (state.me ? state.me.email : ''),
    ready: () => !!(state.me && state.sheetId && state.model),
    render,
    renderSidebar,
    go(route) { if (location.hash.slice(1) === route) { render(); jumpToAnchor(); } else location.hash = route; },
    ops: {},
};

ctx.ops.connect = async (btn) => {
    await busy(btn, async () => {
        state.me = await connect();
        await reload();
    }, 'Waiting for Google…');
    render();
    toast(`Connected as ${state.me.email}`);
};

ctx.ops.disconnect = async () => {
    const ok = await confirmDialog({
        title: 'Disconnect Google?',
        message: 'Runs stop until you connect again. Nothing in Gmail or the team sheet is deleted.',
        confirm: 'Disconnect', danger: true,
    });
    if (!ok) return;
    await disconnect();
    state.me = null;
    await reload();
    render();
};

ctx.ops.checkSites = async (btn) => {
    await busy(btn, async () => {
        const sites = createSites();
        try {
            state.sites.metabase = await sites.metabase.check().then(() => 'ok', () => 'no');
            state.sites.uplevel = await sites.uplevel.check().then(() => 'ok', () => 'no');
            state.sites.at = Date.now();
            await save({ sitesCheck: { ...state.sites } });
        } finally {
            await sites.close();
        }
    }, 'Checking…');
    render();
};

ctx.ops.setMode = async (mode) => {
    if (mode === (state.personal.mode === 'send' ? 'send' : 'draft')) return;
    if (mode === 'send') {
        const ok = await confirmDialog({
            title: 'Send emails automatically?',
            message: `Runs will send emails to learners straight from your Gmail, with no review step. That includes your scheduled runs.${followUpPrefs(state.personal).auto ? ' Your automatic follow-ups will be sent the same way.' : ''}\n\nYou can switch back to drafts any time.`,
            confirm: 'Turn on sending', danger: true,
        });
        if (!ok) return;
    }
    await ctx.ops.savePersonal({ mode });
    await refreshStatus();
    render();
    toast(mode === 'send' ? 'Emails will be sent automatically' : 'Emails will be saved as drafts');
};

ctx.ops.setAutoRun = async (on) => {
    state.autoRun = on;
    await save({ autoRun: on });
    await refreshStatus();
    render();
    toast(on ? 'Automatic runs are on' : 'Automatic runs are off');
};

/**
 * Save this person's run times. Times that already passed today don't trigger a catch-up run:
 * only the next one counts.
 */
ctx.ops.setSlots = async (list) => {
    const slots = cleanSlots(list);
    if (!slots.length) throw new Error('Keep at least one time. To stop automatic runs, turn them off instead.');
    await ctx.ops.savePersonal({ slots: isDefaultSlots(slots) ? null : slots });
    const { lastScheduledSlot } = await local('lastScheduledSlot');
    await save({ lastScheduledSlot: Math.max(lastScheduledSlot || 0, lastSlot(Date.now(), slots) || 0) });
    await refreshStatus();
    render();
    const next = state.status.nextRun;
    toast(next ? `Schedule saved · next run ${whenLong(next)}` : 'Schedule saved');
};

ctx.ops.savePersonal = async (changes) => {
    const { personal } = await local('personal');
    state.personal = { ...(personal || {}), ...changes };
    await save({ personal: state.personal });
};

/** Run now. range: dates chosen in the Choose dates dialog ({days} or {from, to}); confirmed: send mode already agreed there. */
let runStarting = false;
ctx.ops.run = async (el, range = null, confirmed = false) => {
    if (runStarting || (state.status && state.status.running)) return;
    if (state.personal.mode === 'send' && !confirmed) {
        const ok = await confirmDialog({
            title: 'Run and send emails now?',
            message: 'Sending is on, so learners will receive the emails straight away.',
            confirm: 'Run and send', danger: true,
        });
        if (!ok) return;
    }
    runStarting = true;
    try {
        await busy(el && el.classList ? el : null, async () => {
            const r = await chrome.runtime.sendMessage({ type: 'run', range });
            if (r && r.error) throw new Error(r.error);
            await refreshStatus();
        }, 'Starting…');
    } finally {
        runStarting = false;
    }
    render();
};

/** Run now for dates the person picks: the last N days and today, or a from–to range. */
ctx.ops.runWithDates = () => {
    const lookback = state.model ? state.model.settings.lookback_days : 7;
    const today = istToday();
    const earliest = addDays(today, -MAX_RUN_DAYS);
    const send = state.personal.mode === 'send';
    let kind = 'days';
    const { box, close } = openLayer(html`
        <h2 class="dialog-title">Run for chosen dates</h2>
        <p class="dialog-text">Pick which class dates to check. Learners already drafted or emailed are never drafted again, whatever you pick.</p>
        <div style="margin:14px 0 16px">${segmented('range-kind', [{ value: 'days', label: 'Last few days' }, { value: 'dates', label: 'From – to' }], kind)}</div>
        <div data-kind="days" class="row-flex">
            <span>The last</span>
            <input class="input" id="range-days" type="number" min="1" max="${MAX_RUN_DAYS}" value="${lookback}" style="width:84px" aria-label="Number of days">
            <span>days, and today</span>
        </div>
        <div data-kind="dates" class="row-flex" hidden>
            <label class="field" style="flex:1"><span class="label">From</span><input class="input" id="range-from" type="date" min="${earliest}" max="${today}" value="${addDays(today, -lookback)}"></label>
            <label class="field" style="flex:1;margin-top:0"><span class="label">To</span><input class="input" id="range-to" type="date" min="${earliest}" max="${today}" value="${today}"></label>
        </div>
        <div class="small" id="range-error" style="color:var(--bad);min-height:18px;margin-top:10px"></div>
        ${send ? html`<p class="small muted" style="margin:0">Sending is on, so learners receive the emails straight away.</p>` : ''}
        <div class="dialog-actions">
            <button class="btn" data-x="no">Cancel</button>
            <button class="btn ${send ? 'danger-fill' : 'primary'}" data-x="yes">${icon('play', 'sm')} ${send ? 'Run and send' : 'Run'}</button>
        </div>`);
    const $in = (id) => box.querySelector(`#${id}`);
    const go = async () => {
        const range = kind === 'days' ? { days: $in('range-days').value } : { from: $in('range-from').value, to: $in('range-to').value };
        try {
            checkRange(range);
        } catch (e) {
            $in('range-error').textContent = e.message;
            return;
        }
        close();
        await guard(() => ctx.ops.run(null, kind === 'days' ? { days: Number(range.days) } : range, true));
    };
    box.addEventListener('click', (e) => {
        const seg = e.target.closest('[data-seg]');
        if (seg) {
            kind = seg.dataset.value;
            box.querySelectorAll('[data-seg]').forEach((b) => { const on = b === seg; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
            box.querySelectorAll('[data-kind]').forEach((d) => { d.hidden = d.dataset.kind !== kind; });
            $in('range-error').textContent = '';
            return;
        }
        const b = e.target.closest('[data-x]');
        if (!b) return;
        if (b.dataset.x === 'no') close();
        else go();
    });
    box.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || !e.target.matches('input')) return;
        e.preventDefault();
        // With sending on, Enter only moves to the red button: emailing learners takes a deliberate click
        if (send) box.querySelector('[data-x="yes"]').focus(); else go();
    });
};

ctx.ops.stop = async (btn) => {
    if (btn) btn.disabled = true;
    const r = await chrome.runtime.sendMessage({ type: 'stop' });
    if (r && r.error) throw new Error(r.error);
    await refreshStatus();
    const live = $('live-run');
    if (live) mount(live, overview.runBlock(ctx));
    toast(state.personal.mode === 'send' ? 'Stopping: emails already sent stay sent; the rest are picked up by the next run' : 'Stopping: drafts already made stay; the rest are picked up by the next run');
};

/** Overview's filter (period, topics, person), remembered on this computer */
ctx.ops.setOverviewFilter = async (changes) => {
    const next = { ...state.overviewFilter, ...changes };
    // Chosen dates start as the last 7 days, to adjust from there
    if (next.period === 'dates' && !(next.from && next.to)) Object.assign(next, { from: next.from || addDays(istToday(), -6), to: next.to || istToday() });
    state.overviewFilter = cleanFilter(next);
    await save({ overviewFilter: state.overviewFilter });
    render();
};

// ---------- Follow-ups ----------

/** Google's consent window for reading Gmail. Returns true once allowed. */
ctx.ops.allowGmailRead = async (btn) => {
    await busy(btn, allowGmailRead, 'Waiting for Google…');
    state.gmailRead = true;
    state.followups.error = null;
    toast('Follow-ups can now see replies in your Gmail');
    render();
    return true;
};

/** Read every emailed learner's thread (the Follow-ups page). */
ctx.ops.loadFollowUps = async (fresh = false) => {
    const f = state.followups;
    if (f.loading) return;
    f.loading = true;
    f.error = null;
    if (fresh) f.data = null;
    render();
    try {
        const res = await chrome.runtime.sendMessage({ type: 'followups:list' });
        if (res && res.needsPermission) { state.gmailRead = false; f.data = null; }
        else if (res && res.error && !(res.list && res.list.length)) { f.error = res.error; f.data = null; }
        else {
            f.data = res;
            f.checkedAt = Date.now();
            state.followupsDue = { count: (res.list || []).filter((x) => x.status === 'due').length, at: f.checkedAt };
            await save({ followupsDue: state.followupsDue });
        }
    } catch (e) {
        f.error = String((e && e.message) || e);
    } finally {
        f.loading = false;
    }
    if (state.route === 'followups') render(); else renderSidebar();
};

/** Follow up now with the ticked learners (no waiting for the days). */
ctx.ops.followUpNow = async (keys, btn) => {
    if (!keys.length) return;
    const send = state.personal.mode === 'send';
    if (send) {
        const ok = await confirmDialog({
            title: `Send ${keys.length === 1 ? 'a follow-up' : `${keys.length} follow-ups`} now?`,
            message: 'Sending is on, so learners receive them straight away, as a reply to your earlier email.',
            confirm: 'Send now', danger: true,
        });
        if (!ok) return;
    }
    const res = await busy(btn, () => chrome.runtime.sendMessage({ type: 'followups:send', keys }), send ? 'Sending…' : 'Drafting…');
    if (res && res.needsPermission) { state.gmailRead = false; render(); return; }
    if (res && res.error && !(res.created && res.created.length)) throw new Error(res.error);
    const made = (res && res.created) || [];
    const failed = (res && res.failed) || [];
    const text = `${made.length} ${send ? 'sent' : 'drafted'}${failed.length ? `, ${failed.length} failed (${failed[0].reason})` : ''}`;
    state.followups.lastResult = { at: Date.now(), text };
    state.followups.selected.clear();
    state.runs = (await local('runs')).runs || state.runs;
    toast(made.length ? `Follow-ups ${text}${send ? '' : ': check your Gmail drafts'}` : `No follow-ups made${failed.length ? `: ${failed[0].reason}` : ''}`, made.length ? 'good' : 'bad');
    await ctx.ops.loadFollowUps(true);
};

/** Save this person's follow-up choices (auto on/off, number, days, topics). */
ctx.ops.saveFollowUpPrefs = async (changes, message) => {
    const now = followUpPrefs(state.personal);
    if (changes.auto && !now.auto && state.personal.mode === 'send') {
        const ok = await confirmDialog({
            title: 'Send follow-ups automatically?',
            message: 'Sending is on, so each run will send follow-ups to learners who haven’t replied, with no review step.',
            confirm: 'Turn on', danger: true,
        });
        if (!ok) { render(); return; }
    }
    if (changes.auto && !state.gmailRead) {
        const ok = await confirmDialog({
            title: 'Allow follow-ups to see your Gmail?',
            message: "Follow-ups go only to learners who haven't replied, so the extension needs to read the feedback threads in your Gmail. Google asks you next.",
            confirm: 'Continue to Google',
        });
        if (!ok) { render(); return; }
        try {
            await ctx.ops.allowGmailRead();
        } catch (e) {
            render(); // the switch goes back to off: nothing was saved
            throw e;
        }
    }
    await ctx.ops.savePersonal({ followUps: { ...now, ...changes } });
    render();
    if (message) toast(message);
};

ctx.ops.decide = async (className, date, tab, el = null) => {
    await busy(el, () => state.store.decide(className, date, tab), 'Saving…');
    await reload();
    render();
    toast(date ? `This session goes to ${tab}` : `Every session of this class goes to ${tab}`);
};

/** Sender/CC edits. changes: [{tab, row, section, topic, field, value}] */
ctx.ops.saveCells = async (changes, message = 'Saved', undo = null) => {
    const me = state.me.email;
    const before = myRoles(state.model.tabs, me);
    for (const c of changes) await state.store.setTopicCell(c);
    await reload();
    if (state.model) {
        state.snapshot = snap(absorbOwnChange(state.snapshot && state.snapshot.roles, before, myRoles(state.model.tabs, me)));
        await save({ snapshot: state.snapshot });
    }
    render();
    toast(message, 'good', undo ? { action: { label: 'Undo', run: () => ctx.ops.saveCells(undo, 'Undone') } } : {});
};

/**
 * New topics and topics added ahead of time (ui/page-new-topics.js). p.mode:
 *   'add'   {tab, section, sectionDefaults?, topics}  into a program's section (a new one with sectionDefaults)
 *   'new'   {program: {name, section, sender, cc, topics, cohortText}}
 *   'alias' {target: {tab, row, topic, section}}      another Uplevel name of a topic (Also matches)
 *   'none'  {reason}                                  No emails;  'undo': back to New topics
 *   'move'  {source, tab, section, sectionDefaults?, sender, cc}   a topic to another program or section
 *   'remove' {source}  out of its program, back to New topics;  'unalias' {source, name}  out of Also matches
 * p.names: the topic names; p.lowNames: those that had low ratings. `done` runs once the sheet is
 * written (the drawer closes), before the offer to draft now.
 */
ctx.ops.placeTopics = async (p, done = () => {}) => {
    const me = state.me.email;
    const store = state.store;
    const before = myRoles(state.model.tabs, me);
    const names = p.names || [];
    const n = names.length;
    // New topics among them that had low ratings nobody was emailed about (typed names included)
    const waitingLow = ctx.d.unplaced.filter((u) => hasLow(u) && names.some((x) => normKey(x) === normKey(u.topic))).map((u) => u.topic);
    let message;
    if (p.mode === 'add') {
        await store.addTopics(p.tab, p.section, p.topics, p.sectionDefaults || null);
        message = n ? `Added ${n === 1 ? `“${names[0]}”` : plural(n, 'topic')} to ${p.tab} › ${p.section}` : `Added the section ${p.section} to ${p.tab}`;
    } else if (p.mode === 'new') {
        const r = await store.createProgram(p.program);
        message = `Created the program ${p.program.name}${n ? ` with ${plural(n, 'topic')}` : ''}`;
        if (r.cohortExisting) message += `. The Cohorts tab already sends “${p.program.cohortText}” to ${r.cohortExisting}; change it there if needed`;
    } else if (p.mode === 'alias') {
        await store.addAlsoMatches(p.target, names[0]);
        message = `“${names[0]}” now goes to ${p.target.topic} (${p.target.tab})`;
    } else if (p.mode === 'none') {
        await store.setUnplacedStatus(names, UNPLACED_STATUS.noEmails, p.reason || '');
        message = `${n === 1 ? `“${names[0]}”` : plural(n, 'topic')} marked No emails`;
    } else if (p.mode === 'undo') {
        await store.setUnplacedStatus(names, '');
        message = `“${names[0]}” is back in New topics`;
    } else if (p.mode === 'move') {
        await store.moveTopic(p.source, { tab: p.tab, section: p.section, sender: p.sender, cc: p.cc, sectionDefaults: p.sectionDefaults || null });
        message = `Moved “${p.source.topic}” to ${p.tab} › ${p.section}`;
    } else if (p.mode === 'remove') {
        await store.sendBack(p.source);
        message = `“${p.source.topic}” is back in New topics`;
    } else if (p.mode === 'unalias') {
        await store.removeAlsoMatches(p.source, p.name);
        message = `“${p.name}” no longer goes to ${p.source.topic}. It's in New topics`;
    }
    if (['add', 'new', 'alias'].includes(p.mode) && n) await store.setUnplacedStatus(names, UNPLACED_STATUS.placed);
    for (const k of names) state.newTopics.selected.delete(normKey(k));
    done();
    await reload();
    if (state.model) {
        state.snapshot = snap(absorbOwnChange(state.snapshot && state.snapshot.roles, before, myRoles(state.model.tabs, me)));
        await save({ snapshot: state.snapshot });
    }
    render();
    // Low ratings waiting on a placed topic: drafted by its Sender's next run
    const low = ['add', 'new', 'alias'].includes(p.mode) ? waitingLow : [];
    const undo = p.mode === 'none' ? { action: { label: 'Undo', run: () => ctx.ops.placeTopics({ mode: 'undo', names }) } } : {};
    if (!low.length || !state.model) { toast(message, 'good', undo); return; }
    const sendersOf = (topic) => [...new Set((state.model.index.get(normKey(topic)) || []).map((e) => e.sender))];
    const mine = low.filter((t) => sendersOf(t).includes(me));
    const others = [...new Set(low.flatMap(sendersOf).filter((s) => s && s !== me))];
    if (mine.length && !state.status.running) {
        toast(message);
        const sending = state.personal.mode === 'send';
        const ok = await confirmDialog({
            title: sending ? 'Send the waiting emails now?' : 'Draft the waiting emails now?',
            message: `You're the Sender for ${mine.length === 1 ? `“${mine[0]}”, which` : `${mine.length} of these topics, which`} had low ratings nobody was emailed about. A run now covers them, for classes up to 30 days old.${sending ? ' Sending is on, so learners receive the emails straight away.' : ''}`,
            confirm: sending ? 'Run and send' : 'Run now', cancel: 'Later', danger: sending,
        });
        if (ok) await ctx.ops.run(null, null, true);
        return;
    }
    const noSender = low.filter((t) => !sendersOf(t).some(Boolean));
    if (others.length) message += `. Their waiting low ratings go to ${others.map(nameOf).join(', ')}'s Gmail on their next run`;
    else if (noSender.length) message += '. Give it a Sender so its waiting low ratings reach someone';
    toast(message);
};

/**
 * Rename a program, section or topic, for everyone. r: {kind: 'program'|'section'|'topic', tab, old, name,
 * keepOld? and source? for a topic}. Names remembered elsewhere follow on the next load (followRenames).
 */
ctx.ops.rename = async (r) => {
    const me = state.me.email;
    const before = myRoles(state.model.tabs, me);
    if (r.kind === 'program') await state.store.renameProgram(r.old, r.name);
    else if (r.kind === 'section') await state.store.renameSection(r.tab, r.old, r.name);
    else await state.store.renameTopic(r.source, r.name, r.keepOld !== false);
    if (r.kind === 'program' && state.topics.tab === r.old) state.topics.tab = r.name;
    await reload();
    if (state.model) {
        state.snapshot = snap(absorbOwnChange(state.snapshot && state.snapshot.roles, before, myRoles(state.model.tabs, me)));
        await save({ snapshot: state.snapshot });
    }
    render();
    toast(r.kind === 'program' ? `Renamed the program “${r.old}” to “${r.name}”`
        : r.kind === 'section' ? `Renamed the section “${r.old}” to “${r.name}” in ${r.tab}`
            : `Renamed “${r.old}” to “${r.name}”${r.keepOld !== false ? '. Ratings under the old name still arrive' : ''}`);
};

/** Apply the bundled topic list to the team sheet. Returns true when it worked. */
ctx.ops.updateTopics = async () => {
    const me = state.me.email;
    try {
        const before = myRoles(state.model.tabs, me);
        const done = await state.store.updateTopics(seedForSheet(state.seed, state.model.renames, state.model.programTabs));
        await reload();
        if (state.model) {
            state.snapshot = snap(absorbOwnChange(state.snapshot && state.snapshot.roles, before, myRoles(state.model.tabs, me)));
            await save({ snapshot: state.snapshot });
        }
        render();
        const added = done.reduce((n, t) => n + t.added.length, 0);
        toast(done.length ? `Added ${added} topics to ${done.length === 1 ? done[0].tab : `${done.length} tabs`}` : 'The topic lists were already up to date');
        return true;
    } catch (e) {
        toast(String((e && e.message) || e), 'bad');
        return false;
    }
};

ctx.ops.dismissTopicUpdate = async () => {
    state.seedDismissed = `${state.sheetId}|${state.seed.version}`;
    await save({ seedDismissed: state.seedDismissed });
    render();
    toast('Hidden for now. Review it any time in Settings.');
};

ctx.ops.ackChanges = async () => {
    state.snapshot = snap(myRoles(state.model.tabs, state.me.email));
    await save({ snapshot: state.snapshot });
    render();
};

ctx.ops.reload = async (btn) => {
    await busy(btn, reload, 'Refreshing…');
    render();
};

// ---------- Events ----------

const ACTIONS = {};
for (const p of Object.values(PAGES)) if (p.actions) Object.assign(ACTIONS, p.actions(ctx));
// Updating the extension (ui/update.js): Overview banner, popup, Settings → About
Object.assign(ACTIONS, {
    update: () => startUpdate(ctx),
    'update-check': (el) => busy(el, async () => {
        const r = await chrome.runtime.sendMessage({ type: 'update:check' });
        await refreshStatus();
        render();
        toast(r && r.updateAvailable ? `Version ${r.update.latest} is available` : r && r.update && r.update.error ? "Couldn't check GitHub. Try again later." : 'You have the latest version', r && r.update && r.update.error ? 'bad' : 'good');
    }, 'Checking…'),
    'update-folder': async () => {
        await chooseFolder(ctx);
        state.updateFolderChosen = !!(await savedFolder());
        render();
    },
});

async function guard(fn) {
    try { await fn(); } catch (e) { toast(String((e && e.message) || e), 'bad'); }
}

document.addEventListener('click', (e) => {
    if (e.target.closest('.layer')) return;
    const goEl = e.target.closest('[data-go]');
    if (goEl) {
        e.preventDefault();
        if (goEl.dataset.tab) { state.topics.tab = goEl.dataset.tab; state.topics.query = ''; }
        if (goEl.dataset.filter) { state.topics.filter = goEl.dataset.filter; state.topics.query = ''; }
        state.anchor = goEl.dataset.anchor || null;
        ctx.go(goEl.dataset.go);
        return;
    }
    const seg = e.target.closest('[data-seg]');
    if (seg) { const fn = ACTIONS[`seg:${seg.dataset.seg}`]; if (fn) guard(() => fn(seg.dataset.value, seg)); return; }
    const a = e.target.closest('[data-action]');
    if (a) { e.preventDefault(); const fn = ACTIONS[a.dataset.action]; if (fn) guard(() => fn(a, e)); }
});
document.addEventListener('keydown', (e) => {
    if ((e.key !== 'Enter' && e.key !== ' ') || e.target.closest('.layer')) return;
    // Rows that act as buttons answer to Enter and Space, like buttons do
    const row = e.target.closest('[data-action][tabindex]');
    if (row && e.target === row) { e.preventDefault(); const fn = ACTIONS[row.dataset.action]; if (fn) guard(() => fn(row, e)); return; }
    if (e.key !== 'Enter') return;
    const submit = e.target.closest('[data-enter]');
    if (submit) { e.preventDefault(); const fn = ACTIONS[submit.dataset.enter]; if (fn) guard(() => fn(submit, e)); }
});
document.addEventListener('input', (e) => {
    if (e.target.closest('.layer')) return;
    const el = e.target.closest('[data-input]');
    if (el) { const fn = ACTIONS[`input:${el.dataset.input}`]; if (fn) fn(el, e); }
});
document.addEventListener('change', (e) => {
    if (e.target.closest('.layer')) return;
    const el = e.target.closest('[data-change]');
    if (el) { const fn = ACTIONS[`change:${el.dataset.change}`]; if (fn) guard(() => fn(el, e)); }
});
window.addEventListener('hashchange', async () => {
    if (state.emailDirty && state.route === 'email' && routeFromHash() !== 'email') {
        const target = location.hash;
        history.replaceState(null, '', `${location.pathname}${location.search}#email`);
        if (!(await confirmDiscard())) return;
        state.emailDirty = false;
        history.replaceState(null, '', `${location.pathname}${location.search}${target}`);
    }
    render();
    if (!jumpToAnchor()) window.scrollTo(0, 0);
});
window.addEventListener('beforeunload', (e) => { if (state.emailDirty) { e.preventDefault(); e.returnValue = ''; } });

/** Re-draw after something changed in the background, without wiping unsaved typing on the Email page */
function softRender() {
    if (state.route === 'email' && state.emailDirty) { derived = derive(); renderSidebar(); } else render();
}

// ---------- Live status ----------

async function poll() {
    const before = state.status || {};
    await refreshStatus();
    const st = state.status;
    const lastAt = (r) => (r && r.at) || '';
    if (st.running === before.running && st.progress === before.progress && lastAt(st.lastRun) === lastAt(before.lastRun)) return;
    if (before.running && !st.running) {
        // A run just finished: it may have added decisions, Drafted rows or unplaced topics
        state.runs = (await local('runs')).runs || [];
        await reload();
        softRender();
        const r = st.lastRun;
        const verb = r && r.mode === 'send' ? 'sent' : 'drafted';
        // Follow up now also uses the run lock, but isn't a run: it reports on its own page
        if (r && lastAt(r) !== lastAt(before.lastRun)) {
            const fu = r.followUps || {};
            const failed = (r.failed || []).length + ((fu.failed || []).length);
            const skipped = (r.skipped || []).length;
            const text = r.error ? 'The run stopped before finishing. Overview says why and what to do.'
                : `Run ${r.stopped ? 'stopped' : 'finished'}: ${r.drafted.length} ${verb}${skipped ? `, ${skipped} skipped` : ''}${failed ? `, ${failed} failed (see Activity)` : ''}`;
            toast(text, r.error || failed ? 'bad' : 'good');
        }
        return;
    }
    renderSidebar();
    const live = $('live-run');
    if (live) mount(live, overview.runBlock(ctx));
    const fl = $('fu-live');
    if (fl) mount(fl, followups.liveBlock(ctx));
}

async function loadSeed() {
    return (await fetch(chrome.runtime.getURL('seed/topics.json'))).json();
}

(async function boot() {
    const l = await local(['personal', 'snapshot', 'runs', 'autoRun', 'lastRun', 'seedDismissed', 'overviewFilter', 'sitesCheck', 'followupsDue']);
    if (l.sitesCheck) state.sites = { ...state.sites, ...l.sitesCheck };
    state.followupsDue = l.followupsDue || null;
    state.overviewFilter = cleanFilter(l.overviewFilter);
    state.seed = await loadSeed().catch(() => null);
    state.seedDismissed = l.seedDismissed || '';
    state.sheetId = TEAM_SHEET_ID;
    state.personal = l.personal || {};
    // A personal version still on an earlier default subject gets the current one
    const own = state.personal.template;
    if (own && own.subject && currentSubject(own.subject) !== own.subject) {
        state.personal.template = { ...own, subject: currentSubject(own.subject) };
        await save({ personal: state.personal });
    }
    state.snapshot = l.snapshot || null;
    state.runs = l.runs || (l.lastRun ? [l.lastRun] : []);
    state.autoRun = l.autoRun !== false;
    state.me = await currentAccount();
    state.gmailRead = await hasGmailRead();
    await refreshStatus();
    if (!state.status.nextRun) state.status.nextRun = nextSlot(Date.now(), slotsOf(state.personal));
    state.updateFolderChosen = !!(await savedFolder());
    await announceUpdate();
    // Look for a newer version now if the last look was a while ago (the service worker also does, every few hours)
    const u = state.status.update;
    if (!u || !u.checkedAt || Date.now() - u.checkedAt > 30 * 60 * 1000) {
        chrome.runtime.sendMessage({ type: 'update:check' }).then(async () => { await refreshStatus(); softRender(); }).catch(() => {});
    }
    if (state.me && state.sheetId) {
        state.loading = true;
        render();
        await reload();
    }
    render();
    setInterval(() => { poll().catch(() => {}); }, 1500);
}());
