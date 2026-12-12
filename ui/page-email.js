import { DEFAULT_SETTINGS, PLACEHOLDERS, FOLLOW_UP_PLACEHOLDERS, QUESTIONS, MAX_FOLLOW_UPS } from '../lib/config.js';
import { checkTemplate, fillTemplate } from '../lib/template.js';
import { lowAreaQuestions } from '../lib/ratings.js';
import { checkFollowUpTemplate, followUpBody, replySubject, followUpPrefs } from '../lib/followups.js';
import { html, mount, icon, avatar, nameOf, toggle, toast, segmented, confirmDiscard, helpLink } from './kit.js';

// The sample learner rated content relevance and interactivity low
const [RELEVANCE, , , INTERACTIVE] = Object.keys(QUESTIONS);
const SAMPLE = {
    first_name: 'Asha', full_name: 'Asha Rao', class_name: 'Live Dynamic Programming with Priya',
    class_date: 'November 28, 2026', topic: 'Dynamic Programming', instructor: 'Priya Sharma',
    low_areas: 'how relevant the content was and how interactive the session was',
    low_area_questions: lowAreaQuestions({ lowQuestions: [RELEVANCE, INTERACTIVE], scores: {} }),
};
const HELP = {
    first_name: "Learner's first name", full_name: "Learner's full name", class_name: 'Class name',
    class_date: 'Date of the class', topic: 'Topic name', instructor: "Instructor's name",
    low_areas: 'What they rated low, as a phrase', low_area_questions: 'A question for each thing they rated low, one per line',
    sender_name: 'Your sign-off name',
};

const team = (ctx) => (ctx.state.model ? ctx.state.model.settings : DEFAULT_SETTINGS);
const phList = (keys) => html`<details class="ph-help"><summary>What each placeholder becomes</summary>
    <dl>${keys.map((k) => html`<dt>{${k}}</dt><dd>${HELP[k] || k}</dd>`)}</dl></details>`;
/** Save, and whether there's anything unsaved */
const saveRow = (ctx, useOwn, resetLabel = 'Use the team version again') => html`<div class="row-flex">
    <button class="btn primary" data-action="save-email" ${ctx.state.emailDirty ? '' : 'disabled'}>Save</button>
    <span class="dirty-note" id="em-dirty" ${ctx.state.emailDirty ? '' : 'hidden'}>Unsaved changes</span>
    ${useOwn ? html`<button class="btn quiet" data-action="reset-email">${resetLabel}</button>` : ''}
    <span class="error-text" id="em-err"></span>
</div>`;
const $ = (id) => document.getElementById(id);
let lastField = null;

/** The tab shown: 'first', or a follow-up number 1-3 */
const tabOf = (ctx) => (ctx.state.emailTab === 'first' ? 'first' : Number(ctx.state.emailTab) || 'first');
/** The first email's subject as this person sends it */
const firstSubject = (ctx) => {
    const own = ctx.state.personal.template;
    return own && own.subject ? own.subject : team(ctx).subject;
};

function tabs(ctx, current) {
    const count = followUpPrefs(ctx.state.personal).count;
    const opts = [{ value: 'first', label: 'First email' }];
    for (let n = 1; n <= MAX_FOLLOW_UPS; n++) opts.push({ value: String(n), label: `Follow-up ${n}${n > count ? ' (not used)' : ''}` });
    return html`<div class="email-tabs">${segmented('email-tab', opts, String(current))}</div>`;
}

function firstEmail(ctx) {
    const p = ctx.state.personal;
    const own = p.template && p.template.subject ? p.template : null;
    const t = team(ctx);
    const useOwn = !!own;
    return html`
        <div class="row-flex" style="justify-content:space-between">
            <div><div class="label">Use my own version</div>
                <div class="hint">Off: the team's version, the same for everyone. Your own version is kept when you switch it off.</div></div>
            ${toggle('use-own', useOwn)}
        </div>
        <div class="field">
            <label class="label" for="em-subject">Subject</label>
            <input class="input" id="em-subject" data-input="email-field" value="${useOwn ? own.subject : t.subject}" ${useOwn ? '' : 'disabled'}>
        </div>
        <div class="field">
            <label class="label" for="em-body">Message</label>
            <textarea class="input" id="em-body" data-input="email-field" ${useOwn ? '' : 'disabled'}>${useOwn ? own.body : t.body}</textarea>
            <div class="placeholders" aria-label="Insert a placeholder">
                ${PLACEHOLDERS.map((k) => html`<button type="button" data-action="insert-ph" data-ph="${k}" title="${HELP[k] || k}" ${useOwn ? '' : 'disabled'}>{${k}}</button>`)}
            </div>
            ${phList(PLACEHOLDERS)}
        </div>
        ${signOff(ctx)}
        ${saveRow(ctx, useOwn)}`;
}

function followUpEmail(ctx, n) {
    const p = ctx.state.personal;
    const own = p.followUpTemplates && p.followUpTemplates[n];
    const useOwn = !!(own && String(own).trim());
    const body = followUpBody(n, p, team(ctx));
    return html`
        <div class="hint" style="margin-top:-4px">Goes as a reply in the learner's thread when they haven't answered${n > 1 ? ` follow-up ${n - 1}` : ' the first email'}. ${n > followUpPrefs(p).count ? html`<b>Not used now:</b> you send up to ${followUpPrefs(p).count} (Settings → Follow-ups).` : ''}</div>
        <div class="row-flex" style="justify-content:space-between">
            <div><div class="label">Use my own version</div>
                <div class="hint">Off: the team's version, the same for everyone. Your own version is kept when you switch it off.</div></div>
            ${toggle('use-own-fu', useOwn)}
        </div>
        <div class="field">
            <label class="label" for="em-subject">Subject</label>
            <input class="input" id="em-subject" value="${replySubject(firstSubject(ctx))}" disabled>
            <div class="hint">Always "Re:" and the first email's subject, so Gmail keeps it in the same thread.</div>
        </div>
        <div class="field">
            <label class="label" for="em-body">Message</label>
            <textarea class="input" id="em-body" data-input="email-field" style="min-height:220px" ${useOwn ? '' : 'disabled'}>${body}</textarea>
            <div class="placeholders" aria-label="Insert a placeholder">
                ${FOLLOW_UP_PLACEHOLDERS.map((k) => html`<button type="button" data-action="insert-ph" data-ph="${k}" title="${HELP[k] || k}" ${useOwn ? '' : 'disabled'}>{${k}}</button>`)}
            </div>
            <div class="hint">{low_areas} and {low_area_questions} aren't available in follow-ups.</div>
            ${phList(FOLLOW_UP_PLACEHOLDERS)}
        </div>
        ${signOff(ctx)}
        ${saveRow(ctx, useOwn)}`;
}

const signOff = (ctx) => html`<div class="field">
    <label class="label" for="em-sender">Sign-off name</label>
    <input class="input" id="em-sender" data-input="email-field" placeholder="${(ctx.state.me && ctx.state.me.name) || 'Your name'}" value="${ctx.state.personal.senderName || ''}">
    <div class="hint">Used for {sender_name}, in the email and the follow-ups. Leave empty to use your Google name.</div>
</div>`;

export function render(ctx) {
    const current = tabOf(ctx);
    return html`<div class="page">
        <header class="page-head"><div>
            <h1 class="title">Email${helpLink('#customising')}</h1>
            <p class="subtitle">What learners receive. Placeholders like {first_name} are filled in for each learner.</p>
        </div></header>
        ${tabs(ctx, current)}
        <div class="email-layout">
            <section class="card stack">${current === 'first' ? firstEmail(ctx) : followUpEmail(ctx, current)}</section>
            <div>
                <div class="section-label" style="margin-top:0">Preview with a sample learner</div>
                <div class="mail" id="em-preview"></div>
            </div>
        </div>
    </div>`;
}

function preview(ctx) {
    const box = $('em-preview');
    if (!box) return;
    const followUp = tabOf(ctx) !== 'first';
    const subject = $('em-subject').value;
    const body = $('em-body').value;
    const me = ctx.state.me;
    const senderName = $('em-sender').value.trim() || (me && me.name) || 'Your name';
    const unknown = followUp ? checkFollowUpTemplate(body) : checkTemplate(subject, body);
    $('em-err').textContent = unknown.length ? `${followUp ? "Can't be used in follow-ups" : 'Unknown placeholder'}: ${unknown.map((k) => `{${k}}`).join(', ')}` : '';
    const v = { ...SAMPLE, sender_name: senderName };
    const where = ctx.state.personal.mode === 'send' ? 'Sent from your Gmail' : 'Draft in your Gmail';
    mount(box, html`
        <div class="mail-bar"><i></i><i></i><i></i><span>${followUp ? `${where}, as a reply in the thread` : where}</span></div>
        <div class="mrow"><b>From</b>${me ? html`${avatar(me.email, 20)} ${me.name || nameOf(me.email)}` : 'You'}</div>
        <div class="mrow"><b>To</b>${avatar('asha.rao@example.com', 20)} Asha Rao</div>
        <div class="mrow"><b>Cc</b><span class="muted">${followUp ? 'The same people as the first email' : "The topic's CC list"}</span></div>
        <div class="mrow mail-subject">${fillTemplate(subject, v)}</div>
        <div class="mail-body">${fillTemplate(body, v)}</div>`);
}

export function after(ctx) { preview(ctx); }

export function actions(ctx) {
    const n = () => tabOf(ctx);
    const saveFollowUp = async (num, body) => {
        const all = { ...(ctx.state.personal.followUpTemplates || {}) };
        if (body == null) delete all[num]; else all[num] = body;
        await ctx.ops.savePersonal({ followUpTemplates: all });
    };
    const markDirty = () => {
        ctx.state.emailDirty = true;
        const save = document.querySelector('[data-action="save-email"]');
        if (save) save.disabled = false;
        const note = $('em-dirty');
        if (note) note.hidden = false;
    };
    const clean = () => { ctx.state.emailDirty = false; };
    return {
        'seg:email-tab': async (value) => {
            if (String(value) === String(ctx.state.emailTab)) return;
            if (ctx.state.emailDirty && !(await confirmDiscard())) return;
            clean();
            ctx.state.emailTab = value;
            lastField = null;
            ctx.render();
        },
        'input:email-field': () => { markDirty(); preview(ctx); },
        'change:use-own': async (el) => {
            const p = ctx.state.personal;
            if (ctx.state.emailDirty && !(await confirmDiscard())) { ctx.render(); return; }
            clean();
            if (el.checked) {
                // Back to the version kept when it was switched off, else start from the team's
                const t = team(ctx);
                const kept = p.keptTemplate && p.keptTemplate.subject ? p.keptTemplate : null;
                await ctx.ops.savePersonal({ template: kept || { subject: (p.template && p.template.subject) || t.subject, body: (p.template && p.template.body) || t.body } });
                toast(kept ? 'Using your own version again' : 'Using your own version');
            } else {
                await ctx.ops.savePersonal({ template: null, keptTemplate: p.template || p.keptTemplate || null });
                toast('Using the team version. Your own version is kept: switch it back on to use it.');
            }
            ctx.render();
        },
        'change:use-own-fu': async (el) => {
            const num = n();
            const p = ctx.state.personal;
            if (ctx.state.emailDirty && !(await confirmDiscard())) { ctx.render(); return; }
            clean();
            const kept = { ...(p.keptFollowUps || {}) };
            if (el.checked) {
                await saveFollowUp(num, kept[num] || followUpBody(num, p, team(ctx)));
                toast('Using your own version');
            } else {
                const own = p.followUpTemplates && p.followUpTemplates[num];
                if (own) { kept[num] = own; await ctx.ops.savePersonal({ keptFollowUps: kept }); }
                await saveFollowUp(num, null);
                toast('Using the team version. Your own version is kept: switch it back on to use it.');
            }
            ctx.render();
        },
        'insert-ph': (el) => {
            const active = lastField && lastField.isConnected && !lastField.disabled ? lastField : $('em-body');
            const text = `{${el.dataset.ph}}`;
            const start = active.selectionStart ?? active.value.length;
            const end = active.selectionEnd ?? start;
            active.setRangeText(text, start, end, 'end');
            active.focus();
            markDirty();
            preview(ctx);
        },
        'save-email': async () => {
            const num = n();
            const senderName = $('em-sender').value.trim();
            const body = $('em-body').value;
            if (num !== 'first') {
                const own = $('use-own-fu').checked;
                if (own) {
                    const unknown = checkFollowUpTemplate(body);
                    if (unknown.length) throw new Error(`Can't be used in follow-ups: ${unknown.map((k) => `{${k}}`).join(', ')}`);
                    if (!body.trim()) throw new Error('The message needs some text.');
                    await saveFollowUp(num, body);
                }
                await ctx.ops.savePersonal({ senderName });
                clean();
                ctx.render();
                toast(`Follow-up ${num} saved`);
                return;
            }
            const useOwn = $('use-own').checked;
            const subject = $('em-subject').value.trim();
            if (useOwn) {
                const unknown = checkTemplate(subject, body);
                if (unknown.length) throw new Error(`Unknown placeholder: ${unknown.map((k) => `{${k}}`).join(', ')}`);
                if (!subject || !body.trim()) throw new Error('The subject and message both need some text.');
            }
            await ctx.ops.savePersonal({ senderName, template: useOwn ? { subject, body } : null });
            clean();
            ctx.render();
            toast('Email saved');
        },
        'reset-email': async () => {
            const num = n();
            const p = ctx.state.personal;
            if (ctx.state.emailDirty && !(await confirmDiscard())) return;
            clean();
            // Kept, so switching "Use my own version" back on brings it back
            if (num === 'first') await ctx.ops.savePersonal({ template: null, keptTemplate: p.template || p.keptTemplate || null });
            else {
                const own = p.followUpTemplates && p.followUpTemplates[num];
                if (own) await ctx.ops.savePersonal({ keptFollowUps: { ...(p.keptFollowUps || {}), [num]: own } });
                await saveFollowUp(num, null);
            }
            ctx.render();
            toast('Using the team version. Your own version is kept: switch it back on to use it.');
        },
    };
}

// Remember which field was last focused, so placeholder buttons insert there
document.addEventListener('focusin', (e) => {
    if (e.target && (e.target.id === 'em-subject' || e.target.id === 'em-body')) lastField = e.target;
});
