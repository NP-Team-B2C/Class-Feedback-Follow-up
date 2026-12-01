import { COL, QUESTIONS, QUESTION_BULLETS, COHORT_SEP } from './config.js';
import { norm, normKey } from './text.js';

export const REQUIRED_COLUMNS = [COL.topic, COL.className, COL.date, COL.studentUrl, COL.cohort, COL.overall, ...Object.keys(QUESTIONS)];

export const rowsToObjects = (cols, rows) => rows.map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i]])));

export const missingColumns = (cols) => REQUIRED_COLUMNS.filter((c) => !cols.includes(c));

const KNOWN_COLUMNS = [...REQUIRED_COLUMNS, COL.learnerCohorts, COL.classCohorts];
const bare = (c) => normKey(c).replace(/[\s?.]+$/, '');
/**
 * Column names as the extension knows them, so a question may leave off a final "?" or "."
 * (a "?" in Metabase SQL is read as a parameter, so the team's question can't use one).
 */
export const canonicalColumns = (cols) => cols.map((c) => KNOWN_COLUMNS.find((k) => k === c) || KNOWN_COLUMNS.find((k) => bare(k) === bare(c)) || c);

export function studentIdFromUrl(url) {
    const m = String(url || '').match(/\/update_student\/(\d+)/);
    return m ? Number(m[1]) : null;
}

const isNum = (v) => typeof v === 'number' && !Number.isNaN(v);

/** The name a rating is routed by: its topic, or the class name when the class has no topic in Uplevel. */
export const topicOf = (row) => norm(row[COL.topic]) || norm(row[COL.className]);
export const hasNoTopic = (row) => !norm(row[COL.topic]) && !!norm(row[COL.className]);

/** A list of cohort names from learner_cohorts or class_cohorts. */
export const splitCohorts = (v) => (v == null ? [] : String(v).split(COHORT_SEP).map(norm).filter(Boolean));

/** Does this question list every cohort of the learner and of the class? */
export const hasFullCohorts = (cols) => cols.includes(COL.learnerCohorts) && cols.includes(COL.classCohorts);

/**
 * The instructor, from the class name: what follows its last "with" ("… Live Class with Priya").
 * Not the questions' instructor column: Uplevel stores names encrypted, so that is unreadable.
 */
export function instructorOf(row) {
    const m = norm(row[COL.className]).match(/.*\bwith\s+(.+)$/i);
    return m ? m[1].trim() : '';
}

/**
 * Keep the low ratings and merge them to one item per learner per class per day.
 * Low = overall average below `overall_below`, or any question at or below
 * `any_question_at_or_below`.
 * `areas`: how the low questions read in a sentence; `lowQuestions`: their columns; `scores`: every rating.
 * @returns {{items: Array<{key, studentId, date, className, topic, instructor, cohort, learnerCohorts, classCohorts, overall, areas: string[], lowQuestions: string[], scores: object}>, noStudent: number}}
 */
export function findLow(rows, limits) {
    const byKey = new Map();
    let noStudent = 0;
    for (const row of rows) {
        const lowCols = Object.keys(QUESTIONS).filter((col) => isNum(row[col]) && row[col] <= limits.any_question_at_or_below);
        const areas = lowCols.map((col) => QUESTIONS[col]);
        const overall = row[COL.overall];
        const low = (isNum(overall) && overall < limits.overall_below) || areas.length > 0;
        if (!low) continue;

        const studentId = studentIdFromUrl(row[COL.studentUrl]);
        if (!studentId) { noStudent++; continue; }
        const date = String(row[COL.date] || '').slice(0, 10);
        const className = norm(row[COL.className]);
        const key = `${studentId}|${date}|${className}`;
        if (!byKey.has(key)) {
            byKey.set(key, {
                key, studentId, date, className,
                topic: topicOf(row),
                instructor: instructorOf(row),
                cohort: norm(row[COL.cohort]),
                learnerCohorts: splitCohorts(row[COL.learnerCohorts]),
                classCohorts: splitCohorts(row[COL.classCohorts]),
                overall: isNum(overall) ? overall : null,
                areas: [],
                lowQuestions: [],
                scores: {},
            });
        }
        const item = byKey.get(key);
        for (const a of areas) if (!item.areas.includes(a)) item.areas.push(a);
        for (const c of lowCols) if (!item.lowQuestions.includes(c)) item.lowQuestions.push(c);
        for (const c of Object.keys(QUESTIONS)) if (isNum(row[c]) && !(isNum(item.scores[c]) && item.scores[c] <= row[c])) item.scores[c] = row[c];
    }
    // Keep the areas in the order the questions are listed
    const order = Object.values(QUESTIONS);
    for (const item of byKey.values()) item.areas.sort((a, b) => order.indexOf(a) - order.indexOf(b));
    return { items: [...byKey.values()], noStudent };
}

/** For each class session (sessionKey of class name + date): how many ratings came from each cohort. */
export function cohortsBySession(rows) {
    const out = new Map();
    for (const row of rows) {
        const k = `${normKey(row[COL.className])}|${String(row[COL.date] || '').slice(0, 10)}`;
        const c = norm(row[COL.cohort]) || '(no cohort)';
        if (!out.has(k)) out.set(k, new Map());
        const m = out.get(k);
        m.set(c, (m.get(c) || 0) + 1);
    }
    return out;
}

/** For each class name: how many ratings came from each cohort (all ratings, not just low). */
export function cohortsByClass(rows) {
    const out = new Map();
    for (const row of rows) {
        const k = normKey(row[COL.className]);
        const c = norm(row[COL.cohort]) || '(no cohort)';
        if (!out.has(k)) out.set(k, new Map());
        const m = out.get(k);
        m.set(c, (m.get(c) || 0) + 1);
    }
    return out;
}

export function formatCohorts(counts, max = 300) {
    if (!counts) return '';
    const text = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([c, n]) => `${c} (${n})`).join(', ');
    return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/**
 * {low_area_questions}: one bullet for each question the learner rated low, in the email's order.
 * If none is at or below the limit (only the overall average was low), the learner's lowest-rated
 * questions; with no ratings at all, every question.
 */
export function lowAreaQuestions(item) {
    let cols = (item.lowQuestions || []).slice();
    if (!cols.length) {
        const scored = Object.entries(item.scores || {}).filter(([, v]) => isNum(v));
        const min = Math.min(...scored.map(([, v]) => v));
        cols = scored.length ? scored.filter(([, v]) => v === min).map(([c]) => c) : Object.keys(QUESTION_BULLETS);
    }
    return Object.keys(QUESTION_BULLETS).filter((c) => cols.includes(c)).map((c) => `• ${QUESTION_BULLETS[c]}`).join('\n');
}
