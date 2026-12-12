// Update from inside the extension (lib/updater.js does the work). The folder the extension was loaded
// from is picked once and remembered (IndexedDB keeps the folder handle); Chrome asks the person to
// allow editing it. Then the new version is written there and the extension restarts itself.
import { GITHUB_REPO, GITHUB_BRANCH } from '../lib/config.js';
import { applyUpdate, checkFolder, versionProblem } from '../lib/updater.js';
import { html, mount, icon, openLayer, toast, relative } from './kit.js';

export const VERSION = chrome.runtime.getManifest().version;
const ZIP_URL = `https://github.com/${GITHUB_REPO}/archive/refs/heads/${GITHUB_BRANCH}.zip`;

// ---------- The remembered folder ----------

function db() {
    return new Promise((resolve, reject) => {
        const r = indexedDB.open('class-feedback-update', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('kv');
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
    });
}
async function kv(mode, fn) {
    const d = await db();
    return new Promise((resolve) => {
        const req = fn(d.transaction('kv', mode).objectStore('kv'));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
    });
}
export const savedFolder = () => kv('readonly', (s) => s.get('folder')).catch(() => null);
const saveFolder = (h) => kv('readwrite', (s) => s.put(h, 'folder'));

/** Can this Chrome let the extension write to a folder? (Some company policies turn it off.) */
export const canUpdateHere = () => typeof window.showDirectoryPicker === 'function';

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
            <div class="banner-text">${u.tooOld || `You have ${VERSION}. Updating takes about a minute; your settings, sign-ins and drafts stay as they are.`}</div>
        </div>
        <button class="btn sm primary" data-action="update">${icon('refresh', 'xs')} Update</button>
    </div>`;
}

/** Settings → About: the version, when it was checked, and the update folder */
export function versionRows(ctx, folderChosen) {
    const u = updateInfo(ctx);
    const checked = u.checkedAt ? `checked ${relative(u.checkedAt)}` : 'not checked yet';
    return html`
        <div class="row" id="version">
            <div class="row-main"><div class="row-title">Version ${VERSION}</div>
                <div class="row-sub">${u.available ? `Version ${u.latest} is available` : u.error ? `Couldn't check GitHub: ${u.error}` : 'Up to date'} · ${checked}</div></div>
            <button class="btn sm quiet" data-action="update-check">${icon('refresh', 'xs')} Check now</button>
            ${u.available || u.tooOld ? html`<button class="btn sm primary" data-action="update">Update</button>` : ''}
        </div>
        <div class="row">
            <div class="row-main"><div class="row-title">Update folder</div>
                <div class="row-sub">${!canUpdateHere() ? "This Chrome doesn't let extensions write to folders, so updates are done by hand." : folderChosen ? 'Chosen. Updates are written there.' : 'Not chosen yet. You pick it the first time you update: the folder chrome://extensions shows as “Loaded from”.'}</div></div>
            ${canUpdateHere() ? html`<button class="btn sm quiet" data-action="update-folder">${folderChosen ? 'Choose again' : 'Choose'}</button>` : ''}
        </div>`;
}

// ---------- Updating ----------

function manualSteps() {
    const { box, close } = openLayer(html`
        <h2 class="dialog-title">Update by hand</h2>
        <ol class="dialog-text update-steps">
            <li><a href="${ZIP_URL}" target="_blank" rel="noopener">Download the latest version</a> (a .zip file).</li>
            <li>Open it and copy everything inside its folder over the extension's folder (the one chrome://extensions shows as “Loaded from”), replacing the files.</li>
            <li>On chrome://extensions, click the reload icon on Class Feedback Follow-up.</li>
        </ol>
        <div class="dialog-actions"><button class="btn primary" data-x="ok">OK</button></div>`);
    box.addEventListener('click', (e) => { if (e.target.closest('[data-x]')) close(); });
}

/** Pick the extension's folder (needs a click) and check it's the right one. @returns the handle */
async function pickFolder() {
    const dir = await window.showDirectoryPicker({ id: 'class-feedback-follow-up', mode: 'readwrite' });
    await checkFolder(dir, chrome.runtime.id);
    await saveFolder(dir);
    return dir;
}

/** Settings → Choose: pick the folder ahead of the first update */
export async function chooseFolder(ctx) {
    if (!canUpdateHere()) { manualSteps(); return; }
    try {
        await pickFolder();
        toast('Update folder chosen');
        ctx.render();
    } catch (e) {
        if (e && e.name === 'AbortError') return;
        toast(String((e && e.message) || e), 'bad');
    }
}

/** The Update button: confirm, (pick the folder,) download, write, restart. */
export async function startUpdate(ctx) {
    if (!canUpdateHere()) { manualSteps(); return; }
    if (ctx.state.status && ctx.state.status.running) { toast('Wait for the run to finish, then update.', 'bad'); return; }
    const u = updateInfo(ctx);
    let dir = await savedFolder();
    let busy = false;
    const { box, close } = openLayer(html`
        <h2 class="dialog-title">Update to ${u.latest ? `version ${u.latest}` : 'the latest version'}</h2>
        <p class="dialog-text" id="up-text">${dir
            ? 'The new files are written into the extension’s folder, then it restarts and opens again. About a minute. Your settings, sign-ins and drafts stay as they are.'
            : html`First time only: pick the folder the extension was loaded from. Chrome's Extensions page shows it as <b>Loaded from</b> on Class Feedback Follow-up. Chrome then asks to let the extension edit that folder: allow it. <button type="button" class="btn sm quiet" data-x="where">${icon('external', 'xs')} Show me where</button>`}</p>
        <div class="update-progress" id="up-progress" hidden><div class="spinner"></div><span id="up-step">Starting</span></div>
        <div class="error-text" id="up-err"></div>
        <div class="dialog-actions" id="up-actions">
            <button class="btn" data-x="no">Cancel</button>
            ${dir ? '' : html`<button class="btn quiet" data-x="manual">Update by hand</button>`}
            <button class="btn primary" data-x="go">${dir ? 'Update now' : 'Choose the folder and update'}</button>
        </div>`, { canClose: () => !busy });
    const $ = (id) => box.querySelector(id);
    const fail = (text, again = 'Try again') => {
        $('#up-progress').hidden = true;
        $('#up-err').textContent = text;
        mount($('#up-actions'), html`<button class="btn" data-x="no">Close</button><button class="btn quiet" data-x="manual">Update by hand</button><button class="btn primary" data-x="go">${again}</button>`);
    };
    box.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-x]');
        if (!b || busy) return;
        if (b.dataset.x === 'no') { close(); return; }
        // The extension's own entry on Chrome's Extensions page, where "Loaded from" shows the folder
        if (b.dataset.x === 'where') { chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` }); return; }
        if (b.dataset.x === 'manual') { close(); manualSteps(); return; }
        busy = true;
        $('#up-err').textContent = '';
        try {
            // This click is what lets Chrome show the folder picker or the "allow editing" question
            if (!dir) {
                dir = await pickFolder();
                ctx.state.updateFolderChosen = true;
            } else {
                const opts = { mode: 'readwrite' };
                if ((await dir.queryPermission(opts)) !== 'granted' && (await dir.requestPermission(opts)) !== 'granted') {
                    throw new Error("Chrome wasn't allowed to edit the extension's folder. Click Try again and choose Allow (or Edit files).");
                }
                await checkFolder(dir, chrome.runtime.id);
            }
            $('#up-text').textContent = 'Updating. Keep this tab open until it restarts.';
            $('#up-progress').hidden = false;
            mount($('#up-actions'), '');
            const step = (t) => { $('#up-step').textContent = t; };
            const r = await applyUpdate({ fetchFn: (url, init) => fetch(url, init), dir, extensionId: chrome.runtime.id, currentVersion: VERSION, onProgress: step });
            await chrome.storage.local.set({ justUpdated: { from: VERSION, to: r.version, at: Date.now() } });
            step(`Restarting on version ${r.version}`);
            setTimeout(() => chrome.runtime.reload(), 500);
        } catch (ex) {
            busy = false;
            if (ex && ex.name === 'AbortError') { mount($('#up-actions'), html`<button class="btn" data-x="no">Cancel</button><button class="btn quiet" data-x="manual">Update by hand</button><button class="btn primary" data-x="go">Choose the folder and update</button>`); return; }
            const wrongFolder = /isn't the folder/.test(String(ex && ex.message));
            if (wrongFolder) {
                // Forget it, so the next try asks for the folder again
                dir = null;
                await saveFolder(null).catch(() => {});
                ctx.state.updateFolderChosen = false;
            }
            fail(String((ex && ex.message) || ex), wrongFolder ? 'Choose another folder' : 'Try again');
        }
    });
}

/** After an update: say so once, on the new version */
export async function announceUpdate() {
    const { justUpdated } = await chrome.storage.local.get('justUpdated');
    if (!justUpdated) return;
    await chrome.storage.local.remove('justUpdated');
    if (justUpdated.to === VERSION) toast(`Updated to version ${VERSION}`);
    else toast(`The update didn't finish: still on ${VERSION}. Try Update again.`, 'bad');
}
