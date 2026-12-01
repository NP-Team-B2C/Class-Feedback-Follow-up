import { DEFAULT_SETTINGS, PLACEHOLDERS, QUESTIONS } from '../lib/config.js';
import { checkTemplate, fillTemplate } from '../lib/template.js';
import { lowAreaQuestions } from '../lib/ratings.js';
import { html, mount, icon, avatar, nameOf, toggle, toast } from './kit.js';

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
const $ = (id) => document.getElementById(id);
let lastField = null;

export function render(ctx) {
    const p = ctx.state.personal;
    const own = p.template && p.template.subject ? p.template : null;
    const t = team(ctx);
    const useOwn = !!own;
    return html`<div class="page">
        <header class="page-head"><div>
            <h1 class="title">Email</h1>
            <p class="subtitle">What learners receive. Placeholders like {first_name} are filled in for each learner.</p>
        </div></header>
        <div class="email-layout">
            <section class="card stack">
                <div class="row-flex" style="justify-content:space-between">
                    <div><div class="label">Use my own version</div>
                        <div class="hint">Off: everyone's team version from the sheet's Settings tab.</div></div>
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
                </div>
                <div class="field">
                    <label class="label" for="em-sender">Sign-off name</label>
                    <input class="input" id="em-sender" data-input="email-field" placeholder="${(ctx.state.me && ctx.state.me.name) || 'Your name'}" value="${p.senderName || ''}">
                    <div class="hint">Used for {sender_name}. Leave empty to use your Google name.</div>
                </div>
                <div class="row-flex">
                    <button class="btn primary" data-action="save-email">Save</button>
                    ${useOwn ? html`<button class="btn quiet" data-action="reset-email">Use the team version again</button>` : ''}
                    <span class="error-text" id="em-err"></span>
                </div>
            </section>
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
    const subject = $('em-subject').value;
    const body = $('em-body').value;
    const me = ctx.state.me;
    const senderName = $('em-sender').value.trim() || (me && me.name) || 'Your name';
    const unknown = checkTemplate(subject, body);
    $('em-err').textContent = unknown.length ? `Unknown placeholder: ${unknown.map((k) => `{${k}}`).join(', ')}` : '';
    const v = { ...SAMPLE, sender_name: senderName };
    mount(box, html`
        <div class="mail-bar"><i></i><i></i><i></i><span>${ctx.state.personal.mode === 'send' ? 'Sent from your Gmail' : 'Draft in your Gmail'}</span></div>
        <div class="mrow"><b>From</b>${me ? html`${avatar(me.email, 20)} ${me.name || nameOf(me.email)}` : 'You'}</div>
        <div class="mrow"><b>To</b>${avatar('asha.rao@example.com', 20)} Asha Rao</div>
        <div class="mrow"><b>Cc</b><span class="muted">The topic's CC list</span></div>
        <div class="mrow mail-subject">${fillTemplate(subject, v)}</div>
        <div class="mail-body">${fillTemplate(body, v)}</div>`);
}

export function after(ctx) { preview(ctx); }

export function actions(ctx) {
    return {
        'input:email-field': () => preview(ctx),
        'change:use-own': async (el) => {
            const p = ctx.state.personal;
            if (el.checked) {
                const t = team(ctx);
                await ctx.ops.savePersonal({ template: { subject: (p.template && p.template.subject) || t.subject, body: (p.template && p.template.body) || t.body } });
                toast('Using your own version');
            } else {
                await ctx.ops.savePersonal({ template: null });
                toast('Using the team version');
            }
            ctx.render();
        },
        'insert-ph': (el) => {
            const active = lastField && lastField.isConnected ? lastField : $('em-body');
            const text = `{${el.dataset.ph}}`;
            const start = active.selectionStart ?? active.value.length;
            const end = active.selectionEnd ?? start;
            active.setRangeText(text, start, end, 'end');
            active.focus();
            preview(ctx);
        },
        'save-email': async () => {
            const useOwn = $('use-own').checked;
            const subject = $('em-subject').value.trim();
            const body = $('em-body').value;
            if (useOwn) {
                const unknown = checkTemplate(subject, body);
                if (unknown.length) throw new Error(`Unknown placeholder: ${unknown.map((k) => `{${k}}`).join(', ')}`);
                if (!subject || !body.trim()) throw new Error('The subject and message both need some text.');
            }
            await ctx.ops.savePersonal({ senderName: $('em-sender').value.trim(), template: useOwn ? { subject, body } : null });
            toast('Email saved');
        },
        'reset-email': async () => {
            await ctx.ops.savePersonal({ template: null });
            ctx.render();
            toast('Using the team version');
        },
    };
}

// Remember which field was last focused, so placeholder buttons insert there
document.addEventListener('focusin', (e) => {
    if (e.target && (e.target.id === 'em-subject' || e.target.id === 'em-body')) lastField = e.target;
});
