// Google sign-in, Sheets and Gmail, for the person using this Chrome.
// Sign-in uses chrome.identity.launchWebAuthFlow, so it works with whichever Google
// account the person picks (it doesn't have to be the account Chrome is signed in to).
// Tokens last an hour; scheduled runs refresh them silently (prompt=none).
import { GOOGLE_CLIENT_ID, GOOGLE_SCOPES } from './config.js';

const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';

export class NeedsGoogle extends Error {}

export async function getClientId() {
    if (GOOGLE_CLIENT_ID) return GOOGLE_CLIENT_ID;
    const { clientId } = await chrome.storage.local.get('clientId');
    return clientId || '';
}

async function authFlow(interactive, loginHint) {
    const clientId = await getClientId();
    if (!clientId) throw new NeedsGoogle('The Google client ID is not set yet. See Setup.');
    const p = new URLSearchParams({
        client_id: clientId,
        response_type: 'token',
        redirect_uri: chrome.identity.getRedirectURL(),
        scope: GOOGLE_SCOPES.join(' '),
        include_granted_scopes: 'true',
        prompt: interactive ? 'select_account' : 'none',
    });
    if (loginHint) p.set('login_hint', loginHint);
    let redirect;
    try {
        redirect = await chrome.identity.launchWebAuthFlow({
            url: `https://accounts.google.com/o/oauth2/v2/auth?${p}`,
            interactive,
            ...(interactive ? {} : { timeoutMsForNonInteractive: 15000 }),
        });
    } catch (e) {
        throw new NeedsGoogle(interactive ? `Google sign-in did not finish: ${e.message || e}` : 'Google needs you to reconnect. Open the extension and click Connect Google.');
    }
    const hash = new URLSearchParams(new URL(redirect).hash.slice(1));
    if (hash.get('error') || !hash.get('access_token')) {
        throw new NeedsGoogle(`Google sign-in failed (${hash.get('error') || 'no token'}). Click Connect Google.`);
    }
    const token = hash.get('access_token');
    const expiresAt = Date.now() + Number(hash.get('expires_in') || 3600) * 1000;
    await chrome.storage.session.set({ googleToken: { token, expiresAt } });
    return token;
}

/** A valid access token, refreshing silently when needed. */
export async function getToken({ interactive = false } = {}) {
    const { googleToken } = await chrome.storage.session.get('googleToken');
    if (googleToken && googleToken.expiresAt - 60000 > Date.now()) return googleToken.token;
    const { google } = await chrome.storage.local.get('google');
    if (google && google.email) {
        try { return await authFlow(false, google.email); } catch (e) { if (!interactive) throw e; }
    }
    if (!interactive) throw new NeedsGoogle('Connect Google in the extension first (Setup).');
    return authFlow(true, google && google.email);
}

async function apiFetch(url, init = {}, retry = true) {
    const token = await getToken();
    const res = await fetch(url, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${token}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}) } });
    if (res.status === 401 && retry) {
        await chrome.storage.session.remove('googleToken');
        return apiFetch(url, init, false);
    }
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : {}; } catch (e) { /* not JSON */ }
    if (!res.ok) {
        const msg = (json && json.error && (json.error.message || json.error.status)) || text.slice(0, 200) || `HTTP ${res.status}`;
        if (res.status === 401) throw new NeedsGoogle(`Google says you're signed out (${msg}). Click Connect Google.`);
        if (res.status === 403 && /insufficient|scope/i.test(msg)) throw new NeedsGoogle(`Google permission missing (${msg}). Click Connect Google and allow everything asked.`);
        if (res.status === 404 && url.startsWith(SHEETS)) throw new Error('The team sheet was not found, or you have no access to it. Check the link in Setup and ask for edit access.');
        if (res.status === 403 && url.startsWith(SHEETS)) throw new Error(`No edit access to the team sheet (${msg}). Ask its owner to share it with you as an editor.`);
        throw new Error(`Google: ${msg}`);
    }
    return json;
}

/** Sign in (with a Google window) and remember who it is. */
export async function connect() {
    await chrome.storage.session.remove('googleToken');
    await getToken({ interactive: true });
    const info = await apiFetch('https://www.googleapis.com/oauth2/v3/userinfo');
    const google = { email: String(info.email || '').toLowerCase(), name: info.name || info.given_name || '' };
    await chrome.storage.local.set({ google });
    return google;
}

export async function disconnect() {
    await chrome.storage.session.remove('googleToken');
    await chrome.storage.local.remove('google');
}

export async function currentAccount() {
    const { google } = await chrome.storage.local.get('google');
    return google || null;
}

/** The Sheets calls SheetStore needs (see lib/sheet.js). */
export const sheetsApi = {
    async meta(id) {
        const j = await apiFetch(`${SHEETS}/${encodeURIComponent(id)}?fields=properties.title,sheets.properties(title,sheetId)`);
        return { title: j.properties.title, sheets: j.sheets.map((s) => ({ title: s.properties.title, sheetId: s.properties.sheetId })) };
    },
    async batchGet(id, ranges) {
        const p = new URLSearchParams({ majorDimension: 'ROWS', valueRenderOption: 'FORMATTED_VALUE' });
        ranges.forEach((r) => p.append('ranges', r));
        const j = await apiFetch(`${SHEETS}/${encodeURIComponent(id)}/values:batchGet?${p}`);
        return (j.valueRanges || []).map((v) => ({ range: v.range, values: v.values || [] }));
    },
    async append(id, range, rows) {
        await apiFetch(`${SHEETS}/${encodeURIComponent(id)}/values/${encodeURIComponent(range)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
            method: 'POST', body: JSON.stringify({ values: rows }),
        });
    },
    async updateValues(id, data) {
        await apiFetch(`${SHEETS}/${encodeURIComponent(id)}/values:batchUpdate`, {
            method: 'POST', body: JSON.stringify({ valueInputOption: 'RAW', data }),
        });
    },
    async create(title, tabTitles) {
        const j = await apiFetch(SHEETS, {
            method: 'POST',
            body: JSON.stringify({ properties: { title }, sheets: tabTitles.map((t) => ({ properties: { title: t } })) }),
        });
        return j.spreadsheetId;
    },
    async addSheets(id, titles) {
        await apiFetch(`${SHEETS}/${encodeURIComponent(id)}:batchUpdate`, {
            method: 'POST', body: JSON.stringify({ requests: titles.map((t) => ({ addSheet: { properties: { title: t } } })) }),
        });
    },
    async formatHeaders(id) {
        const meta = await this.meta(id);
        const requests = meta.sheets.flatMap((s) => [
            { updateSheetProperties: { properties: { sheetId: s.sheetId, gridProperties: { frozenRowCount: 1 } }, fields: 'gridProperties.frozenRowCount' } },
            { repeatCell: { range: { sheetId: s.sheetId, startRowIndex: 0, endRowIndex: 1 }, cell: { userEnteredFormat: { textFormat: { bold: true } } }, fields: 'userEnteredFormat.textFormat.bold' } },
            { autoResizeDimensions: { dimensions: { sheetId: s.sheetId, dimension: 'COLUMNS', startIndex: 0, endIndex: 5 } } },
        ]);
        await apiFetch(`${SHEETS}/${encodeURIComponent(id)}:batchUpdate`, { method: 'POST', body: JSON.stringify({ requests }) });
    },
};

export const gmail = {
    /** Creates a draft in the signed-in person's Gmail. Returns the draft id. */
    async createDraft(raw) {
        const j = await apiFetch('https://gmail.googleapis.com/gmail/v1/users/me/drafts', {
            method: 'POST', body: JSON.stringify({ message: { raw } }),
        });
        return j.id;
    },
    /** Sends the email straight away from the signed-in person's Gmail. Returns the message id. */
    async sendMessage(raw) {
        const j = await apiFetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
            method: 'POST', body: JSON.stringify({ raw }),
        });
        return j.id;
    },
};

/** Spreadsheet id from a pasted link or id. */
export function sheetIdFrom(text) {
    const s = String(text || '').trim();
    const m = s.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
    if (m) return m[1];
    return /^[a-zA-Z0-9_-]{20,}$/.test(s) ? s : '';
}
