// Updating the extension from GitHub, inside the extension. Chrome doesn't let an extension change its
// own files, so the person picks the folder it was loaded from once (the File System Access API, in the
// dashboard). Update then downloads one commit's files, writes them there, and the extension reloads.
// No chrome.* or DOM here: the dashboard (ui/update.js) passes fetch and the folder in, tests pass fakes.
import { GITHUB_REPO, GITHUB_BRANCH } from './config.js';

const API = `https://api.github.com/repos/${GITHUB_REPO}`;
const rawUrl = (ref, path) => `https://raw.githubusercontent.com/${GITHUB_REPO}/${ref}/${path.split('/').map(encodeURIComponent).join('/')}`;

/** -1, 0 or 1, comparing "0.8.2"-style versions number by number */
export function compareVersions(a, b) {
    const pa = String(a || '0').split('.').map((n) => parseInt(n, 10) || 0);
    const pb = String(b || '0').split('.').map((n) => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
        const d = (pa[i] || 0) - (pb[i] || 0);
        if (d) return d < 0 ? -1 : 1;
    }
    return 0;
}

/** Why this version may not run, given the team's minimum (the sheet's min_version); '' if it may. */
export function versionProblem(minVersion, current) {
    if (!String(minVersion || '').trim() || !current) return '';
    return compareVersions(current, minVersion) < 0
        ? `Your team needs version ${String(minVersion).trim()} or newer to run, and you have ${current}. Click Update on the Overview page.`
        : '';
}

const SKIP = ['docs/', 'tests/', 'tools/', 'private/'];
/** Files the extension runs from (not docs, tests, tools, dot files); also refuses odd paths. */
export function isRuntimeFile(path) {
    const p = String(path || '');
    if (!p || p.startsWith('/') || p.includes('\\')) return false;
    if (p.split('/').some((s) => !s || s === '..' || s.startsWith('.'))) return false;
    return !SKIP.some((d) => p.startsWith(d));
}

/** The extension ID Chrome gives a manifest "key" (what keeps Google sign-in working). */
export async function extensionIdFromKey(base64Key) {
    const der = Uint8Array.from(atob(String(base64Key || '')), (c) => c.charCodeAt(0));
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', der));
    const hex = [...hash].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
    return [...hex].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
}

async function get(fetchFn, url, what) {
    let r = null;
    try { r = await fetchFn(url, { cache: 'no-store' }); } catch (e) { /* offline: reported below */ }
    if (!r || !r.ok) throw new Error(`GitHub didn't send ${what} (${r ? `HTTP ${r.status}` : 'no answer'}). Try again in a few minutes.`);
    return r;
}

/** The version number on GitHub now (its manifest on the main branch). */
export async function latestVersion(fetchFn) {
    const r = await get(fetchFn, `${rawUrl(GITHUB_BRANCH, 'manifest.json')}?t=${Date.now()}`, 'the latest version number');
    const m = await r.json();
    return String(m.version || '');
}

const NOT_THE_FOLDER = "That isn't the folder the extension was loaded from. On chrome://extensions, Class Feedback Follow-up shows it as “Loaded from”: pick that folder.";

/** Is this folder the one this extension runs from (its manifest's key gives this ID)? Throws if not. */
export async function checkFolder(dir, extensionId) {
    let manifest = null;
    try {
        const fh = await dir.getFileHandle('manifest.json');
        manifest = JSON.parse(await (await fh.getFile()).text());
    } catch (e) {
        throw new Error(NOT_THE_FOLDER);
    }
    if (!manifest || !manifest.key || (await extensionIdFromKey(manifest.key)) !== extensionId) throw new Error(NOT_THE_FOLDER);
    return true;
}

/**
 * Every runtime file of the branch's latest commit (one commit, so the files fit together).
 * @returns {{sha, version, key, files: Array<{path, bytes: Uint8Array}>}}
 */
export async function downloadRelease(fetchFn, { onProgress = () => {}, parallel = 6 } = {}) {
    const commit = await (await get(fetchFn, `${API}/commits/${GITHUB_BRANCH}`, 'the latest version')).json();
    const sha = String(commit.sha || '');
    if (!/^[0-9a-f]{6,40}$/i.test(sha)) throw new Error("GitHub didn't say which version is the latest. Try again in a few minutes.");
    const tree = await (await get(fetchFn, `${API}/git/trees/${sha}?recursive=1`, 'the list of files')).json();
    if (tree.truncated) throw new Error('The repository has too many files to update this way. Update by hand (see docs/SETUP.md).');
    const paths = (tree.tree || []).filter((e) => e.type === 'blob' && isRuntimeFile(e.path)).map((e) => e.path);
    if (!paths.includes('manifest.json')) throw new Error("The version on GitHub has no manifest.json, so it isn't an extension. Not updated.");
    const files = new Array(paths.length);
    let next = 0;
    let done = 0;
    const worker = async () => {
        while (next < paths.length) {
            const i = next++;
            const r = await get(fetchFn, rawUrl(sha, paths[i]), paths[i]);
            files[i] = { path: paths[i], bytes: new Uint8Array(await r.arrayBuffer()) };
            onProgress(`Downloading ${++done} of ${paths.length} files`);
        }
    };
    await Promise.all(Array.from({ length: Math.min(parallel, paths.length) }, worker));
    const manifest = JSON.parse(new TextDecoder().decode(files.find((f) => f.path === 'manifest.json').bytes));
    return { sha, version: String(manifest.version || ''), key: manifest.key || '', files };
}

async function writeFile(dir, path, bytes) {
    const parts = path.split('/');
    let d = dir;
    for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p, { create: true });
    const fh = await d.getFileHandle(parts[parts.length - 1], { create: true });
    const w = await fh.createWritable();
    await w.write(bytes);
    await w.close();
}

/**
 * Check the folder, download the latest version, and write it there (manifest.json last, so an
 * update cut short keeps the old version number and is offered again). The caller then reloads.
 * @returns {{version, files}}
 */
export async function applyUpdate({ fetchFn, dir, extensionId, currentVersion, onProgress = () => {}, onWrite = () => {} }) {
    await checkFolder(dir, extensionId);
    onProgress('Looking up the latest version');
    const rel = await downloadRelease(fetchFn, { onProgress });
    if (compareVersions(rel.version, currentVersion) <= 0) throw new Error(`You already have the latest version (${currentVersion}).`);
    if (!rel.key || (await extensionIdFromKey(rel.key)) !== extensionId) {
        throw new Error('The version on GitHub would have a different extension ID, and Google sign-in would stop working. Not updated.');
    }
    const ordered = [...rel.files.filter((f) => f.path !== 'manifest.json'), ...rel.files.filter((f) => f.path === 'manifest.json')];
    let n = 0;
    for (const f of ordered) {
        await writeFile(dir, f.path, f.bytes);
        onWrite(f.path);
        onProgress(`Writing ${++n} of ${ordered.length} files`);
    }
    return { version: rel.version, files: ordered.length };
}
