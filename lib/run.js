// One run: ratings → low ones → route by topic → claim → look up learners → Gmail drafts.
// Everything that touches the network is passed in, so this can be tested with fakes.
import { COL, LOW_AREAS_FALLBACK, LOOKUP_DELAY_MS, TEAM_QUESTION_ID, INSTRUCTOR_FALLBACK } from './config.js';
import { norm, normKey, addDays, istToday, isEmail, firstName, joinWords, prettyDate, longDate } from './text.js';
import { rowsToObjects, missingColumns, findLow, cohortsByClass, cohortsBySession, formatCohorts, topicOf, hasNoTopic, hasFullCohorts, canonicalColumns, lowAreaQuestions } from './ratings.js';
import { sessionKey } from './sheet-model.js';
import { route, placesOf } from './routing.js';
import { checkTemplate, fillTemplate, currentSubject } from './template.js';
import { buildRawEmail } from './mime.js';

const FLUSH_EVERY = 10;
export const NO_TOPIC_NOTE = 'This class has no topic in Uplevel, so its class name is used. Add it to Also matches of the right topic, or set the topic in Uplevel';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** The dates a run looks at: the last `days` days, up to yesterday (India time). */
export function runDates(now, days) {
    const to = addDays(istToday(now), -1);
    const from = addDays(to, -(Math.max(1, days) - 1));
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
 * @returns summary; `summary.error` is set if the run stopped
 */
export async function runOnce({ store, metabase, uplevel, gmail, me, personal = {}, now = Date.now(), onProgress = () => {}, sleep = wait }) {
    const meEmail = me.email.toLowerCase();
    const mode = personal.mode === 'send' ? 'send' : 'draft';
    const summary = {
        at: new Date(now).toISOString(), mode, from: null, to: null,
        ratings: 0, low: 0, noStudent: 0, mine: 0, alreadyDone: 0, others: 0, lost: 0, byCohort: 0,
        question: null, fullCohorts: null,
        drafted: [], skipped: [], failed: [],
        pendingDecisions: { added: 0, forMe: 0, waiting: 0 },
        unplacedAdded: [], unplacedLow: [], noSender: [], problems: [], error: null,
    };
    const pendingUpdates = [];
    let claimed = [];
    const done = new Set();

    try {
        onProgress('Reading the team sheet');
        const model = await store.load();
        summary.problems.push(...model.problems.map((p) => `${p.tab}${p.row ? ` row ${p.row}` : ''}: ${p.message}`));
        const s = model.settings;

        const own = personal.template && personal.template.subject ? personal.template : null;
        const template = own ? { subject: currentSubject(own.subject), body: own.body } : { subject: s.subject, body: s.body };
        const unknown = checkTemplate(template.subject, template.body);
        if (unknown.length) throw new Error(`The email template uses unknown placeholder(s): ${unknown.map((k) => `{${k}}`).join(', ')}`);

        // 1. Ratings
        const dates = runDates(now, s.lookback_days);
        summary.from = dates.from;
        summary.to = dates.to;
        onProgress('Checking Metabase');
        await metabase.check();
        const question = Number(s.metabase_question) || TEAM_QUESTION_ID;
        summary.question = question;
        const rows = [];
        for (const date of dates.list) {
            onProgress(`Reading ratings for ${prettyDate(date)}`);
            const got = await metabase.fetchDay(date, question);
            const cols = canonicalColumns(got.cols);
            const missing = missingColumns(cols);
            if (missing.length) throw new Error(`Metabase question ${question} doesn't have the column(s): ${missing.join(', ')}`);
            // Every cohort of each learner and class (the team's question), or one cohort per learner (600)
            summary.fullCohorts = summary.fullCohorts !== false && hasFullCohorts(cols);
            if (got.truncated) summary.problems.push(`Metabase returned its 2,000-row maximum for ${date}, so some ratings that day were missed`);
            rows.push(...rowsToObjects(cols, got.rows));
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
        const newPending = new Map();
        const noSender = new Map();
        const waitingForMe = new Set();
        for (const item of items) {
            const r = route(item, model.index, model.decisions, model.cohorts.rules);
            if (r.via === 'cohort') summary.byCohort++;
            if (r.problem) summary.problems.push(r.problem);
            if (r.kind === 'unplaced') {
                const k = normKey(item.topic);
                if (k) {
                    const u = unplacedLow.get(k) || { topic: item.topic, learners: 0 };
                    u.learners++;
                    unplacedLow.set(k, u);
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
            });
        }
        summary.pendingDecisions.added = newPending.size;
        summary.pendingDecisions.forMe = waitingForMe.size;
        summary.pendingDecisions.waiting = model.decisions.list.filter((d) => !d.tab).length + newPending.size;
        if (newUnplaced.size) {
            await store.addUnplaced([...newUnplaced.values()], now);
            summary.unplacedAdded = [...newUnplaced.values()].map((u) => u.topic);
        }
        if (newPending.size) await store.addPendingDecisions([...newPending.values()]);

        // 3. Not already done by anyone
        const taken = store.takenKeys(now);
        const fresh = mine.filter((i) => !taken.has(i.key));
        summary.mine = mine.length;
        summary.alreadyDone = mine.length - fresh.length;
        if (!fresh.length) return summary;

        // 4. Make sure Uplevel works before claiming anything
        onProgress('Checking Uplevel');
        await uplevel.check();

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
            n++;
            onProgress(`${mode === 'send' ? 'Sending' : 'Drafting'} ${n} of ${claimed.length}`);
            const person = await uplevel.lookup(item.studentId);
            if (!person || !isEmail(person.email)) {
                const reason = person && person.error ? `Uplevel lookup failed (${person.error})` : 'no valid email on Uplevel';
                summary.skipped.push({ studentId: item.studentId, className: item.className, date: item.date, reason });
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
                    const gmailId = mode === 'send' ? await gmail.sendMessage(raw) : await gmail.createDraft(raw);
                    summary.drafted.push({ studentId: item.studentId, className: item.className, date: item.date, topic: item.topic, tab: item.entry.tab, cc: cc.length });
                    pendingUpdates.push({ key: item.key, status: mode === 'send' ? 'sent' : 'drafted', draftId: gmailId });
                } catch (e) {
                    const reason = String((e && e.message) || e).slice(0, 200);
                    summary.failed.push({ studentId: item.studentId, className: item.className, date: item.date, reason });
                    pendingUpdates.push({ key: item.key, status: `failed: ${reason}` });
                }
            }
            done.add(item.key);
            if (pendingUpdates.length >= FLUSH_EVERY) await store.updateDrafted(pendingUpdates.splice(0));
            if (n < claimed.length) await sleep(LOOKUP_DELAY_MS);
        }
    } catch (e) {
        summary.error = String((e && e.message) || e);
        // Give back anything claimed but not finished, so the next run (anyone's) can do it
        for (const item of claimed) {
            if (!done.has(item.key)) pendingUpdates.push({ key: item.key, status: `released: ${summary.error.slice(0, 150)}` });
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
