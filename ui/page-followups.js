// Follow-ups: every learner this person emailed recently, whether they replied, and Follow up now.
import { UPLEVEL_URL, FOLLOW_UP_WINDOW_DAYS } from '../lib/config.js';
import { followUpPrefs } from '../lib/followups.js';
import { istDate } from '../lib/text.js';
import { html, icon, dateShort, relative, plural, whenShort, helpLink } from './kit.js';
import { needsSetup } from './page-overview.js';

// The order groups appear in, and how each reads
const GROUPS = [
    ['due', 'Due now', 'warn', 'reply'],
    ['draft-waiting', 'Follow-up waiting in your Gmail drafts', 'hue-blue', 'inbox'],
    ['not-sent', 'First email not sent yet', 'hue-orange', 'inbox'],
    ['waiting', 'Waiting for a reply', 'hue-indigo', 'clock'],
    ['replied', 'Replied', 'good', 'checkCircle'],
    ['done', 'No reply after all follow-ups', 'gray', 'check'],
    ['bounced', 'Email bounced', 'bad', 'alert'],
    ['not-found', 'Not in your Gmail any more', 'gray', 'x'],
];
/** Rows that Follow up now can act on: sent, no reply, below the person's number */
const CAN_FOLLOW_UP = new Set(['due', 'waiting']);

function detail(x) {
    switch (x.status) {
        case 'due': return `Follow-up ${x.next} is due`;
        case 'waiting': return `No reply yet · follow-up ${x.next} on ${dateShort(istDate(x.dueAt))}`;
        case 'draft-waiting': return 'Send it from Gmail; the next one waits until then';
        case 'not-sent': return 'Send it from Gmail first; follow-ups start after that';
        case 'replied': return x.followUpsDone ? `After ${plural(x.followUpsDone, 'follow-up')}` : 'To the first email';
        case 'done': return `No reply after ${plural(x.followUpsDone, 'follow-up')}`;
        case 'bounced': return "The learner's address didn't accept the email";
        default: return 'Deleted from Gmail, or never sent';
    }
}

const gmailLink = (me, threadId) => `https://mail.google.com/mail/u/${encodeURIComponent(me)}/#all/${encodeURIComponent(threadId)}`;

function permissionCard() {
    return html`<section class="card"><div class="empty">
        <div class="empty-glyph">${icon('lock')}</div>
        <h3>Follow-ups need to see your Gmail</h3>
        <p>To know whether each feedback email was sent and whether the learner replied, the extension needs to read your Gmail.
           It only opens the threads of the feedback emails, and searches your Sent mail for learners emailed before this update.</p>
        <button class="btn primary" data-action="fu-allow">${icon('google', 'sm')} Allow follow-ups</button>
    </div></section>`;
}

/** While Follow up now or a run is going: what it's doing, and Stop (refreshed by the dashboard's poll) */
export function liveBlock(ctx) {
    const st = ctx.state.status || {};
    if (!st.running) return '';
    return html`<div class="banner info" style="margin-bottom:16px;align-items:center">
        <div class="spinner"></div>
        <div style="flex:1"><div class="banner-title">${st.stopping ? 'Stopping…' : 'Working…'}</div><div class="banner-text">${st.progress || 'Starting'}</div></div>
        ${st.stopping ? '' : html`<button class="btn sm danger" data-action="stop">${icon('x', 'sm')} Stop</button>`}
    </div>`;
}

function autoLine(ctx) {
    const p = followUpPrefs(ctx.state.personal);
    const topics = p.topics === 'all' ? 'all your topics' : plural(p.topics.length, 'chosen program or topic', 'chosen programs and topics');
    const verb = ctx.state.personal.mode === 'send' ? 'sends' : 'drafts';
    return html`<div class="banner ${p.auto ? 'good' : 'plain'}" style="margin-bottom:18px;align-items:center">
        <div class="row-icon ${p.auto ? 'good' : 'gray'}">${icon('reply', 'sm')}</div>
        <div style="flex:1"><div class="banner-title">${p.auto ? 'Automatic follow-ups are on' : 'Automatic follow-ups are off'}</div>
            <div class="banner-text">${p.auto
                ? `Each run ${verb} up to ${plural(p.count, 'follow-up')}, ${p.days} days after each email, for ${topics}, while there's no reply.`
                : 'Follow up by hand below, or turn them on in Settings.'}</div></div>
        <a class="btn sm" href="#settings" data-go="settings" data-anchor="followups">${p.auto ? 'Change' : 'Turn on'}</a>
    </div>`;
}

export function render(ctx) {
    if (!ctx.ready()) return needsSetup(ctx);
    const s = ctx.state;
    const f = s.followups;
    const head = html`<header class="page-head"><div>
            <h1 class="title">Follow-ups${helpLink('#follow-ups')}</h1>
            <p class="subtitle">Learners you emailed about classes in the last ${FOLLOW_UP_WINDOW_DAYS} days, and whether they replied.</p>
        </div>
        ${s.gmailRead ? html`<button class="btn" data-action="fu-refresh" ${f.loading ? 'disabled' : ''}>${icon('refresh', 'sm')} Check for replies</button>` : ''}</header>`;
    const live = html`<div id="fu-live">${liveBlock(ctx)}</div>`;
    if (!s.gmailRead) return html`<div class="page" style="max-width:900px">${head}${autoLine(ctx)}${permissionCard()}</div>`;
    if (!f.data) {
        return html`<div class="page" style="max-width:900px">${head}${autoLine(ctx)}
            ${f.error ? html`<div class="banner bad"><div class="row-icon bad">${icon('alert')}</div><div style="flex:1"><div class="banner-title">Couldn't check Gmail</div><div class="banner-text">${f.error}</div>
                <div class="row-flex" style="margin-top:10px"><button class="btn sm" data-action="fu-refresh">${icon('refresh', 'xs')} Try again</button><a class="btn sm quiet" href="#settings" data-go="settings">Check Google in Settings</a></div></div></div>`
            : html`<section class="card"><div class="running" style="justify-content:center;padding:30px"><div class="spinner"></div><div><div class="row-title">Checking your Gmail…</div><div class="small muted">${s.status.progress || 'Reading the feedback threads'}</div></div></div></section>`}
        </div>`;
    }

    const all = f.data.list || [];
    const tabs = [...new Set(all.map((x) => x.tab))].sort();
    const shown = all.filter((x) => !f.filter || x.tab === f.filter);
    const count = (st) => shown.filter((x) => x.status === st).length;
    const selected = shown.filter((x) => f.selected.has(x.key) && CAN_FOLLOW_UP.has(x.status));
    const send = s.personal.mode === 'send';
    const me = ctx.me();
    return html`<div class="page" style="max-width:900px">${head}${live}${autoLine(ctx)}
        ${f.data.error ? html`<div class="banner bad" style="margin-bottom:16px"><div class="row-icon bad">${icon('alert')}</div><div><div class="banner-title">Some learners couldn't be checked</div><div class="banner-text">${f.data.error}</div></div></div>` : ''}
        <div class="row-flex" style="justify-content:space-between;margin-bottom:12px">
            <div class="chips">
                <span class="pill warn">${count('due')} due</span>
                <span class="pill">${count('waiting')} waiting</span>
                <span class="pill">${count('draft-waiting') + count('not-sent')} in your drafts</span>
                <span class="pill good">${count('replied')} replied</span>
            </div>
            <div class="row-flex">
                ${tabs.length > 1 ? html`<select class="input" data-change="fu-filter" style="width:auto;height:30px" aria-label="Show program">
                    <option value="">All programs</option>${tabs.map((t) => html`<option value="${t}" ${f.filter === t ? 'selected' : ''}>${t}</option>`)}</select>` : ''}
                <span class="faint small">${f.checkedAt ? `Checked ${relative(f.checkedAt)}` : ''}</span>
            </div>
        </div>
        ${shown.length ? html`<section class="card flush">
            ${GROUPS.map(([st, label, kind, glyph]) => {
                const items = shown.filter((x) => x.status === st);
                if (!items.length) return '';
                return html`<div class="fu-group">
                    <div class="fu-group-head"><span class="row-icon ${kind}">${icon(glyph, 'sm')}</span>${label}<span class="faint">${items.length}</span></div>
                    <div class="list">${items.map((x) => html`<div class="row">
                        ${CAN_FOLLOW_UP.has(x.status)
                            ? html`<input type="checkbox" class="fu-check" data-change="fu-select" data-key="${x.key}" ${f.selected.has(x.key) ? 'checked' : ''} aria-label="Select ${x.className}">`
                            : html`<span class="fu-check"></span>`}
                        <div class="row-main"><div class="row-title">${x.className}</div>
                            <div class="row-sub">${dateShort(x.classDate)} · ${x.topic} · ${x.tab} · ${detail(x)}</div></div>
                        <a class="btn sm quiet" href="${UPLEVEL_URL}/update_student/${encodeURIComponent(x.studentId)}/" target="_blank" title="The learner in Uplevel">student ${x.studentId}</a>
                        ${x.threadId ? html`<a class="btn sm" href="${gmailLink(me, x.threadId)}" target="_blank">${icon('external', 'xs')} Gmail</a>` : ''}
                    </div>`)}</div>
                </div>`;
            })}
            <div class="fu-bar">
                <button class="btn sm quiet" data-action="fu-select-due" ${count('due') ? '' : 'disabled'}>Select all due</button>
                ${selected.length ? html`<button class="btn sm quiet" data-action="fu-clear">Clear</button>` : ''}
                <span class="spacer"></span>
                <span class="small muted">${selected.length ? `${plural(selected.length, 'learner')} selected` : 'Tick learners to follow up now'}</span>
                <button class="btn ${send ? 'danger-fill' : 'primary'}" data-action="fu-now" ${selected.length && !s.status.running ? '' : 'disabled'}>${icon('reply', 'sm')} ${send ? 'Send follow-up now' : 'Follow up now'}</button>
            </div>
        </section>` : html`<section class="card"><div class="empty">
            <div class="empty-glyph gray">${icon('inbox')}</div><h3>Nobody to follow up with</h3>
            <p>Learners you email about classes in the last ${FOLLOW_UP_WINDOW_DAYS} days appear here.</p></div></section>`}
        ${f.lastResult ? html`<p class="small muted" style="margin:12px 6px">Last follow-up ${whenShort(f.lastResult.at)}: ${f.lastResult.text}</p>` : ''}
    </div>`;
}

export function after(ctx) {
    const s = ctx.state;
    if (ctx.ready() && s.gmailRead && !s.followups.data && !s.followups.loading && !s.followups.error) ctx.ops.loadFollowUps();
}

export function actions(ctx) {
    const f = () => ctx.state.followups;
    return {
        'fu-allow': (el) => ctx.ops.allowGmailRead(el),
        'fu-refresh': () => ctx.ops.loadFollowUps(true),
        // Ticks on learners the filter hides would be acted on unseen: a new filter starts with none
        'change:fu-filter': (el) => { f().filter = el.value; f().selected.clear(); ctx.render(); },
        'change:fu-select': (el) => {
            if (el.checked) f().selected.add(el.dataset.key); else f().selected.delete(el.dataset.key);
            ctx.render();
        },
        'fu-select-due': () => {
            (f().data.list || []).filter((x) => x.status === 'due' && (!f().filter || x.tab === f().filter)).forEach((x) => f().selected.add(x.key));
            ctx.render();
        },
        'fu-clear': () => { f().selected.clear(); ctx.render(); },
        'fu-now': (el) => {
            // Only the learners shown: never ones hidden by the program filter
            const keys = (f().data.list || []).filter((x) => (!f().filter || x.tab === f().filter) && f().selected.has(x.key) && CAN_FOLLOW_UP.has(x.status)).map((x) => x.key);
            return ctx.ops.followUpNow(keys, el);
        },
    };
}
