// One call to a Google API with this person's access (lib/google-auth.js), and errors in plain words.
import { getToken, NeedsGoogle } from './google-auth.js';

export const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';

/** GET (or `init` for POST): the JSON answer. Renews access once if Google says it ran out. */
export async function googleCall(url, init = {}, retry = true) {
    const access = await getToken();
    const res = await fetch(url, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${access}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}) } });
    if (res.status === 401 && retry) {
        await chrome.storage.session.remove('googleToken');
        return googleCall(url, init, false);
    }
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : {}; } catch (e) { /* not JSON */ }
    if (!res.ok) {
        const msg = (json && json.error && (json.error.message || json.error.status)) || text.slice(0, 200) || `HTTP ${res.status}`;
        const fail = (Kind, message) => { const e = new Kind(message); e.status = res.status; return e; };
        if (res.status === 401) throw fail(NeedsGoogle, `Google says you're signed out (${msg}). Click Connect Google.`);
        if (res.status === 403 && /insufficient|scope/i.test(msg)) throw fail(NeedsGoogle, `Google permission missing (${msg}). Click Connect Google and allow everything asked.`);
        if (res.status === 404 && url.startsWith(SHEETS)) throw fail(Error, "The team sheet was not found, or you don't have access to it. Ask the sheet's owner to share it with you as an Editor, then click Retry.");
        if (res.status === 403 && url.startsWith(SHEETS)) throw fail(Error, `No edit access to the team sheet (${msg}). Ask its owner to share it with you as an editor.`);
        throw fail(Error, `Google: ${msg}`);
    }
    return json;
}

/** null instead of an error when the thing asked for doesn't exist (404) */
export const orNull = async (fn) => { try { return await fn(); } catch (e) { if (e.status === 404) return null; throw e; } };
