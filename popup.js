import { html, mount, icon, whenLong, whenShort, relative, plural } from './ui/kit.js';

const $ = (id) => document.getElementById(id);
/** Show the dashboard at a page: the tab already open if there is one (one tab, one Update), else a new one */
async function open(route) {
    const base = chrome.runtime.getURL('dashboard.html');
    const url = `${base}#${route}`;
    const [tab] = await chrome.tabs.query({ url: `${base}*` }).catch(() => []);
    if (tab) {
        await chrome.tabs.update(tab.id, { url, active: true });
        if (tab.windowId != null) await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
    } else {
        await chrome.tabs.create({ url });
    }
}
let confirming = false;
let last = '';

function attention(s) {
    const r = s.lastRun;
    const items = [];
    if (!s.google || !s.sheetId) items.push({ icon: 'sliders', kind: 'warn', title: 'Finish setup', sub: 'Connect your Google account', go: 'overview' });
    if (r && r.pendingDecisions && r.pendingDecisions.forMe) items.push({ icon: 'signpost', kind: 'warn', title: `${plural(r.pendingDecisions.forMe, 'class session')} ${r.pendingDecisions.forMe === 1 ? 'needs' : 'need'} you to pick a program`, go: 'decisions' });
    if (s.updateAvailable) items.push({ icon: 'sparkle', kind: 'hue-blue', title: `Version ${s.update.latest} is available`, sub: 'Open to update (about a minute)', go: 'overview' });
    if (r && r.newTopics) items.push({ icon: 'layers', kind: r.unplacedLow && r.unplacedLow.length ? 'warn' : 'hue-indigo', title: `${plural(r.newTopics, 'new topic')} ${r.newTopics === 1 ? 'needs' : 'need'} a program`, sub: 'As of the last run', go: 'topics?new' });
    if (r && r.noSender && r.noSender.length) items.push({ icon: 'userPlus', kind: 'warn', title: `${plural(r.noSender.length, 'topic')} with low ratings ${r.noSender.length === 1 ? 'has' : 'have'} no Sender`, go: 'topics' });
    if (r && !r.error && r.failed && r.failed.length) items.push({ icon: 'alert', kind: 'bad', title: `${plural(r.failed.length, 'email')} failed last run`, go: 'activity' });
    return items;
}

function view(s) {
    const send = s.mode === 'send';
    const r = s.lastRun;
    const items = attention(s);
    const ready = s.google && s.sheetId;
    return html`
        <div class="pop-head">
            <div class="app-mark sm">${icon('mail')}</div>
            <div class="brand-name">Class Feedback Follow-up</div>
            <div class="spacer"></div>
            <span class="pill ${send ? 'warn' : ''}" title="How your emails go out">${icon(send ? 'send' : 'inbox', 'xs')}${send ? 'Sends' : 'Drafts'}</span>
        </div>

        <div class="pop-card">
            ${s.running ? html`
                <div class="running"><div class="spinner"></div><div><div class="row-title">${s.stopping ? 'Stopping…' : 'Running…'}</div><div class="small muted">${s.progress || 'Working'}</div></div></div>
                <div class="progress" style="position:absolute;left:0;right:0;bottom:0"><i></i></div>`
            : html`
                <div class="eyebrow">${s.autoRun ? 'Next automatic run' : 'Automatic runs are off'}</div>
                <div class="pop-when">${s.autoRun ? whenLong(s.nextRun) : 'Manual only'}</div>
                <div class="small muted">${s.autoRun ? `${relative(s.nextRun)} · India time` : 'Turn them on in Settings'}</div>
                ${r ? (r.error
                    ? html`<div class="banner bad" style="margin-top:12px;padding:10px 12px"><div class="small"><b>Last run failed</b> · ${whenShort(Date.parse(r.at))}<div class="muted" style="margin-top:2px">${r.error}</div></div></div>`
                    : html`<div class="pop-stats">
                        <div><b>${r.drafted.length}</b>${r.mode === 'send' ? 'sent' : 'drafted'}</div>
                        <div><b>${r.skipped.length}</b>skipped</div>
                        <div><b>${r.failed.length}</b>failed</div>
                        <div style="margin-left:auto;text-align:right">${r.stopped ? 'stopped' : 'last run'}<br>${whenShort(Date.parse(r.at))}</div>
                    </div>`) : ''}`}
        </div>

        ${items.length ? html`<div class="pop-list list" style="margin-top:10px">${items.map((it) => html`
            <div class="row click" data-go="${it.go}">
                <div class="row-icon ${it.kind}">${icon(it.icon, 'sm')}</div>
                <div class="row-main"><div class="row-title small">${it.title}</div>${it.sub ? html`<div class="row-sub">${it.sub}</div>` : ''}</div>
                ${icon('chevron', 'chev sm')}
            </div>`)}</div>` : ''}

        <div class="pop-actions" style="margin-top:12px">
            ${confirming ? html`
                <div class="pop-confirm small"><b>Sending is on.</b> This run emails learners straight away.</div>
                <div class="row-flex" style="flex-wrap:nowrap"><button class="btn" data-x="cancel" style="flex:1">Cancel</button><button class="btn danger-fill" data-x="run-confirmed" style="flex:1">Run and send</button></div>`
            : s.running
                ? (s.stopping ? '' : html`<button class="btn danger" data-x="stop">${icon('x', 'sm')} Stop the run</button>`)
                : html`<button class="btn primary" data-x="run" ${!ready ? 'disabled' : ''}>${icon('play', 'sm')} Run now</button>`}
            <button class="btn" data-go="overview">Open Class Feedback Follow-up</button>
        </div>`;
}

async function refresh(force) {
    const s = await chrome.runtime.sendMessage({ type: 'status' });
    const key = JSON.stringify([s.running, s.stopping, s.progress, s.lastRun && s.lastRun.at, s.mode, s.autoRun, s.google && s.google.email, s.sheetId, confirming, s.updateAvailable]);
    if (!force && key === last) return;
    last = key;
    mount($('pop'), view(s));
    $('pop').dataset.mode = s.mode;
}

document.addEventListener('click', async (e) => {
    const go = e.target.closest('[data-go]');
    if (go) { await open(go.dataset.go); window.close(); return; }
    const b = e.target.closest('[data-x]');
    if (!b) return;
    if (b.dataset.x === 'run' && $('pop').dataset.mode === 'send') { confirming = true; return refresh(true); }
    if (b.dataset.x === 'cancel') { confirming = false; return refresh(true); }
    if (b.dataset.x === 'stop') { b.disabled = true; await chrome.runtime.sendMessage({ type: 'stop' }); return refresh(true); }
    if (b.dataset.x === 'run' || b.dataset.x === 'run-confirmed') {
        confirming = false;
        await chrome.runtime.sendMessage({ type: 'run' });
        refresh(true);
    }
});

refresh(true);
setInterval(refresh, 1000);
