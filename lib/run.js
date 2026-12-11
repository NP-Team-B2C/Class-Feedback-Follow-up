// One run: ratings → low ones → route by topic → claim → look up learners → Gmail drafts.
// Everything that touches the network is passed in, so this can be tested with fakes.
import { COL, LOW_AREAS_FALLBACK, LOOKUP_DELAY_MS, TEAM_QUESTION_ID, INSTRUCTOR_FALLBACK } from './config.js';
import { norm, normKey, addDays, istToday, isEmail, firstName, joinWords, prettyDate, longDate } from './text.js';
import { rowsToObjects, missingColumns, findLow, cohortsByClass, cohortsBySession, formatCohorts, topicOf, hasNoTopic, hasFullCohorts, canonicalColumns, lowAreaQuestions } from './ratings.js';
import { sessionKey, NO_DATES } from './sheet-model.js';
import { catchUpDays, mergeLowDates, formatLowDates } from './new-topics.js';
import { route, placesOf } from './routing.js';
import { checkTemplate, fillTemplate, currentSubject } from './template.js';
import { buildRawEmail } from './mime.js';
import { followUps, followUpPrefs } from './followups.js';
import { versionProblem } from './updater.js';

const FLUSH_EVERY = 10;
export const NO_TOPIC_NOTE = 'This class has no topic in Uplevel, so its class name is used. Add it to Also matches of the right topic, or set the topic in Uplevel';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** The longest stretch a person can run by hand, in days before today */
export const MAX_RUN_DAYS = 62;

/** Thrown inside a run when the person clicks Stop */
class Stopped extends Error {}

const isYmd = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''));

/**
 * The dates a run looks at, as a person chose them (India time): {days: N} is the last N days and
 * today; {from, to} is those dates, both included. Throws a readable error for a range that can't run.
 * @returns {{from: string, to: string}}
 */
export function checkRange(range, now = Date.now()) {
    const today = istToday(now);
    if (range && range.days != null && range.days !== '') {
        const n = Number(range.days);
        if (!Number.isInteger(n) || n < 1 || n > MAX_RUN_DAYS) throw new Error(`Pick from 1 to ${MAX_RUN_DAYS} days.`);
        return { from: addDays(today, -n), to: today };
    }
    if (!range || !isYmd(range.from) || !isYmd(range.to)) throw new Error('Pick a start and an end date.');
    if (range.from > range.to) throw new Error('The start date is after the end date.');
    if (range.to > today) throw new Error("The end date can't be after today.");
    if (range.from < addDays(today, -MAX_RUN_DAYS)) throw new Error(`Pick dates within the last ${MAX_RUN_DAYS} days.`);
    return { from: range.from, to: range.to };
}

/**
 * The dates a run looks at (India time): the last `days` days and today, or the range a person chose.
 * Today counts too: a US class on Thursday evening is rated on Friday morning in India.
 */
export function runDates(now, days, range = null) {
    const today = istToday(now);
    const { from, to } = range ? checkRange(range, now) : { from: addDays(today, -Math.max(1, days)), to: today };
    const list = [];
    for (let d = from; d <= to; d = addDays(d, 1)) list.push(d);
    return { from, to, list };
}

/**
 * @param {object} deps
 * @param deps.store   SheetStore
 * @param deps.metabase {check(), fetchDay(date, questionId) → {cols, rows, truncated}}
 * @param deps.uplevel  {check(), lookup(studentId) → {name, email} | {error}}
 * @param deps.gmail    {createDraft(raw) → draftId, sendMessage(raw) → messageId}
 * @param deps.me       {email, name}
 * @param deps.personal {template?: {subject, body}, senderName?: string, mode?: 'draft' | 'send'}
 * @param deps.range   dates the person chose ({days} or {from, to}, see checkRange); else the team's lookback
 * @param deps.shouldStop async () => true once the person clicked Stop
 * @param deps.canReadGmail the person allowed reading Gmail, which follow-ups need
 * @param deps.version  this extension's version, checked against the team's min_version
 * @returns summary; `summary.error` is set if the run failed, `summary.stopped` if the person stopped it,
 *   `summary.followUps` when automatic follow-ups are on
 */
export async function runOnce({ store, metabase, uplevel, gmail, me, personal = {}, range = null, canReadGmail = false, version = null, now = Date.now(), onProgress = () => {}, shouldStop = async () => false, sleep = wait }) {
    const meEmail = me.email.toLowerCase();
    const mode = personal.mode === 'send' ? 'send' : 'draft';
    const summary = {
        at: new Date(now).toISOString(), mode, from: null, to: null, chosenDates: !!range,
        ratings: 0, low: 0, noStudent: 0, mine: 0, alreadyDone: 0, others: 0, lost: 0, byCohort: 0,
        question: null, fullCohorts: null,
        drafted: [], skipped: [], failed: [],
        pendingDecisions: { added: 0, forMe: 0, waiting: 0 },
        unplacedAdded: [], unplacedLow: [], noSender: [], problems: [], error: null, stopped: false,
        notEmailed: 0, catchUpDays: 0, newTopics: 0,
    };
    const pendingUpdates = [];
    let claimed = [];
    const done = new Set();
    const stopHere = async () => { if (await shouldStop()) throw new Stopped('Stopped'); };

    try {
        onProgress('Reading the team sheet');
        const model = await store.load();
        summary.problems.push(...model.problems.map((p) => `${p.tab}${p.row ? ` row ${p.row}` : ''}: ${p.message}`));
        const s = model.settings;
        // The team can require a newer version (Settings tab, min_version) before anyone runs
        const tooOld = versionProblem(s.min_version, version);
        if (tooOld) throw new Error(tooOld);

        const own = personal.template && personal.template.subject ? personal.template : null;
        const template = own ? { subject: currentSubject(own.subject), body: own.body } : { subject: s.subject, body: s.body };
        const unknown = checkTemplate(template.subject, template.body);
        if (unknown.length) throw new Error(`The email template uses unknown placeholder(s): ${unknown.map((k) => `{${k}}`).join(', ')}`);

        // 1. Ratings
        const dates = runDates(now, s.lookback_days, range);
        summary.from = dates.from;
        summary.to = dates.to;
        // Topics placed after they had low ratings: their earlier days too, for those topics only
        const today = istToday(now);
        const catchUp = catchUpDays(model.unplaced.placed, { today, lookbackDays: s.lookback_days, covered: new Set(dates.list) });
        summary.catchUpDays = catchUp.list.length;
        onProgress('Checking Metabase');
        await metabase.check();
        const question = Number(s.metabase_question) || TEAM_QUESTION_ID;
        summary.question = question;
        const rows = [];
        const days = [...dates.list.map((date) => ({ date, only: null })), ...catchUp.list.map((date) => ({ date, only: catchUp.keys }))];
        for (const { date, only } of days) {
            await stopHere();
            onProgress(`Reading ratings for ${prettyDate(date)}${only ? ' (newly placed topics)' : ''}`);
            const got = await metabase.fetchDay(date, question);
            const cols = canonicalColumns(got.cols);
            const missing = missingColumns(cols);
            if (missing.length) throw new Error(`Metabase question ${question} doesn't have the column(s): ${missing.join(', ')}`);
            // Every cohort of each learner and class (the team's question), or one cohort per learner (600)
            summary.fullCohorts = summary.fullCohorts !== false && hasFullCohorts(cols);
            if (got.truncated) summary.problems.push(`Metabase returned its 2,000-row maximum for ${date}, so some ratings that day were missed`);
            const objects = rowsToObjects(cols, got.rows);
            rows.push(...(only ? objects.filter((row) => only.has(normKey(topicOf(row)))) : objects));
        }
        summary.ratings = rows.length;

        // 2. Low ones, routed by topic
        const { items, noStudent } = findLow(rows, s);
        summary.low = items.length;
        summary.noStudent = noStudent;
        const cohorts = cohortsByClass(rows);
        const sessionCohorts = cohortsBySession(rows);

        const mine = [];
        const unplacedLow = new Map();
        const lowDates = new Map(); // normKey(topic in no program) → class dates with low ratings
        const newPending = new Map();
        const noSender = new Map();
        const waitingForMe = new Set();
        const lowBy = new Map(); // "tab|topic" → low ratings, for Overview's topic filter
        for (const item of items) {
            const r = route(item, model.index, model.decisions, model.cohorts.rules);
            if (r.via === 'cohort') summary.byCohort++;
            if (r.problem) summary.problems.push(r.problem);
            if (r.kind === 'routed') {
                const k = `${r.entry.tab}|${item.topic}`;
                lowBy.set(k, (lowBy.get(k) || 0) + 1);
            }
            if (r.kind === 'unplaced') {
                const k = normKey(item.topic);
                if (k && model.unplaced.noEmailKeys.has(k)) {
                    summary.notEmailed++; // the team marked it No emails
                } else if (k) {
                    const u = unplacedLow.get(k) || { topic: item.topic, learners: 0 };
                    u.learners++;
                    unplacedLow.set(k, u);
                    if (!lowDates.has(k)) lowDates.set(k, new Set());
                    lowDates.get(k).add(item.date);
                }
            } else if (r.kind === 'decide') {
                // Picked per session (class + date): the same class can run for another program later
                const k = sessionKey(item.className, item.date);
                if (r.candidates.some((e) => e.sender === meEmail)) waitingForMe.add(k);
                if (!model.decisions.find(item.className, item.date) && !newPending.has(k)) {
                    newPending.set(k, {
                        className: item.className, date: item.date, topic: item.topic,
                        candidates: placesOf(r.candidates),
                        cohorts: formatCohorts(sessionCohorts.get(k)),
                    });
                }
            } else if (!r.entry.sender) {
                noSender.set(`${r.entry.tab}|${r.entry.section}|${r.entry.topic}`, { tab: r.entry.tab, topic: r.entry.topic });
            } else if (r.entry.sender === meEmail) {
                mine.push({ ...item, entry: r.entry });
            } else {
                summary.others++;
            }
        }
        summary.noSender = [...noSender.values()];
        summary.unplacedLow = [...unplacedLow.values()];
        summary.lowBy = [...lowBy.entries()].map(([k, n]) => { const [tab, topic] = k.split('|'); return { tab, topic, n }; });

        // Every rated topic that's in no tab goes to Unplaced topics once, low ratings or not,
        // so the team can place it before (or soon after) its first low rating
        const newUnplaced = new Map();
        for (const row of rows) {
            const topic = topicOf(row);
            const k = normKey(topic);
            if (!k || model.index.has(k) || model.unplaced.keys.has(k) || newUnplaced.has(k)) continue;
            const className = norm(row[COL.className]);
            newUnplaced.set(k, {
                topic, exampleClass: className,
                cohorts: formatCohorts(cohorts.get(normKey(className))),
                note: [hasNoTopic(row) ? NO_TOPIC_NOTE : '', unplacedLow.has(k) ? 'Had low ratings when first seen' : ''].filter(Boolean).join('. '),
                lowDates: mergeLowDates(NO_DATES, [...(lowDates.get(k) || [])], today),
            });
        }
        // New topics already listed: add this run's dates (once placed, catch-up reads those days)
        const dateUpdates = [];
        for (const u of model.unplaced.list) {
            const found = lowDates.get(normKey(u.topic));
            if (!found || !u.datesKnown) continue;
            const before = formatLowDates(u.lowDates);
            const text = mergeLowDates(before, [...found], today);
            if (text !== before) dateUpdates.push({ row: u.row, text });
        }
        summary.pendingDecisions.added = newPending.size;
        summary.pendingDecisions.forMe = waitingForMe.size;
        summary.pendingDecisions.waiting = model.decisions.list.filter((d) => !d.tab).length + newPending.size;
        summary.newTopics = model.unplaced.list.length + newUnplaced.size;
        if (newUnplaced.size) {
            await store.addUnplaced([...newUnplaced.values()], now);
            summary.unplacedAdded = [...newUnplaced.values()].map((u) => u.topic);
        }
        if (dateUpdates.length) await store.setUnplacedDates(dateUpdates);
        if (newPending.size) await store.addPendingDecisions([...newPending.values()]);

        // 3. Not already done by anyone
        const taken = store.takenKeys(now);
        const fresh = mine.filter((i) => !taken.has(i.key));
        summary.mine = mine.length;
        summary.alreadyDone = mine.length - fresh.length;
        if (fresh.length) {
            // 4. Make sure Uplevel works before claiming anything
            await stopHere();
            onProgress('Checking Uplevel');
            await uplevel.check();

            await stopHere();
            onProgress(`Claiming ${fresh.length} learner(s)`);
            const won = await store.claim(fresh.map((i) => ({
                key: i.key, studentId: i.studentId, date: i.date, className: i.className, topic: i.topic, tab: i.entry.tab,
            })), now);
            claimed = fresh.filter((i) => won.has(i.key));
            summary.lost = fresh.length - claimed.length;

            // 5. Look up each learner and create the draft
            const senderName = (personal.senderName || '').trim() || me.name || me.email;
            let n = 0;
            for (const item of claimed) {
                await stopHere();
                n++;
                onProgress(`${mode === 'send' ? 'Sending' : 'Drafting'} ${n} of ${claimed.length}`);
                const person = await uplevel.lookup(item.studentId);
                if (!person || !isEmail(person.email)) {
                    const reason = person && person.error ? `Uplevel lookup failed (${person.error})` : 'no valid email on Uplevel';
                    summary.skipped.push({ studentId: item.studentId, className: item.className, date: item.date, topic: item.topic, tab: item.entry.tab, reason });
                    pendingUpdates.push({ key: item.key, status: `skipped: ${reason}` });
                } else {
                    const values = {
                        first_name: firstName(person.name), full_name: person.name || '',
                        class_name: item.className, class_date: longDate(item.date), topic: item.topic,
                        instructor: item.instructor || INSTRUCTOR_FALLBACK,
                        low_areas: item.areas.length ? joinWords(item.areas) : LOW_AREAS_FALLBACK,
                        low_area_questions: lowAreaQuestions(item),
                        sender_name: senderName,
                    };
                    const learner = person.email.toLowerCase();
                    const cc = item.entry.cc.filter((e) => e !== meEmail && e !== learner);
                    try {
                        const raw = buildRawEmail({ to: [person.email], cc, subject: fillTemplate(template.subject, values), body: fillTemplate(template.body, values) });
                        const made = mode === 'send' ? await gmail.sendMessage(raw) : await gmail.createDraft(raw);
                        // The thread is what follow-ups read later (older adapters returned just the id)
                        const { id: gmailId, threadId = '' } = typeof made === 'string' ? { id: made } : made;
                        summary.drafted.push({ studentId: item.studentId, className: item.className, date: item.date, topic: item.topic, tab: item.entry.tab, cc: cc.length });
                        pendingUpdates.push({ key: item.key, status: mode === 'send' ? 'sent' : 'drafted', draftId: gmailId, threadId });
                    } catch (e) {
                        const reason = String((e && e.message) || e).slice(0, 200);
                        summary.failed.push({ studentId: item.studentId, className: item.className, date: item.date, topic: item.topic, tab: item.entry.tab, reason });
                        pendingUpdates.push({ key: item.key, status: `failed: ${reason}` });
                    }
                }
                done.add(item.key);
                if (pendingUpdates.length >= FLUSH_EVERY) await store.updateDrafted(pendingUpdates.splice(0));
                if (n < claimed.length) await sleep(LOOKUP_DELAY_MS);
            }
        }
        // Recorded before follow-ups read the sheet
        if (pendingUpdates.length) await store.updateDrafted(pendingUpdates.splice(0));

        // 6. Follow-ups, if the person turned them on (they need permission to read Gmail)
        if (followUpPrefs(personal).auto) {
            if (!canReadGmail) {
                summary.followUps = { needsPermission: true, created: [], failed: [], checked: 0, error: null };
            } else {
                await stopHere();
                const f = await followUps({ store, gmail, uplevel, me, personal, now, create: true, version, shouldStop, onProgress, sleep });
                summary.followUps = { created: f.created, failed: f.failed, checked: f.list.length, error: f.error, needsPermission: !!f.needsPermission };
                summary.problems.push(...f.problems);
                if (f.stopped) throw new Stopped('Stopped');
            }
        }
    } catch (e) {
        if (e instanceof Stopped) summary.stopped = true;
        else summary.error = String((e && e.message) || e);
        // Give back anything claimed but not finished, so the next run (anyone's) can do it
        const why = summary.stopped ? 'the run was stopped before reaching this learner' : summary.error.slice(0, 150);
        for (const item of claimed) {
            if (!done.has(item.key)) pendingUpdates.push({ key: item.key, status: `released: ${why}` });
        }
    } finally {
        if (pendingUpdates.length) {
            try { await store.updateDrafted(pendingUpdates.splice(0)); } catch (e) {
                summary.problems.push(`Could not update the Drafted tab: ${e.message || e}`);
            }
        }
    }
    return summary;
}
