import { ALL_TOPICS } from '../lib/config.js';
import { normKey, isEmail, splitEmails } from '../lib/text.js';
import { OLDER, addedKinds, kypDate } from '../lib/topic-sync.js';
import { html, mount, icon, avatar, person, people, nobody, segmented, openLayer, confirmDialog, confirmDiscard, toast, busy, nameOf, plural, tabHue, helpLink } from './kit.js';
import { programNameProblem } from '../lib/new-topics.js';
import { needsSetup } from './page-overview.js';
import { NEW_TAB, newTopicsView, newTopicsBanner, hasLow, openPlaceDrawer, actions as newTopicActions } from './page-new-topics.js';

// ---------- Tab groups ----------

export function groupTabs(names) {
    const groups = [
        { name: 'Interview prep', items: [] },
        { name: 'Interview prep · domains', items: [] },
        { name: 'Agentic AI', items: [] },
        { name: 'Programs', items: [] },
    ];
    for (const n of names) {
        if (/^(DSA|System Design|Careers)$/i.test(n)) groups[0].items.push({ name: n, label: n });
        else if (/^IP Domain\s*-\s*/i.test(n)) groups[1].items.push({ name: n, label: n.replace(/^IP Domain\s*-\s*/i, '') });
        else if (/^Agentic/i.test(n)) groups[2].items.push({ name: n, label: n.replace(/^Agentic\s*-?\s*/i, '') || n });
        else groups[3].items.push({ name: n, label: n });
    }
    return groups.filter((g) => g.items.length);
}

const isMine = (e, me) => e.sender === me || e.cc.includes(me);
const FILTERS = { all: () => true, mine: isMine, open: (e) => !e.sender };

/** Everything the actions need to know about a row (a topic or a section's "All topics" row). */
function target(ctx, tab, row) {
    const t = ctx.state.model.tabs.find((x) => x.name === tab);
    if (!t) throw new Error(`The program “${tab}” is no longer in the team sheet. Click Refresh at the top of Topics, then try again.`);
    const r = Number(row);
    for (const [section, d] of t.defaults) {
        if (d.row === r) return { tab, row: r, section, topic: ALL_TOPICS, isSection: true, aliases: [], ownSender: d.sender, ownCc: d.cc, sender: d.sender, cc: d.cc, def: null };
    }
    const e = t.entries.find((x) => x.row === r);
    if (!e) throw new Error('That topic moved in the team sheet. Click Refresh at the top of Topics, then try again.');
    return { tab, row: r, section: e.section, topic: e.topic, isSection: false, aliases: e.aliases || [], ownSender: e.ownSender, ownCc: e.ownCc, sender: e.sender, cc: e.cc, def: t.defaults.get(e.section) || null };
}
const cell = (t, field, value) => ({ tab: t.tab, row: t.row, section: t.section, topic: t.topic, field, value });
/** Where a topic row is, for moving it or taking it out */
const src = (t) => ({ tab: t.tab, row: t.row, section: t.section, topic: t.topic });
const label = (t) => (t.isSection ? `all topics in ${t.section}` : t.topic);

// ---------- Rendering ----------

function topicRow(e, me, showWhere) {
    const isSender = e.sender === me;
    return html`<div class="topic-row" data-action="edit" data-tab="${e.tab}" data-row="${e.row}" tabindex="0" role="button" aria-label="Edit ${e.topic}">
        <div>
            <div class="topic-name">${e.topic}</div>
            ${e.aliases && e.aliases.length ? html`<div class="topic-alias" title="Other names Uplevel uses for this topic: ratings under them come here too">Also matches: ${e.aliases.join(" · ")}</div>` : ""}
            ${showWhere ? html`<div class="topic-tab">${e.tab} · ${e.section}</div>` : ''}
        </div>
        <div>${e.sender
            ? html`${person(e.sender, { me, kind: e.senderInherited ? 'inherited' : '' })}${e.senderInherited ? html`<span class="via" title="This topic has no Sender of its own, so the section's Sender gets its emails">via section</span>` : ''}`
            : nobody()}</div>
        <div>${people(e.cc, { me }, 2)}</div>
        <div class="topic-actions">
            ${!isSender ? html`<button class="btn sm" data-action="take" data-tab="${e.tab}" data-row="${e.row}" title="Become the Sender">Take</button>` : ''}
            ${!isSender && !e.cc.includes(me) ? html`<button class="btn sm" data-action="cc-me" data-tab="${e.tab}" data-row="${e.row}" title="Get copied on these emails">CC me</button>` : ''}
            <button class="btn sm icon-only quiet" data-action="edit" data-tab="${e.tab}" data-row="${e.row}" title="Edit Sender and CC" aria-label="Edit">${icon('pencil', 'sm')}</button>
        </div>
    </div>`;
}

const colHead = html`<div class="topic-row head" aria-hidden="true"><div>Topic</div><div>Sender</div><div>CC</div><div></div></div>`;

function sectionCard(t, section, entries, total, me) {
    const d = t.defaults.get(section);
    return html`<section class="card flush section-card ${tabHue(t.name)}">
        <div class="section-head">
            <div class="section-name">${section}</div>
            ${normKey(section) !== normKey(OLDER) ? html`<button class="btn sm icon-only quiet rename-btn" data-action="rename-section" data-tab="${t.name}" data-section="${section}" title="Rename section" aria-label="Rename section ${section}">${icon('pencil', 'xs')}</button>` : ''}
            <span class="faint small">${plural(total, 'topic')}</span>
            <div class="spacer"></div>
            ${d ? html`<div class="section-default" title="Applies to every topic in this section that has no Sender of its own">
                    <span>Section Sender</span>${d.sender ? person(d.sender, { me }) : nobody('None')}
                    ${d.cc.length ? html`<span>CC</span>${people(d.cc, { me }, 2)}` : ''}
                </div>
                <button class="btn sm" data-action="edit" data-tab="${t.name}" data-row="${d.row}">${icon('pencil', 'xs')} Edit section</button>` : ''}
            ${normKey(section) !== normKey(OLDER) ? html`<button class="btn sm quiet" data-action="add-topic" data-tab="${t.name}" data-section="${section}" title="Add topics to this section">${icon('plus', 'xs')} Add topic</button>` : ''}
        </div>
        ${normKey(section) === normKey(OLDER) ? html`<div class="section-note">Topics from earlier KYPs, kept while older cohorts still have these classes. Low ratings on them still reach the Sender shown.</div>` : ''}
        ${entries.length ? html`${colHead}${entries.map((e) => topicRow(e, me, false))}` : html`<div class="row small muted">${total ? 'No topics match this filter.' : 'No topics in this section yet.'}</div>`}
    </section>`;
}

// ---------- Topic list updates (new KYPs) ----------

/** Shown when the topic list bundled with the extension has news for the team sheet. */
export function updateBanner(ctx, { compact = false } = {}) {
    const u = ctx.d.updates;
    if (!u.tabs.length || (!compact && ctx.d.updatesDismissed)) return '';
    const tabs = u.tabs.length === 1 ? u.tabs[0].tab : plural(u.tabs.length, 'program');
    return html`<div class="banner info update-banner${compact ? ' compact' : ''}">
        <div class="row-icon">${icon('sparkle', 'sm')}</div>
        <div style="flex:1;min-width:0">
            <div class="banner-title">New topics from the latest KYPs</div>
            <div class="banner-text">${[u.fresh ? plural(u.fresh, 'new topic') : '', u.renamed ? `${u.renamed} renamed` : '', u.moved ? `${u.moved} moved to their own section` : '', u.linked ? `${plural(u.linked, 'topic')} linked to more Uplevel names` : '', u.retired ? `${u.retired} to move to “${OLDER}”` : ''].filter(Boolean).join(', ')} in ${tabs}. Senders and CCs are kept.</div>
        </div>
        <div class="row-flex" style="flex-wrap:nowrap">
            ${compact ? '' : html`<button class="btn sm quiet" data-action="dismiss-update">Not now</button>`}
            <button class="btn sm primary" data-action="review-update">Review</button>
        </div>
    </div>`;
}

export function openUpdateDialog(ctx) {
    const u = ctx.d.updates;
    if (!u.tabs.length) return;
    const me = ctx.me();
    const who = (e) => (e === me ? 'you' : nameOf(e));
    const { box, close } = openLayer(html`
        <h2 class="dialog-title">Update the topic lists</h2>
        <p class="dialog-text">From the KYPs as of ${kypDate(ctx.state.seed.version) || 'the latest update'}. Topics get their latest KYP names. Where Uplevel still uses an older name or a typo, that name stays linked to the topic, so ratings keep arriving and the topic keeps its Sender and CC. Topics no longer in the KYP move to “${OLDER}” at the bottom of their program, with the same people. Nothing is deleted.</p>
        <div class="update-list">${u.tabs.map((t) => html`
            <section class="update-tab">
                <div class="update-tab-name">${t.tab}<span class="faint small">${(() => { const k = addedKinds(t.added); return [k.fresh ? ` · ${k.fresh} new` : '', k.renamed ? ` · ${k.renamed} renamed` : '', k.moved ? ` · ${k.moved} moved` : '', t.linked.length ? ` · ${t.linked.length} linked` : '', t.retired.length ? ` · ${t.retired.length} older` : ''].join(''); })()}</span></div>
                <ul class="update-items">${t.added.map((a) => { const kind = a.merged.length ? 'Renamed' : a.moved.length ? 'Moved' : 'New'; return html`<li><span class="pill ${kind === 'New' ? 'good' : ''}">${kind}</span><span class="update-topic" title="${a.topic}">${a.topic}</span><span class="faint small update-meta" title="${a.moved.length ? `From ${a.moved.join(', ')} to ${a.section}` : ''}">${a.merged.length ? `was ${a.merged.join(', ')}` : a.moved.length ? `to ${a.section}` : a.section}${a.shownSender || a.sender ? ` · Sender ${who(a.shownSender || a.sender)}` : ''}</span></li>`; })}
                ${t.linked.map((l) => html`<li><span class="pill">Linked</span><span class="update-topic">${l.topic}</span><span class="faint small update-meta">${l.section} · also matches ${l.aliases.join(', ')}</span></li>`)}
                ${t.retired.map((r) => html`<li><span class="pill">Older</span><span class="update-topic muted">${r.topic}</span></li>`)}</ul>
            </section>`)}</div>
        <div class="dialog-actions" style="margin-top:18px">
            <button class="btn" data-x="no">Cancel</button>
            <button class="btn primary" data-x="yes" autofocus>Update the sheet</button>
        </div>`, { kind: 'dialog wide' });
    box.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-x]');
        if (!b) return;
        if (b.dataset.x === 'no') { close(); return; }
        if (b.classList.contains('busy')) return;
        b.classList.add('busy');
        b.textContent = 'Updating…';
        const ok = await ctx.ops.updateTopics();
        if (ok) close();
        else { b.classList.remove('busy'); b.textContent = 'Try again'; }
    });
}

function tabView(ctx, t) {
    const me = ctx.me();
    const f = ctx.state.topics.filter;
    const sections = [...new Set([...t.defaults.keys(), ...t.entries.map((e) => e.section)])];
    const open = t.entries.filter((e) => !e.sender).length;
    const mine = t.entries.filter((e) => isMine(e, me)).length;
    const cards = sections.map((sec) => {
        const all = t.entries.filter((e) => e.section === sec);
        const shown = all.filter((e) => FILTERS[f](e, me));
        if (f !== 'all' && !shown.length) return '';
        return sectionCard(t, sec, shown, all.length, me);
    }).filter(Boolean);
    const emptyText = f === 'mine' ? "You're not on any topics in this program yet." : 'Every topic in this program has a Sender.';
    const noTopics = !t.entries.length && !t.defaults.size;
    return html`
        <div class="topic-head">
            <div>
                <h2 class="${tabHue(t.name)}"><span class="tab-dot"></span>${t.name}<button class="btn sm icon-only quiet rename-btn" data-action="rename-program" data-tab="${t.name}" title="Rename program" aria-label="Rename program ${t.name}">${icon('pencil', 'xs')}</button></h2>
                <div class="small muted" style="margin-top:3px">${plural(t.entries.length, 'topic')} · ${open ? html`<span class="text-warn">${open} without a Sender</span>` : 'all have a Sender'}${mine ? ` · you're on ${mine}` : ''}</div>
            </div>
            <div class="row-flex">
                <button class="btn sm" data-action="new-section" data-tab="${t.name}">${icon('plus', 'xs')} New section</button>
                ${segmented('topic-filter', [{ value: 'all', label: 'All' }, { value: 'mine', label: 'Mine' }, { value: 'open', label: 'No Sender' }], f)}
            </div>
        </div>
        <p class="small muted topic-hint">Click a topic to change its Sender or CC. A topic with no Sender of its own uses its section's Sender. “Also matches” lists other names Uplevel uses for the same topic.</p>
        ${cards.length ? cards : noTopics
            ? html`<div class="card"><div class="empty"><div class="empty-glyph gray">${icon('layers')}</div><h3>No topics yet</h3><p>Add a section with <b>New section</b>, then topics in it.</p></div></div>`
            : html`<div class="card"><div class="empty"><div class="empty-glyph">${icon('check')}</div><h3>Nothing here</h3><p>${emptyText}</p></div></div>`}`;
}

function searchView(ctx, q) {
    const me = ctx.me();
    const f = ctx.state.topics.filter;
    const hits = [];
    for (const t of ctx.state.model.tabs) {
        const rows = t.entries.filter((e) => (e.topic.toLowerCase().includes(q) || (e.aliases || []).some((a) => a.toLowerCase().includes(q)) || e.section.toLowerCase().includes(q) || t.name.toLowerCase().includes(q)) && FILTERS[f](e, me));
        if (rows.length) hits.push({ t, rows });
    }
    const n = hits.reduce((a, h) => a + h.rows.length, 0);
    return html`
        <div class="topic-head">
            <div><h2>Results</h2><div class="small muted" style="margin-top:3px">${plural(n, 'topic')} matching “${q}” in ${plural(hits.length, 'program')}</div></div>
            ${segmented('topic-filter', [{ value: 'all', label: 'All' }, { value: 'mine', label: 'Mine' }, { value: 'open', label: 'No Sender' }], f)}
        </div>
        ${hits.length ? hits.map(({ t, rows }) => html`<section class="card flush section-card ${tabHue(t.name)}">
            <div class="section-head"><div class="section-name">${t.name}</div><span class="faint small">${plural(rows.length, 'match', 'matches')}</span></div>
            ${colHead}${rows.map((e) => topicRow(e, me, true))}
        </section>`) : html`<div class="card"><div class="empty"><div class="empty-glyph gray">${icon('search')}</div><h3>No topics found</h3><p>Try part of the name, like “graph” or “agent”.</p></div></div>`}`;
}

export function render(ctx) {
    const s = ctx.state;
    if (!ctx.ready()) return needsSetup(ctx, 'Connect Google to see the topics.');
    const m = s.model;
    const me = ctx.me();
    const ts = s.topics;
    if (ts.tab !== NEW_TAB && (!ts.tab || !m.programTabs.includes(ts.tab))) {
        const withMine = m.tabs.find((t) => t.entries.some((e) => isMine(e, me)));
        ts.tab = (withMine || m.tabs[0] || {}).name || '';
    }
    const fresh = ctx.d.unplaced;
    const freshLow = fresh.some(hasLow);
    const q = ts.query.trim().toLowerCase();
    const groups = groupTabs(m.programTabs);
    const stats = (name) => {
        const t = m.tabs.find((x) => x.name === name);
        return { mine: t.entries.filter((e) => isMine(e, me)).length, open: t.entries.filter((e) => !e.sender).length };
    };
    const t = m.tabs.find((x) => x.name === ts.tab);
    return html`<div class="page">
        <header class="page-head">
            <div>
                <h1 class="title">Topics${helpLink('#how-it-decides-who-emails-whom')}</h1>
                <p class="subtitle">Take the topics you own. Low ratings on a topic become emails in its Sender's Gmail, with the CC list copied.</p>
            </div>
            <div class="row-flex">
                <div class="search">${icon('search', 'sm')}<input class="input" id="topic-search" type="search" placeholder="Search all topics" value="${ts.query}" data-input="topic-search" autocomplete="off" aria-label="Search all topics"></div>
                <button class="btn sm quiet" data-action="topics-refresh" title="Get the latest from the team sheet">${icon('refresh', 'xs')} Refresh</button>
            </div>
        </header>
        ${updateBanner(ctx)}
        ${q || ts.tab !== NEW_TAB ? newTopicsBanner(ctx) : ''}
        <div class="topics-layout">
            <nav class="card tablist" aria-label="Programs">
                <button class="tab-item nt-item ${!q && ts.tab === NEW_TAB ? 'on' : ''}" data-action="pick-tab" data-tab="${NEW_TAB}" title="Topics no program lists yet">
                    <span class="nt-glyph">${icon('layers', 'xs')}</span><span class="name">New topics</span>
                    ${fresh.length ? html`<span class="badge ${freshLow ? 'alert' : ''}" title="${freshLow ? 'Some had low ratings nobody was emailed about' : 'Waiting for a program'}">${fresh.length}</span>` : ''}
                </button>
                ${groups.map((g) => html`<div class="tablist-group">${g.name}</div>${g.items.map((it) => {
                    const st = stats(it.name);
                    return html`<button class="tab-item ${tabHue(it.name)} ${!q && it.name === ts.tab ? 'on' : ''}" data-action="pick-tab" data-tab="${it.name}" title="${it.name}">
                        <span class="tab-dot"></span><span class="name">${it.label}</span>
                        ${st.open ? html`<span class="open-dot" title="${st.open} without a Sender"></span>` : ''}${st.mine ? html`<span class="badge" title="Topics you're on">${st.mine}</span>` : ''}
                    </button>`;
                })}`)}
                <button class="btn sm quiet tablist-add" data-action="new-program">${icon('plus', 'xs')} New program</button>
            </nav>
            <div>${q ? searchView(ctx, q) : ts.tab === NEW_TAB ? newTopicsView(ctx) : t ? tabView(ctx, t) : ''}</div>
        </div>
    </div>`;
}

// ---------- Rename ----------

/**
 * Ask for a new name and save it. check(name): why it can't be used ('' if it can), shown at once.
 * save({name, keep}): does the rename; the dialog stays open ("Renaming…") until it's done, and shows
 * the error, keeping what was typed, if it fails. keep: label of a "keep the old name" box, ticked to start.
 * @returns {Promise<boolean>} true once renamed
 */
export function renameDialog({ title, text, label, value, keep = '', check = () => '', save }) {
    return new Promise((resolve) => {
        let done = false;
        let saving = false;
        const finish = (v) => { if (!done) { done = true; resolve(v); } };
        const { box, close } = openLayer(html`
            <h2 class="dialog-title">${title}</h2>
            ${text ? html`<p class="dialog-text">${text}</p>` : ''}
            <div class="field"><label class="label" for="rn-name">${label}</label>
                <input class="input" id="rn-name" value="${value}" autocomplete="off">
                ${keep ? html`<label class="rn-keep"><input type="checkbox" id="rn-keep" checked><span>${keep}</span></label>` : ''}
                <div class="error-text" id="rn-err" role="alert"></div></div>
            <div class="dialog-actions" style="margin-top:20px">
                <button class="btn" data-x="no">Cancel</button>
                <button class="btn primary" data-x="yes">Rename</button>
            </div>`, { onClose: () => finish(false), canClose: () => !saving });
        const input = box.querySelector('#rn-name');
        const errBox = box.querySelector('#rn-err');
        const btn = box.querySelector('[data-x="yes"]');
        setTimeout(() => { input.focus(); input.select(); }, 50);
        const submit = async () => {
            if (saving) return;
            const name = input.value.replace(/\s+/g, ' ').trim();
            if (!name) { errBox.textContent = 'Type a name.'; return; }
            if (name === value) { close(); return; }
            const problem = check(name);
            if (problem) { errBox.textContent = problem; input.focus(); return; }
            const keepBox = box.querySelector('#rn-keep');
            saving = true;
            errBox.textContent = '';
            btn.classList.add('busy');
            btn.textContent = 'Renaming…';
            try {
                await save({ name, keep: keepBox ? keepBox.checked : false });
                saving = false;
                finish(true);
                close();
            } catch (ex) {
                saving = false;
                btn.classList.remove('busy');
                btn.textContent = 'Rename';
                errBox.textContent = String((ex && ex.message) || ex);
                input.focus();
            }
        };
        box.addEventListener('click', (e) => {
            const b = e.target.closest('[data-x]');
            if (!b || saving) return;
            if (b.dataset.x === 'yes') submit(); else close();
        });
        input.addEventListener('input', () => { errBox.textContent = ''; });
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
    });
}

// ---------- Editor (side sheet) ----------

function openEditor(ctx, t) {
    const me = ctx.me();
    const team = ctx.d.team;
    let cc = [...t.ownCc];
    let focus = 'cc';
    const sectionSender = t.def ? t.def.sender : '';
    const sectionCc = t.def ? t.def.cc : [];

    let saving = false;
    // Changed but not saved? (asked before closing or leaving for another action)
    const dirty = () => {
        const typed = box.querySelector('#ed-cc-input');
        return box.querySelector('#ed-sender').value.trim().toLowerCase() !== t.ownSender
            || cc.join(', ') !== t.ownCc.join(', ') || !!(typed && typed.value.trim());
    };
    const okToLeave = async () => !dirty() || confirmDiscard();
    const { box, close } = openLayer(html`
        <div class="drawer-head">
            <div class="eyebrow">${t.tab} · ${t.section}</div>
            <h2 class="drawer-title">${t.isSection ? `Section: ${t.section}` : t.topic}${!t.isSection ? html`<button class="btn sm quiet rename-btn" data-x="rename" title="Rename this topic">${icon('pencil', 'xs')} Rename</button>` : ''}</h2>
            ${!t.isSection && t.aliases.length ? html`<div class="alias-list"><span class="hint" title="Other names Uplevel uses for this topic: ratings under them come here too">Also matches:</span>${t.aliases.map((a) => html`<span class="token fixed alias-token">${a}<button type="button" data-x="unalias" data-name="${a}" aria-label="Remove ${a}" title="Not this topic: send “${a}” back to New topics">${icon('x', 'xs')}</button></span>`)}</div>` : ''}
            ${t.isSection ? html`<p class="hint" style="margin:6px 0 0">Applies to every topic in this section. A topic's own Sender replaces it; a topic's own CC is added to it.</p>` : ''}
            <button class="btn icon-only quiet drawer-close" data-x="close" aria-label="Close">${icon('x')}</button>
        </div>
        <div class="drawer-body">
            <div class="field">
                <div class="label-row"><label class="label" for="ed-sender">Sender</label><span class="hint">Gets the emails in their Gmail</span></div>
                <input class="input" id="ed-sender" type="email" autocomplete="off" value="${t.ownSender}"
                    placeholder="${!t.isSection && sectionSender ? `Empty = section's Sender (${nameOf(sectionSender)})` : 'name@interviewkickstart.com'}">
                <div class="quick">
                    <button class="btn sm" data-x="sender-me">${icon('user', 'xs')} Me</button>
                    <button class="btn sm quiet" data-x="sender-clear">Clear</button>
                </div>
                <div class="error-text" id="ed-sender-err"></div>
            </div>
            <div class="field">
                <div class="label-row"><span class="label">CC</span><span class="hint">Copied on every email</span></div>
                <div class="tokens" id="ed-cc"></div>
                <div class="quick"><button class="btn sm" data-x="cc-me">${icon('userPlus', 'xs')} Add me</button></div>
                ${!t.isSection && sectionCc.length ? html`<div class="hint">Always copied too, from the section: ${sectionCc.map((e) => (e === me ? 'you' : nameOf(e))).join(', ')}</div>` : ''}
                <div class="error-text" id="ed-cc-err"></div>
            </div>
            <div class="field">
                <span class="label" id="ed-suggest-label" style="font-size:12.5px;color:var(--text-2)">Suggestions for CC</span>
                <div class="suggest" id="ed-suggest"></div>
            </div>
            ${!t.isSection ? html`<div class="field ed-place">
                <div class="label-row"><span class="label">In the wrong place?</span></div>
                <div class="row-flex">
                    <button class="btn sm" data-x="move">${icon('layers', 'xs')} Move to another program or section</button>
                    <button class="btn sm quiet" data-x="send-back" title="Take it out of ${t.tab}; it shows in New topics for everyone">Send back to New topics</button>
                </div>
            </div>` : ''}
        </div>
        <div class="drawer-foot">
            <span class="error-text ed-err" id="ed-err" role="alert"></span>
            <button class="btn" data-x="close">Cancel</button>
            <button class="btn primary" data-x="save">Save</button>
        </div>`, { kind: 'drawer', canClose: () => !saving, confirmClose: okToLeave });

    const senderInput = box.querySelector('#ed-sender');
    const ccBox = box.querySelector('#ed-cc');
    const err = (id, text) => { box.querySelector(id).textContent = text || ''; };

    function renderTokens() {
        mount(ccBox, html`${cc.map((e, i) => html`<span class="token" title="${e}">${avatar(e, 20)}<span>${e === me ? 'You' : nameOf(e)}</span>
            <button type="button" data-x="rm" data-i="${i}" aria-label="Remove ${e}">${icon('x', 'xs')}</button></span>`)}
            <input id="ed-cc-input" type="email" autocomplete="off" placeholder="${cc.length ? 'Add another…' : 'Type an email, press Enter'}">`);
    }
    const ccInput = () => box.querySelector('#ed-cc-input');

    function renderSuggest() {
        const q = (focus === 'sender' ? senderInput.value : (ccInput() ? ccInput().value : '')).trim().toLowerCase();
        const taken = new Set(focus === 'sender' ? [senderInput.value.trim().toLowerCase()] : cc);
        const list = team.filter((e) => !taken.has(e) && (!q || e.includes(q) || nameOf(e).toLowerCase().includes(q))).slice(0, 8);
        box.querySelector('#ed-suggest-label').textContent = focus === 'sender' ? 'Suggestions for Sender' : 'Suggestions for CC';
        mount(box.querySelector('#ed-suggest'), list.length
            ? list.map((e) => html`<button type="button" class="person ${e === me ? 'me' : ''}" data-x="pick" data-email="${e}" title="${e}">${avatar(e)}<span>${e === me ? 'You' : nameOf(e)}</span></button>`)
            : html`<span class="hint">${q ? 'Type the full email address and press Enter.' : 'No suggestions yet.'}</span>`);
    }

    /** Adds whatever is typed in the CC box. Returns false if it isn't a valid email. */
    function addTyped(refocus = true) {
        const input = ccInput();
        const text = input ? input.value.trim() : '';
        if (!text) return true;
        const parts = splitEmails(text);
        const bad = parts.filter((p) => !isEmail(p));
        for (const p of parts.filter(isEmail)) {
            const e = p.toLowerCase();
            if (!cc.includes(e)) cc.push(e);
        }
        renderTokens();
        if (bad.length) {
            ccInput().value = bad.join(', ');
            err('#ed-cc-err', `“${bad.join(', ')}” isn't an email address`);
            return false;
        }
        err('#ed-cc-err', '');
        if (refocus) ccInput().focus();
        renderSuggest();
        return true;
    }

    renderTokens();
    renderSuggest();
    setTimeout(() => (t.isSection || t.ownSender ? ccInput() : senderInput).focus(), 60);

    box.addEventListener('click', async (e) => {
        if (e.target === ccBox) { ccInput().focus(); return; }
        const b = e.target.closest('[data-x]');
        if (!b) return;
        const x = b.dataset.x;
        if (x === 'close') { if (await okToLeave()) close(); }
        else if (x === 'sender-me') { senderInput.value = me; err('#ed-sender-err', ''); focus = 'cc'; renderSuggest(); }
        else if (x === 'sender-clear') { senderInput.value = ''; senderInput.focus(); }
        else if (x === 'cc-me') { if (!cc.includes(me)) cc.push(me); renderTokens(); renderSuggest(); }
        else if (x === 'rm') { cc.splice(Number(b.dataset.i), 1); renderTokens(); renderSuggest(); ccInput().focus(); }
        else if (x === 'pick') {
            const email = b.dataset.email;
            if (focus === 'sender') { senderInput.value = email; err('#ed-sender-err', ''); focus = 'cc'; }
            else { if (!cc.includes(email)) cc.push(email); renderTokens(); ccInput().focus(); }
            renderSuggest();
        } else if (x === 'rename') {
            if (!(await okToLeave())) return;
            const others = new Set(((ctx.state.model.tabs.find((y) => y.name === t.tab) || { entries: [] }).entries)
                .filter((y) => y.section === t.section && y.row !== t.row).map((y) => normKey(y.topic)));
            await renameDialog({
                title: `Rename “${t.topic}”`,
                text: `In ${t.tab} › ${t.section}. Its Sender, CC and Also matches stay.`,
                label: 'Topic name', value: t.topic,
                keep: `Keep getting ratings Uplevel files under “${t.topic}” (added to Also matches)`,
                check: (name) => (others.has(normKey(name)) ? `“${name}” is already a topic in ${t.section}. Pick another name.` : ''),
                save: async ({ name, keep }) => {
                    await ctx.ops.rename({ kind: 'topic', tab: t.tab, old: t.topic, name, keepOld: keep, source: src(t) });
                    close();
                },
            });
        } else if (x === 'move') {
            if (!(await okToLeave())) return;
            close();
            openPlaceDrawer(ctx, { mode: 'move', move: t });
        } else if (x === 'send-back') {
            if (!(await okToLeave())) return;
            const others = t.aliases.length ? ` Its Also matches names (${t.aliases.map((a) => `“${a}”`).join(', ')}) go back with it.` : '';
            const own = t.ownSender || t.ownCc.length
                ? ` Its own ${[t.ownSender ? `Sender (${nameOf(t.ownSender)})` : '', t.ownCc.length ? `CC (${t.ownCc.map(nameOf).join(', ')})` : ''].filter(Boolean).join(' and ')} ${t.ownSender && t.ownCc.length ? 'are' : 'is'} removed from the sheet.`
                : '';
            const ok = await confirmDialog({
                title: `Send “${t.topic}” back to New topics?`,
                message: `It leaves ${t.tab} › ${t.section}, so its low ratings reach nobody until someone places it again (or marks it No emails).${own}${others}`,
                confirm: 'Send back', danger: true,
            });
            if (!ok) return;
            close();
            await ctx.ops.placeTopics({ mode: 'remove', names: [t.topic, ...t.aliases], source: src(t) }).catch((ex) => toast(String(ex.message || ex), 'bad'));
        } else if (x === 'unalias') {
            if (!(await okToLeave())) return;
            const name = b.dataset.name;
            const ok = await confirmDialog({
                title: `“${name}” isn't ${t.topic}?`,
                message: `Ratings under “${name}” stop going to ${t.topic}. It goes back to New topics, where anyone can place it.`,
                confirm: 'Remove the name', danger: true,
            });
            if (!ok) return;
            close();
            await ctx.ops.placeTopics({ mode: 'unalias', names: [name], name, source: src(t) }).catch((ex) => toast(String(ex.message || ex), 'bad'));
        } else if (x === 'save') {
            if (saving) return;
            err('#ed-err', '');
            const sender = senderInput.value.trim().toLowerCase();
            if (sender && !isEmail(sender)) { err('#ed-sender-err', `“${sender}” isn't an email address`); senderInput.focus(); return; }
            if (!addTyped()) return;
            const changes = [];
            if (sender !== t.ownSender) changes.push(cell(t, 'sender', sender));
            if (cc.join(', ') !== t.ownCc.join(', ')) changes.push(cell(t, 'cc', cc.join(', ')));
            if (!changes.length) { close(); return; }
            saving = true;
            b.classList.add('busy');
            b.textContent = 'Saving…';
            try {
                await ctx.ops.saveCells(changes, `Saved ${label(t)}`);
                saving = false;
                close();
            } catch (ex) {
                saving = false;
                b.classList.remove('busy');
                b.textContent = 'Save';
                err('#ed-err', String(ex.message || ex));
            }
        }
    });
    box.addEventListener('focusin', (e) => {
        const f = e.target.id === 'ed-sender' ? 'sender' : e.target.id === 'ed-cc-input' ? 'cc' : null;
        if (f && f !== focus) { focus = f; renderSuggest(); }
    });
    box.addEventListener('input', (e) => {
        if (e.target.id === 'ed-cc-input' && /[,;\s]/.test(e.target.value.trim())) addTyped();
        if (e.target.id === 'ed-cc-input' || e.target.id === 'ed-sender') renderSuggest();
    });
    box.addEventListener('keydown', (e) => {
        if (e.target.id === 'ed-cc-input') {
            if (e.key === 'Enter' || e.key === ',' || e.key === ';') { e.preventDefault(); addTyped(); }
            else if (e.key === 'Backspace' && !e.target.value && cc.length) { cc.pop(); renderTokens(); renderSuggest(); ccInput().focus(); }
        } else if (e.target.id === 'ed-sender' && e.key === 'Enter') {
            e.preventDefault();
            if (!saving) box.querySelector('[data-x="save"]').click();
        }
    });
    box.addEventListener('focusout', (e) => {
        // Typing a full address and clicking away keeps it
        if (e.target.id === 'ed-cc-input' && isEmail(e.target.value.trim())) setTimeout(() => addTyped(false), 120);
    });
}

// ---------- Actions ----------

export function actions(ctx) {
    return {
        ...newTopicActions(ctx),
        'pick-tab': (el) => {
            ctx.state.topics.tab = el.dataset.tab;
            ctx.state.topics.query = '';
            ctx.render();
        },
        'seg:topic-filter': (value) => { ctx.state.topics.filter = value; ctx.render(); },
        'input:topic-search': (el) => {
            ctx.state.topics.query = el.value;
            const pos = el.selectionStart;
            ctx.render();
            const again = document.getElementById('topic-search');
            if (again) { again.focus(); again.setSelectionRange(pos, pos); }
        },
        edit: (el) => openEditor(ctx, target(ctx, el.dataset.tab, el.dataset.row)),
        'topics-refresh': (el) => ctx.ops.reload(el),
        'rename-program': async (el) => {
            const tab = el.dataset.tab;
            await renameDialog({
                title: `Rename the program “${tab}”`,
                text: 'Renames it in the team sheet too. Decisions already made, cohort rules, everyone’s follow-up choices and the KYP topic updates follow the new name.',
                label: 'Program name', value: tab,
                check: (name) => programNameProblem(name, ctx.state.model.programTabs.filter((x) => x !== tab)),
                save: ({ name }) => ctx.ops.rename({ kind: 'program', tab, old: tab, name }),
            });
        },
        'rename-section': async (el) => {
            const { tab, section } = el.dataset;
            const t = ctx.state.model.tabs.find((y) => y.name === tab);
            const sections = t ? [...new Set([...t.defaults.keys(), ...t.entries.map((e) => e.section)])] : [];
            await renameDialog({
                title: `Rename the section “${section}”`,
                text: `In ${tab}. Every topic in it keeps its Sender and CC; decisions already made and cohort rules that name it follow.`,
                label: 'Section name', value: section,
                check: (name) => {
                    const taken = sections.find((x) => normKey(x) === normKey(name) && normKey(x) !== normKey(section));
                    if (taken) return `${tab} already has a section called “${taken}”. Pick another name, or move the topics there.`;
                    return normKey(name) === normKey(OLDER) ? `“${OLDER}” is kept for topics from earlier KYPs. Pick another name.` : '';
                },
                save: ({ name }) => ctx.ops.rename({ kind: 'section', tab, old: section, name }),
            });
        },
        'review-update': () => openUpdateDialog(ctx),
        'dismiss-update': () => ctx.ops.dismissTopicUpdate(),
        take: async (el) => {
            const t = target(ctx, el.dataset.tab, el.dataset.row);
            const me = ctx.me();
            if (t.sender && t.sender !== me) {
                const ok = await confirmDialog({
                    title: `Take over ${t.isSection ? `the ${t.section} section` : `“${t.topic}”`}?`,
                    message: `${nameOf(t.sender)} is the Sender now. You'll become the Sender and get these emails. They'll see the change in their Activity.`,
                    confirm: 'Take over',
                });
                if (!ok) return;
            }
            await busy(el, () => ctx.ops.saveCells([cell(t, 'sender', me)], `You're the Sender for ${label(t)}`, [cell(t, 'sender', t.ownSender)]), 'Saving…');
        },
        'cc-me': async (el) => {
            const t = target(ctx, el.dataset.tab, el.dataset.row);
            const me = ctx.me();
            if (t.ownCc.includes(me)) return;
            await busy(el, () => ctx.ops.saveCells([cell(t, 'cc', [...t.ownCc, me].join(', '))], `You're CC'd on ${label(t)}`, [cell(t, 'cc', t.ownCc.join(', '))]), 'Saving…');
        },
    };
}
