import { IST_OFFSET_MS } from './config.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LONG_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

/** Collapse runs of whitespace and trim. */
export const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/** Comparison key: normalised and lower-case. */
export const normKey = (s) => norm(s).toLowerCase();

export const isEmail = (s) => EMAIL_RE.test(String(s || '').trim());

/** Split a cell holding emails separated by commas, semicolons, spaces or new lines. */
export const splitEmails = (s) => String(s ?? '').split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);

export function firstName(full) {
    const w = norm(full).split(' ')[0] || '';
    return w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : 'there';
}

export function joinWords(list) {
    if (list.length <= 1) return list.join('');
    return `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}

export function prettyDate(ymd) {
    const [y, m, d] = ymd.split('-').map(Number);
    return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** As written in emails: "November 15, 2026" */
export function longDate(ymd) {
    const [y, m, d] = ymd.split('-').map(Number);
    return `${LONG_MONTHS[m - 1]} ${d}, ${y}`;
}

export function addDays(ymd, n) {
    const d = new Date(`${ymd}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
}

/** The calendar date in India for a moment in time. */
export const istDate = (ms) => new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 10);
export const istToday = (now = Date.now()) => istDate(now);

/** Readable India time, e.g. "30 Nov 2026, 10:00 IST". */
export function istTime(ms) {
    const d = new Date(ms + IST_OFFSET_MS);
    const hh = String(d.getUTCHours()).padStart(2, '0');
    const mm = String(d.getUTCMinutes()).padStart(2, '0');
    return `${prettyDate(d.toISOString().slice(0, 10))}, ${hh}:${mm} IST`;
}
