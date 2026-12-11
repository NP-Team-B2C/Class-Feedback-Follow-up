// Turns the shared sheet's cell values into plain objects. No network here.
import { SYSTEM_TABS, ALL_TOPICS, DEFAULT_SETTINGS, UNPLACED_STATUS } from './config.js';
import { norm, normKey, isEmail, splitEmails } from './text.js';

export const isProgramTab = (title) => !SYSTEM_TABS.includes(title);

const cell = (row, i) => norm(row && row[i]);

/** Topic names in one cell, one per line or separated by semicolons (names can contain commas). */
export const splitNames = (s) => String(s ?? '').split(/[\n;]+/).map(norm).filter(Boolean);
const isHeader = (row, first) => normKey(row && row[0]) === normKey(first);

/**
 * A program tab: columns Section | Topic | Sender | CC | Notes | Also matches.
 * A row whose Topic is "All topics" holds the section's defaults. A topic with a blank
 * Sender uses the section's Sender. CC is the section's CC plus the topic's own CC.
 * A topic name is listed once per section; two sections may list the same name when they
 * teach different classes under it (the extension then asks which section a class belongs to).
 * `row` is the 1-based sheet row. `shared` marks a topic name listed in more than one section.
 */
export function parseProgramTab(name, values) {
    const problems = [];
    const defaults = new Map();
    const raw = [];
    const seen = new Set();

    (values || []).forEach((r, i) => {
        if (i === 0 && isHeader(r, 'Section')) return;
        const row = i + 1;
        const topic = cell(r, 1);
        if (!topic) return;
        const section = cell(r, 0) || 'General';

        const senderList = splitEmails(r[2]);
        let sender = '';
        if (senderList.length > 1) {
            problems.push({ tab: name, row, message: `"${topic}" can only have one Sender, but has ${senderList.join(', ')}` });
        } else if (senderList.length === 1) {
            if (isEmail(senderList[0])) sender = senderList[0].toLowerCase();
            else problems.push({ tab: name, row, message: `"${topic}": Sender "${senderList[0]}" is not an email address` });
        }
        const cc = [];
        for (const e of splitEmails(r[3])) {
            if (isEmail(e)) cc.push(e.toLowerCase());
            else problems.push({ tab: name, row, message: `"${topic}": CC "${e}" is not an email address` });
        }

        if (normKey(topic) === normKey(ALL_TOPICS)) {
            if (defaults.has(section)) problems.push({ tab: name, row, message: `Section "${section}" has more than one "${ALL_TOPICS}" row; using the first` });
            else defaults.set(section, { sender, cc, row });
            return;
        }
        const k = `${normKey(section)}|${normKey(topic)}`;
        if (seen.has(k)) {
            problems.push({ tab: name, row, message: `"${topic}" is listed twice in section "${section}"; using the first one` });
            return;
        }
        seen.add(k);
        raw.push({ tab: name, section, topic, row, ownSender: sender, ownCc: cc, names: splitNames(r[5]) });
    });

    // Also matches: other names the same classes carry in Uplevel (older names, typos, India names).
    // Unique within a section; another section may use the same name for its own classes.
    const taken = new Set(seen);
    for (const e of raw) {
        e.aliases = [];
        for (const a of e.names) {
            const k = `${normKey(e.section)}|${normKey(a)}`;
            if (normKey(a) === normKey(e.topic)) continue;
            if (taken.has(k)) {
                problems.push({ tab: name, row: e.row, message: `"${a}" (Also matches of "${e.topic}") is already used in section "${e.section}"; ignoring it here` });
                continue;
            }
            taken.add(k);
            e.aliases.push(a);
        }
        delete e.names;
    }
    const sectionsOf = new Map();
    for (const e of raw) {
        const k = normKey(e.topic);
        if (!sectionsOf.has(k)) sectionsOf.set(k, new Set());
        sectionsOf.get(k).add(normKey(e.section));
    }

    const entries = raw.map((e) => {
        const d = defaults.get(e.section) || { sender: '', cc: [] };
        return {
            ...e,
            sender: e.ownSender || d.sender,
            senderInherited: !e.ownSender && !!d.sender,
            shared: sectionsOf.get(normKey(e.topic)).size > 1,
            cc: [...new Set([...d.cc, ...e.ownCc])],
        };
    });
    return { name, entries, defaults, problems };
}

/** normKey(topic or Uplevel name) → every tab entry it matches. */
export function buildTopicIndex(tabs) {
    const index = new Map();
    for (const t of tabs) {
        for (const e of t.entries) {
            for (const name of [e.topic, ...(e.aliases || [])]) {
                const k = normKey(name);
                if (!index.has(k)) index.set(k, []);
                index.get(k).push(e);
            }
        }
    }
    return index;
}

/** One class session: the class name and its date (YYYY-MM-DD). */
export const sessionKey = (className, date) => `${normKey(className)}|${norm(date)}`;

/**
 * Class decisions: Class name | Topic | Tab | Decided by | Decided at | Candidate tabs | Cohorts seen | Class date
 * A row with a Class date is about that session only. A row without one (older rows, or
 * typed in by hand) is about every session of the class.
 * find(className, date): the session's row, else the class-wide row, else null.
 */
export function parseDecisions(values) {
    const byClass = new Map();
    const bySession = new Map();
    const list = [];
    (values || []).forEach((r, i) => {
        if (i === 0 && isHeader(r, 'Class name')) return;
        const className = cell(r, 0);
        if (!className) return;
        const d = {
            className, topic: cell(r, 1), tab: cell(r, 2), decidedBy: cell(r, 3), decidedAt: cell(r, 4),
            candidates: cell(r, 5), cohorts: cell(r, 6), date: cell(r, 7), row: i + 1,
        };
        list.push(d);
        const map = d.date ? bySession : byClass;
        const k = d.date ? sessionKey(className, d.date) : normKey(className);
        if (!map.has(k)) map.set(k, d);
    });
    const find = (className, date) => (date && bySession.get(sessionKey(className, date))) || byClass.get(normKey(className)) || null;
    return { byClass, bySession, list, find };
}

/**
 * Cohorts: Cohort name contains | Program | Note. Program is a tab, several separated by ";" or
 * new lines, or "Tab › Section". `places` are checked against the sheet's tabs when it loads.
 */
export function parseCohorts(values) {
    const rules = [];
    (values || []).forEach((r, i) => {
        if (i === 0 && isHeader(r, 'Cohort name contains')) return;
        const text = cell(r, 0);
        const places = splitNames(r && r[1]);
        if (!text || !places.length) return;
        rules.push({ text, key: normKey(text), places, note: cell(r, 2), row: i + 1 });
    });
    return { rules };
}

/** Drafted: Key | Student ID | Class date | Class name | Topic | Tab | Sender | Status | Gmail draft ID | Time | Thread ID */
export function parseDrafted(values) {
    const out = [];
    (values || []).forEach((r, i) => {
        if (i === 0 && isHeader(r, 'Key')) return;
        const key = cell(r, 0);
        if (!key) return;
        out.push({
            key, studentId: cell(r, 1), classDate: cell(r, 2), className: cell(r, 3), topic: cell(r, 4), tab: cell(r, 5),
            sender: cell(r, 6).toLowerCase(), status: cell(r, 7), draftId: cell(r, 8), time: cell(r, 9), threadId: cell(r, 10), row: i + 1,
        });
    });
    return out;
}

/** Follow-ups: Key | Follow-up | Sender | Status | Gmail ID | Thread ID | Time */
export function parseFollowUps(values) {
    const out = [];
    (values || []).forEach((r, i) => {
        if (i === 0 && isHeader(r, 'Key')) return;
        const key = cell(r, 0);
        if (!key) return;
        out.push({
            key, n: Number(cell(r, 1)) || 0, sender: cell(r, 2).toLowerCase(), status: cell(r, 3), gmailId: cell(r, 4),
            threadId: cell(r, 5), time: cell(r, 6), row: i + 1,
        });
    });
    return out;
}

const YMD = /^\d{4}-\d{2}-\d{2}$/;
/** What Low ratings on says when a new topic had none */
export const NO_DATES = 'none';

/**
 * The Low ratings on cell of Unplaced topics. Empty: not known (rows from before dates were
 * recorded, or written by an older version). "none": known, no low ratings.
 */
export function parseLowDates(text) {
    const t = norm(text);
    if (!t) return { known: false, dates: [] };
    if (normKey(t) === NO_DATES) return { known: true, dates: [] };
    return { known: true, dates: [...new Set(t.split(/[\s,;]+/).filter((d) => YMD.test(d)))].sort() };
}

/**
 * Unplaced topics: Topic | First seen | Example class | Cohorts seen | Note | Low ratings on | Status | By | On.
 * `index` (buildTopicIndex) says which topics a program lists by now. The first row of a topic counts.
 * @returns {{all, list, noEmails, placed, keys: Set, noEmailKeys: Set}}
 *   list: new topics waiting for someone (in no program, not No emails); noEmails: marked No emails;
 *   placed: now in a program (placed from the extension or in the sheet); keys: every row's topic.
 */
export function parseUnplaced(values, index = new Map()) {
    const all = [];
    (values || []).forEach((r, i) => {
        if (i === 0 && isHeader(r, 'Topic')) return;
        const topic = cell(r, 0);
        if (!topic) return;
        const d = parseLowDates(r && r[5]);
        all.push({
            topic, firstSeen: cell(r, 1), exampleClass: cell(r, 2), cohorts: cell(r, 3), note: cell(r, 4),
            lowDates: d.dates, datesKnown: d.known, status: cell(r, 6), by: cell(r, 7).toLowerCase(), on: cell(r, 8), row: i + 1,
        });
    });
    const seen = new Set();
    const first = all.filter((u) => { const k = normKey(u.topic); if (seen.has(k)) return false; seen.add(k); return true; });
    const placed = first.filter((u) => index.has(normKey(u.topic)));
    const waiting = first.filter((u) => !index.has(normKey(u.topic)));
    const isNo = (u) => normKey(u.status) === normKey(UNPLACED_STATUS.noEmails);
    const noEmails = waiting.filter(isNo);
    return {
        all,
        list: waiting.filter((u) => !isNo(u)),
        noEmails,
        placed,
        keys: seen,
        noEmailKeys: new Set(noEmails.map((u) => normKey(u.topic))),
    };
}

/** Settings: Key | Value, on top of the defaults. */
export function parseSettings(values) {
    const result = { ...DEFAULT_SETTINGS };
    const problems = [];
    const seen = new Set(); // a key listed twice: the first row counts
    (values || []).forEach((r, i) => {
        if (i === 0 && isHeader(r, 'Key')) return;
        const key = cell(r, 0);
        if (!key || !(key in DEFAULT_SETTINGS) || seen.has(key)) return;
        seen.add(key);
        const v = r[1] == null ? '' : String(r[1]);
        if (typeof DEFAULT_SETTINGS[key] === 'number') {
            const n = Number(v.trim());
            if (v.trim() === '' || Number.isNaN(n)) problems.push({ tab: 'Settings', row: i + 1, message: `${key} should be a number, not "${v}"; using ${DEFAULT_SETTINGS[key]}` });
            else result[key] = n;
        } else if (v.trim()) {
            result[key] = v.replace(/\r\n/g, '\n');
        }
    });
    return { values: result, problems };
}
