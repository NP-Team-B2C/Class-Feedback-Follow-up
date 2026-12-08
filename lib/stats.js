// Overview numbers for a filter: the last run (from its summary), or a period (from the team sheet).
import { addDays, istToday, istDate, normKey } from './text.js';
import { PLACE_SEP } from './routing.js';

export const PERIODS = [
    { value: 'last', label: 'Last run' },
    { value: 'today', label: 'Today' },
    { value: '7', label: 'Last 7 days' },
    { value: '30', label: 'Last 30 days' },
    { value: 'dates', label: 'Chosen dates' },
];

/** What Overview opens on: the last run, every topic, my own */
export const DEFAULT_FILTER = { period: 'last', topic: '', person: 'me', from: '', to: '' };

/** A saved filter made safe: Last run exists only for Me */
export function cleanFilter(f) {
    const out = { ...DEFAULT_FILTER, ...(f || {}) };
    if (!PERIODS.some((p) => p.value === out.period)) out.period = 'last';
    if (!out.person) out.person = 'me';
    if (out.period === 'last' && out.person !== 'me') out.period = '7';
    return out;
}

const isYmd = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''));

/** The India dates a period covers, both included; null for the last run (or unfinished chosen dates) */
export function periodDates(f, now = Date.now()) {
    const today = istToday(now);
    switch (f.period) {
        case 'today': return { from: today, to: today };
        case '7': return { from: addDays(today, -6), to: today };
        case '30': return { from: addDays(today, -29), to: today };
        case 'dates': {
            if (!isYmd(f.from) || !isYmd(f.to)) return null;
            return f.from <= f.to ? { from: f.from, to: f.to } : { from: f.to, to: f.from };
        }
        default: return null;
    }
}

/** Does a learner's tab + topic match the Topics choice: '' every topic, 'Tab', or 'Tab › Topic'? */
export function matchesTopic(x, choice) {
    if (!choice) return true;
    const i = choice.indexOf(PLACE_SEP);
    if (i < 0) return normKey(x.tab) === normKey(choice);
    return normKey(x.tab) === normKey(choice.slice(0, i)) && normKey(x.topic) === normKey(choice.slice(i + PLACE_SEP.length));
}

/** Does a row's sender match the Person choice: 'me', 'team', or someone's email? */
export const matchesPerson = (sender, person, me) => person === 'team' || String(sender || '').toLowerCase() === (person === 'me' ? me : person).toLowerCase();

const dayOf = (iso) => {
    const t = Date.parse(iso);
    return Number.isNaN(t) ? '' : istDate(t);
};
const isDone = (status) => status === 'drafted' || status === 'sent';

/**
 * Totals for a period from the team sheet, by the India date each row was written.
 * model: {drafted, followUps} (see sheet-model.js). @returns {{emails, followUps, skipped, failed}}
 */
export function periodTotals(model, f, me, now = Date.now()) {
    const out = { emails: 0, followUps: 0, skipped: 0, failed: 0 };
    const range = periodDates(f, now);
    if (!range) return out;
    const inRange = (iso) => { const d = dayOf(iso); return d && d >= range.from && d <= range.to; };
    const placeOf = new Map(); // learner key → their Drafted row's tab and topic
    for (const r of model.drafted || []) {
        if (!placeOf.has(r.key) || isDone(r.status)) placeOf.set(r.key, r);
        if (!matchesPerson(r.sender, f.person, me) || !matchesTopic(r, f.topic) || !inRange(r.time)) continue;
        if (isDone(r.status)) out.emails++;
        else if (r.status.startsWith('skipped')) out.skipped++;
        else if (r.status.startsWith('failed')) out.failed++;
    }
    for (const r of model.followUps || []) {
        const place = placeOf.get(r.key);
        if (!isDone(r.status) || !matchesPerson(r.sender, f.person, me) || !inRange(r.time)) continue;
        if (f.topic && !(place && matchesTopic(place, f.topic))) continue;
        out.followUps++;
    }
    return out;
}

/**
 * The last run's numbers, kept to a Topics choice. Runs before this version didn't record the
 * tab of skipped or failed learners, or low ratings per topic: those count what they can, and
 * low is null.
 */
export function lastRunTotals(r, choice) {
    const f = r.followUps;
    if (!choice) {
        return { low: r.low ?? 0, drafted: r.drafted.length, skipped: r.skipped.length, failed: r.failed.length, followUps: f ? f.created.length : null };
    }
    const keep = (list) => (list || []).filter((x) => x.tab && matchesTopic(x, choice)).length;
    return {
        low: r.lowBy ? r.lowBy.filter((x) => matchesTopic(x, choice)).reduce((n, x) => n + x.n, 0) : null,
        drafted: keep(r.drafted), skipped: keep(r.skipped), failed: keep(r.failed),
        followUps: f ? keep(f.created) : null,
    };
}

/** The tabs and topics in the Drafted tab for a Person choice: [{tab, topics: [...]}], sorted */
export function topicOptions(drafted, person, me) {
    const byTab = new Map();
    for (const r of drafted || []) {
        if (!r.tab || !matchesPerson(r.sender, person, me)) continue;
        if (!byTab.has(r.tab)) byTab.set(r.tab, new Set());
        if (r.topic) byTab.get(r.tab).add(r.topic);
    }
    return [...byTab.entries()].sort((a, b) => a[0].localeCompare(b[0]))
        .map(([tab, topics]) => ({ tab, topics: [...topics].sort((a, b) => a.localeCompare(b)) }));
}

/** Everyone else who has emailed learners (Drafted rows), for the Person choice */
export function peopleIn(drafted, me) {
    const meKey = String(me || '').toLowerCase();
    return [...new Set((drafted || []).map((r) => r.sender).filter((s) => s && s !== meKey && /@/.test(s)))].sort();
}
