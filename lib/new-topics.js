// New topics: Uplevel topic names no program lists yet, and placing them. Pure functions; SheetStore
// (lib/sheet.js) writes the sheet and runOnce (lib/run.js) records dates and catches up.
import { ALL_TOPICS, HEADERS, CATCH_UP_DAYS, SYSTEM_TABS } from './config.js';
import { norm, normKey, addDays } from './text.js';
import { parseLowDates, NO_DATES } from './sheet-model.js';
import { OLDER, SECTION_NOTE } from './topic-sync.js';

const YMD = /^\d{4}-\d{2}-\d{2}$/;

/** The Low ratings on cell for these dates: sorted, each once, or "none". */
export const formatLowDates = (dates) => (dates.length ? [...new Set(dates)].sort().join(', ') : NO_DATES);

/**
 * The Low ratings on cell with `newDates` added and dates over CATCH_UP_DAYS old dropped.
 * null for an empty (not known) cell: it stays empty, so catch-up keeps using First seen.
 */
export function mergeLowDates(text, newDates, today) {
    const { known, dates } = parseLowDates(text);
    if (!known) return null;
    const oldest = addDays(today, -CATCH_UP_DAYS);
    return formatLowDates([...dates, ...newDates].filter((d) => YMD.test(d) && d >= oldest && d <= today));
}

/**
 * The extra days a run reads for topics placed after they had low ratings: their Low ratings on
 * dates, or for a row with none recorded (from before dates were recorded, or written by an older
 * version), every day from First seen minus the lookback to the day it was placed (On), or to First
 * seen when it was placed in the sheet by hand. Only days within CATCH_UP_DAYS and not already in
 * the run (`covered`), so it stops by itself.
 * @param placed parseUnplaced(...).placed
 * @returns {{list: string[], keys: Set<string>}} days, and the topics (normKey) to keep from them
 */
export function catchUpDays(placed, { today, lookbackDays, covered = new Set() }) {
    const oldest = addDays(today, -CATCH_UP_DAYS);
    const days = new Set();
    const keys = new Set();
    for (const u of placed || []) {
        let list = u.lowDates || [];
        if (!u.datesKnown) {
            if (!YMD.test(u.firstSeen)) continue;
            list = [];
            const from = addDays(u.firstSeen, -Math.max(1, Number(lookbackDays) || 1));
            const to = YMD.test(u.on) && u.on > u.firstSeen ? u.on : u.firstSeen;
            for (let d = from < oldest ? oldest : from; d <= to && d <= today; d = addDays(d, 1)) list.push(d);
        }
        let any = false;
        for (const d of list) {
            if (d < oldest || d > today || covered.has(d)) continue;
            days.add(d);
            any = true;
        }
        if (any) keys.add(normKey(u.topic));
    }
    return { list: [...days].sort(), keys };
}

/**
 * Text that the cohort names of a new program contain, from Cohorts seen cells ("Name (11), Other (2)"):
 * the words the main cohorts' names start with (the part before " - ", which is the batch).
 * A cohort with under a fifth of the learners is left out. '' when they share nothing.
 */
export function cohortHint(cohortTexts) {
    const counts = new Map();
    for (const text of cohortTexts || []) {
        const re = /(.+?) \((\d+)\)(?:, |$)/g;
        const s = String(text || '');
        let m;
        while ((m = re.exec(s))) {
            const name = norm(m[1]);
            if (!name || name.startsWith('(')) continue;
            counts.set(name, (counts.get(name) || 0) + Number(m[2]));
        }
    }
    const total = [...counts.values()].reduce((a, n) => a + n, 0);
    if (!total) return '';
    const main = [...counts.entries()].filter(([, n]) => n >= total / 5).map(([c]) => c.split(' - ')[0].split(' '));
    let words = main[0];
    for (const w of main.slice(1)) {
        let i = 0;
        while (i < words.length && i < w.length && normKey(words[i]) === normKey(w[i])) i++;
        words = words.slice(0, i);
    }
    return words.join(' ').replace(/[\s\-|:,&(]+$/, '').trim();
}

/** Why a new program can't have this name ('' if it can). `titles`: the sheet's tabs now. */
export function programNameProblem(name, titles) {
    const n = norm(name);
    if (!n) return 'Type a name for the program.';
    if (n.length > 60) return 'Keep the name to 60 characters or fewer.';
    if (SYSTEM_TABS.some((t) => normKey(t) === normKey(n))) return `“${n}” is a tab used by the extension. Pick another name.`;
    const taken = (titles || []).find((t) => normKey(t) === normKey(n));
    return taken ? `There's already a program called “${taken}”.` : '';
}

const sectionOf = (r) => norm(r && r[0]) || 'General';
const hasTopic = (r) => !!norm(r && r[1]);

/**
 * A program tab's rows with topics added to a section: after the section's last row, or for a new
 * section (with its All topics row from `sectionDefaults`) before "Older curriculum", else at the end.
 * @param values the tab's rows now (header first)
 * @param topics [{topic, sender?, cc?: string[], note?, also?: Also matches cell, extra?: cells after it}];
 *   a name typed twice is added once
 * @throws when a topic is already in the section
 */
export function insertTopicRows(values, { section, topics, sectionDefaults = null }) {
    const rows = (values || []).map((r) => [...(r || [])]);
    if (!rows.length || normKey(rows[0][0]) !== normKey(HEADERS.program[0])) rows.unshift([...HEADERS.program]);
    const want = norm(section) || 'General';
    const at = [];
    rows.forEach((r, i) => { if (i > 0 && hasTopic(r) && normKey(sectionOf(r)) === normKey(want)) at.push(i); });
    const name = at.length ? norm(rows[at[0]][0]) : want; // the section as the tab spells it
    const shown = at.length ? sectionOf(rows[at[0]]) : want;
    const seen = new Set();
    const fresh = [];
    for (const t of topics || []) {
        const topic = norm(t.topic);
        const k = normKey(topic);
        if (!topic || seen.has(k)) continue;
        if (at.some((i) => normKey(rows[i][1]) === k)) throw new Error(`"${topic}" is already in ${shown}`);
        seen.add(k);
        fresh.push([name, topic, t.sender || '', (t.cc || []).join(', '), t.note || '', t.also || '', ...(t.extra || [])]);
    }
    let where;
    if (at.length) {
        where = at[at.length - 1] + 1;
    } else {
        const d = sectionDefaults || {};
        fresh.unshift([want, ALL_TOPICS, d.sender || '', (d.cc || []).join(', '), SECTION_NOTE, '']);
        const older = rows.findIndex((r, i) => i > 0 && hasTopic(r) && normKey(sectionOf(r)) === normKey(OLDER));
        let last = 0;
        rows.forEach((r, i) => { if (r.some((c) => norm(c))) last = i; });
        where = older > 0 && normKey(want) !== normKey(OLDER) ? older : last + 1;
    }
    rows.splice(where, 0, ...fresh);
    return rows;
}

const STOP = new Set(['and', 'the', 'for', 'with', 'from', 'into', 'your', 'how', 'what']);
/** A name's words for comparing: 3+ letters, the first 4 letters of each ("graphs" and "graphrag" → "grap"). */
const stems = (s) => new Set(normKey(s).split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !STOP.has(w)).map((w) => w.slice(0, 4)));

/** At least this share of the new name's words must be in a topic's name to suggest it. */
export const SIMILAR_MIN = 0.34;
/** …and this share to show "Looks like" next to a new topic. */
export const LOOKS_LIKE_MIN = 0.5;

/**
 * Existing topics whose name (or an Also matches name) shares words with `name`, closest first.
 * score: the share of the new name's words found. A hint for people, never applied by itself.
 * @returns {Array<{entry, score}>}
 */
export function similarTopics(name, tabs, max = 3) {
    const want = stems(name);
    if (!want.size) return [];
    const out = [];
    for (const t of tabs || []) {
        for (const e of t.entries) {
            let best = null;
            for (const n of [e.topic, ...(e.aliases || [])]) {
                const have = stems(n);
                const common = [...want].filter((w) => have.has(w)).length;
                if (!common) continue;
                const score = common / want.size;
                const dice = (2 * common) / (want.size + have.size);
                if (!best || score > best.score || (score === best.score && dice > best.dice)) best = { score, dice, common, same: common === want.size && common === have.size };
            }
            if (best && best.score >= SIMILAR_MIN) out.push({ entry: e, ...best });
        }
    }
    out.sort((a, b) => b.score - a.score || b.dice - a.dice);
    return out.slice(0, max).map(({ entry, score, common, same }) => ({ entry, score, common, same }));
}

/**
 * The topic to suggest next to a new one ("Looks like …"), or null: at least half the new name's
 * words, and two words in common or the same words (one shared word, like "Graphs", is too weak).
 */
export function looksLike(name, tabs) {
    const hit = similarTopics(name, tabs, 5).find((h) => h.score >= LOOKS_LIKE_MIN && (h.common >= 2 || h.same));
    return hit ? hit.entry : null;
}
