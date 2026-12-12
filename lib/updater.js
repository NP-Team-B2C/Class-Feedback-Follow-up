// Which version is on GitHub, and whether this copy may run. Updating itself is done outside Chrome by
// "Update Class Feedback Follow-up" (tools/update.ps1); see ui/update.js. No chrome.* or DOM here.
import { GITHUB_REPO, GITHUB_BRANCH } from './config.js';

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

/** The version number on GitHub now (its manifest on the main branch). */
export async function latestVersion(fetchFn) {
    let r = null;
    try { r = await fetchFn(`${rawUrl(GITHUB_BRANCH, 'manifest.json')}?t=${Date.now()}`, { cache: 'no-store' }); } catch (e) { /* offline: below */ }
    if (!r || !r.ok) throw new Error(`GitHub didn't send the latest version number (${r ? `HTTP ${r.status}` : 'no answer'}). Try again in a few minutes.`);
    const m = await r.json();
    return String(m.version || '');
}
