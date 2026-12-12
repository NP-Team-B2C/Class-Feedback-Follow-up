// Updating to a newer version from GitHub. The extension doesn't change its own files: when it did,
// Windows Defender took one for a threat (12 Dec 2026) and broke the extension. Instead the person
// double-clicks "Update Class Feedback Follow-up" in the extension's folder (tools/update.ps1 downloads
// and copies the new version), then clicks Reload here.
import { GITHUB_REPO, GITHUB_BRANCH } from '../lib/config.js';
import { versionProblem } from '../lib/updater.js';
import { html, icon, openLayer, toast, relative } from './kit.js';

export const VERSION = chrome.runtime.getManifest().version;
const ZIP_URL = `https://github.com/${GITHUB_REPO}/archive/refs/heads/${GITHUB_BRANCH}.zip`;
const UPDATER = 'Update Class Feedback Follow-up';
const onWindows = () => /Win/i.test((navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || '');

// ---------- What the pages show ----------

/** Status from the service worker: {version, update: {latest, checkedAt, error}, updateAvailable} */
export function updateInfo(ctx) {
    const st = ctx.state.status || {};
    const m = ctx.state.model;
    return {
        available: !!st.updateAvailable,
        latest: (st.update && st.update.latest) || '',
        checkedAt: (st.update && st.update.checkedAt) || 0,
        error: (st.update && st.update.error) || '',
        tooOld: m ? versionProblem(m.settings.min_version, VERSION) : '',
    };
}

/** Overview: a newer version, or one the team requires */
export function updateBanner(ctx) {
    const u = updateInfo(ctx);
    if (!u.available && !u.tooOld) return '';
    return html`<div class="banner ${u.tooOld ? 'bad' : 'info'} update-banner">
        <div class="row-icon">${icon(u.tooOld ? 'alert' : 'sparkle', 'sm')}</div>
        <div style="flex:1;min-width:0">
            <div class="banner-title">${u.tooOld ? 'Update needed to run' : `Version ${u.latest} is available`}</div>
            <div class="banner-text">${u.tooOld || `You have ${VERSION}. Updating takes a minute; your settings, sign-ins and drafts stay as they are.`}</div>
        </div>
        <button class="btn sm primary" data-action="update">${icon('refresh', 'xs')} Update</button>
    </div>`;
}

/** Settings → About: the version and when it was checked */
export function versionRows(ctx) {
    const u = updateInfo(ctx);
    const checked = u.checkedAt ? `checked ${relative(u.checkedAt)}` : 'not checked yet';
    return html`
        <div class="row" id="version">
            <div class="row-main"><div class="row-title">Version ${VERSION}</div>
                <div class="row-sub">${u.available ? `Version ${u.latest} is available` : u.error ? `Couldn't check GitHub: ${u.error}` : 'Up to date'} · ${checked}</div></div>
            <button class="btn sm quiet" data-action="update-check">${icon('refresh', 'xs')} Check now</button>
            ${u.available || u.tooOld ? html`<button class="btn sm primary" data-action="update">Update</button>` : ''}
        </div>`;
}

// ---------- Updating ----------

/** Restart the extension from its folder, saying afterwards whether the version changed */
async function reloadNow(expect) {
    await chrome.storage.local.set({ justUpdated: { from: VERSION, expect, at: Date.now() } });
    chrome.runtime.reload();
}

/** The Update button: the steps, then Reload. */
export async function startUpdate(ctx) {
    if (ctx.state.status && ctx.state.status.running) { toast('Wait for the run to finish, then update.', 'bad'); return; }
    // The newest number now, not the one from the last check
    let latest = updateInfo(ctx).latest;
    try {
        const r = await chrome.runtime.sendMessage({ type: 'update:check' });
        if (r && r.update && r.update.latest) latest = r.update.latest;
    } catch (e) { /* keep the last known one */ }
    const win = onWindows();
    const { box, close } = openLayer(html`
        <h2 class="dialog-title">Update to ${latest ? `version ${latest}` : 'the latest version'}</h2>
        <p class="dialog-text">You have ${VERSION}. Three steps, about a minute. Your settings, sign-ins and drafts stay as they are.</p>
        <ol class="update-steps">
            <li><b>Open the extension's folder.</b> <button type="button" class="btn sm quiet" data-x="where">${icon('external', 'xs')} Show me where</button>
                <div class="hint">Chrome's Extensions page shows it next to “Loaded from”: click that path to open the folder.</div></li>
            ${win
                ? html`<li><b>Double-click “${UPDATER}”</b> in that folder.
                    <div class="hint">A window downloads the new version and copies it in. When it says <b>Done</b>, press Enter to close it. If Windows asks whether to run it, choose Run.</div></li>`
                : html`<li><b>Get the new files.</b> <a href="${ZIP_URL}" target="_blank" rel="noopener">Download the latest version</a>, open the .zip, and copy everything inside its folder over the extension's folder, replacing the files.</li>`}
            <li><b>Click Reload</b> below. The extension restarts on the new version and opens again.</li>
        </ol>
        <div class="dialog-actions">
            <button class="btn" data-x="no">Cancel</button>
            ${win ? html`<button class="btn quiet" data-x="manual">Update by hand instead</button>` : ''}
            <button class="btn primary" data-x="reload">${icon('refresh', 'sm')} Reload</button>
        </div>`);
    box.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-x]');
        if (!b) return;
        if (b.dataset.x === 'no') close();
        // The extension's own entry on Chrome's Extensions page, where "Loaded from" shows the folder
        else if (b.dataset.x === 'where') chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` });
        else if (b.dataset.x === 'manual') { close(); manualSteps(); }
        else if (b.dataset.x === 'reload') { b.classList.add('busy'); b.textContent = 'Restarting…'; await reloadNow(latest); }
    });
}

function manualSteps() {
    const { box, close } = openLayer(html`
        <h2 class="dialog-title">Update by hand</h2>
        <ol class="dialog-text update-steps">
            <li><a href="${ZIP_URL}" target="_blank" rel="noopener">Download the latest version</a> (a .zip file).</li>
            <li>Open it and copy everything inside its folder over the extension's folder (the one Chrome's Extensions page shows as “Loaded from”), replacing the files.</li>
            <li>Come back and click Reload.</li>
        </ol>
        <div class="dialog-actions"><button class="btn" data-x="no">Cancel</button><button class="btn primary" data-x="reload">${icon('refresh', 'sm')} Reload</button></div>`);
    box.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-x]');
        if (!b) return;
        if (b.dataset.x === 'reload') { b.classList.add('busy'); b.textContent = 'Restarting…'; await reloadNow(''); } else close();
    });
}

/** After Reload: say once whether the version changed */
export async function announceUpdate() {
    const { justUpdated } = await chrome.storage.local.get('justUpdated');
    if (!justUpdated) return;
    await chrome.storage.local.remove('justUpdated');
    if (Date.now() - justUpdated.at > 10 * 60 * 1000) return;
    if (justUpdated.from !== VERSION) toast(`Updated to version ${VERSION}`);
    else toast(`Still on version ${VERSION}. Double-click “${UPDATER}” in the extension's folder first, then click Update → Reload again.`, 'bad');
}
