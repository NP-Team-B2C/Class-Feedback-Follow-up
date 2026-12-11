// Follow-ups: a reply in the learner's Gmail thread when they haven't answered the feedback email.
// Where each learner stands is read from the thread itself (sent? replied? follow-ups so far?), so it
// stays true to whatever the person did by hand in Gmail. Everything that touches the network is
// passed in, so this can be tested with fakes.
import { MAX_FOLLOW_UPS, FOLLOW_UP_DEFAULTS, FOLLOW_UP_WINDOW_DAYS, FOLLOW_UP_PLACEHOLDERS, COL, INSTRUCTOR_FALLBACK, LOOKUP_DELAY_MS } from './config.js';
import { normKey, addDays, istToday, isEmail, firstName, longDate } from './text.js';
import { instructorOf } from './ratings.js';
import { fillTemplate } from './template.js';
import { buildRawEmail } from './mime.js';
import { PLACE_SEP } from './routing.js';
import { choiceNow } from './renames.js';
import { versionProblem } from './updater.js';

const DAY_MS = 864e5;
const TEAM_DOMAIN = '@interviewkickstart.com';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const int = (v, lo, hi, fallback) => {
    const n = Number(v);
    return Number.isInteger(n) && n >= lo && n <= hi ? n : fallback;
};

/** This person's follow-up choices, with the defaults filled in. topics: 'all', or ['Tab', 'Tab › Topic', …] */
export function followUpPrefs(personal) {
    const f = (personal && personal.followUps) || {};
    return {
        auto: f.auto === true,
        count: int(f.count, 1, MAX_FOLLOW_UPS, FOLLOW_UP_DEFAULTS.count),
        days: int(f.days, 1, 60, FOLLOW_UP_DEFAULTS.days),
        topics: Array.isArray(f.topics) && f.topics.length ? f.topics.map(String) : 'all',
    };
}

/** The text of follow-up n: the person's own version if they wrote one, else the team's. */
export function followUpBody(n, personal, settings) {
    const own = personal && personal.followUpTemplates && personal.followUpTemplates[n];
    return own && String(own).trim() ? String(own) : settings[`followup_${n}_body`];
}

/** Placeholders in a follow-up text that follow-ups can't fill. Empty = fine. */
export function checkFollowUpTemplate(body) {
    const used = [...String(body ?? '').matchAll(/\{([a-z_]+)\}/g)].map((m) => m[1]);
    return [...new Set(used.filter((k) => !FOLLOW_UP_PLACEHOLDERS.includes(k)))];
}

/** "Re: " + the first email's subject, so Gmail keeps the follow-up in the same thread */
export const replySubject = (s) => {
    const t = String(s ?? '').trim();
    return /^re:/i.test(t) ? t : `Re: ${t}`;
};

const addressOf = (v) => {
    const m = String(v ?? '').match(/<([^>]+)>/);
    return (m ? m[1] : String(v ?? '')).trim().toLowerCase();
};

/** An out-of-office or other automatic answer: not a reply from the learner. h: lowercase headers */
export function isAutoReply(h) {
    const submitted = String(h['auto-submitted'] || '').trim().toLowerCase();
    if (submitted && submitted !== 'no') return true;
    if (h['x-autoreply'] || h['x-autorespond']) return true;
    if (/^(auto_reply|bulk|junk)$/i.test(String(h.precedence || '').trim())) return true;
    return /^(automatic reply|auto[- ]?reply|autoreply|out of (the )?office)/i.test(String(h.subject || '').trim());
}
const isBounce = (h) => /mailer-daemon|postmaster/i.test(addressOf(h.from));

/**
 * Where a learner stands, from their Gmail thread (see gmail.getThread).
 * state: 'not-sent' (still a draft) | 'deleted' (no email left) | 'replied' | 'bounced' |
 * 'draft-waiting' (a follow-up draft not sent yet) | 'waiting' (sent, no reply yet).
 */
export function threadState(thread, me) {
    const msgs = thread && thread.messages ? [...thread.messages].sort((a, b) => a.at - b.at) : [];
    const sent = msgs.filter((m) => m.labels.includes('SENT'));
    const hasDraft = msgs.some((m) => m.labels.includes('DRAFT'));
    if (!sent.length) return { state: hasDraft ? 'not-sent' : 'deleted', followUpsDone: 0 };
    const first = sent[0];
    const last = sent[sent.length - 1];
    const meKey = String(me || '').toLowerCase();
    // Anyone outside the team answering in the thread: the learner, even from another address
    const answers = msgs.filter((m) => !m.labels.includes('SENT') && !m.labels.includes('DRAFT') && m.at >= first.at)
        .filter((m) => { const from = addressOf(m.headers.from); return from && from !== meKey && !from.endsWith(TEAM_DOMAIN); });
    const lastId = last.headers['message-id'] || '';
    const base = {
        followUpsDone: sent.length - 1,
        lastSentAt: last.at,
        first: { subject: first.headers.subject || '', to: first.headers.to || '', cc: first.headers.cc || '' },
        lastMessageId: lastId,
        references: [last.headers.references || '', lastId].join(' ').trim(),
    };
    if (answers.some((m) => isBounce(m.headers))) return { ...base, state: 'bounced' };
    if (answers.some((m) => !isAutoReply(m.headers))) return { ...base, state: 'replied' };
    if (hasDraft) return { ...base, state: 'draft-waiting' };
    return { ...base, state: 'waiting' };
}

/**
 * The next follow-up for a learner: number n, whether it's due now, and when it will be.
 * Days count from when the last email was sent. force (by hand): no waiting for the days.
 * done: the person's number of follow-ups has been reached without a reply.
 */
export function nextFollowUp(st, prefs, now, { force = false } = {}) {
    const n = (st.followUpsDone || 0) + 1;
    if (st.state !== 'waiting') return { n, due: false, dueAt: null, done: false };
    if (n > prefs.count) return { n, due: false, dueAt: null, done: true };
    const dueAt = st.lastSentAt + prefs.days * DAY_MS;
    return { n, due: force || now >= dueAt, dueAt, done: false };
}

/** One word for the Follow-ups page: due, waiting, done, or the thread's own state */
export const statusOf = (st, next) => (st.state === 'waiting' ? (next.done ? 'done' : next.due ? 'due' : 'waiting') : st.state);

/** Is this emailed learner (a Drafted row) in the topics the person chose for follow-ups? */
export function inMyTopics(row, topics, index) {
    if (topics === 'all') return true;
    const entry = ((index && index.get(normKey(row.topic))) || []).find((e) => normKey(e.tab) === normKey(row.tab));
    const names = [row.tab, `${row.tab}${PLACE_SEP}${row.topic}`, entry ? `${entry.tab}${PLACE_SEP}${entry.topic}` : '']
        .filter(Boolean).map(normKey);
    return topics.some((t) => names.includes(normKey(t)));
}

/** Learners this person emailed whose class is recent enough to follow up (one row per learner + class) */
export function myEmailedRows(drafted, me, now) {
    const meKey = me.toLowerCase();
    const since = addDays(istToday(now), -FOLLOW_UP_WINDOW_DAYS);
    const byKey = new Map();
    for (const r of drafted) {
        if (r.sender !== meKey || (r.status !== 'drafted' && r.status !== 'sent') || r.classDate < since) continue;
        byKey.set(r.key, r);
    }
    return [...byKey.values()];
}

/**
 * Check this person's emailed learners and, with `create`, make the follow-ups that are due.
 * @param deps.store    SheetStore (its loaded model is used; loaded if needed)
 * @param deps.gmail    {getThread, getDraft, findSent, createDraft, sendMessage} (lib/google.js)
 * @param deps.uplevel  {check(), lookup(studentId)}: the learner's name, and their address to find older emails
 * @param deps.keys     only these learners (Follow up now); else every learner in the person's chosen topics
 * @param deps.force    by hand: don't wait for the days (never to someone who replied, or past the number)
 * @param deps.allTopics ignore the topic choice (the Follow-ups page shows every learner)
 * @returns {{list, created, failed, problems, stopped, error}}
 */
export async function followUps({
    store, gmail, uplevel, me, personal = {}, now = Date.now(), keys = null, force = false, create = false, allTopics = false, version = null,
    shouldStop = async () => false, onProgress = () => {}, sleep = wait,
}) {
    const out = { list: [], created: [], failed: [], problems: [], stopped: false, error: null };
    const model = store.model || await store.load();
    const tooOld = create ? versionProblem(model.settings.min_version, version) : '';
    if (tooOld) { out.error = tooOld; return out; }
    const prefs = followUpPrefs(personal);
    // Choices made before a program or topic was renamed still mean the same topics
    if (prefs.topics !== 'all') prefs.topics = prefs.topics.map((c) => choiceNow(c, model.renames, model.tabs));
    const mode = personal.mode === 'send' ? 'send' : 'draft';
    const want = keys ? new Set(keys) : null;
    const rows = myEmailedRows(model.drafted, me.email, now)
        .filter((r) => (want ? want.has(r.key) : allTopics || inMyTopics(r, prefs.topics, model.index)));

    if (create) {
        for (let n = 1; n <= prefs.count; n++) {
            const unknown = checkFollowUpTemplate(followUpBody(n, personal, model.settings));
            if (unknown.length) {
                out.error = `Follow-up ${n} uses placeholder(s) follow-ups can't fill: ${unknown.map((k) => `{${k}}`).join(', ')}. Change it on the Email page.`;
                return out;
            }
        }
    }

    const people = new Map();
    let uplevelOk = false;
    const person = async (studentId) => {
        if (people.has(studentId)) return people.get(studentId);
        if (!uplevelOk) { await uplevel.check(); uplevelOk = true; }
        const p = await uplevel.lookup(studentId);
        people.set(studentId, p);
        return p;
    };
    const foundThreads = [];
    const logged = [];
    const senderName = (personal.senderName || '').trim() || me.name || me.email;

    try {
        let i = 0;
        for (const r of rows) {
            if (await shouldStop()) { out.stopped = true; break; }
            i++;
            onProgress(`Checking replies: ${i} of ${rows.length}`);
            // 1. The learner's thread: recorded, else from the draft if it still exists, else found in Sent
            let threadId = r.threadId;
            let thread = threadId ? await gmail.getThread(threadId) : null;
            if (!thread && r.draftId) {
                const d = await gmail.getDraft(r.draftId);
                if (d && d.threadId) { threadId = d.threadId; thread = await gmail.getThread(threadId); }
            }
            if (!thread) {
                const p = await person(r.studentId);
                if (p && isEmail(p.email)) {
                    const sent = await gmail.findSent(p.email, addDays(r.classDate, -1));
                    const hit = sent.find((s) => s.subject.includes(r.className)) || sent.find((s) => /feedback/i.test(s.subject));
                    if (hit) { threadId = hit.threadId; thread = await gmail.getThread(threadId); }
                }
            }
            if (thread && threadId && threadId !== r.threadId) foundThreads.push({ key: r.key, threadId });

            const st = thread ? threadState(thread, me.email) : { state: 'not-found', followUpsDone: 0 };
            const next = nextFollowUp(st, prefs, now, { force });
            const item = {
                key: r.key, studentId: r.studentId, className: r.className, classDate: r.classDate, topic: r.topic, tab: r.tab,
                threadId: thread ? threadId : '', status: statusOf(st, next), followUpsDone: st.followUpsDone || 0,
                next: next.n, dueAt: next.dueAt, lastSentAt: st.lastSentAt || null,
            };
            out.list.push(item);
            if (!create || !next.due) continue;

            // 2. The follow-up: a reply in the thread, to the same people
            const n = next.n;
            onProgress(`${mode === 'send' ? 'Sending' : 'Drafting'} follow-up ${n} for ${r.className}`);
            try {
                const p = await person(r.studentId);
                const values = {
                    first_name: firstName((p && p.name) || ''), full_name: (p && p.name) || '',
                    class_name: r.className, class_date: longDate(r.classDate), topic: r.topic,
                    instructor: instructorOf({ [COL.className]: r.className }) || INSTRUCTOR_FALLBACK,
                    sender_name: senderName,
                };
                const raw = buildRawEmail({
                    to: [st.first.to], cc: st.first.cc ? [st.first.cc] : [],
                    subject: replySubject(st.first.subject),
                    body: fillTemplate(followUpBody(n, personal, model.settings), values),
                    headers: { 'In-Reply-To': st.lastMessageId, References: st.references },
                });
                const made = mode === 'send' ? await gmail.sendMessage(raw, threadId) : await gmail.createDraft(raw, threadId);
                item.status = mode === 'send' ? 'waiting' : 'draft-waiting';
                item.followUpsDone = mode === 'send' ? n : item.followUpsDone;
                out.created.push({ key: r.key, n, studentId: r.studentId, className: r.className, classDate: r.classDate, topic: r.topic, tab: r.tab, threadId });
                logged.push({ key: r.key, n, status: mode === 'send' ? 'sent' : 'drafted', gmailId: made.id, threadId });
            } catch (e) {
                if (e && (e.status === 401 || e.status === 403)) throw e;
                const reason = String((e && e.message) || e).slice(0, 200);
                out.failed.push({ key: r.key, n, studentId: r.studentId, className: r.className, classDate: r.classDate, topic: r.topic, tab: r.tab, reason });
                logged.push({ key: r.key, n, status: `failed: ${reason}`, gmailId: '', threadId });
            }
            await sleep(LOOKUP_DELAY_MS);
        }
    } catch (e) {
        out.error = String((e && e.message) || e);
        if (e && (e.status === 401 || e.status === 403)) out.needsPermission = true;
    } finally {
        // Remember threads found, and what went out, even if something failed halfway
        try { await store.setThreadIds(foundThreads); } catch (e) { out.problems.push(`Could not save thread IDs: ${e.message || e}`); }
        try { await store.addFollowUps(logged, now); } catch (e) { out.problems.push(`Could not record follow-ups in the sheet: ${e.message || e}`); }
    }
    return out;
}
