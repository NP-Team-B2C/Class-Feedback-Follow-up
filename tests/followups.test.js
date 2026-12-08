import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeSheetsApi, mailPart } from './fake-api.js';
import { FakeGmail, headersOfRaw } from './fake-gmail.js';
import { SheetStore } from '../lib/sheet.js';
import { runOnce } from '../lib/run.js';
import { followUps, threadState, nextFollowUp, followUpPrefs, inMyTopics, isAutoReply, replySubject, checkFollowUpTemplate } from '../lib/followups.js';
import { HEADERS, TAB, COL, QUESTIONS, DEFAULT_SETTINGS } from '../lib/config.js';

const ME = { email: 'me@ik.com', name: 'Asha Rao' };
const DAY = 864e5;
const NOW = Date.parse('2026-11-30T04:30:00Z'); // the first run: Monday 10:00 IST
const COLS = [COL.topic, COL.className, COL.date, COL.studentUrl, COL.cohort, COL.overall, ...Object.keys(QUESTIONS)];
const r = (id, topic, cls, date, overall) => [topic, cls, `${date}T00:00:00Z`, `https://uplevel.interviewkickstart.com/update_student/${id}/`, 'ML IP Oct', overall, 3, 4, 4, 3, 4];

function teamSheet() {
    return {
        'IP Domain - ML': [HEADERS.program,
            ['Domain', 'All topics', '', 'lead@ik.com', ''],
            ['Domain', 'Deep Learning I', 'me@ik.com', 'co@ik.com', ''],
            ['Domain', 'Unsupervised Learning', 'me@ik.com', '', ''],
        ],
        [TAB.decisions]: [HEADERS[TAB.decisions]],
        [TAB.drafted]: [HEADERS[TAB.drafted]],
        [TAB.unplaced]: [HEADERS[TAB.unplaced]],
        [TAB.settings]: [HEADERS[TAB.settings]],
        [TAB.changes]: [HEADERS[TAB.changes]],
    };
}

const PEOPLE = { 101: { name: 'ravi kumar', email: 'ravi@example.com' }, 102: { name: 'Mira Shah', email: 'mira@example.com' } };
const uplevel = (lookups = []) => ({ async check() {}, async lookup(id) { lookups.push(id); return PEOPLE[id] || { error: 'HTTP 404' }; } });

/** A team sheet where I drafted the feedback email to learners 101 (Deep Learning I) and 102 (Unsupervised Learning) */
async function emailed(rows = [r(101, 'Deep Learning I', 'Live Deep Learning I with Priya', '2026-11-28', 3), r(102, 'Unsupervised Learning', 'Live UL with Vik', '2026-11-28', 3)]) {
    const api = new FakeSheetsApi(teamSheet());
    const gmail = new FakeGmail(ME.email, NOW);
    const s = await runOnce({
        store: new SheetStore(api, 'sheet1', ME.email), gmail, uplevel: uplevel(), me: ME, now: NOW, sleep: async () => {},
        metabase: { async check() {}, async fetchDay(date) { return { cols: COLS, rows: rows.filter((x) => x[2].startsWith(date)), truncated: false }; } },
    });
    assert.equal(s.drafted.length, rows.length);
    const drafted = api.tab(TAB.drafted).slice(1);
    return { api, gmail, drafted, draftOf: (id) => drafted.find((x) => x[1] === String(id))[8], threadOf: (id) => drafted.find((x) => x[1] === String(id))[10] };
}

const fu = (api, gmail, now, extra = {}) => followUps({
    store: new SheetStore(api, 'sheet1', ME.email), gmail, uplevel: uplevel(), me: ME, now, create: true, sleep: async () => {},
    personal: { followUps: { auto: true, count: 2, days: 3 } }, ...extra,
});
const statusOf = (out, id) => out.list.find((x) => x.studentId === String(id)).status;
const logRows = (api) => api.tab(TAB.followUps).slice(1);

// ---------- Pure rules ----------

const msg = (labels, at, headers = {}) => ({ id: `x${at}`, labels, at, headers: { from: 'me@ik.com', to: 'l@example.com', subject: 'S', 'message-id': `<${at}@x>`, ...headers } });

test('threadState: from what is in the thread', () => {
    assert.equal(threadState(null, 'me@ik.com').state, 'deleted');
    assert.equal(threadState({ messages: [msg(['DRAFT'], 1)] }, 'me@ik.com').state, 'not-sent');
    const sent = msg(['SENT'], 10, { cc: 'co@ik.com' });
    const w = threadState({ messages: [sent] }, 'me@ik.com');
    assert.deepEqual([w.state, w.followUpsDone, w.lastSentAt, w.first.subject, w.first.cc, w.lastMessageId], ['waiting', 0, 10, 'S', 'co@ik.com', '<10@x>']);
    assert.equal(threadState({ messages: [sent, msg(['INBOX'], 20, { from: 'Learner <l@example.com>' })] }, 'me@ik.com').state, 'replied');
    assert.equal(threadState({ messages: [sent, msg(['INBOX'], 20, { from: 'other@gmail.com' })] }, 'me@ik.com').state, 'replied', 'a reply from another address of the learner counts');
    assert.equal(threadState({ messages: [sent, msg(['INBOX'], 20, { from: 'l@example.com', 'auto-submitted': 'auto-replied' })] }, 'me@ik.com').state, 'waiting', 'out of office is not a reply');
    assert.equal(threadState({ messages: [sent, msg(['INBOX'], 20, { from: 'l@example.com', subject: 'Automatic reply: S' })] }, 'me@ik.com').state, 'waiting');
    assert.equal(threadState({ messages: [sent, msg(['INBOX'], 20, { from: 'lead@interviewkickstart.com' })] }, 'me@ik.com').state, 'waiting', "a colleague in the thread isn't the learner");
    assert.equal(threadState({ messages: [sent, msg(['INBOX'], 20, { from: 'Mail Delivery Subsystem <mailer-daemon@googlemail.com>' })] }, 'me@ik.com').state, 'bounced');
    const two = threadState({ messages: [sent, msg(['SENT'], 30, { references: '<10@x>' }), msg(['DRAFT'], 40)] }, 'me@ik.com');
    assert.deepEqual([two.state, two.followUpsDone, two.lastSentAt, two.references], ['draft-waiting', 1, 30, '<10@x> <30@x>']);
});

test('isAutoReply and the reply subject', () => {
    assert.ok(isAutoReply({ 'auto-submitted': 'auto-generated' }));
    assert.ok(!isAutoReply({ 'auto-submitted': 'no' }));
    assert.ok(isAutoReply({ 'x-autoreply': 'yes' }));
    assert.ok(isAutoReply({ subject: 'Out of Office: back Monday' }));
    assert.ok(!isAutoReply({ subject: 'Re: Your feedback' }));
    assert.equal(replySubject('Interview Kickstart | Your feedback on X'), 'Re: Interview Kickstart | Your feedback on X');
    assert.equal(replySubject('RE: already'), 'RE: already');
});

test('nextFollowUp: days count from the last email sent; stops at the number chosen; by hand skips the wait', () => {
    const prefs = followUpPrefs({ followUps: { count: 2, days: 3 } });
    const st = { state: 'waiting', followUpsDone: 0, lastSentAt: 0 };
    assert.deepEqual(nextFollowUp(st, prefs, 2 * DAY), { n: 1, due: false, dueAt: 3 * DAY, done: false });
    assert.equal(nextFollowUp(st, prefs, 3 * DAY).due, true);
    assert.equal(nextFollowUp(st, prefs, DAY, { force: true }).due, true);
    assert.deepEqual(nextFollowUp({ ...st, followUpsDone: 2 }, prefs, 99 * DAY, { force: true }), { n: 3, due: false, dueAt: null, done: true });
    assert.equal(nextFollowUp({ ...st, state: 'replied' }, prefs, 99 * DAY, { force: true }).due, false);
});

test('followUpPrefs: off, 1 follow-up, 3 days and all topics by default; bad values fall back', () => {
    assert.deepEqual(followUpPrefs({}), { auto: false, count: 1, days: 3, topics: 'all' });
    assert.deepEqual(followUpPrefs({ followUps: { auto: true, count: 9, days: 0, topics: [] } }), { auto: true, count: 1, days: 3, topics: 'all' });
    assert.deepEqual(followUpPrefs({ followUps: { count: 3, days: 5, topics: ['DSA'] } }), { auto: false, count: 3, days: 5, topics: ['DSA'] });
});

test('inMyTopics: whole tabs or single topics, by the sheet name or the Uplevel name', () => {
    const index = new Map([['deep learning i', [{ tab: 'IP Domain - ML', topic: 'Deep Learning I' }]], ['dl one (uplevel)', [{ tab: 'IP Domain - ML', topic: 'Deep Learning I' }]]]);
    const row = { tab: 'IP Domain - ML', topic: 'DL One (Uplevel)' };
    assert.ok(inMyTopics(row, 'all', index));
    assert.ok(inMyTopics(row, ['IP Domain - ML'], index));
    assert.ok(inMyTopics(row, ['IP Domain - ML › Deep Learning I'], index));
    assert.ok(!inMyTopics(row, ['IP Domain - ML › Unsupervised Learning'], index));
    assert.ok(!inMyTopics(row, ['SwitchUp'], index));
});

test('checkFollowUpTemplate: the rating placeholders are not available in follow-ups', () => {
    assert.deepEqual(checkFollowUpTemplate(DEFAULT_SETTINGS.followup_1_body), []);
    assert.deepEqual(checkFollowUpTemplate('Hi {first_name}, about {low_area_questions} and {nope}'), ['low_area_questions', 'nope']);
});

// ---------- In the team sheet and Gmail ----------

test('the first email records its Gmail thread, and the sheet gets a Follow-ups tab and a Thread ID column', async () => {
    const { api, threadOf } = await emailed();
    assert.deepEqual(api.tab(TAB.drafted)[0], HEADERS[TAB.drafted]);
    assert.ok(threadOf(101));
    assert.notEqual(threadOf(101), threadOf(102));
    assert.deepEqual(api.tab(TAB.followUps)[0], HEADERS[TAB.followUps]);
});

test('no follow-up while the first email is still a draft; the page shows it as not sent', async () => {
    const { api, gmail } = await emailed();
    const out = await fu(api, gmail, NOW + 10 * DAY);
    assert.equal(out.created.length, 0);
    assert.equal(statusOf(out, 101), 'not-sent');
});

test('a chain: follow-up 1 three days after the email was sent, follow-up 2 three days after follow-up 1 was sent, then done', async () => {
    const { api, gmail, draftOf, threadOf } = await emailed();
    const sentAt = NOW + DAY; // sent from Gmail a day after the draft was made
    gmail.send(draftOf(101), sentAt);
    gmail.send(draftOf(102), sentAt);

    let out = await fu(api, gmail, sentAt + 2.9 * DAY);
    assert.equal(out.created.length, 0);
    assert.equal(statusOf(out, 101), 'waiting');
    assert.equal(out.list.find((x) => x.studentId === '101').dueAt, sentAt + 3 * DAY);

    out = await fu(api, gmail, sentAt + 3 * DAY);
    assert.deepEqual(out.created.map((c) => [c.studentId, c.n]), [['101', 1], ['102', 1]]);
    const t = threadOf(101);
    const [first, reply] = gmail.rawOf(t);
    const h = headersOfRaw(reply);
    const h0 = headersOfRaw(first);
    assert.equal(h.to, 'ravi@example.com');
    assert.equal(h.cc, h0.cc, 'the same CC as the first email');
    assert.equal(h.subject, `Re: ${h0.subject}`);
    assert.equal(h['in-reply-to'], gmail.threads.get(t)[0].headers['message-id']);
    assert.equal(h.references, gmail.threads.get(t)[0].headers['message-id']);
    const body = mailPart(reply);
    assert.match(body, /^Hi Ravi,/);
    assert.match(body, /about the “Deep Learning I” live class with Priya on November 28, 2026\./);
    assert.match(body, /Thank you,\r\nAsha Rao$/);
    assert.deepEqual(logRows(api).map((x) => [x[1], x[2], x[3], x[5]]), [['1', 'me@ik.com', 'drafted', t], ['1', 'me@ik.com', 'drafted', threadOf(102)]]);
    assert.ok(!JSON.stringify(api.books).includes('ravi@example.com'), 'no learner email in the sheet');

    // The follow-up waits in drafts: nothing new until it's sent
    out = await fu(api, gmail, sentAt + 9 * DAY);
    assert.equal(out.created.length, 0);
    assert.equal(statusOf(out, 101), 'draft-waiting');

    // Ravi's follow-up is sent; Mira replies to hers
    const followDraft = [...gmail.drafts.entries()].find(([, d]) => d.threadId === t)[0];
    gmail.send(followDraft, sentAt + 10 * DAY);
    const miraDraft = [...gmail.drafts.entries()].find(([, d]) => d.threadId === threadOf(102))[0];
    gmail.send(miraDraft, sentAt + 10 * DAY);
    gmail.reply(threadOf(102), 'Mira <mira@example.com>', sentAt + 11 * DAY);

    out = await fu(api, gmail, sentAt + 12.9 * DAY);
    assert.equal(out.created.length, 0, 'three days after the follow-up was sent, not after the draft');
    assert.equal(statusOf(out, 102), 'replied');
    out = await fu(api, gmail, sentAt + 13 * DAY);
    assert.deepEqual(out.created.map((c) => [c.studentId, c.n]), [['101', 2]]);
    assert.match(mailPart(gmail.rawOf(t)[2]), /^Hi Ravi,\r\n\r\nJust a gentle reminder/, 'follow-up 2 has its own text');

    // After the 2nd is sent, nothing more: done
    gmail.send([...gmail.drafts.entries()].find(([, d]) => d.threadId === t)[0], sentAt + 14 * DAY);
    out = await fu(api, gmail, sentAt + 40 * DAY - 25 * DAY);
    assert.equal(statusOf(out, 101), 'done');
    assert.equal(out.created.length, 0);
});

test('by hand: Follow up now goes before the wait is over, but never to someone who replied', async () => {
    const { api, gmail, draftOf, threadOf } = await emailed();
    gmail.send(draftOf(101), NOW);
    gmail.send(draftOf(102), NOW);
    gmail.reply(threadOf(102), 'mira@example.com', NOW + DAY);
    const out = await fu(api, gmail, NOW + DAY, { keys: [api.tab(TAB.drafted)[1][0], api.tab(TAB.drafted)[2][0]], force: true, personal: {} });
    assert.deepEqual(out.created.map((c) => c.studentId), ['101'], 'with automatic follow-ups off too');
    assert.equal(statusOf(out, 102), 'replied');
});

test('sending mode: the follow-up is sent in the thread straight away', async () => {
    const { api, gmail, draftOf, threadOf } = await emailed([r(101, 'Deep Learning I', 'Live DL1', '2026-11-28', 3)]);
    gmail.send(draftOf(101), NOW);
    const out = await fu(api, gmail, NOW + 3 * DAY, { personal: { mode: 'send', followUps: { auto: true } } });
    assert.equal(out.created.length, 1);
    assert.deepEqual(gmail.calls.filter((c) => c[0] === 'sendMessage'), [['sendMessage', threadOf(101)]]);
    assert.equal(logRows(api)[0][3], 'sent');
    assert.equal(statusOf(out, 101), 'waiting');
});

test('emails from before thread IDs were kept: found from the draft, or in Sent mail, and remembered', async () => {
    const { api, gmail, draftOf, threadOf } = await emailed();
    const t101 = threadOf(101);
    const t102 = threadOf(102);
    // An older version wrote no thread IDs
    api.tab(TAB.drafted).slice(1).forEach((x) => { x[10] = ''; });
    gmail.send(draftOf(102), NOW); // 102 was sent: its draft id no longer leads anywhere
    gmail.forgetDrafts();
    gmail.drafts.set(draftOf(101), { threadId: t101, messageId: gmail.threads.get(t101)[0].id }); // 101 is still a draft
    const lookups = [];
    const out = await followUps({ store: new SheetStore(api, 'sheet1', ME.email), gmail, uplevel: uplevel(lookups), me: ME, now: NOW + DAY, sleep: async () => {} });
    assert.equal(statusOf(out, 101), 'not-sent');
    assert.equal(statusOf(out, 102), 'waiting');
    assert.deepEqual(lookups, ['102'], "only the learner whose thread wasn't known is looked up");
    assert.ok(gmail.calls.some((c) => c[0] === 'findSent' && c[1] === 'mira@example.com' && c[2] === '2026-11-27'));
    const rows = api.tab(TAB.drafted).slice(1);
    assert.deepEqual(rows.map((x) => x[10]), [t101, t102], 'thread IDs saved for next time');
    // Next time no search is needed
    gmail.calls.length = 0;
    await followUps({ store: new SheetStore(api, 'sheet1', ME.email), gmail, uplevel: uplevel(), me: ME, now: NOW + DAY, sleep: async () => {} });
    assert.ok(!gmail.calls.some((c) => c[0] === 'findSent' || c[0] === 'getDraft'));
});

test("a draft deleted without sending: nothing to follow up", async () => {
    const { api, gmail, draftOf } = await emailed([r(101, 'Deep Learning I', 'Live DL1', '2026-11-28', 3)]);
    gmail.discard(draftOf(101));
    const out = await fu(api, gmail, NOW + 9 * DAY);
    assert.equal(statusOf(out, 101), 'not-found');
    assert.equal(out.created.length, 0);
});

test('only the topics the person chose, unless the page asks for all', async () => {
    const { api, gmail, draftOf } = await emailed();
    gmail.send(draftOf(101), NOW);
    gmail.send(draftOf(102), NOW);
    const personal = { followUps: { auto: true, topics: ['IP Domain - ML › Unsupervised Learning'] } };
    const out = await fu(api, gmail, NOW + 3 * DAY, { personal });
    assert.deepEqual(out.created.map((c) => c.studentId), ['102']);
    const all = await fu(api, gmail, NOW + 3 * DAY, { personal, create: false, allTopics: true });
    assert.equal(all.list.length, 2);
});

test("a follow-up text with a placeholder follow-ups can't fill: nothing goes out, and it says why", async () => {
    const { api, gmail, draftOf } = await emailed();
    gmail.send(draftOf(101), NOW);
    const out = await fu(api, gmail, NOW + 3 * DAY, { personal: { followUps: { auto: true }, followUpTemplates: { 1: 'Hi {first_name}, {low_area_questions}' } } });
    assert.match(out.error, /Follow-up 1 .*\{low_area_questions\}/);
    assert.equal(out.created.length, 0);
    assert.equal(gmail.calls.filter((c) => c[0] === 'createDraft' && c[1]).length, 0);
});

test('my own follow-up text is used instead of the team one', async () => {
    const { api, gmail, draftOf, threadOf } = await emailed([r(101, 'Deep Learning I', 'Live DL1', '2026-11-28', 3)]);
    gmail.send(draftOf(101), NOW);
    await fu(api, gmail, NOW + 3 * DAY, { personal: { followUps: { auto: true }, followUpTemplates: { 1: 'Hello again {first_name}, about {class_name}.' } } });
    assert.equal(mailPart(gmail.rawOf(threadOf(101))[1]), 'Hello again Ravi, about Live DL1.');
});

test('Stop, and a missing Gmail permission, end it cleanly', async () => {
    const { api, gmail, draftOf } = await emailed();
    gmail.send(draftOf(101), NOW);
    const stopped = await fu(api, gmail, NOW + 3 * DAY, { shouldStop: async () => true });
    assert.equal(stopped.stopped, true);
    assert.equal(stopped.created.length, 0);
    const denied = Object.assign(Object.create(gmail), { async getThread() { const e = new Error('Google permission missing'); e.status = 403; throw e; } });
    const out = await fu(api, denied, NOW + 3 * DAY);
    assert.equal(out.needsPermission, true);
    assert.equal(out.created.length, 0);
});

// ---------- Inside a run ----------

test('a run with automatic follow-ups on makes the due ones, even when no new learner needs drafting', async () => {
    const { api, gmail, draftOf } = await emailed();
    gmail.send(draftOf(101), NOW);
    gmail.send(draftOf(102), NOW);
    const rows = [r(101, 'Deep Learning I', 'Live Deep Learning I with Priya', '2026-11-28', 3), r(102, 'Unsupervised Learning', 'Live UL with Vik', '2026-11-28', 3)];
    const later = NOW + 3 * DAY;
    const run = (personal, canReadGmail = true) => runOnce({
        store: new SheetStore(api, 'sheet1', ME.email), gmail, uplevel: uplevel(), me: ME, now: later, sleep: async () => {}, personal, canReadGmail,
        metabase: { async check() {}, async fetchDay(date) { return { cols: COLS, rows: rows.filter((x) => x[2].startsWith(date)), truncated: false }; } },
    });
    const off = await run({});
    assert.equal(off.followUps, undefined, 'off by default');
    assert.equal(gmail.drafts.size, 0);

    const noRead = await run({ followUps: { auto: true } }, false);
    assert.equal(noRead.followUps.needsPermission, true);
    assert.equal(noRead.error, null, "the run itself isn't affected");

    const s = await run({ followUps: { auto: true } });
    assert.equal(s.error, null);
    assert.equal(s.drafted.length, 0);
    assert.equal(s.alreadyDone, 2);
    assert.deepEqual(s.followUps.created.map((c) => [c.studentId, c.n]), [['101', 1], ['102', 1]]);
    assert.equal(s.followUps.checked, 2);
    assert.equal(logRows(api).length, 2);

    // Run again straight away: the follow-ups are waiting in drafts, nothing new
    const again = await run({ followUps: { auto: true } });
    assert.equal(again.followUps.created.length, 0);
});
