// Google sign-in, Sheets and Gmail, for the person using this Chrome.
// Sign-in uses chrome.identity.launchWebAuthFlow, so it works with whichever Google
// account the person picks (it doesn't have to be the account Chrome is signed in to).
// Tokens last an hour; scheduled runs refresh them silently (prompt=none).
import { GOOGLE_CLIENT_ID, GOOGLE_SCOPES, GMAIL_READ_SCOPE } from './config.js';

const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';
const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me';

export class NeedsGoogle extends Error {}

/** Has this person allowed reading Gmail (for follow-ups)? */
export async function hasGmailRead() {
    const { gmailRead } = await chrome.storage.local.get('gmailRead');
    return !!gmailRead;
}

const scopesNow = async () => (await hasGmailRead() ? [...GOOGLE_SCOPES, GMAIL_READ_SCOPE] : GOOGLE_SCOPES);

export async function getClientId() {
    if (GOOGLE_CLIENT_ID) return GOOGLE_CLIENT_ID;
    const { clientId } = await chrome.storage.local.get('clientId');
    return clientId || '';
}

async function authFlow(interactive, loginHint, scopes) {
    const clientId = await getClientId();
    if (!clientId) throw new NeedsGoogle("Google sign-in isn't set up in this copy of the extension yet. Ask whoever shared it with you.");
    const p = new URLSearchParams({
        client_id: clientId,
        response_type: 'token',
        redirect_uri: chrome.identity.getRedirectURL(),
        scope: (scopes || await scopesNow()).join(' '),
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
    // Google says which permissions the token carries: notice if reading Gmail was taken back
    const granted = hash.get('scope');
    if (granted && !granted.split(/\s+/).includes(GMAIL_READ_SCOPE) && await hasGmailRead()) await chrome.storage.local.set({ gmailRead: false });
    return token;
}

/**
 * Ask Google (a consent window) to let follow-ups read this person's Gmail: whether each feedback
 * email was sent, and whether the learner replied. @returns true once allowed
 */
export async function allowGmailRead() {
    const { google } = await chrome.storage.local.get('google');
    await chrome.storage.session.remove('googleToken');
    await authFlow(true, google && google.email, [...GOOGLE_SCOPES, GMAIL_READ_SCOPE]);
    const { googleToken } = await chrome.storage.session.get('googleToken');
    const info = await fetch(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(googleToken.token)}`).then((r) => r.json()).catch(() => ({}));
    const ok = String(info.scope || '').split(/\s+/).includes(GMAIL_READ_SCOPE);
    await chrome.storage.local.set({ gmailRead: ok });
    if (!ok) throw new NeedsGoogle('Google did not allow reading Gmail. Click Allow follow-ups again and tick every box Google shows.');
    return true;
}

/** A valid access token, refreshing silently when needed. */
export async function getToken({ interactive = false } = {}) {
    const { googleToken } = await chrome.storage.session.get('googleToken');
    if (googleToken && googleToken.expiresAt - 60000 > Date.now()) return googleToken.token;
    const { google } = await chrome.storage.local.get('google');
    if (google && google.email) {
        try { return await authFlow(false, google.email); } catch (e) {
            // Reading Gmail taken back in the Google account: carry on without it (follow-ups ask again)
            if (await hasGmailRead()) {
                try {
                    const t = await authFlow(false, google.email, GOOGLE_SCOPES);
                    await chrome.storage.local.set({ gmailRead: false });
                    return t;
                } catch (e2) { /* fall through */ }
            }
            if (!interactive) throw e;
        }
    }
    if (!interactive) throw new NeedsGoogle('Connect your Google account first: Overview → Connect Google.');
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
        const fail = (Kind, message) => { const e = new Kind(message); e.status = res.status; return e; };
        if (res.status === 401) throw fail(NeedsGoogle, `Google says you're signed out (${msg}). Click Connect Google.`);
        if (res.status === 403 && /insufficient|scope/i.test(msg)) throw fail(NeedsGoogle, `Google permission missing (${msg}). Click Connect Google and allow everything asked.`);
        if (res.status === 404 && url.startsWith(SHEETS)) throw fail(Error, "The team sheet was not found, or you don't have access to it. Ask the sheet's owner to share it with you as an Editor, then click Retry.");
        if (res.status === 403 && url.startsWith(SHEETS)) throw fail(Error, `No edit access to the team sheet (${msg}). Ask its owner to share it with you as an editor.`);
        throw fail(Error, `Google: ${msg}`);
    }
    return json;
}

const headersOf = (m) => Object.fromEntries(((m.payload && m.payload.headers) || []).map((h) => [h.name.toLowerCase(), h.value]));
const orNull = async (fn) => { try { return await fn(); } catch (e) { if (e.status === 404) return null; throw e; } };
// What follow-ups read of each message: who, when, threading and auto-reply markers. Never the text.
const THREAD_HEADERS = ['From', 'To', 'Cc', 'Subject', 'Message-ID', 'References', 'Auto-Submitted', 'X-Autoreply', 'X-Autorespond', 'Precedence'];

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
    /** Rename a tab (it keeps its place, contents and formatting). */
    async renameSheet(id, from, to) {
        const meta = await this.meta(id);
        const s = meta.sheets.find((x) => x.title === from);
        if (!s) throw new Error(`There's no tab called “${from}”. Refresh and try again.`);
        await apiFetch(`${SHEETS}/${encodeURIComponent(id)}:batchUpdate`, {
            method: 'POST', body: JSON.stringify({ requests: [{ updateSheetProperties: { properties: { sheetId: s.sheetId, title: to }, fields: 'title' } }] }),
        });
    },
    /** Bold, frozen header rows; only the tabs named in `titles` when given. */
    async formatHeaders(id, titles = null) {
        const meta = await this.meta(id);
        const requests = meta.sheets.filter((s) => !titles || titles.includes(s.title)).flatMap((s) => [
            { updateSheetProperties: { properties: { sheetId: s.sheetId, gridProperties: { frozenRowCount: 1 } }, fields: 'gridProperties.frozenRowCount' } },
            { repeatCell: { range: { sheetId: s.sheetId, startRowIndex: 0, endRowIndex: 1 }, cell: { userEnteredFormat: { textFormat: { bold: true } } }, fields: 'userEnteredFormat.textFormat.bold' } },
            { autoResizeDimensions: { dimensions: { sheetId: s.sheetId, dimension: 'COLUMNS', startIndex: 0, endIndex: 5 } } },
        ]);
        await apiFetch(`${SHEETS}/${encodeURIComponent(id)}:batchUpdate`, { method: 'POST', body: JSON.stringify({ requests }) });
    },
};

export const gmail = {
    /** Creates a draft in the signed-in person's Gmail (in a thread, for a follow-up). @returns {{id, threadId}} id: the draft's */
    async createDraft(raw, threadId) {
        const j = await apiFetch(`${GMAIL}/drafts`, {
            method: 'POST', body: JSON.stringify({ message: threadId ? { raw, threadId } : { raw } }),
        });
        return { id: j.id, threadId: (j.message && j.message.threadId) || threadId || '' };
    },
    /** Sends the email straight away from the signed-in person's Gmail. @returns {{id, threadId}} */
    async sendMessage(raw, threadId) {
        const j = await apiFetch(`${GMAIL}/messages/send`, {
            method: 'POST', body: JSON.stringify(threadId ? { raw, threadId } : { raw }),
        });
        return { id: j.id, threadId: j.threadId || threadId || '' };
    },

    // ---- Follow-ups: need the Gmail read permission (allowGmailRead) ----

    /** A thread's messages: labels (SENT, DRAFT…), time, and the headers follow-ups use. null if it's gone. */
    async getThread(threadId) {
        const p = new URLSearchParams({ format: 'metadata' });
        THREAD_HEADERS.forEach((h) => p.append('metadataHeaders', h));
        const j = await orNull(() => apiFetch(`${GMAIL}/threads/${encodeURIComponent(threadId)}?${p}`));
        if (!j) return null;
        return {
            id: j.id,
            messages: (j.messages || []).map((m) => ({ id: m.id, labels: m.labelIds || [], at: Number(m.internalDate) || 0, headers: headersOf(m) })),
        };
    },
    /** The thread of a draft that still exists (not sent yet). null once it's sent or deleted. */
    async getDraft(draftId) {
        const j = await orNull(() => apiFetch(`${GMAIL}/drafts/${encodeURIComponent(draftId)}?format=minimal`));
        return j ? { threadId: (j.message && j.message.threadId) || '' } : null;
    },
    /** Emails this person sent to an address since a date (YYYY-MM-DD), newest first: [{threadId, subject, at}] */
    async findSent(email, afterDate) {
        const q = `in:sent to:${email}${afterDate ? ` after:${afterDate.replace(/-/g, '/')}` : ''}`;
        const j = await apiFetch(`${GMAIL}/messages?${new URLSearchParams({ q, maxResults: '10' })}`);
        const out = [];
        for (const m of j.messages || []) {
            const full = await apiFetch(`${GMAIL}/messages/${encodeURIComponent(m.id)}?format=metadata&metadataHeaders=Subject`);
            out.push({ threadId: m.threadId, subject: headersOf(full).subject || '', at: Number(full.internalDate) || 0 });
        }
        return out;
    },
};
