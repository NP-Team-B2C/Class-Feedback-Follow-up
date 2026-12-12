import { METABASE_URL, UPLEVEL_URL, TEAM_SHEET_URL } from '../lib/config.js';
import { slotsOf, describeSlots } from '../lib/schedule.js';
import { PERIODS, periodDates, periodTotals, lastRunTotals, topicOptions, peopleIn } from '../lib/stats.js';
import { istToday } from '../lib/text.js';
import { PLACE_SEP } from '../lib/routing.js';
import { html, icon, whenLong, whenShort, dateShort, relative, greeting, firstWord, nameOf, plural, tabHue, helpLink } from './kit.js';
import { NEW_TAB, hasLow } from './page-new-topics.js';
import { updateBanner } from './update.js';

export function loadingPage() {
    return html`<div class="page"><div class="loading"><div class="spinner"></div></div></div>`;
}

/** Shown on pages that need setup first. */
export function needsSetup(ctx, what) {
    if (ctx.state.loading) return loadingPage();
    return html`<div class="page"><div class="card"><div class="empty">
        <div class="empty-glyph gray">${icon('sliders')}</div>
        <h3>Finish setup first</h3>
        <p>${what || 'Connect Google, then this page fills in.'}</p>
        <a class="btn primary" href="#overview">Go to setup</a>
    </div></div></div>`;
}

// ---------- Run hero (also re-rendered live while a run is going) ----------

export function runBlock(ctx) {
    const s = ctx.state;
    const st = s.status || {};
    const send = s.personal.mode === 'send';
    const lookback = s.model ? s.model.settings.lookback_days : 7;
    const next = st.nextRun;
    return html`<section class="card hero">
        <div>
            <div class="eyebrow">${s.autoRun ? 'Next automatic run' : 'Automatic runs are off'}</div>
            <div class="hero-when">${s.autoRun && next ? whenLong(next) : 'Only when you run it'}</div>
            <div class="muted">${s.autoRun && next
                ? html`${relative(next)[0].toUpperCase()}${relative(next).slice(1)} · India time · ${describeSlots(slotsOf(s.personal))} · <a href="#settings" data-go="settings" data-anchor="schedule">Change</a>`
                : html`Turn them on in <a href="#settings">Settings</a>.`}</div>
            <div class="row-flex" style="margin-top:16px">
                <a class="pill ${send ? 'warn' : 'accent'}" href="#settings" title="Change in Settings">${icon(send ? 'send' : 'inbox', 'sm')}${send ? 'Sends emails automatically' : 'Saves drafts for you to review'}</a>
            </div>
        </div>
        <div class="hero-right">
            ${st.running
                ? html`<div class="running"><div class="spinner"></div><div><div class="row-title">${st.stopping ? 'Stopping…' : 'Running…'}</div><div class="small muted">${st.progress || 'Working'}</div></div></div>
                       ${st.stopping ? '' : html`<button class="btn danger" data-action="stop">${icon('x', 'sm')} Stop</button>`}`
                : html`<button class="btn primary lg" data-action="run" ${ctx.ready() ? '' : 'disabled'}>${icon('play', 'sm')} Run now</button>
                       <div class="small muted">Checks the last ${lookback} days and today · <a href="#" data-action="run-dates">Choose dates</a></div>`}
        </div>
        ${st.running ? html`<div class="progress"><i></i></div>` : ''}
    </section>`;
}

// ---------- Last run ----------

const stat = (label, value, note, hue, glyph, kind = '') => html`<div class="stat ${hue} ${kind}">
    <div class="stat-label"><span class="stat-chip">${icon(glyph)}</span>${label}</div>
    <div class="stat-value">${value == null ? '—' : Number(value || 0).toLocaleString('en-US')}</div>
    <div class="stat-note">${note}</div></div>`;

// ---------- Filter bar: period, topics, person ----------

const opt = (value, label, current, disabled = false) => html`<option value="${value}" ${value === current ? 'selected' : ''} ${disabled ? 'disabled' : ''}>${label}</option>`;

function filterBar(ctx) {
    const f = ctx.state.overviewFilter;
    const m = ctx.state.model;
    const me = ctx.me();
    const r = ctx.state.status.lastRun;
    const today = istToday();
    // Topics: from the Drafted tab, plus the last run's own (low ratings on topics nobody emailed yet)
    const groups = topicOptions(m ? m.drafted : [], f.person, me);
    if (f.period === 'last' && r && r.lowBy) {
        for (const x of r.lowBy) {
            let g = groups.find((t) => t.tab === x.tab);
            if (!g) { g = { tab: x.tab, topics: [] }; groups.push(g); }
            if (!g.topics.includes(x.topic)) g.topics.push(x.topic);
        }
    }
    const known = !f.topic || groups.some((g) => g.tab === f.topic || g.topics.some((t) => `${g.tab}${PLACE_SEP}${t}` === f.topic));
    return html`<div class="filter-bar">
        <select class="input sm" data-change="ov-period" aria-label="Period">
            ${PERIODS.map((p) => opt(p.value, p.value === 'last' && f.person !== 'me' ? 'Last run (only for Me)' : p.label, f.period, p.value === 'last' && f.person !== 'me'))}
        </select>
        ${f.period === 'dates' ? html`
            <input class="input sm" type="date" data-change="ov-from" value="${f.from}" max="${today}" aria-label="From">
            <span class="faint">–</span>
            <input class="input sm" type="date" data-change="ov-to" value="${f.to}" max="${today}" aria-label="To">` : ''}
        <select class="input sm" data-change="ov-topic" aria-label="Topics">
            ${opt('', 'All topics', f.topic)}
            ${known ? '' : opt(f.topic, f.topic, f.topic)}
            ${groups.sort((a, b) => a.tab.localeCompare(b.tab)).map((g) => html`<optgroup label="${g.tab}">
                ${opt(g.tab, `${g.tab} (whole program)`, f.topic)}
                ${g.topics.sort((a, b) => a.localeCompare(b)).map((t) => opt(`${g.tab}${PLACE_SEP}${t}`, t, f.topic))}
            </optgroup>`)}
        </select>
        <select class="input sm" data-change="ov-person" aria-label="Person">
            ${opt('me', 'Me', f.person)}
            ${opt('team', 'Whole team', f.person)}
            ${(m ? peopleIn(m.drafted, me) : []).map((p) => opt(p, nameOf(p), f.person))}
        </select>
    </div>`;
}

const topicText = (choice) => (choice ? `in ${choice}` : 'across all topics');

/** Totals for a period, from the team sheet's Drafted and Follow-ups tabs */
function periodNumbers(ctx) {
    const f = ctx.state.overviewFilter;
    const m = ctx.state.model;
    const label = PERIODS.find((p) => p.value === f.period).label;
    const range = periodDates(f);
    const who = f.person === 'me' ? 'by you' : f.person === 'team' ? 'by the team' : `by ${nameOf(f.person)}`;
    const head = html`<div class="stats-head"><div class="section-label">${label}${range ? html`<span class="faint">· ${range.from === range.to ? dateShort(range.from) : `${dateShort(range.from)} – ${dateShort(range.to)}`}</span>` : ''}</div>${filterBar(ctx)}</div>`;
    if (!m) return html`${head}<div class="card"><div class="row-flex muted">${icon('info', 'sm')} The team sheet is loading…</div></div>`;
    if (!range) return html`${head}<div class="card"><div class="row-flex muted">${icon('calendar', 'sm')} Pick both dates.</div></div>`;
    const t = periodTotals(m, f, ctx.me());
    const where = f.topic ? ` · ${f.topic}` : '';
    return html`${head}
        <div class="stats">
            ${stat('Emails', t.emails, `drafted or sent ${who}${where}`, 'hue-blue', 'inbox')}
            ${stat('Follow-ups', t.followUps, `drafted or sent ${who}${where}`, 'hue-indigo', 'reply')}
            ${stat('Skipped', t.skipped, t.skipped ? 'no email on Uplevel, or Uplevel didn’t answer' : 'nothing skipped', 'hue-graphite', 'skip')}
            ${stat('Failed', t.failed, t.failed ? 'tried again on later runs' : 'no failures', t.failed ? 'hue-pink' : 'hue-green', t.failed ? 'alert' : 'checkCircle', t.failed ? 'bad' : '')}
        </div>`;
}

/** The numbers under the run card: the last run, or totals for the period chosen */
export function numbers(ctx) {
    return ctx.state.overviewFilter.period === 'last' ? lastRun(ctx.state.status.lastRun, ctx) : periodNumbers(ctx);
}

/** What to do about a run's error: a button for the usual fixes, else who to ask. text: also say it in words */
export function fixFor(error, text = false) {
    const e = String(error || '');
    const say = (words, button = '') => html`${text ? html`<div>${words}</div>` : ''}${button}`;
    const btn = (href, label, ext = true) => html`<a class="btn sm" href="${href}" ${ext ? html`target="_blank" rel="noopener"` : ''} style="margin-top:10px">${ext ? icon('external', 'xs') : ''} ${label}</a>`;
    if (/sign in to metabase|metabase.*(sign|log) ?in/i.test(e)) return say('Sign in to Metabase in this Chrome, then click Run now again.', btn(METABASE_URL, 'Open Metabase to sign in'));
    if (/sign in to uplevel|uplevel.*(sign|log) ?in|uplevel lookup failed/i.test(e)) return say('Sign in to Uplevel in this Chrome, then click Run now again.', btn(UPLEVEL_URL, 'Open Uplevel to sign in'));
    if (/placeholder/i.test(e)) return say('Your email uses a placeholder the extension doesn’t know. Fix it on the Email page.', btn('#email', 'Open the Email page', false));
    if (/needs version|update needed/i.test(e)) return say('Update the extension, then run again.', html`<button class="btn sm primary" data-action="update" style="margin-top:10px">Update</button>`);
    if (/google|connect|reconnect/i.test(e)) return say('Reconnect your Google account in Settings, then run again.', btn('#settings', 'Open Settings', false));
    if (/column|metabase question/i.test(e)) return say('The ratings question in Metabase has changed. Ask whoever looks after the team sheet to check the metabase_question setting.');
    if (/already in progress/i.test(e)) return say('Another run is still going. Wait for it to finish.');
    return say('Click Run now to try again. If it keeps happening, send this message to whoever shared the extension with you.');
}

export function lastRun(r, ctx) {
    const bar = ctx ? filterBar(ctx) : '';
    const topic = ctx ? ctx.state.overviewFilter.topic : '';
    if (!r) {
        return html`<div class="stats-head"><div class="section-label">Last run</div>${bar}</div>
            <div class="card"><div class="row-flex muted">${icon('info', 'sm')} No runs yet. Click <b>Run now</b> to try it: in drafts mode nothing reaches learners until you send it.</div></div>`;
    }
    const when = `${whenShort(Date.parse(r.at))} · ${r.trigger === 'schedule' ? 'scheduled' : 'run by you'}${r.stopped ? ' · stopped by you' : ''}`;
    if (r.error) {
        return html`<div class="stats-head"><div class="section-label">Last run · ${when}</div>${bar}</div>
            <div class="banner bad"><div class="row-icon bad">${icon('alert')}</div>
            <div><div class="banner-title">The run stopped before finishing</div><div class="banner-text">${r.error}</div><div class="banner-text fix-text">${fixFor(r.error, true)}</div></div></div>`;
    }
    const sent = r.mode === 'send';
    const f = r.followUps;
    const t = lastRunTotals(r, topic);
    return html`<div class="stats-head"><div class="section-label">Last run · ${when}${r.from ? html`<span class="faint">· classes ${dateShort(r.from)} – ${dateShort(r.to)}</span>` : ''}</div>${bar}</div>
        <div class="stats">
            ${stat('Low ratings found', t.low, t.low == null ? 'not recorded per topic in this run' : topicText(topic), 'hue-orange', 'star')}
            ${stat(sent ? 'Emails sent' : 'Drafts created', t.drafted, topic ? topicText(topic) : r.alreadyDone ? `${r.alreadyDone} were already done` : 'for your topics', 'hue-blue', sent ? 'send' : 'inbox')}
            ${stat('Skipped', t.skipped, !t.skipped ? 'nothing skipped' : (r.skipped || []).some((x) => /^Uplevel lookup failed/i.test(x.reason || '')) ? 'Uplevel didn’t answer: sign in to Uplevel' : 'no email found on Uplevel', 'hue-graphite', 'skip')}
            ${stat('Failed', t.failed, t.failed ? 'tried again next run' : 'no failures', t.failed ? 'hue-pink' : 'hue-green', t.failed ? 'alert' : 'checkCircle', t.failed ? 'bad' : '')}
        </div>
        ${f ? html`<a class="row click card-row" href="#followups" data-go="followups">
            <div class="row-icon ${f.needsPermission || f.error ? 'warn' : 'hue-indigo'}">${icon('reply', 'sm')}</div>
            <div class="row-main"><div class="row-title">${f.needsPermission ? 'Follow-ups are on, but need you to allow them'
                : f.error ? "Follow-ups didn't run"
                : `${plural(t.followUps, 'follow-up')} ${sent ? 'sent' : 'drafted'}${topic ? ` ${topicText(topic)}` : ''}`}</div>
                <div class="row-sub">${f.needsPermission ? 'Open Follow-ups and click Allow follow-ups'
                    : f.error || `${plural(f.checked, 'learner')} checked for replies${f.failed.length ? ` · ${f.failed.length} failed` : ''}`}</div></div>
            ${icon('chevron', 'chev sm')}
        </a>` : ''}`;
}

// ---------- Attention + my topics ----------

function attentionItems(ctx) {
    const { d } = ctx;
    const r = ctx.state.status.lastRun;
    const m = ctx.state.model;
    const items = [];
    if (d.pendingForMe.length) items.push({ icon: 'signpost', kind: 'warn', title: `${plural(d.pendingForMe.length, 'class session')} ${d.pendingForMe.length === 1 ? 'needs' : 'need'} you to pick a program`, sub: "Their learners' cohorts don't say which program", go: 'decisions' });
    else if (d.pending.length) items.push({ icon: 'signpost', kind: 'hue-indigo', title: `${plural(d.pending.length, 'class session')} waiting for a program`, sub: 'Their Senders are asked first, but anyone can pick', go: 'decisions' });
    if (r && r.noSender && r.noSender.length) {
        const names = r.noSender.slice(0, 3).map((x) => x.topic).join(', ') + (r.noSender.length > 3 ? '…' : '');
        items.push({ icon: 'userPlus', kind: 'warn', title: `${plural(r.noSender.length, 'topic')} had low ratings but no Sender`, sub: names, go: 'topics', filter: 'open' });
    }
    if (r && !r.error && r.failed && r.failed.length) items.push({ icon: 'alert', kind: 'bad', title: `${plural(r.failed.length, 'email')} failed in the last run`, sub: 'They are tried again on the next run', go: 'activity' });
    const fu = ctx.state.followups.data;
    const due = fu ? (fu.list || []).filter((x) => x.status === 'due').length : (ctx.state.followupsDue ? ctx.state.followupsDue.count : 0);
    if (due) items.push({ icon: 'reply', kind: 'hue-indigo', title: `${plural(due, 'follow-up')} due`, sub: fu || !ctx.state.followupsDue ? 'Learners who haven’t replied yet' : `As of ${relative(ctx.state.followupsDue.at)}. Open Follow-ups to check again`, go: 'followups' });
    if (d.diffs.length) items.push({ icon: 'users', kind: 'hue-teal', title: `Your topics changed (${d.diffs.length})`, sub: 'Someone updated a Sender or CC', go: 'activity' });
    if (d.updates.tabs.length && !d.updatesDismissed) items.push({ icon: 'sparkle', kind: 'hue-violet', title: 'New topics from the latest KYPs', sub: `${plural(d.updates.added + d.updates.linked + d.updates.retired, 'topic')} to add, rename or move in the team sheet`, go: 'topics' });
    if (d.unplaced.length) {
        const low = d.unplaced.filter(hasLow);
        const names = low.slice(0, 3).map((u) => u.topic).join(', ') + (low.length > 3 ? '…' : '');
        items.push({
            icon: 'layers', kind: low.length ? 'warn' : 'hue-indigo', title: `${plural(d.unplaced.length, 'new topic')} ${d.unplaced.length === 1 ? 'needs' : 'need'} a program`,
            sub: low.length ? `Low ratings nobody was emailed about: ${names}` : 'Ratings for these reach no one yet',
            go: 'topics', tab: NEW_TAB,
        });
    }
    if (m && m.problems.length) items.push({ icon: 'info', kind: 'hue-pink', title: `${plural(m.problems.length, 'problem')} in the team sheet`, sub: m.problems[0].message, go: 'settings', anchor: 'sheet-health' });
    return items;
}

function attention(ctx) {
    const items = attentionItems(ctx);
    return html`<section class="card flush">
        <div class="card-head pad"><h2 class="card-title">Needs your attention</h2></div>
        ${items.length
            ? html`<div class="list" style="margin-top:6px">${items.map((it) => html`
                <a class="row click" href="#${it.go}" data-go="${it.go}" ${it.filter ? html`data-filter="${it.filter}"` : ''} ${it.anchor ? html`data-anchor="${it.anchor}"` : ''} ${it.tab ? html`data-tab="${it.tab}"` : ''}>
                    <div class="row-icon ${it.kind}">${icon(it.icon, 'sm')}</div>
                    <div class="row-main"><div class="row-title">${it.title}</div><div class="row-sub">${it.sub}</div></div>
                    ${icon('chevron', 'chev sm')}
                </a>`)}</div>`
            : html`<div class="empty"><div class="empty-glyph">${icon('check')}</div><h3>You're all caught up</h3><p>Nothing needs you right now.</p></div>`}
    </section>`;
}

function myTopics(ctx) {
    const roles = Object.values(ctx.d.roles);
    if (!roles.length) {
        return html`<section class="card"><div class="empty">
            <div class="empty-glyph gray">${icon('tag')}</div>
            <h3>No topics yet</h3>
            <p>Choose the topics you follow up on, and their low ratings come to you.</p>
            <a class="btn primary" href="#topics">Choose topics</a>
        </div></section>`;
    }
    const byTab = new Map();
    for (const r of roles) {
        const t = byTab.get(r.tab) || { tab: r.tab, sender: 0, cc: 0 };
        t[r.role === 'Sender' ? 'sender' : 'cc']++;
        byTab.set(r.tab, t);
    }
    const tabs = [...byTab.values()].sort((a, b) => (b.sender + b.cc) - (a.sender + a.cc));
    const senderN = roles.filter((r) => r.role === 'Sender').length;
    const ccN = roles.length - senderN;
    return html`<section class="card flush">
        <div class="card-head pad"><h2 class="card-title">Your topics</h2><a class="btn plain sm" href="#topics">Manage</a></div>
        <div class="muted" style="padding:2px 20px 12px">Sender for <b>${senderN}</b> · CC on <b>${ccN}</b></div>
        <div class="list">${tabs.slice(0, 7).map((t) => html`
            <a class="row click" href="#topics" data-go="topics" data-tab="${t.tab}">
                <div class="row-icon ${tabHue(t.tab)}">${icon('tag', 'sm')}</div>
                <div class="row-main"><div class="row-title">${t.tab}</div>
                <div class="row-sub">${[t.sender ? `Sender for ${t.sender}` : '', t.cc ? `CC on ${t.cc}` : ''].filter(Boolean).join(' · ')}</div></div>
                ${icon('chevron', 'chev sm')}
            </a>`)}
            ${tabs.length > 7 ? html`<a class="row click muted small" href="#topics">and ${tabs.length - 7} more programs</a>` : ''}
        </div>
    </section>`;
}

// ---------- Onboarding ----------

/** After Google and the team sheet: a small card until Metabase/Uplevel are known to work and there are topics */
function finishSetup(ctx) {
    const s = ctx.state;
    const r = s.status.lastRun;
    const ranFine = !!(r && !r.error && r.drafted && r.drafted.length);
    const sitesOk = ranFine || (s.sites.metabase === 'ok' && s.sites.uplevel === 'ok');
    const topicsOk = Object.keys(ctx.d.roles).length > 0;
    if (sitesOk && topicsOk) return '';
    const checked = s.sites.metabase !== null;
    return html`<section class="card flush" style="margin-bottom:20px">
        <div class="card-head pad"><h2 class="card-title">Finish setup</h2></div>
        <div class="list steps">
            ${sitesOk ? '' : html`<div class="row"><div class="num">1</div>
                <div class="row-main"><div class="row-title">Check Metabase and Uplevel</div>
                    <div class="row-sub">${checked ? `Metabase: ${s.sites.metabase === 'ok' ? 'signed in' : 'not signed in'} · Uplevel: ${s.sites.uplevel === 'ok' ? 'signed in' : 'not signed in'}` : 'Runs read Metabase and Uplevel with your sign-ins in this Chrome'}</div></div>
                <button class="btn" data-action="check-sites">${icon('refresh', 'sm')} Check</button></div>`}
            ${topicsOk ? '' : html`<div class="row"><div class="num">${sitesOk ? 1 : 2}</div>
                <div class="row-main"><div class="row-title">Choose your topics</div><div class="row-sub">Become the Sender for your topics, and add co-owners in CC</div></div>
                <a class="btn primary" href="#topics">Choose topics</a></div>`}
        </div></section>`;
}

function onboarding(ctx) {
    const s = ctx.state;
    const meOk = !!s.me;
    const sheetOk = !!(s.sheetId && s.model);
    const sitesOk = s.sites.metabase === 'ok' && s.sites.uplevel === 'ok';
    const step = (n, done, title, sub, action) => html`<div class="row">
        <div class="num ${done ? 'done' : ''}">${done ? icon('check', 'sm') : n}</div>
        <div class="row-main"><div class="row-title">${title}</div><div class="row-sub">${sub}</div></div>
        ${action}</div>`;
    const siteText = s.sites.metabase === null
        ? 'Make sure you are signed in to both in this Chrome'
        : `Metabase: ${s.sites.metabase === 'ok' ? 'signed in' : 'not signed in'} · Uplevel: ${s.sites.uplevel === 'ok' ? 'signed in' : 'not signed in'}`;
    return html`<div class="page" style="max-width:780px">
        <header class="page-head"><div>
            <h1 class="title">Welcome to Class Feedback Follow-up</h1>
            <p class="subtitle">When learners rate a class low, it writes to them from your own Gmail, for the topics you own. Four quick steps to get going.</p>
        </div></header>
        <section class="card flush"><div class="list steps">
            ${step(1, meOk, 'Connect your Google account', meOk ? `Connected as ${s.me.email}` : 'Drafts are created in your own Gmail',
                meOk ? html`<span class="pill good">Done</span>` : html`<button class="btn primary" data-action="connect">${icon('google', 'sm')} Connect Google</button>`)}
            ${step(2, sheetOk, 'Connect to the team sheet', sheetOk ? `Connected to ${s.model.title}`
                : !meOk ? 'Happens by itself once Google is connected, in the background. Nothing to open or paste.'
                : s.loadError || 'Connecting…',
                sheetOk ? html`<span class="pill good">Done</span>`
                : s.loadError ? html`<a class="btn" href="${TEAM_SHEET_URL}" target="_blank">${icon('external', 'sm')} Open sheet</a>` : '')}
            ${step(3, sitesOk, 'Check Metabase and Uplevel', siteText,
                html`<button class="btn" data-action="check-sites">${icon('refresh', 'sm')} Check</button>`)}
            ${step(4, sheetOk && Object.keys(ctx.d.roles).length > 0, 'Choose your topics', 'Become the Sender for your topics, and add co-owners in CC',
                html`<a class="btn ${sheetOk ? 'primary' : ''}" href="#topics" ${sheetOk ? '' : 'aria-disabled="true"'}>Choose topics</a>`)}
        </div></section>
        <p class="small muted" style="margin:14px 6px">It starts in drafts mode: nothing reaches learners until you send it from Gmail. You can change that in Settings.</p>
    </div>`;
}

// ---------- Page ----------

export function render(ctx) {
    const s = ctx.state;
    if (s.loading && !s.model) return loadingPage();
    if (!ctx.ready()) return onboarding(ctx);
    const first = firstWord(s.me.name) || nameOf(s.me.email).split(' ')[0];
    return html`<div class="page">
        <header class="page-head"><div>
            <h1 class="title">${greeting()}, ${first}${helpLink('docs/SETUP.md#c-install-and-connect-everyone', 'How to set up and use the extension')}</h1>
            <p class="subtitle">Here's where your follow-ups with learners stand.</p>
        </div></header>
        ${updateBanner(ctx)}
        ${finishSetup(ctx)}
        <div id="live-run">${runBlock(ctx)}</div>
        ${numbers(ctx)}
        <div class="grid-2" style="margin-top:24px">${attention(ctx)}${myTopics(ctx)}</div>
    </div>`;
}

export function actions(ctx) {
    return {
        run: (el) => ctx.ops.run(el),
        'run-dates': () => ctx.ops.runWithDates(),
        'change:ov-period': (el) => ctx.ops.setOverviewFilter({ period: el.value }),
        'change:ov-topic': (el) => ctx.ops.setOverviewFilter({ topic: el.value }),
        'change:ov-person': (el) => ctx.ops.setOverviewFilter({ person: el.value }),
        'change:ov-from': (el) => ctx.ops.setOverviewFilter({ from: el.value }),
        'change:ov-to': (el) => ctx.ops.setOverviewFilter({ to: el.value }),
        stop: (el) => ctx.ops.stop(el),
        connect: (el) => ctx.ops.connect(el),
        'check-sites': (el) => ctx.ops.checkSites(el),
    };
}
