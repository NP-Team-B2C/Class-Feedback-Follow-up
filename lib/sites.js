// Metabase and Uplevel, using the logins in this Chrome.
// Each call first tries a direct request from the extension. If the site doesn't see
// the login there, the same request runs inside a tab of that site (an open one, or a
// background tab opened for the run and closed afterwards).
import { METABASE_URL, UPLEVEL_URL, TEAM_QUESTION_ID } from './config.js';

// Runs in the extension or inside a site tab, so it must not use anything outside itself.
async function pageFetch(url, init) {
    try {
        const res = await fetch(url, { credentials: 'include', ...(init || {}) });
        return { status: res.status, url: res.url, ctype: res.headers.get('content-type') || '', text: await res.text() };
    } catch (e) {
        return { status: 0, url, ctype: '', text: String((e && e.message) || e) };
    }
}

function waitForTabLoad(tabId, timeoutMs = 30000) {
    return new Promise((resolve) => {
        const done = () => { chrome.tabs.onUpdated.removeListener(listener); clearTimeout(timer); resolve(); };
        const listener = (id, info) => { if (id === tabId && info.status === 'complete') done(); };
        const timer = setTimeout(done, timeoutMs);
        chrome.tabs.onUpdated.addListener(listener);
        chrome.tabs.get(tabId).then((t) => { if (t.status === 'complete') done(); }).catch(done);
    });
}

class Site {
    constructor(origin, openPath, signedOut) {
        this.origin = origin;
        this.openPath = openPath;
        this.signedOut = signedOut;
        this.mode = null; // 'direct' or 'tab' once known
        this.tabId = null;
        this.openedTab = false;
    }

    async ensureTab() {
        if (this.tabId != null) {
            try { await chrome.tabs.get(this.tabId); return this.tabId; } catch (e) { this.tabId = null; }
        }
        const tabs = await chrome.tabs.query({ url: `${this.origin}/*` });
        const usable = tabs.find((t) => !t.discarded && t.status === 'complete') || tabs.find((t) => !t.discarded);
        if (usable) {
            this.tabId = usable.id;
        } else {
            const t = await chrome.tabs.create({ url: this.origin + this.openPath, active: false });
            this.tabId = t.id;
            this.openedTab = true;
        }
        await waitForTabLoad(this.tabId);
        return this.tabId;
    }

    async inTab(url, init) {
        const tabId = await this.ensureTab();
        const [res] = await chrome.scripting.executeScript({ target: { tabId }, func: pageFetch, args: [url, init || null] });
        return res && res.result ? res.result : { status: 0, url, ctype: '', text: 'no result from the page' };
    }

    async fetch(path, init) {
        const url = this.origin + path;
        if (this.mode !== 'tab') {
            const r = await pageFetch(url, init);
            if (!this.signedOut(r)) { this.mode = 'direct'; return r; }
            if (this.mode === 'direct') return r; // worked before, so this really is signed out
        }
        const r = await this.inTab(url, init);
        if (!this.signedOut(r)) this.mode = 'tab';
        return r;
    }

    async close() {
        if (this.openedTab && this.tabId != null) {
            try { await chrome.tabs.remove(this.tabId); } catch (e) { /* already closed */ }
        }
        this.tabId = null;
        this.openedTab = false;
    }
}

const parseJson = (text) => { try { return JSON.parse(text); } catch (e) { return null; } };
const looksLikeLogin = (r) => /login|signin|sign_in|sign-in/i.test(r.url || '');

export function createSites() {
    const mb = new Site(METABASE_URL, '/', (r) => r.status === 401 || r.status === 403 || (r.status === 200 && /html/i.test(r.ctype) && /\/api\//.test(r.url)));
    const up = new Site(UPLEVEL_URL, '/', (r) => r.status === 401 || r.status === 403 || looksLikeLogin(r));
    const cards = new Map(); // question id → its date filters

    const metabase = {
        async check() {
            const r = await mb.fetch('/api/user/current');
            const me = r.status === 200 ? parseJson(r.text) : null;
            if (!me || !me.email) throw new Error(`Not signed in to Metabase in this Chrome. Open ${METABASE_URL}, sign in, then run again.`);
            return me.email;
        },

        /** The ratings question (the team's unless Settings names another) for one day. @returns {{cols: string[], rows: any[][], truncated: boolean}} */
        async fetchDay(date, questionId = TEAM_QUESTION_ID) {
            const id = Number(questionId) || TEAM_QUESTION_ID;
            let card = cards.get(id);
            if (!card) {
                const r = await mb.fetch(`/api/card/${id}`);
                const c = parseJson(r.text);
                if (r.status !== 200 || !c) throw new Error(`Metabase: could not read question ${id} (HTTP ${r.status}). Do you have access to it?`);
                // SQL filters: newer Metabase keeps them as a list in the first query stage, older under "native"
                const dq = c.dataset_query || {};
                const stage = dq.stages && dq.stages[0];
                const raw = (stage && stage['template-tags']) || (dq.native && dq.native['template-tags']) || [];
                const tags = Array.isArray(raw) ? raw : Object.values(raw);
                const param = (name) => {
                    const p = (c.parameters || []).find((x) => x.slug === name);
                    if (p) return { id: p.id, type: p.type, target: p.target };
                    const t = tags.find((x) => x.name === name);
                    return t ? { id: t.id, type: 'date/single', target: ['variable', ['template-tag', name]] } : null;
                };
                const from = param('from_Date');
                const to = param('to_Date');
                if (!from || !to) throw new Error(`Metabase question ${id} has no from_Date / to_Date filters`);
                card = { from, to };
                cards.set(id, card);
            }
            const body = { parameters: [{ ...card.from, value: date }, { ...card.to, value: date }] };
            const r = await mb.fetch(`/api/card/${id}/query`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
            });
            const j = parseJson(r.text);
            if (!j) throw new Error(`Metabase: could not run question ${id} for ${date} (HTTP ${r.status})${mb.signedOut(r) ? '. Are you still signed in?' : ''}`);
            if (r.status >= 400 || j.status === 'failed' || j.error || !j.data) {
                throw new Error(`Metabase question ${id} failed for ${date}: ${j.error || (j.errors && JSON.stringify(j.errors)) || `HTTP ${r.status}`}`);
            }
            return {
                cols: j.data.cols.map((x) => x.name),
                rows: j.data.rows,
                truncated: j.row_count >= 2000 || !!j.data.rows_truncated,
            };
        },
    };

    const uplevel = {
        async check() {
            const r = await up.fetch('/');
            if (r.status === 0 || up.signedOut(r)) throw new Error(`Not signed in to Uplevel in this Chrome. Open ${UPLEVEL_URL}, sign in, then run again.`);
        },

        /** Name and email, the same call the eye icon makes on a student page. */
        async lookup(studentId) {
            const r = await up.fetch(`/api/v1/pii/?entity=student&id=${encodeURIComponent(studentId)}&info_type=name%2Cemail`, {
                headers: { 'X-Requested-With': 'XMLHttpRequest' },
            });
            const j = parseJson(r.text);
            const data = j && j.data;
            if (r.status === 401 || r.status === 403 || (!data && looksLikeLogin(r))) {
                throw new Error('Uplevel stopped answering as signed in. Sign in to Uplevel in this Chrome, then run again.');
            }
            if (!data) return { error: `HTTP ${r.status}` };
            return { name: String(data.name || '').trim(), email: String(data.email || '').trim() };
        },
    };

    return {
        metabase,
        uplevel,
        async close() { await Promise.all([mb.close(), up.close()]); },
    };
}
