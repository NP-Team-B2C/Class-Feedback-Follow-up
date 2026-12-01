import { UPLEVEL_URL } from '../lib/config.js';
import { html, icon, avatar, nameOf, whenShort, dateShort, relative, plural } from './kit.js';
import { needsSetup } from './page-overview.js';

const pretty = (v) => (v && String(v).split(/[\s,;]+/).filter(Boolean).every((x) => /@/.test(x)) ? String(v).split(/[\s,;]+/).filter(Boolean).map(nameOf).join(', ') : v);
const studentLink = (id) => html`<a href="${UPLEVEL_URL}/update_student/${encodeURIComponent(id)}/" target="_blank">student ${id}</a>`;

function runSummary(r) {
    if (r.error) return r.error;
    const verb = r.mode === 'send' ? 'sent' : 'drafted';
    const bits = [`${r.drafted.length} ${verb}`];
    if (r.alreadyDone) bits.push(`${r.alreadyDone} already done`);
    if (r.skipped.length) bits.push(`${r.skipped.length} skipped`);
    if (r.failed.length) bits.push(`${r.failed.length} failed`);
    if (r.low != null) bits.push(`${r.low} low ratings in total`);
    return bits.join(' · ');
}

function runDetail(r) {
    const list = (items, fmt) => html`<ul>${items.map((x) => html`<li>${fmt(x)}</li>`)}</ul>`;
    const parts = [];
    if (r.from) parts.push(html`<div class="small muted" style="margin-top:4px">Classes from ${dateShort(r.from)} to ${dateShort(r.to)} · ${r.mode === 'send' ? 'sending' : 'drafts'} · ${r.ratings ?? 0} ratings read${r.byCohort ? ` · ${plural(r.byCohort, 'low rating')} matched to the learner's program by cohort` : ''}</div>`);
    if (r.drafted.length) parts.push(html`<h4>${r.mode === 'send' ? 'Sent' : 'Drafted'}</h4>${list(r.drafted, (d) => html`${d.className} <span class="faint">· ${dateShort(d.date)} · </span>${studentLink(d.studentId)}${d.cc ? html`<span class="faint"> · ${d.cc} CC</span>` : ''}`)}`);
    if (r.failed.length) parts.push(html`<h4>Failed, tried again next run</h4>${list(r.failed, (d) => html`${d.className} · ${studentLink(d.studentId)} <span class="faint">· ${d.reason}</span>`)}`);
    if (r.skipped.length) parts.push(html`<h4>Skipped</h4>${list(r.skipped, (d) => html`${d.className} · ${studentLink(d.studentId)} <span class="faint">· ${d.reason}</span>`)}`);
    if (r.noSender && r.noSender.length) parts.push(html`<h4>Low ratings on topics with no Sender</h4>${list(r.noSender, (d) => html`${d.topic} <span class="faint">· ${d.tab}</span>`)}`);
    if (r.unplacedLow && r.unplacedLow.length) parts.push(html`<h4>Low ratings on topics not in any tab (nobody was emailed)</h4>${list(r.unplacedLow, (u) => html`${u.topic} <span class="faint">· ${plural(u.learners, 'low rating')}</span>`)}`);
    if (r.unplacedAdded && r.unplacedAdded.length) parts.push(html`<h4>New topics not in any tab</h4>${list(r.unplacedAdded, (t) => t)}`);
    if (r.problems && r.problems.length) parts.push(html`<h4>Problems noticed</h4>${list(r.problems, (p) => p)}`);
    return parts.length ? parts : html`<div class="small muted">Nothing else to show.</div>`;
}

function roleText(role) {
    return role ? html`<b>${role}</b>` : html`<span class="faint">not on it</span>`;
}

export function render(ctx) {
    if (!ctx.ready()) return needsSetup(ctx);
    const s = ctx.state;
    const me = ctx.me();
    const { diffs } = ctx.d;
    const runs = s.runs.length ? s.runs : (s.status.lastRun ? [s.status.lastRun] : []);
    const edits = s.model.changes.filter((c) => c.who && c.who !== me).slice(-60).reverse();
    return html`<div class="page" style="max-width:900px">
        <header class="page-head"><div>
            <h1 class="title">Activity</h1>
            <p class="subtitle">What changed on your topics, what each run did, and what the team edited.</p>
        </div>
        <button class="btn" data-action="refresh">${icon('refresh', 'sm')} Refresh</button></header>

        <section class="card flush">
            <div class="card-head pad">
                <h2 class="card-title">Changes to your topics</h2>
                ${diffs.length ? html`<button class="btn sm" data-action="ack">${icon('check', 'xs')} Mark as seen</button>` : ''}
            </div>
            ${diffs.length ? html`<div class="list" style="margin-top:4px">${diffs.map((d) => html`
                <div class="row">
                    <div class="row-icon ${d.to ? 'good' : 'gray'}">${icon(d.to ? 'userPlus' : 'user', 'sm')}</div>
                    <div class="row-main change-text"><div class="row-title">${d.topic}</div>
                        <div class="row-sub">${d.tab}${d.section ? ` › ${d.section}` : ''} · ${roleText(d.from)}<span class="arrow">→</span>${roleText(d.to)}</div></div>
                </div>`)}</div>`
            : html`<div class="muted" style="padding:2px 20px 18px">No changes to your topics since you last looked.</div>`}
        </section>

        <div class="section-label">Runs</div>
        <section class="card flush">
            ${runs.length ? html`<div class="list">${runs.map((r) => {
                const open = s.activity.open === r.at;
                const kind = r.error ? 'bad' : r.failed.length ? 'warn' : 'good';
                return html`<div>
                    <div class="row click" data-action="toggle-run" data-at="${r.at}" tabindex="0" role="button" aria-expanded="${open}">
                        <div class="row-icon ${kind}">${icon(r.error ? 'alert' : r.mode === 'send' ? 'send' : 'inbox', 'sm')}</div>
                        <div class="row-main"><div class="row-title">${r.trigger === 'schedule' ? 'Scheduled run' : 'Run now'} · ${whenShort(Date.parse(r.at))}</div>
                            <div class="row-sub">${runSummary(r)}</div></div>
                        <span class="faint small nowrap">${relative(Date.parse(r.at))}</span>
                        ${icon('chevron', `chev sm${open ? ' open' : ''}`)}
                    </div>
                    ${open ? html`<div class="run-detail">${runDetail(r)}</div>` : ''}
                </div>`;
            })}</div>` : html`<div class="empty"><div class="empty-glyph gray">${icon('clock')}</div><h3>No runs yet</h3><p>Runs happen at your scheduled times (Settings → Schedule), or when you click Run now.</p></div>`}
        </section>

        <div class="section-label">Team edits</div>
        <section class="card flush">
            ${edits.length ? html`<div class="list">${edits.map((c) => {
                const mentionsMe = `${c.old} ${c.new}`.toLowerCase().includes(me);
                return html`<div class="row" ${mentionsMe ? html`style="background:var(--accent-soft)"` : ''}>
                    ${avatar(c.who, 30)}
                    <div class="row-main">
                        <div class="row-title">${nameOf(c.who)} <span class="muted" style="font-weight:400">edited</span> ${c.tab || 'the sheet'}</div>
                        <div class="row-sub">${c.where}${c.old || c.new ? html` · <span class="faint">${pretty(c.old) || 'empty'}</span><span class="arrow">→</span>${pretty(c.new) || 'empty'}` : ''}</div>
                    </div>
                    <span class="pill">${c.via === 'sheet' ? 'in the sheet' : 'in the extension'}</span>
                    <span class="faint small nowrap">${c.time && !Number.isNaN(Date.parse(c.time)) ? relative(Date.parse(c.time)) : ''}</span>
                </div>`;
            })}</div>` : html`<div class="muted" style="padding:16px 20px">No edits by others yet.</div>`}
        </section>
    </div>`;
}

export function actions(ctx) {
    return {
        ack: () => ctx.ops.ackChanges(),
        refresh: (el) => ctx.ops.reload(el),
        'toggle-run': (el) => {
            ctx.state.activity.open = ctx.state.activity.open === el.dataset.at ? null : el.dataset.at;
            ctx.render();
        },
    };
}
