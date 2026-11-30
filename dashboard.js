import { GOOGLE_CLIENT_ID, ALL_TOPICS, DEFAULT_SETTINGS, UPLEVEL_URL, METABASE_URL } from './lib/config.js';
import { connect, disconnect, currentAccount, sheetsApi, sheetIdFrom } from './lib/google.js';
import { createSites } from './lib/sites.js';
import { SheetStore } from './lib/sheet.js';
import { normKey, isEmail, splitEmails, istTime, prettyDate } from './lib/text.js';
import { checkTemplate, fillTemplate } from './lib/template.js';
import { myRoles, diffRoles, absorbOwnChange } from './lib/roles.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const local = (keys) => chrome.storage.local.get(keys);
const save = (obj) => chrome.storage.local.set(obj);

const state = { me: null, sheetId: '', store: null, model: null, personal: {}, tab: '' };

// ---------- helpers ----------

function showError(e) {
    const box = $('global-error');
    if (!e) { box.hidden = true; return; }
    box.textContent = String((e && e.message) || e);
    box.hidden = false;
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function guard(fn) {
    showError(null);
    try { return await fn(); } catch (e) { showError(e); return undefined; }
}

function showSection(name) {
    const s = ['setup', 'topics', 'decisions', 'run', 'template', 'changes'].includes(name) ? name : 'topics';
    document.querySelectorAll('section').forEach((el) => { el.hidden = el.id !== `s-${s}`; });
    document.querySelectorAll('#nav a').forEach((a) => a.classList.toggle('active', a.dataset.s === s));
}

const ready = () => state.me && state.sheetId;

async function getPersonal() {
    const { personal } = await local('personal');
    state.personal = personal || {};
    return state.personal;
}
async function savePersonal(changes) {
    const next = { ...(await getPersonal()), ...changes };
    await save({ personal: next });
    state.personal = next;
    return next;
}
const sendMode = () => state.personal.mode === 'send';
const SEND_WARNING = 'Runs will SEND the emails to learners straight from your Gmail, with no review step. Scheduled runs (Monday 10:00, Friday 12:00 IST) will send too. Continue?';
const sheetUrl = (id) => `https://docs.google.com/spreadsheets/d/${id}/edit`;

// ---------- setup ----------

async function renderSetup() {
    const { clientId, autoRun } = await local(['clientId', 'autoRun']);
    $('client-card').hidden = !!GOOGLE_CLIENT_ID;
    $('client-id').value = clientId || '';
    $('redirect-uri').textContent = chrome.identity.getRedirectURL();

    $('google-state').innerHTML = state.me
        ? `<div class="row"><span class="dot ok"></span>Connected as <b>${esc(state.me.email)}</b><button id="reconnect">Switch account</button><button id="disconnect" class="link">Disconnect</button></div>`
        : '<div class="row"><span class="dot no"></span>Not connected <button class="primary" id="connect">Connect Google</button></div>';
    $('who').textContent = state.me ? state.me.email : '';

    $('sheet-input').value = state.sheetId ? sheetUrl(state.sheetId) : '';
    $('sheet-state').innerHTML = state.sheetId
        ? `<span class="dot ok"></span>${state.model ? `<b>${esc(state.model.title)}</b>, ${state.model.programTabs.length} program tabs. ` : ''}<a href="${sheetUrl(state.sheetId)}" target="_blank">Open the sheet</a>`
        : '<span class="dot no"></span>Not set';

    $('auto-run').checked = autoRun !== false;
    await getPersonal();
    document.querySelectorAll('input[name=mode]').forEach((r) => { r.checked = r.value === (sendMode() ? 'send' : 'draft'); });
    $('mode-state').innerHTML = sendMode()
        ? '<span class="dot wait"></span><b>Sending is on.</b> Learners get the email without you reviewing it.'
        : '<span class="dot ok"></span>Drafts: nothing is sent until you send it from Gmail.';
    const st = await chrome.runtime.sendMessage({ type: 'status' });
    $('next-run').textContent = autoRun !== false ? `Next automatic run: ${istTime(st.nextRun)}` : 'Automatic runs are off.';
}

document.addEventListener('click', async (e) => {
    if (e.target.id === 'connect' || e.target.id === 'reconnect') {
        await guard(async () => {
            state.me = await connect();
            await afterAccountOrSheetChange();
        });
    }
    if (e.target.id === 'disconnect') {
        await disconnect();
        state.me = null;
        await afterAccountOrSheetChange();
    }
});

$('save-client').addEventListener('click', async () => {
    const v = $('client-id').value.trim();
    if (v && !/\.apps\.googleusercontent\.com$/.test(v)) return showError('That does not look like a Google OAuth client ID (it ends in .apps.googleusercontent.com).');
    await save({ clientId: v });
    showError(null);
    renderSetup();
});

$('save-sheet').addEventListener('click', () => guard(async () => {
    const id = sheetIdFrom($('sheet-input').value);
    if (!id) throw new Error('Paste the full link of the team sheet (it contains /spreadsheets/d/…).');
    await save({ sheetId: id });
    state.sheetId = id;
    await afterAccountOrSheetChange();
}));

$('create-sheet').addEventListener('click', () => guard(async () => {
    if (!state.me) throw new Error('Connect Google first.');
    if (state.sheetId && !confirm('You already have a team sheet set. Create a new one anyway?')) return;
    if (!confirm('Create the team sheet in your Google Drive? Only one person on the team should do this.')) return;
    $('create-sheet').disabled = true;
    $('create-sheet').textContent = 'Creating…';
    try {
        const seed = await (await fetch(chrome.runtime.getURL('seed/topics.json'))).json();
        const id = await SheetStore.create(sheetsApi, seed, state.me.email);
        await save({ sheetId: id });
        state.sheetId = id;
        await afterAccountOrSheetChange();
        alert('Team sheet created. Next: open it, share it with the team as editors, and add the edit-log script (docs/SETUP.md, step 5).');
    } finally {
        $('create-sheet').disabled = false;
        $('create-sheet').textContent = 'Create team sheet';
    }
}));

$('check-sites').addEventListener('click', async () => {
    $('sites-state').textContent = 'Checking…';
    const sites = createSites();
    const out = [];
    try {
        try { await sites.metabase.check(); out.push('<span class="dot ok"></span>Metabase OK'); } catch (e) {
            out.push(`<span class="dot no"></span>Metabase: not signed in. <a href="${METABASE_URL}" target="_blank">Sign in</a>`);
        }
        try { await sites.uplevel.check(); out.push('<span class="dot ok"></span>Uplevel OK'); } catch (e) {
            out.push(`<span class="dot no"></span>Uplevel: not signed in. <a href="${UPLEVEL_URL}" target="_blank">Sign in</a>`);
        }
    } finally {
        await sites.close();
    }
    $('sites-state').innerHTML = out.join(' &nbsp; ');
});

document.querySelectorAll('input[name=mode]').forEach((radio) => radio.addEventListener('change', async () => {
    const mode = radio.value;
    if (mode === 'send' && !confirm(SEND_WARNING)) {
        renderSetup();
        return;
    }
    await savePersonal({ mode });
    renderSetup();
    renderRun();
}));

$('auto-run').addEventListener('change', async () => {
    await save({ autoRun: $('auto-run').checked });
    renderSetup();
});

async function afterAccountOrSheetChange() {
    state.store = ready() ? new SheetStore(sheetsApi, state.sheetId, state.me.email) : null;
    state.model = null;
    if (state.store) await guard(reload);
    await renderSetup();
    renderAll();
}

// ---------- data ----------

const snap = (roles) => ({ email: state.me.email, sheetId: state.sheetId, roles });

async function reload() {
    state.model = await state.store.load();
    const { snapshot } = await local('snapshot');
    if (!snapshot || snapshot.email !== state.me.email || snapshot.sheetId !== state.sheetId) {
        await save({ snapshot: snap(myRoles(state.model.tabs, state.me.email)) });
    }
}

function renderAll() {
    renderTopics();
    renderDecisions();
    renderTemplate();
    renderChanges();
    renderRun();
}

const needSetup = (el) => { el.innerHTML = '<p class="muted">Finish <a href="#setup">Setup</a> first: connect Google and set the team sheet.</p>'; };

// ---------- my topics ----------

function tabModel(name) {
    return state.model && state.model.tabs.find((t) => t.name === name);
}

function renderTopics() {
    const box = $('topics-table');
    if (!ready() || !state.model) return needSetup(box);
    const sel = $('tab-select');
    const names = state.model.programTabs;
    if (!state.tab || !names.includes(state.tab)) state.tab = names[0] || '';
    sel.innerHTML = names.map((n) => `<option ${n === state.tab ? 'selected' : ''}>${esc(n)}</option>`).join('');
    const t = tabModel(state.tab);
    if (!t) { box.innerHTML = '<p class="muted">No program tabs in the sheet yet.</p>'; return; }

    const me = state.me.email;
    const onlyMine = $('only-mine').checked;
    const sections = [...new Set([...t.defaults.keys(), ...t.entries.map((e) => e.section)])];
    const who = (email, mine) => (email ? `<span class="pill ${mine ? 'me' : ''}">${esc(email)}</span>` : '<span class="muted">none</span>');
    const ccList = (list) => (list.length ? list.map((x) => who(x, x === me)).join(' ') : '<span class="muted">none</span>');

    let html = '<table><thead><tr><th style="width:34%">Topic</th><th>Sender</th><th>CC</th><th style="width:250px"></th></tr></thead><tbody>';
    for (const s of sections) {
        const d = t.defaults.get(s);
        const entries = t.entries.filter((e) => e.section === s && (!onlyMine || e.sender === me || e.cc.includes(me)));
        if (onlyMine && !entries.length) continue;
        html += `<tr class="section"><td colspan="4">${esc(s)}</td></tr>`;
        if (d) {
            html += `<tr data-row="${d.row}" data-section="${esc(s)}" data-topic="${esc(ALL_TOPICS)}">
                <td><b>All topics</b> <span class="small muted">(section default)</span></td>
                <td>${who(d.sender, d.sender === me)}</td><td>${ccList(d.cc)}</td>
                <td>${actions(d.sender === me, d.sender === me, d.cc.includes(me))}</td></tr>`;
        }
        for (const e of entries) {
            const senderCell = e.senderInherited
                ? `<span class="inherited">${who(e.sender, e.sender === me)} from All topics</span>`
                : who(e.sender, e.sender === me);
            html += `<tr data-row="${e.row}" data-section="${esc(s)}" data-topic="${esc(e.topic)}">
                <td>${esc(e.topic)}</td><td>${senderCell}</td><td>${ccList(e.cc)}</td>
                <td>${actions(e.ownSender === me, e.sender === me, e.ownCc.includes(me))}</td></tr>`;
        }
    }
    box.innerHTML = `${html}</tbody></table>`;
}

/** ownSender: I'm in this row's own Sender cell; effectiveSender: I'm the Sender either way. */
function actions(ownSender, effectiveSender, ownCc) {
    return [
        effectiveSender ? '' : '<button class="link" data-act="sender">Me as Sender</button>',
        ownCc ? '' : '<button class="link" data-act="cc">Add me to CC</button>',
        ownSender || ownCc ? '<button class="link" data-act="remove">Remove me</button>' : '',
        '<button class="link" data-act="edit">Edit</button>',
    ].join('');
}

function rowCells(tr) {
    const t = tabModel(state.tab);
    const row = Number(tr.dataset.row);
    const topic = tr.dataset.topic;
    if (normKey(topic) === normKey(ALL_TOPICS)) {
        const d = t.defaults.get(tr.dataset.section);
        return { row, section: tr.dataset.section, topic, sender: d.sender, cc: d.cc };
    }
    const e = t.entries.find((x) => x.row === row);
    return { row, section: tr.dataset.section, topic, sender: e.ownSender, cc: e.ownCc, inheritedSender: e.senderInherited ? e.sender : '' };
}

async function setCell(cells, field, value) {
    await state.store.setTopicCell({ tab: state.tab, row: cells.row, section: cells.section, topic: cells.topic, field, value });
}

/** Reload after my own edits, without listing them under "What changed for you". */
async function reloadAfterMyEdit(rolesBefore) {
    await reload();
    const { snapshot } = await local('snapshot');
    const after = myRoles(state.model.tabs, state.me.email);
    await save({ snapshot: snap(absorbOwnChange(snapshot && snapshot.roles, rolesBefore, after)) });
    renderAll();
}

$('topics-table').addEventListener('click', (ev) => {
    const btn = ev.target.closest('button[data-act]');
    if (!btn) return;
    const tr = btn.closest('tr');
    guard(async () => {
        const me = state.me.email;
        const rolesBefore = myRoles(state.model.tabs, me);
        const c = rowCells(tr);
        const act = btn.dataset.act;
        if (act === 'sender') {
            if (c.sender && c.sender !== me && !confirm(`${c.sender} is the Sender for "${c.topic}". Make yourself the Sender instead? They'll see this change.`)) return;
            await setCell(c, 'sender', me);
        } else if (act === 'cc') {
            await setCell(c, 'cc', [...c.cc, me].join(', '));
        } else if (act === 'remove') {
            if (c.sender === me) await setCell(c, 'sender', '');
            if (c.cc.includes(me)) await setCell(c, 'cc', c.cc.filter((x) => x !== me).join(', '));
        } else if (act === 'edit') {
            const s = prompt(`Sender for "${c.topic}" (one email; leave empty to ${normKey(c.topic) === normKey(ALL_TOPICS) ? 'have no section default' : "use the section's Sender"})`, c.sender);
            if (s === null) return;
            if (s.trim() && !isEmail(s.trim())) throw new Error(`"${s}" is not an email address`);
            const cc = prompt(`CC for "${c.topic}" (emails separated by commas)`, c.cc.join(', '));
            if (cc === null) return;
            const bad = splitEmails(cc).filter((x) => !isEmail(x));
            if (bad.length) throw new Error(`Not email addresses: ${bad.join(', ')}`);
            if (s.trim().toLowerCase() !== c.sender) await setCell(c, 'sender', s.trim().toLowerCase());
            const newCc = splitEmails(cc).map((x) => x.toLowerCase()).join(', ');
            if (newCc !== c.cc.join(', ')) await setCell(c, 'cc', newCc);
        }
        await reloadAfterMyEdit(rolesBefore);
    });
});

$('tab-select').addEventListener('change', () => { state.tab = $('tab-select').value; renderTopics(); });
$('only-mine').addEventListener('change', renderTopics);
$('reload-topics').addEventListener('click', () => guard(async () => { await reload(); renderAll(); }));
$('claim-tab').addEventListener('click', () => guard(async () => {
    const t = tabModel(state.tab);
    if (!t) return;
    const me = state.me.email;
    const taken = [...t.defaults.entries()].filter(([, d]) => d.sender && d.sender !== me);
    const msg = taken.length
        ? `Make yourself the Sender on every section of "${state.tab}" that has no Sender yet? (${taken.length} section(s) already have someone else and will be left as they are.)`
        : `Make yourself the Sender for every section of "${state.tab}"?`;
    if (!confirm(msg)) return;
    const rolesBefore = myRoles(state.model.tabs, me);
    for (const [section, d] of t.defaults.entries()) {
        if (!d.sender) await setCell({ row: d.row, section, topic: ALL_TOPICS }, 'sender', me);
    }
    await reloadAfterMyEdit(rolesBefore);
}));

// ---------- decisions ----------

function senderOf(tab, topic) {
    const list = (state.model.index.get(normKey(topic)) || []);
    const e = list.find((x) => normKey(x.tab) === normKey(tab));
    return e ? e.sender : '';
}

function renderDecisions() {
    const pendingBox = $('pending');
    const decidedBox = $('decided');
    if (!ready() || !state.model) { needSetup(pendingBox); decidedBox.innerHTML = ''; return; }
    const me = state.me.email;
    const list = state.model.decisions.list;
    const pending = list.filter((d) => !d.tab);
    let forMe = 0;
    pendingBox.innerHTML = pending.length ? `<table><thead><tr><th>Class</th><th>Topic</th><th>Learners' cohorts</th><th>Belongs to</th></tr></thead><tbody>${pending.map((d) => {
        const cands = d.candidates.split(',').map((x) => x.trim()).filter(Boolean);
        const mine = cands.some((t) => senderOf(t, d.topic) === me);
        if (mine) forMe++;
        return `<tr data-class="${esc(d.className)}"><td>${esc(d.className)}${mine ? ' <span class="pill me">waiting for you</span>' : ''}</td><td>${esc(d.topic)}</td><td class="small">${esc(d.cohorts)}</td>
            <td>${cands.map((t) => `<button data-decide="${esc(t)}">${esc(t)}</button> <span class="small muted">${esc(senderOf(t, d.topic) || 'no Sender')}</span><br>`).join('')}</td></tr>`;
    }).join('')}</tbody></table>` : '<p class="muted">Nothing waiting.</p>';

    const decided = list.filter((d) => d.tab).slice(-50).reverse();
    const tabs = state.model.programTabs;
    decidedBox.innerHTML = decided.length ? `<table><thead><tr><th>Class</th><th>Tab</th><th>Decided by</th><th></th></tr></thead><tbody>${decided.map((d) => `
        <tr data-class="${esc(d.className)}"><td>${esc(d.className)}</td><td>${esc(d.tab)}</td><td class="small">${esc(d.decidedBy)}<br>${d.decidedAt ? esc(istTime(Date.parse(d.decidedAt))) : ''}</td>
        <td><select data-change>${['', ...tabs].map((t) => `<option value="${esc(t)}">${t ? esc(t) : 'Change to…'}</option>`).join('')}</select></td></tr>`).join('')}</tbody></table>`
        : '<p class="muted">None yet.</p>';

    const badge = $('count-decisions');
    badge.hidden = !forMe;
    badge.textContent = forMe;
}

$('pending').addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-decide]');
    if (!b) return;
    guard(async () => {
        await state.store.decide(b.closest('tr').dataset.class, b.dataset.decide);
        await reload();
        renderAll();
    });
});

$('decided').addEventListener('change', (ev) => {
    const s = ev.target.closest('select[data-change]');
    if (!s || !s.value) return;
    const cls = s.closest('tr').dataset.class;
    if (!confirm(`Move "${cls}" to "${s.value}"? Future low ratings for this class will go to that tab's Sender.`)) { s.value = ''; return; }
    guard(async () => {
        await state.store.decide(cls, s.value);
        await reload();
        renderAll();
    });
});

// ---------- runs ----------

function list(items, fmt) {
    return items.length ? `<ul class="plain">${items.map((x) => `<li>${fmt(x)}</li>`).join('')}</ul>` : '<span class="muted">none</span>';
}

const studentLink = (id) => `<a href="${UPLEVEL_URL}/update_student/${encodeURIComponent(id)}/" target="_blank">student ${esc(id)}</a>`;

async function renderRun() {
    const st = await chrome.runtime.sendMessage({ type: 'status' });
    if (state.wasRunning && !st.running && state.store) {
        // A run just finished: it may have added decisions or unplaced topics
        state.wasRunning = false;
        await guard(reload);
        renderTopics();
        renderDecisions();
        renderChanges();
    }
    state.wasRunning = st.running;
    $('run-now').disabled = st.running || !ready();
    $('run-progress').hidden = !st.running;
    $('run-progress').textContent = st.running ? `Running: ${st.progress || 'working'}…` : '';
    await getPersonal();
    $('run-now').textContent = sendMode() ? 'Run now (sends emails)' : 'Run now';
    if (state.me) {
        $('gmail-link').href = `https://mail.google.com/mail/?authuser=${encodeURIComponent(state.me.email)}#${sendMode() ? 'sent' : 'drafts'}`;
        $('gmail-link').textContent = sendMode() ? 'Open my Gmail Sent' : 'Open my Gmail Drafts';
    }
    const r = st.lastRun;
    const box = $('run-summary');
    if (!r) { box.innerHTML = '<p class="muted">No runs yet. Click Run now to try it.</p>'; return; }
    let html = `<p><b>Last run:</b> ${esc(istTime(Date.parse(r.at)))} (${r.trigger === 'schedule' ? 'scheduled' : 'Run now'}, ${r.mode === 'send' ? 'sending' : 'drafts'})${r.from ? `, classes from ${esc(prettyDate(r.from))} to ${esc(prettyDate(r.to))}` : ''}</p>`;
    if (r.error) html += `<div class="error">${esc(r.error)}</div>`;
    if (r.ratings != null && !r.error) {
        html += `<p class="small">${r.ratings} ratings, ${r.low} low. Yours: ${r.mine} (${r.alreadyDone} already done). Other people's: ${r.others}.</p>`;
    }
    html += `<h3>${r.mode === 'send' ? 'Emails sent' : 'Drafts created'} (${r.drafted.length})</h3>${list(r.drafted, (d) => `${esc(d.className)}, ${esc(prettyDate(d.date))}: ${studentLink(d.studentId)}${d.cc ? ` <span class="small muted">+${d.cc} CC</span>` : ''}`)}`;
    if (r.failed.length) html += `<h3 class="bad">Failed (${r.failed.length}), retried on the next run</h3>${list(r.failed, (d) => `${esc(d.className)}: ${studentLink(d.studentId)}: ${esc(d.reason)}`)}`;
    if (r.skipped.length) html += `<h3>Skipped (${r.skipped.length})</h3>${list(r.skipped, (d) => `${esc(d.className)}: ${studentLink(d.studentId)}: ${esc(d.reason)}`)}`;
    if (r.noSender && r.noSender.length) html += `<h3 class="warn">Low ratings on topics with no Sender (${r.noSender.length})</h3>${list(r.noSender, (d) => `${esc(d.topic)} <span class="small muted">in ${esc(d.tab)}</span>`)}`;
    if (r.pendingDecisions && r.pendingDecisions.waiting) html += `<p class="warn">${r.pendingDecisions.waiting} class(es) wait for a tab decision. <a href="#decisions">Decide</a></p>`;
    if (r.unplacedAdded && r.unplacedAdded.length) html += `<h3 class="warn">New topics not in any tab</h3>${list(r.unplacedAdded, esc)}`;
    if (r.problems && r.problems.length) html += `<h3>Problems</h3>${list(r.problems, esc)}`;
    box.innerHTML = html;
}

$('run-now').addEventListener('click', async () => {
    await getPersonal();
    if (sendMode() && !confirm('Sending is on: this run will send the emails to learners now. Continue?')) return;
    const r = await chrome.runtime.sendMessage({ type: 'run' });
    if (r && r.error) showError(r.error);
    renderRun();
});

// ---------- template ----------

const SAMPLE = {
    first_name: 'Asha', full_name: 'Asha Rao', class_name: 'Live Dynamic Programming with Priya',
    class_date: '28 Nov 2026', topic: 'Dynamic Programming', low_areas: 'how relevant the content was and how interactive the session was',
};

async function renderTemplate() {
    await getPersonal();
    const team = state.model ? state.model.settings : DEFAULT_SETTINGS;
    $('team-template').textContent = `Subject: ${team.subject}\n\n${team.body}`;
    const own = state.personal.template;
    $('use-own').checked = !!(own && own.subject);
    $('own-subject').value = own ? own.subject : team.subject;
    $('own-body').value = own ? own.body : team.body;
    $('sender-name').value = state.personal.senderName || '';
    preview();
}

function preview() {
    const team = state.model ? state.model.settings : DEFAULT_SETTINGS;
    const useOwn = $('use-own').checked;
    const subject = useOwn ? $('own-subject').value : team.subject;
    const body = useOwn ? $('own-body').value : team.body;
    const values = { ...SAMPLE, sender_name: $('sender-name').value.trim() || (state.me && state.me.name) || 'Your name' };
    const unknown = checkTemplate(subject, body);
    $('preview').textContent = unknown.length
        ? `Unknown placeholder(s): ${unknown.map((k) => `{${k}}`).join(', ')}`
        : `Subject: ${fillTemplate(subject, values)}\n\n${fillTemplate(body, values)}`;
}

['use-own', 'own-subject', 'own-body', 'sender-name'].forEach((id) => $(id).addEventListener('input', preview));
$('use-own').addEventListener('change', preview);
$('copy-team').addEventListener('click', () => {
    const team = state.model ? state.model.settings : DEFAULT_SETTINGS;
    $('own-subject').value = team.subject;
    $('own-body').value = team.body;
    $('use-own').checked = true;
    preview();
});
$('save-template').addEventListener('click', () => guard(async () => {
    const useOwn = $('use-own').checked;
    const subject = $('own-subject').value.trim();
    const body = $('own-body').value;
    if (useOwn) {
        const unknown = checkTemplate(subject, body);
        if (unknown.length) throw new Error(`Unknown placeholder(s): ${unknown.map((k) => `{${k}}`).join(', ')}`);
        if (!subject || !body.trim()) throw new Error('Subject and body are both needed.');
    }
    await savePersonal({ senderName: $('sender-name').value.trim(), template: useOwn ? { subject, body } : null });
    $('template-state').textContent = 'Saved.';
    setTimeout(() => { $('template-state').textContent = ''; }, 2000);
}));

// ---------- what changed ----------

async function renderChanges() {
    const diffBox = $('my-diff');
    if (!ready() || !state.model) {
        needSetup(diffBox);
        ['recent', 'problems', 'unplaced'].forEach((id) => { $(id).innerHTML = ''; });
        return;
    }
    const me = state.me.email;
    const { snapshot } = await local('snapshot');
    const now = myRoles(state.model.tabs, me);
    const diffs = diffRoles(snapshot ? snapshot.roles : now, now);
    const label = (r) => (r ? `<b>${r}</b>` : 'nothing');
    diffBox.innerHTML = diffs.length
        ? list(diffs, (d) => `${esc(d.topic)} <span class="small muted">in ${esc(d.tab)}</span>: ${label(d.from)} → ${label(d.to)}`)
        : '<p class="muted">No changes to your topics since you last checked.</p>';
    const badge = $('count-changes');
    badge.hidden = !diffs.length;
    badge.textContent = diffs.length;

    const recent = state.model.changes.filter((c) => c.who !== me).slice(-40).reverse();
    $('recent').innerHTML = recent.length ? `<table><thead><tr><th>When</th><th>Who</th><th>Where</th><th>Old → New</th><th>Via</th></tr></thead><tbody>${recent.map((c) => {
        const mentionsMe = `${c.old} ${c.new}`.toLowerCase().includes(me);
        return `<tr${mentionsMe ? ' style="background:#fffbe8"' : ''}><td class="small">${esc(c.time ? istTime(Date.parse(c.time)) : '')}</td><td class="small">${esc(c.who)}</td><td>${esc(c.tab)}${c.where ? `<br><span class="small muted">${esc(c.where)}</span>` : ''}</td><td class="small">${esc(c.old || '∅')} → ${esc(c.new || '∅')}</td><td class="small">${esc(c.via)}</td></tr>`;
    }).join('')}</tbody></table>` : '<p class="muted">No edits by others yet.</p>';

    const probs = state.model.problems;
    $('problems').innerHTML = probs.length ? list(probs, (p) => `<b>${esc(p.tab)}</b>${p.row ? ` row ${p.row}` : ''}: ${esc(p.message)}`) : '<p class="muted">None.</p>';
    const un = state.model.unplaced.list;
    $('unplaced').innerHTML = un.length ? `<table><thead><tr><th>Topic</th><th>Example class</th><th>Cohorts</th><th>Note</th></tr></thead><tbody>${un.map((u) => `<tr><td>${esc(u.topic)}</td><td class="small">${esc(u.exampleClass)}</td><td class="small">${esc(u.cohorts)}</td><td class="small muted">${esc(u.note)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">None.</p>';
}

$('ack-changes').addEventListener('click', async () => {
    if (!ready() || !state.model) return;
    await save({ snapshot: snap(myRoles(state.model.tabs, state.me.email)) });
    renderChanges();
});

// ---------- start ----------

window.addEventListener('hashchange', () => showSection(location.hash.slice(1)));

(async function init() {
    showSection(location.hash.slice(1) || 'topics');
    const { sheetId } = await local('sheetId');
    state.sheetId = sheetId || '';
    state.me = await currentAccount();
    if (!ready()) showSection('setup');
    await afterAccountOrSheetChange();
    setInterval(renderRun, 2000);
}());
