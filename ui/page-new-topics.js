// New topics: Uplevel topic names that no program lists yet (the Unplaced topics tab). Shown in Topics
// for everyone until someone places each one: in a program, in a new program, as another name of a
// topic we have, or as No emails. Also the forms that add programs, sections and topics ahead of time.
import { CATCH_UP_DAYS } from '../lib/config.js';
import { norm, normKey, isEmail, splitEmails } from '../lib/text.js';
import { cohortHint, similarTopics, looksLike, programNameProblem } from '../lib/new-topics.js';
import { programsOf, PLACE_SEP } from '../lib/routing.js';
import { OLDER } from '../lib/topic-sync.js';
import { html, mount, icon, openLayer, nameOf, plural, dateShort, tabHue } from './kit.js';

/** The Topics page's "tab" for this list */
export const NEW_TAB = ':new';

/** Did this new topic have low ratings (that nobody was emailed about)? */
export const hasLow = (u) => (u.lowDates && u.lowDates.length > 0) || u.low > 0 || /had low ratings/i.test(u.note || '');

function lowText(u) {
    if (u.lowDates && u.lowDates.length) return `Low ratings on ${u.lowDates.map(dateShort).join(', ')}`;
    if (u.low) return `${plural(u.low, 'low rating')} in the last run`;
    return 'Had low ratings';
}

const lookAlike = (ctx, u) => looksLike(u.topic, ctx.state.model.tabs);

// ---------- The list ----------

/** On the other Topics views while there are new topics */
export function newTopicsBanner(ctx) {
    const list = ctx.d.unplaced;
    if (!list.length) return '';
    const low = list.filter(hasLow);
    return html`<div class="banner ${low.length ? 'warn' : 'info'} update-banner">
        <div class="row-icon">${icon('layers', 'sm')}</div>
        <div style="flex:1;min-width:0">
            <div class="banner-title">${plural(list.length, 'new topic')} ${list.length === 1 ? "isn't" : "aren't"} in any program</div>
            <div class="banner-text">${low.length ? `${low.length} had low ratings that nobody was emailed about. ` : ''}Place ${list.length === 1 ? 'it' : 'them'} so ratings reach someone.</div>
        </div>
        <button class="btn sm primary" data-action="pick-tab" data-tab="${NEW_TAB}">Review</button>
    </div>`;
}

function topicLine(ctx, u, selected) {
    const like = lookAlike(ctx, u);
    const k = normKey(u.topic);
    const meta = [u.exampleClass, u.cohorts, u.firstSeen && u.firstSeen !== 'setup' ? `First seen ${dateShort(u.firstSeen)}` : 'Listed when the sheet was set up'].filter(Boolean);
    return html`<div class="nt-row">
        <input type="checkbox" class="fu-check" data-change="nt-select" data-topic="${u.topic}" ${selected.has(k) ? 'checked' : ''} aria-label="Select ${u.topic}">
        <div class="nt-main">
            <div class="nt-name"><span class="topic-name">${u.topic}</span>${hasLow(u) ? html`<span class="pill warn">${lowText(u)}</span>` : ''}</div>
            <div class="nt-meta">${meta.join(' · ')}</div>
            ${u.note && !/^had low ratings/i.test(u.note) ? html`<div class="nt-meta faint">${u.note}</div>` : ''}
            ${like ? html`<button class="pill accent nt-like" data-action="nt-place" data-mode="alias" data-topic="${u.topic}" data-tab="${like.tab}" data-row="${like.row}" title="Make “${u.topic}” another name of this topic">${icon('link', 'xs')} Looks like “${like.topic}” · ${like.tab}</button>` : ''}
        </div>
        <div class="nt-actions">
            <button class="btn sm quiet" data-action="nt-place" data-mode="none" data-topic="${u.topic}" title="We don't send feedback emails for this topic">No emails</button>
            <button class="btn sm primary" data-action="nt-place" data-topic="${u.topic}">Place</button>
        </div>
    </div>`;
}

export function newTopicsView(ctx) {
    const d = ctx.d;
    const list = d.unplaced;
    const sel = ctx.state.newTopics.selected;
    for (const k of [...sel]) if (!list.some((u) => normKey(u.topic) === k)) sel.delete(k);
    const low = list.filter(hasLow).length;
    const all = list.length > 0 && list.every((u) => sel.has(normKey(u.topic)));
    return html`
        <div class="topic-head">
            <div>
                <h2><span class="nt-glyph">${icon('layers', 'sm')}</span>New topics</h2>
                <div class="small muted" style="margin-top:3px">${list.length ? `${plural(list.length, 'topic')} in no program` : 'Every rated topic is in a program'}${low ? html` · <span class="text-warn">${low} with low ratings nobody was emailed about</span>` : ''}</div>
            </div>
            <button class="btn sm" data-action="new-program">${icon('plus', 'xs')} New program</button>
        </div>
        <p class="small muted nt-intro">Classes were rated under these Uplevel topic names, but no program lists them, so their low ratings reach nobody. Everyone sees them here until someone places each one. Once placed, low ratings from the last ${CATCH_UP_DAYS} days are drafted on the Sender's next run.</p>
        ${list.length ? html`<section class="card flush nt-list">
            <label class="nt-row head"><input type="checkbox" class="fu-check" data-change="nt-select-all" ${all ? 'checked' : ''} aria-label="Select all"><span>Select several to place them together</span></label>
            ${list.map((u) => topicLine(ctx, u, sel))}
            ${sel.size ? html`<div class="fu-bar"><b>${sel.size} selected</b><div class="spacer"></div>
                <button class="btn sm quiet" data-action="nt-clear">Clear</button>
                <button class="btn sm quiet" data-action="nt-place-selected" data-mode="none">No emails</button>
                <button class="btn sm primary" data-action="nt-place-selected">Place ${plural(sel.size, 'topic')}</button></div>` : ''}
        </section>` : html`<div class="card"><div class="empty"><div class="empty-glyph">${icon('check')}</div><h3>Nothing new</h3><p>When classes are rated under a topic name no program lists, it shows up here for everyone.</p></div></div>`}
        ${d.notEmailed.length ? html`<details class="nt-not">
            <summary>Not emailed (${d.notEmailed.length})</summary>
            <section class="card flush">${d.notEmailed.map((u) => html`<div class="nt-row">
                <span class="fu-check"></span>
                <div class="nt-main"><div class="nt-name"><span class="topic-name">${u.topic}</span></div>
                    <div class="nt-meta">${[u.by ? `Marked by ${u.by === ctx.me() ? 'you' : nameOf(u.by)}` : '', u.on ? dateShort(u.on) : '', u.note].filter(Boolean).join(' · ')}</div></div>
                <div class="nt-actions"><button class="btn sm" data-action="nt-undo" data-topic="${u.topic}" title="Back to New topics">Undo</button></div>
            </div>`)}</section>
        </details>` : ''}`;
}

// ---------- Place / add drawer ----------

/** The program a new topic's cohorts point to (Cohorts tab), to start the form there. */
function programFromCohorts(m, rows) {
    for (const u of rows) {
        const first = String(u.cohorts || '').split(/ \(\d+\)(?:, |$)/)[0];
        const [place] = programsOf(first, m.cohorts.rules);
        if (place) {
            const tab = place.split(PLACE_SEP.trim())[0].trim();
            if (m.programTabs.includes(tab)) return tab;
        }
    }
    return '';
}

const sectionsOf = (m, tab) => {
    const t = m.tabs.find((x) => x.name === tab);
    if (!t) return [];
    return [...new Set([...t.defaults.keys(), ...t.entries.map((e) => e.section)])].filter((s) => normKey(s) !== normKey(OLDER));
};

const typedNames = (text) => [...new Map(String(text || '').split(/[\n;]+/).map(norm).filter(Boolean).map((n) => [normKey(n), n])).values()];

/**
 * opts: {topics: [new topic rows] | [], mode: 'add'|'new'|'alias'|'none', tab, section (':new' for a new one),
 *        target: {tab, row} for alias}. With no topics, names are typed in (adding ahead of time).
 *        {mode: 'move', move: a topic from the Topics editor}: to another program or section.
 */
export function openPlaceDrawer(ctx, opts = {}) {
    const m = ctx.state.model;
    const me = ctx.me();
    const picked = opts.topics || [];
    const moving = opts.move || null;
    const typed = !picked.length && !moving;
    const one = picked.length === 1 ? picked[0] : null;
    const st = {
        mode: opts.mode || 'add',
        tab: (moving && moving.tab) || opts.tab || programFromCohorts(m, picked) || (one && lookAlike(ctx, one) ? lookAlike(ctx, one).tab : '') || m.programTabs[0] || '',
        section: (moving && moving.section) || opts.section || '',
        newSection: '', secSender: '', secCc: '', names: '',
        sender: moving ? moving.ownSender : '', cc: moving ? moving.ownCc.join(', ') : '',
        program: '', programSection: '', cohort: cohortHint(picked.map((u) => u.cohorts)),
        query: '', target: null, reason: '',
    };
    if (opts.target) {
        const t = m.tabs.find((x) => x.name === opts.target.tab);
        const e = t && t.entries.find((x) => x.row === Number(opts.target.row));
        if (e) st.target = e;
    }
    const fixSection = () => {
        const secs = sectionsOf(m, st.tab);
        if (st.section !== ':new' && !secs.some((s) => s === st.section)) st.section = secs[0] || ':new';
    };
    fixSection();

    const names = () => (moving ? [moving.topic] : typed ? typedNames(st.names) : picked.map((u) => u.topic));
    const title = moving ? `Move “${moving.topic}”` : typed
        ? (st.mode === 'new' ? 'New program' : st.section === ':new' ? `New section in ${st.tab}` : `Add topics to ${st.tab}`)
        : one ? one.topic : `Place ${plural(picked.length, 'topic')}`;

    const { box, close } = openLayer(html`
        <div class="drawer-head">
            <div class="eyebrow">${moving ? `Now in ${moving.tab} › ${moving.section}` : typed ? 'Topics' : 'New topic'}</div>
            <h2 class="drawer-title">${title}</h2>
            ${one ? html`<p class="hint" style="margin:6px 0 0">${[one.exampleClass, one.cohorts].filter(Boolean).join(' · ')}</p>` : ''}
            ${picked.length > 1 ? html`<div class="chips" style="margin-top:8px">${picked.map((u) => html`<span class="pill">${u.topic}</span>`)}</div>` : ''}
            <button class="btn icon-only quiet drawer-close" data-x="close" aria-label="Close">${icon('x')}</button>
        </div>
        <div class="drawer-body" id="pd-body"></div>
        <div class="drawer-foot"><span class="error-text pd-err" id="pd-err"></span><button class="btn" data-x="close">Cancel</button><button class="btn primary" data-x="save" id="pd-save">Save</button></div>
        <datalist id="pd-team">${ctx.d.team.map((e) => html`<option value="${e}">${nameOf(e)}</option>`)}</datalist>`, { kind: 'drawer' });
    const body = box.querySelector('#pd-body');
    const errBox = box.querySelector('#pd-err');
    const saveBtn = box.querySelector('#pd-save');
    const fail = (text) => { errBox.textContent = text || ''; };

    const personField = (k, label, hintText, placeholder = 'name@interviewkickstart.com') => html`<div class="field">
        <div class="label-row"><label class="label" for="pd-${k}">${label}</label><span class="hint">${hintText}</span></div>
        <div class="row-flex" style="flex-wrap:nowrap"><input class="input" id="pd-${k}" data-k="${k}" type="email" list="pd-team" autocomplete="off" value="${st[k]}" placeholder="${placeholder}">
            <button class="btn sm" data-x="me" data-k="${k}">${icon('user', 'xs')} Me</button></div>
    </div>`;
    const ccField = (k, label, hintText) => html`<div class="field">
        <div class="label-row"><label class="label" for="pd-${k}">${label}</label><span class="hint">${hintText}</span></div>
        <div class="row-flex" style="flex-wrap:nowrap"><input class="input" id="pd-${k}" data-k="${k}" type="text" list="pd-team" autocomplete="off" value="${st[k]}" placeholder="Emails, separated by commas">
            <button class="btn sm" data-x="add-me" data-k="${k}">${icon('userPlus', 'xs')} Me</button></div>
    </div>`;
    const namesField = (optional) => html`<div class="field">
        <div class="label-row"><label class="label" for="pd-names">Topic names</label><span class="hint">${optional ? 'Optional. ' : ''}One per line, as Uplevel names them</span></div>
        <textarea class="input pd-names" id="pd-names" data-k="names" placeholder="e.g. Claude Code">${st.names}</textarea>
        <div class="hint" id="pd-shared"></div>
    </div>`;

    function modeButtons() {
        if (typed || moving) return '';
        const modes = [
            ['add', 'plus', 'Add to a program'],
            ['new', 'layers', 'New program'],
            ['alias', 'link', 'Same as a topic', picked.length > 1 ? 'One topic at a time' : ''],
            ['none', 'skip', 'No emails needed'],
        ];
        return html`<div class="mode-grid">${modes.map(([v, ic, label, off]) => html`<button type="button" class="mode-btn ${st.mode === v ? 'on' : ''}" data-x="mode" data-v="${v}" ${off ? html`disabled title="${off}"` : ''}>${icon(ic, 'sm')}<span>${label}</span></button>`)}</div>`;
    }

    function addBody() {
        const secs = sectionsOf(m, st.tab);
        const t = m.tabs.find((x) => x.name === st.tab);
        const d = t && st.section !== ':new' ? t.defaults.get(st.section) : null;
        return html`
            <div class="field"><label class="label" for="pd-tab">Program</label>
                <select class="input" id="pd-tab" data-k="tab">${m.programTabs.map((p) => html`<option value="${p}" ${p === st.tab ? 'selected' : ''}>${p}</option>`)}</select></div>
            <div class="field"><label class="label" for="pd-section">Section</label>
                <select class="input" id="pd-section" data-k="section">${secs.map((s) => html`<option value="${s}" ${s === st.section ? 'selected' : ''}>${s}</option>`)}<option value=":new" ${st.section === ':new' ? 'selected' : ''}>New section…</option></select></div>
            ${st.section === ':new' ? html`
                <div class="field"><label class="label" for="pd-newSection">New section name</label><input class="input" id="pd-newSection" data-k="newSection" value="${st.newSection}" placeholder="e.g. SprintUp"></div>
                ${personField('secSender', 'Section Sender', 'Gets the emails of every topic in it')}
                ${ccField('secCc', 'Section CC', 'Copied on every email')}`
            : html`
                <div class="hint pd-section-info">${d ? html`Section Sender: <b>${d.sender ? (d.sender === me ? 'you' : nameOf(d.sender)) : 'none yet'}</b>${d.cc.length ? `, CC ${d.cc.map((e) => (e === me ? 'you' : nameOf(e))).join(', ')}` : ''}` : 'This section has no All topics row, so each topic needs its own Sender.'}</div>
                ${personField('sender', typed ? 'Sender for these topics' : 'Sender for this topic', 'Optional', d && d.sender ? `Empty = section's Sender (${nameOf(d.sender)})` : 'name@interviewkickstart.com')}
                ${ccField('cc', 'Extra CC', 'Optional, added to the section’s')}`}
            ${typed ? namesField(st.section === ':new') : ''}`;
    }

    function newBody() {
        return html`
            <div class="field"><label class="label" for="pd-program">Program name</label>
                <input class="input" id="pd-program" data-k="program" value="${st.program}" placeholder="e.g. SprintUp" autocomplete="off">
                <div class="error-text" id="pd-program-err"></div></div>
            <div class="field"><div class="label-row"><label class="label" for="pd-programSection">First section</label><span class="hint">More can be added later</span></div>
                <input class="input" id="pd-programSection" data-k="programSection" value="${st.programSection}" placeholder="General"></div>
            ${personField('secSender', 'Sender', 'Gets the emails of every topic in the section')}
            ${ccField('secCc', 'CC', 'Copied on every email')}
            <div class="field"><div class="label-row"><label class="label" for="pd-cohort">Cohort names containing</label><span class="hint">Optional</span></div>
                <input class="input" id="pd-cohort" data-k="cohort" value="${st.cohort}" placeholder="e.g. SprintUp" autocomplete="off">
                <div class="hint">When a topic name is in more than one program, learners in cohorts whose Uplevel name contains this go to this program. Saved in the Cohorts tab.</div></div>
            ${typed ? namesField(true) : ''}`;
    }

    function results() {
        const q = st.query.trim().toLowerCase();
        let list;
        if (q) {
            list = [];
            for (const t of m.tabs) for (const e of t.entries) {
                if (e.topic.toLowerCase().includes(q) || (e.aliases || []).some((a) => a.toLowerCase().includes(q)) || t.name.toLowerCase().includes(q)) list.push(e);
            }
            list = list.slice(0, 30);
        } else {
            // Closest names, those in the program the learners' cohorts point to first
            const home = programFromCohorts(m, picked);
            list = one ? similarTopics(one.topic, m.tabs, 6).map((h) => h.entry) : [];
            list = [...list.filter((e) => e.tab === home), ...list.filter((e) => e.tab !== home)].slice(0, 5);
        }
        if (st.target && !list.includes(st.target)) list.unshift(st.target);
        if (!list.length) return html`<div class="hint">${q ? 'No topics found. Try part of the name.' : 'No similar names. Search every program’s topics above.'}</div>`;
        return html`${!q ? html`<div class="hint" style="margin-bottom:6px">Closest names</div>` : ''}${list.map((e) => html`<button type="button" class="pd-pick ${st.target === e ? 'on' : ''}" data-x="pick" data-tab="${e.tab}" data-row="${e.row}">
            <span class="pd-pick-name">${e.topic}</span>
            <span class="pd-pick-sub"><span class="tab-dot ${tabHue(e.tab)}"></span>${e.tab} · ${e.section} · ${e.sender ? (e.sender === me ? 'you' : nameOf(e.sender)) : 'no Sender'}</span>
        </button>`)}`;
    }

    function aliasBody() {
        return html`
            <p class="hint" style="margin:0 0 14px">For a new Uplevel name of a topic we already have. “${one ? one.topic : ''}” is added to that topic's Also matches, so its ratings go to the same Sender and CC.</p>
            <div class="search pd-search">${icon('search', 'sm')}<input class="input" id="pd-query" data-k="query" type="search" placeholder="Search all topics" value="${st.query}" autocomplete="off"></div>
            <div class="pd-results" id="pd-results">${results()}</div>`;
    }

    function noneBody() {
        return html`
            <p class="hint" style="margin:0 0 14px">For topics we don't send feedback emails about, like orientations or events. Their low ratings email nobody and they stop showing as new, for everyone. Anyone can undo this under Not emailed.</p>
            <div class="field"><div class="label-row"><label class="label" for="pd-reason">Reason</label><span class="hint">Optional, saved in the sheet</span></div>
                <input class="input" id="pd-reason" data-k="reason" value="${st.reason}" placeholder="e.g. Orientation, no feedback emails" autocomplete="off"></div>`;
    }

    function saveLabel() {
        const n = names().length;
        if (moving) return 'Move topic';
        if (st.mode === 'new') return 'Create program';
        if (st.mode === 'alias') return 'Link to this topic';
        if (st.mode === 'none') return 'Mark No emails';
        if (typed && st.section === ':new') return n ? `Add section and ${plural(n, 'topic')}` : 'Add section';
        return n > 1 ? `Add ${n} topics` : 'Add topic';
    }

    function sharedNote() {
        const el = box.querySelector('#pd-shared');
        if (!el) return;
        const hits = names().map((n) => [n, m.index.get(normKey(n)) || []]).filter(([, es]) => es.length);
        el.textContent = hits.map(([n, es]) => `“${n}” is also in ${[...new Set(es.map((e) => `${e.tab} › ${e.section}`))].join(', ')}: learners go by their cohort (Cohorts tab).`).join(' ');
    }

    function draw() {
        mount(body, html`${modeButtons()}${st.mode === 'new' ? newBody() : st.mode === 'alias' ? aliasBody() : st.mode === 'none' ? noneBody() : addBody()}`);
        saveBtn.textContent = saveLabel();
        fail('');
        sharedNote();
    }
    draw();

    const emailList = (text) => splitEmails(text).map((e) => e.toLowerCase());
    function checkPeople(senderKey, ccKey) {
        const s = st[senderKey].trim().toLowerCase();
        if (s && !isEmail(s)) throw new Error(`“${s}” isn't an email address`);
        const cc = emailList(st[ccKey]);
        const bad = cc.filter((e) => !isEmail(e));
        if (bad.length) throw new Error(`“${bad.join(', ')}” isn't an email address`);
        return { sender: s, cc };
    }

    function plan() {
        const list = names();
        const base = { mode: st.mode, names: list };
        if (st.mode === 'none') return { ...base, reason: st.reason.trim() };
        if (st.mode === 'alias') {
            if (!st.target) throw new Error('Pick the topic it is another name for.');
            return { ...base, target: { tab: st.target.tab, row: st.target.row, topic: st.target.topic, section: st.target.section } };
        }
        if (st.mode === 'new') {
            const problem = programNameProblem(st.program, m.programTabs);
            if (problem) throw new Error(problem);
            const p = checkPeople('secSender', 'secCc');
            return { ...base, program: { name: norm(st.program), section: norm(st.programSection) || 'General', sender: p.sender, cc: p.cc, topics: list.map((topic) => ({ topic })), cohortText: norm(st.cohort) } };
        }
        if (!st.tab) throw new Error('Pick a program.');
        if (moving && st.section !== ':new' && st.tab === moving.tab && normKey(st.section) === normKey(moving.section)) {
            throw new Error(`It's already in ${moving.tab} › ${moving.section}. Pick another program or section.`);
        }
        // A move keeps its own Sender and CC into a new section; in an existing one, as edited here
        const from = moving ? { source: { tab: moving.tab, row: moving.row, topic: moving.topic, section: moving.section }, sender: moving.ownSender, cc: moving.ownCc } : {};
        if (st.section === ':new') {
            const name = norm(st.newSection);
            if (!name) throw new Error('Type a name for the new section.');
            if (sectionsOf(m, st.tab).some((s) => normKey(s) === normKey(name))) throw new Error(`${st.tab} already has a section called “${name}”. Pick it from the list.`);
            const p = checkPeople('secSender', 'secCc');
            return { ...base, ...from, tab: st.tab, section: name, sectionDefaults: { sender: p.sender, cc: p.cc }, topics: list.map((topic) => ({ topic })) };
        }
        if (!list.length) throw new Error('Type at least one topic name.');
        const p = checkPeople('sender', 'cc');
        return { ...base, ...from, tab: st.tab, section: st.section, sectionDefaults: null, sender: p.sender, cc: p.cc, topics: list.map((topic) => ({ topic, sender: p.sender, cc: p.cc })) };
    }

    box.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-x]');
        if (!b || b.disabled) return;
        const x = b.dataset.x;
        if (x === 'close') close();
        else if (x === 'mode') { st.mode = b.dataset.v; draw(); }
        else if (x === 'me') { st[b.dataset.k] = me; const el = box.querySelector(`#pd-${b.dataset.k}`); if (el) el.value = me; }
        else if (x === 'add-me') {
            const list = emailList(st[b.dataset.k]);
            if (!list.includes(me)) list.push(me);
            st[b.dataset.k] = list.join(', ');
            const el = box.querySelector(`#pd-${b.dataset.k}`);
            if (el) el.value = st[b.dataset.k];
        } else if (x === 'pick') {
            const t = m.tabs.find((y) => y.name === b.dataset.tab);
            st.target = (t && t.entries.find((y) => y.row === Number(b.dataset.row))) || null;
            mount(box.querySelector('#pd-results'), results());
            fail('');
        } else if (x === 'save') {
            if (b.classList.contains('busy')) return;
            let p;
            try { p = plan(); } catch (ex) { fail(ex.message); return; }
            b.classList.add('busy');
            b.textContent = 'Saving…';
            try {
                // The drawer closes once the sheet is written, before any "Run now?" question
                await ctx.ops.placeTopics(p, close);
            } catch (ex) {
                b.classList.remove('busy');
                b.textContent = saveLabel();
                fail(String(ex.message || ex));
            }
        }
    });
    box.addEventListener('input', (e) => {
        const k = e.target.dataset && e.target.dataset.k;
        if (!k) return;
        st[k] = e.target.value;
        if (k === 'query') mount(box.querySelector('#pd-results'), results());
        if (k === 'names') { saveBtn.textContent = saveLabel(); sharedNote(); }
        if (k === 'program') {
            const err = box.querySelector('#pd-program-err');
            if (err) err.textContent = st.program.trim() ? programNameProblem(st.program, m.programTabs) : '';
        }
    });
    box.addEventListener('change', (e) => {
        const k = e.target.dataset && e.target.dataset.k;
        if (k === 'tab') { st.tab = e.target.value; st.section = ''; fixSection(); draw(); }
        if (k === 'section') { st.section = e.target.value; draw(); }
    });
}

// ---------- Actions (merged into the Topics page's) ----------

export function actions(ctx) {
    const rowsFor = (names) => names.map((n) => ctx.d.unplaced.find((u) => normKey(u.topic) === normKey(n))).filter(Boolean);
    return {
        'nt-place': (el) => {
            const topics = rowsFor([el.dataset.topic]);
            if (!topics.length) throw new Error('That topic was placed already. Refresh to see the latest.');
            openPlaceDrawer(ctx, { topics, mode: el.dataset.mode || 'add', target: el.dataset.row ? { tab: el.dataset.tab, row: el.dataset.row } : null });
        },
        'nt-place-selected': (el) => {
            const sel = ctx.state.newTopics.selected;
            const topics = ctx.d.unplaced.filter((u) => sel.has(normKey(u.topic)));
            if (topics.length) openPlaceDrawer(ctx, { topics, mode: el.dataset.mode || 'add' });
        },
        'change:nt-select': (el) => {
            const sel = ctx.state.newTopics.selected;
            const k = normKey(el.dataset.topic);
            if (el.checked) sel.add(k); else sel.delete(k);
            ctx.render();
        },
        'change:nt-select-all': (el) => {
            const sel = ctx.state.newTopics.selected;
            sel.clear();
            if (el.checked) ctx.d.unplaced.forEach((u) => sel.add(normKey(u.topic)));
            ctx.render();
        },
        'nt-clear': () => { ctx.state.newTopics.selected.clear(); ctx.render(); },
        'nt-undo': (el) => ctx.ops.placeTopics({ mode: 'undo', names: [el.dataset.topic] }),
        'new-program': () => openPlaceDrawer(ctx, { mode: 'new' }),
        'new-section': (el) => openPlaceDrawer(ctx, { mode: 'add', tab: el.dataset.tab, section: ':new' }),
        'add-topic': (el) => openPlaceDrawer(ctx, { mode: 'add', tab: el.dataset.tab, section: el.dataset.section }),
    };
}
