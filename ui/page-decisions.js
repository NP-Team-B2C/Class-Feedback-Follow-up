import { normKey } from '../lib/text.js';
import { html, icon, person, nobody, openLayer, relative, plural, nameOf, dateShort, helpLink } from './kit.js';
import { needsSetup } from './page-overview.js';

/** "ML SwitchUp Sep (12), ML IP Oct (3)" → [{name, n}] */
function cohorts(text) {
    return String(text || '').split(/,\s*(?![^()]*\))/).map((p) => {
        const m = p.trim().match(/^(.*?)\s*\((\d+)\)$/);
        return m ? { name: m[1], n: Number(m[2]) } : { name: p.trim(), n: null };
    }).filter((c) => c.name);
}

function choiceButtons(ctx, d, current) {
    const me = ctx.me();
    return html`<div class="choices">${ctx.d.candidates(d).map((tab) => {
        const sender = ctx.d.senderOf(tab, d.topic);
        return html`<button class="choice ${normKey(tab) === normKey(current || '') ? 'current' : ''}" data-action="decide" data-x="${tab}" data-class="${d.className}" data-date="${d.date || ''}" data-tab="${tab}">
            <span class="choice-name">${tab}</span>
            ${sender ? person(sender, { me }) : nobody('No Sender yet')}
        </button>`;
    })}</div>`;
}

export function render(ctx) {
    if (!ctx.ready()) return needsSetup(ctx);
    const me = ctx.me();
    const { pending, pendingForMe } = ctx.d;
    const mineFirst = [...pendingForMe, ...pending.filter((d) => !pendingForMe.includes(d))];
    const decided = ctx.state.model.decisions.list.filter((d) => d.tab && !pending.includes(d)).slice(-40).reverse();
    return html`<div class="page" style="max-width:900px">
        <header class="page-head"><div>
            <h1 class="title">Decisions${helpLink('#how-it-decides-who-emails-whom')}</h1>
            <p class="subtitle">Class sessions whose program the extension couldn't tell from the learners' cohorts. Pick one, and its low ratings go to that program's Sender.</p>
            <details class="how"><summary>How this works</summary><p class="small muted">When a topic is taught in more than one program, each learner normally goes to the Sender of their own program, using the cohort rules in the team sheet. A session shows up here only when that doesn't settle it, for instance a cohort with no rule. A pick covers that one session, and anyone can make it.</p></details>
        </div></header>

        ${mineFirst.length ? mineFirst.map((d) => {
            const forMe = pendingForMe.includes(d);
            const cs = cohorts(d.cohorts);
            return html`<article class="card decision">
                <div class="row-flex">
                    ${forMe ? html`<span class="pill accent">${icon('user', 'xs')} Waiting for you</span>` : html`<span class="pill">Waiting</span>`}
                    <span class="faint small">Topic · ${d.topic}</span>
                </div>
                <h3 class="decision-title">${d.className}</h3>
                <div class="small muted">${d.date ? `Session on ${dateShort(d.date)}` : 'Every session of this class'}</div>
                ${d.tab ? html`<div class="small muted" style="margin-top:4px">Was assigned to ${d.tab}. The topic list has changed since, so that no longer says who gets these ratings.</div>` : ''}
                ${cs.length ? html`<div class="row-flex small muted" style="margin:6px 0 4px">Learners came from
                    ${cs.map((c) => html`<span class="pill">${c.name}${c.n != null ? html`<span class="faint">· ${plural(c.n, 'learner')}</span>` : ''}</span>`)}</div>` : ''}
                <div class="label" style="margin-top:14px">Which program is this session part of?</div>
                ${choiceButtons(ctx, d, '')}
            </article>`;
        }) : html`<div class="card"><div class="empty">
            <div class="empty-glyph">${icon('check')}</div>
            <h3>Nothing to decide</h3>
            <p>A class session shows up here when its learners' cohorts don't say which program it belongs to.</p>
        </div></div>`}

        <div class="section-label">Decided ${decided.length ? html`<span class="faint">· ${plural(decided.length, 'class', 'classes')}</span>` : ''}</div>
        ${decided.length ? html`<section class="card flush"><div class="list">${decided.map((d) => html`
            <div class="row">
                <div class="row-main">
                    <div class="row-title">${d.className}</div>
                    <div class="row-sub">${d.date ? `${dateShort(d.date)} · ` : 'Every session · '}${d.topic ? `${d.topic} · ` : ''}${d.decidedBy ? html`decided by ${d.decidedBy.toLowerCase() === me ? 'you' : nameOf(d.decidedBy)}` : ''}${d.decidedAt && !Number.isNaN(Date.parse(d.decidedAt)) ? ` ${relative(Date.parse(d.decidedAt))}` : ''}</div>
                </div>
                <span class="pill accent">${d.tab}</span>
                <button class="btn sm quiet" data-action="change-decision" data-class="${d.className}" data-date="${d.date || ''}">Change</button>
            </div>`)}</div></section>` : html`<div class="card muted small">None yet.</div>`}
    </div>`;
}

export function actions(ctx) {
    return {
        decide: async (el) => {
            // One pick at a time: the others wait while it's written to the team sheet
            const card = el.closest('.choices');
            const others = card ? [...card.querySelectorAll('.choice')].filter((b) => b !== el) : [];
            others.forEach((b) => { b.disabled = true; });
            try { await ctx.ops.decide(el.dataset.class, el.dataset.date || '', el.dataset.tab, el); } finally { others.forEach((b) => { if (b.isConnected) b.disabled = false; }); }
        },
        'change-decision': (el) => {
            const d = ctx.state.model.decisions.list.find((x) => x.className === el.dataset.class && (x.date || '') === (el.dataset.date || ''));
            if (!d) return;
            const known = ctx.d.candidates(d);
            const withCandidates = { ...d, candidates: (known.length > 1 ? known : ctx.state.model.programTabs).join(', ') };
            const { box, close } = openLayer(html`
                <h2 class="dialog-title">Which program is this session part of?</h2>
                <p class="dialog-text">${d.className}${d.date ? ` · ${dateShort(d.date)}` : ''}</p>
                ${choiceButtons(ctx, withCandidates, d.tab)}
                <div class="dialog-actions" style="margin-top:18px"><button class="btn" data-x="cancel">Cancel</button></div>`, { kind: 'dialog wide' });
            box.addEventListener('click', async (e) => {
                const b = e.target.closest('[data-x]');
                if (!b) return;
                close();
                if (b.dataset.x !== 'cancel' && b.dataset.tab && b.dataset.tab !== d.tab) await ctx.ops.decide(d.className, d.date || '', b.dataset.tab);
            });
        },
    };
}
