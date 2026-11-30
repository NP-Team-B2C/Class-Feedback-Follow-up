import { istTime } from './lib/text.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const open = (hash) => chrome.tabs.create({ url: chrome.runtime.getURL(`dashboard.html#${hash}`) });

function lastRunText(r) {
    if (!r) return '<span class="muted">No runs yet.</span>';
    const when = istTime(Date.parse(r.at));
    if (r.error) return `<div class="error">${esc(when)}: ${esc(r.error)}</div>`;
    const bits = [`<b>${r.drafted.length}</b> ${r.mode === 'send' ? 'email(s) sent' : 'draft(s) created'}`];
    if (r.failed.length) bits.push(`<span class="bad">${r.failed.length} failed</span>`);
    if (r.skipped.length) bits.push(`${r.skipped.length} skipped`);
    return `Last run ${esc(when)}: ${bits.join(', ')}.`;
}

async function refresh() {
    const s = await chrome.runtime.sendMessage({ type: 'status' });
    const ok = (b) => `<span class="dot ${b ? 'ok' : 'no'}"></span>`;
    $('status').innerHTML = [
        `<div>${ok(!!s.google)}Google: ${s.google ? esc(s.google.email) : 'not connected'}</div>`,
        `<div>${ok(!!s.sheetId)}Team sheet: ${s.sheetId ? 'set' : 'not set'}</div>`,
        `<div><span class="dot ${s.mode === 'send' ? 'wait' : 'ok'}"></span>${s.mode === 'send' ? '<b>Sends emails</b> (no review step)' : 'Saves drafts (you send them)'}</div>`,
        `<div><span class="dot ${s.autoRun ? 'ok' : 'wait'}"></span>${s.autoRun ? `Next automatic run: ${esc(istTime(s.nextRun))}` : 'Automatic runs are off'}</div>`,
    ].join('');
    $('progress').hidden = !s.running;
    $('progress').textContent = s.running ? `Running: ${s.progress || 'working'}…` : '';
    $('run').disabled = s.running || !s.google || !s.sheetId;
    $('last').innerHTML = lastRunText(s.lastRun);
    $('run').textContent = s.mode === 'send' ? 'Run now (sends)' : 'Run now';
    $('footnote').textContent = s.mode === 'send'
        ? 'Sending is on: emails go to learners straight away. Change it in the dashboard, Setup.'
        : 'Creates drafts only. Nothing is sent. Review them in your Gmail Drafts.';
    state.mode = s.mode;
    const r = s.lastRun;
    const notes = [];
    if (!s.google || !s.sheetId) notes.push('<a href="#" data-go="setup">Finish setup</a> to start.');
    if (r && r.pendingDecisions && r.pendingDecisions.forMe) notes.push(`<a href="#" data-go="decisions">${r.pendingDecisions.forMe} class(es) need you to pick a tab</a>`);
    if (r && r.noSender && r.noSender.length) notes.push(`<a href="#" data-go="run">${r.noSender.length} topic(s) with low ratings have no Sender</a>`);
    $('attention').innerHTML = notes.map((n) => `<div class="small">${n}</div>`).join('');
}

document.addEventListener('click', (e) => {
    const go = e.target.closest('[data-go]');
    if (go) { e.preventDefault(); open(go.dataset.go); }
});
$('open').addEventListener('click', () => open('topics'));
const state = { mode: 'draft' };
$('run').addEventListener('click', async () => {
    if (state.mode === 'send' && !confirm('Sending is on: this run will send the emails to learners now. Continue?')) return;
    const r = await chrome.runtime.sendMessage({ type: 'run' });
    if (r && r.error) $('last').innerHTML = `<div class="error">${esc(r.error)}</div>`;
    refresh();
});

refresh();
setInterval(refresh, 1000);
