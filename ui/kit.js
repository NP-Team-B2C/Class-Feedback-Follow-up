// Small UI kit: safe HTML templating, icons, people chips, dialogs, side sheet, toasts, time.
import { IST_OFFSET_MS, GITHUB_REPO } from '../lib/config.js';

// ---------- HTML ----------
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
/** Mark a string as already-safe HTML. */
export const raw = (s) => new Safe(String(s ?? ''));
const part = (v) => (v == null || v === false || v === true ? '' : v instanceof Safe ? v.s : Array.isArray(v) ? v.map(part).join('') : esc(v));
/** Tagged template: every ${value} is escaped unless it's raw() or another html``. */
export function html(strings, ...values) {
    let out = strings[0];
    for (let i = 0; i < values.length; i++) out += part(values[i]) + strings[i + 1];
    return new Safe(out);
}
export const mount = (el, content) => { el.innerHTML = part(content); };

// ---------- Icons (24px grid, 1.8 stroke) ----------
const P = {
    home: '<path d="M3.5 10.5 12 3.5l8.5 7"/><path d="M5.5 9v11h13V9"/><path d="M10 20v-5.5h4V20"/>',
    tag: '<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.4"/>',
    signpost: '<path d="M12 3v18"/><path d="M5 5.5h11l3 3-3 3H5z"/><path d="M9 21h6"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m3.5 7 8.5 6 8.5-6"/>',
    sliders: '<path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="17" r="2"/>',
    play: '<path d="M8 5.2v13.6a.8.8 0 0 0 1.2.7l10.6-6.8a.8.8 0 0 0 0-1.4L9.2 4.5A.8.8 0 0 0 8 5.2z" fill="currentColor" stroke="none"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    checkCircle: '<circle cx="12" cy="12" r="8.5"/><path d="m8.3 12.3 2.6 2.6 4.9-5.6"/>',
    alert: '<path d="M10.3 4.3 2.8 17.5A2 2 0 0 0 4.5 20.5h15a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0z"/><path d="M12 9.5v4.5M12 17.2v.1"/>',
    x: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    pencil: '<path d="M4 20h4.2L19.4 8.8a2 2 0 0 0 0-2.8l-1.4-1.4a2 2 0 0 0-2.8 0L4 15.8z"/><path d="m13.5 6.5 4 4"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
    chevron: '<path d="m9.5 6 6 6-6 6"/>',
    userPlus: '<circle cx="10" cy="8" r="3.8"/><path d="M3 20a7 7 0 0 1 14 0"/><path d="M19 8v6M16 11h6"/>',
    user: '<circle cx="12" cy="8" r="3.8"/><path d="M5 20a7 7 0 0 1 14 0"/>',
    users: '<circle cx="9" cy="8.5" r="3.5"/><path d="M2.5 19.5a6.5 6.5 0 0 1 13 0"/><path d="M16 5a3.5 3.5 0 0 1 0 7M21.5 19.5a6.5 6.5 0 0 0-4-6"/>',
    table: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M3.5 9.5h17M3.5 14.5h17M9.5 4.5v15"/>',
    external: '<path d="M14 4h6v6"/><path d="M20 4 11 13"/><path d="M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10"/>',
    refresh: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4h-4"/>',
    send: '<path d="M20.5 3.5 10 14"/><path d="M20.5 3.5 14 20.5l-4-6.5-6.5-4z"/>',
    inbox: '<path d="M3.5 13.5h4.5l1.5 2.5h5l1.5-2.5h4.5"/><path d="M5.5 5h13l2 8.5V19a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1v-5.5z"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    link: '<path d="M10 13.5a4 4 0 0 0 5.7.3l3-3a4 4 0 0 0-5.7-5.6l-1.1 1.1"/><path d="M14 10.5a4 4 0 0 0-5.7-.3l-3 3a4 4 0 0 0 5.7 5.6l1.1-1.1"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.2M12 7.8v.1"/>',
    google: '<path d="M20.5 12.2c0-.6-.1-1.2-.2-1.7H12v3.3h4.8a4.1 4.1 0 0 1-1.8 2.7v2.2h2.9c1.7-1.6 2.6-3.9 2.6-6.5z"/><path d="M12 21c2.4 0 4.5-.8 5.9-2.2L15 16.6c-.8.5-1.8.9-3 .9-2.3 0-4.3-1.6-5-3.7H4v2.3A9 9 0 0 0 12 21z"/><path d="M7 13.8a5.4 5.4 0 0 1 0-3.6V7.9H4a9 9 0 0 0 0 8.2z"/><path d="M12 6.5c1.3 0 2.5.5 3.4 1.3L18 5.3A9 9 0 0 0 4 7.9l3 2.3c.7-2.1 2.7-3.7 5-3.7z"/>',
    database: '<ellipse cx="12" cy="6" rx="7.5" ry="2.8"/><path d="M4.5 6v6c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8V6"/><path d="M4.5 12v6c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8v-6"/>',
    graduation: '<path d="m2.5 9 9.5-4.5L21.5 9 12 13.5z"/><path d="M6.5 11v5c1.5 1.5 3.5 2.3 5.5 2.3s4-.8 5.5-2.3v-5"/><path d="M21.5 9v5"/>',
    sparkle: '<path d="M12 3.5 13.9 9l5.6 1.9-5.6 1.9L12 18.5l-1.9-5.7L4.5 11 10.1 9z"/>',
    copy: '<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2"/><path d="M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5"/>',
    logout: '<path d="M14 4h4.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H14"/><path d="M10 16.5 5.5 12 10 7.5M5.5 12H15"/>',
    star: '<path d="m12 3.8 2.5 5.1 5.6.8-4 3.9.9 5.6-5-2.6-5 2.6.9-5.6-4-3.9 5.6-.8z"/>',
    skip: '<path d="m4.5 6 7 6-7 6z"/><path d="m12.5 6 7 6-7 6z"/>',
    sun: '<circle cx="12" cy="12" r="3.8"/><path d="M12 2.8v2.1M12 19.1v2.1M2.8 12h2.1M19.1 12h2.1M5.5 5.5 7 7M17 17l1.5 1.5M5.5 18.5 7 17M17 7l1.5-1.5"/>',
    moon: '<path d="M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10z"/>',
    monitor: '<rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M8.5 20h7M12 16.5V20"/>',
    layers: '<path d="m12 3.5 8.5 4.5-8.5 4.5L3.5 8z"/><path d="m3.5 12 8.5 4.5 8.5-4.5"/><path d="m3.5 16 8.5 4.5 8.5-4.5"/>',
    reply: '<path d="M9.5 7 4.5 12l5 5"/><path d="M4.5 12h9a6 6 0 0 1 6 6v1"/>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3"/>',
};
export const icon = (name, cls = '') => raw(`<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`);

// ---------- People ----------
/** "asha.rao@x.com" → "Asha Rao" */
export function nameOf(email) {
    const local = String(email || '').split('@')[0];
    const words = local.split(/[._\-+\d]+/).filter(Boolean);
    return words.length ? words.map((w) => w[0].toUpperCase() + w.slice(1)).join(' ') : String(email || '');
}
export const firstWord = (s) => String(s || '').trim().split(/\s+/)[0] || '';
export function initials(email) {
    const w = nameOf(email).split(' ').filter(Boolean);
    return ((w[0] || '?')[0] + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase();
}
const HUES = [211, 262, 330, 22, 150, 188, 42, 286, 2, 120];
export function hueOf(email) {
    let h = 0;
    for (const c of String(email || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return HUES[h % HUES.length];
}
/** A program tab's colour (a hue-* class), the same on every page. Related tabs share one. */
export function tabHue(name) {
    const n = String(name || '').toLowerCase();
    const families = [['dsa', 'blue'], ['system design', 'indigo'], ['careers', 'graphite'], ['ip domain', 'teal'],
        ['agentic', 'violet'], ['india', 'orange'], ['fde', 'green'], ['switchup', 'pink']];
    const hit = families.find(([p]) => n.startsWith(p));
    if (hit) return `hue-${hit[1]}`;
    const all = ['blue', 'indigo', 'violet', 'pink', 'orange', 'teal', 'green'];
    let h = 0;
    for (const c of n) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return `hue-${all[h % all.length]}`;
}

/** Appearance: 'system' | 'light' | 'dark'. Kept in localStorage so theme.js can apply it before the page draws. */
export function getTheme() {
    try { return localStorage.getItem('theme') || 'system'; } catch (e) { return 'system'; }
}
export function setTheme(t) {
    try { if (t === 'light' || t === 'dark') localStorage.setItem('theme', t); else localStorage.removeItem('theme'); } catch (e) { /* ignore */ }
    if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
    else delete document.documentElement.dataset.theme;
}

export const avatar = (email, size = 20) => html`<span class="avatar" style="--h:${hueOf(email)};--s:${size}px" aria-hidden="true">${initials(email)}</span>`;
/** A person chip. opts: {me (my email), kind: 'inherited'|'', label} */
export function person(email, { me = '', kind = '', label = '' } = {}) {
    const isMe = me && email === me;
    return html`<span class="person ${isMe ? 'me' : ''} ${kind}" title="${email}">${avatar(email)}<span>${label || (isMe ? 'You' : nameOf(email))}</span></span>`;
}
export const nobody = (text = 'No Sender') => html`<span class="person none">${text}</span>`;
/** Up to `max` people, then "+N". */
export function people(list, opts = {}, max = 3) {
    if (!list.length) return html`<span class="faint small">None</span>`;
    const shown = list.slice(0, max).map((e) => person(e, opts));
    const rest = list.length - max;
    return html`<span class="chips">${shown}${rest > 0 ? html`<span class="more" title="${list.slice(max).join(', ')}">+${rest}</span>` : ''}</span>`;
}

// ---------- Controls ----------
export const segmented = (name, options, current) => html`<div class="segmented" role="radiogroup">${options.map((o) => html`
    <button type="button" role="radio" aria-checked="${o.value === current}" class="${o.value === current ? 'on' : ''}" data-seg="${name}" data-value="${o.value}">${o.icon ? icon(o.icon, 'sm') : ''}${o.label}</button>`)}</div>`;
/** iOS-style switch. Changes reach the page's `change:<id>` action. */
export const toggle = (id, checked, labelText = '') => html`<label class="switch"><input type="checkbox" id="${id}" data-change="${id}" aria-label="${labelText || id}" ${raw(checked ? 'checked' : '')}><span></span></label>`;

// ---------- Overlays ----------
const layerRoot = () => document.getElementById('layer') || document.body;
// Open layers, top last. Only the top one can be used: the page and the layers under it are inert
// (no clicks, no Tab), and Escape closes only the top one.
const stack = [];
function syncInert() {
    const app = document.querySelector('.app');
    if (app) app.inert = stack.length > 0;
    stack.forEach((l, i) => { l.wrap.inert = i < stack.length - 1; });
}
document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !stack.length) return;
    e.preventDefault();
    e.stopPropagation();
    stack[stack.length - 1].dismiss();
}, true);

/**
 * Opens a dialog or side sheet. kind: 'dialog' | 'dialog wide' | 'drawer'. Returns {box, close}.
 * canClose(): false while it has to stay open (saving, updating): Escape and the backdrop do nothing.
 * confirmClose(): resolves true to close, e.g. after "Discard your changes?"; asked on Escape and the backdrop.
 * Focus goes back where it was when the layer closes.
 */
export function openLayer(content, { kind = 'dialog', onClose, canClose, confirmClose } = {}) {
    const wrap = document.createElement('div');
    wrap.className = 'layer';
    wrap.innerHTML = `<div class="backdrop"></div><div class="${kind}" role="dialog" aria-modal="true"></div>`;
    const box = wrap.lastElementChild;
    mount(box, content);
    const before = document.activeElement;
    let closed = false;
    const entry = {
        wrap,
        async dismiss() {
            if (closed || (canClose && !canClose())) return;
            if (confirmClose && !(await confirmClose())) return;
            close();
        },
    };
    function close() {
        if (closed) return;
        closed = true;
        const i = stack.indexOf(entry);
        if (i >= 0) stack.splice(i, 1);
        syncInert();
        wrap.classList.add('closing');
        setTimeout(() => wrap.remove(), 180);
        if (onClose) onClose();
        if (before && before.isConnected && typeof before.focus === 'function') setTimeout(() => { if (before.isConnected && !before.closest('[inert]')) before.focus(); }, 0);
    }
    wrap.firstElementChild.addEventListener('click', () => entry.dismiss());
    layerRoot().appendChild(wrap);
    stack.push(entry);
    syncInert();
    const first = box.querySelector('[autofocus]') || box.querySelector('.btn.primary');
    if (first) setTimeout(() => first.focus(), 40);
    return { box, close };
}

/**
 * An in-page confirmation (never the browser's own pop-up). Resolves true/false.
 * danger: the confirm button is red and Cancel is the one already selected, so Enter doesn't confirm.
 */
export function confirmDialog({ title, message, confirm = 'Continue', cancel = 'Cancel', danger = false }) {
    return new Promise((resolve) => {
        let answered = false;
        const answer = (v) => { if (!answered) { answered = true; resolve(v); } };
        const { box, close } = openLayer(html`
            <h2 class="dialog-title">${title}</h2>
            ${message ? html`<p class="dialog-text">${message}</p>` : ''}
            <div class="dialog-actions">
                <button class="btn" data-x="no" ${raw(danger ? 'autofocus' : '')}>${cancel}</button>
                <button class="btn ${danger ? 'danger-fill' : 'primary'}" data-x="yes" ${raw(danger ? '' : 'autofocus')}>${confirm}</button>
            </div>`, { onClose: () => answer(false) });
        box.addEventListener('click', (e) => {
            const b = e.target.closest('[data-x]');
            if (!b) return;
            answer(b.dataset.x === 'yes');
            close();
        });
    });
}

/** Asked before throwing away what someone typed in a dialog or on a page. Resolves true to discard. */
export const confirmDiscard = () => confirmDialog({
    title: 'Discard your changes?', message: 'What you changed here isn’t saved yet.',
    confirm: 'Discard', cancel: 'Keep editing', danger: true,
});

let toastTimer;
/**
 * A message at the bottom. kind 'good' | 'bad'. Errors stay until closed (×); other messages go after a
 * time that grows with their length. action: {label, run} adds a button, e.g. Undo.
 */
export function toast(message, kind = 'good', { action = null } = {}) {
    document.querySelectorAll('.toast').forEach((t) => t.remove());
    clearTimeout(toastTimer);
    const t = document.createElement('div');
    t.className = `toast ${kind}`;
    t.setAttribute('role', kind === 'bad' ? 'alert' : 'status');
    mount(t, html`${icon(kind === 'bad' ? 'alert' : 'checkCircle', 'sm')}<span>${message}</span>${action ? html`<button type="button" class="toast-action" data-t="act">${action.label}</button>` : ''}<button type="button" class="toast-close" data-t="x" aria-label="Close" title="Close">${icon('x', 'xs')}</button>`);
    const remove = () => { clearTimeout(toastTimer); t.classList.add('out'); setTimeout(() => t.remove(), 260); };
    t.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-t]');
        if (!b) return;
        remove();
        if (b.dataset.t === 'act') {
            try { await action.run(); } catch (ex) { toast(String((ex && ex.message) || ex), 'bad'); }
        }
    });
    document.body.appendChild(t);
    if (kind !== 'bad') toastTimer = setTimeout(remove, Math.min(10000, 2600 + String(message).length * 45 + (action ? 4000 : 0)));
}

// ---------- Help ----------
export const GUIDE_URL = `https://github.com/${GITHUB_REPO}`;
/** The guide's part about something: '#anchor' in the README, or 'docs/SETUP.md#anchor' */
export const guideUrl = (where) => (where.startsWith('docs/') ? `${GUIDE_URL}/blob/main/${where}` : `${GUIDE_URL}${where.startsWith('#') ? where : `#${where}`}`);
/** A small "?" next to a page title, opening the guide's part about that page */
export const helpLink = (where, title = 'How this page works') => html`<a class="help-link" href="${guideUrl(where)}" target="_blank" rel="noopener" title="${title}" aria-label="${title} (opens the guide)">?</a>`;

/** Disable a button while an async action runs. */
export async function busy(btn, fn, label) {
    if (!btn) return fn();
    const old = btn.innerHTML;
    btn.classList.add('busy');
    if (label) btn.textContent = label;
    try { return await fn(); } finally { btn.classList.remove('busy'); if (btn.isConnected) btn.innerHTML = old; }
}

// ---------- Time (India) ----------
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function ist(ms) {
    const d = new Date(ms + IST_OFFSET_MS);
    return {
        dow: d.getUTCDay(), day: d.getUTCDate(), mon: d.getUTCMonth(), year: d.getUTCFullYear(),
        hh: d.getUTCHours(), mm: d.getUTCMinutes(), ymd: d.toISOString().slice(0, 10),
    };
}
const hm = (t) => `${String(t.hh).padStart(2, '0')}:${String(t.mm).padStart(2, '0')}`;
/** "Monday, 10:00" within the coming week, else "Mon 7 Dec, 10:00". */
export function whenLong(ms, now = Date.now()) {
    const t = ist(ms);
    if (ms - now < 6.5 * 864e5 && ms > now) return `${DAYS[t.dow]}, ${hm(t)}`;
    return `${DAYS[t.dow].slice(0, 3)} ${t.day} ${MONTHS[t.mon]}, ${hm(t)}`;
}
/** "30 Nov, 10:02 IST" */
export function whenShort(ms) {
    const t = ist(ms);
    return `${t.day} ${MONTHS[t.mon]}, ${hm(t)} IST`;
}
export function dateShort(ymd) {
    const [, m, d] = String(ymd).split('-').map(Number);
    return m ? `${d} ${MONTHS[m - 1]}` : ymd;
}
export function relative(ms, now = Date.now()) {
    const s = Math.round((ms - now) / 1000);
    const a = Math.abs(s);
    if (a < 45) return s > 0 ? 'in a moment' : 'just now';
    let t;
    if (a < 3600) t = `${Math.round(a / 60)} min`;
    else if (a < 86400) t = `${Math.round(a / 3600)} h`;
    else { const n = Math.round(a / 86400); t = `${n} day${n > 1 ? 's' : ''}`; }
    return s > 0 ? `in ${t}` : `${t} ago`;
}
/** By this computer's clock: morning 5–12, afternoon 12–17, evening 17–23, and just "Hi" late at night. */
export function greeting(now = Date.now()) {
    const h = new Date(now).getHours();
    if (h >= 5 && h < 12) return 'Good morning';
    if (h >= 12 && h < 17) return 'Good afternoon';
    if (h >= 17 && h < 23) return 'Good evening';
    return 'Hi';
}
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
