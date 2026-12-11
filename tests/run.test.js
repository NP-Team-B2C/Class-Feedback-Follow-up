import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeSheetsApi, mailPart } from './fake-api.js';
import { SheetStore } from '../lib/sheet.js';
import { runOnce, NO_TOPIC_NOTE, runDates, checkRange } from '../lib/run.js';
import { HEADERS, TAB, COL, QUESTIONS, DEFAULT_SETTINGS, OLD_DEFAULT_BODIES } from '../lib/config.js';

const ME = { email: 'me@ik.com', name: 'Asha Rao' };
const NOW = Date.parse('2026-11-30T04:30:00Z'); // Monday 10:00 IST → dates 2026-11-23 .. 2026-11-29
const Q = Object.keys(QUESTIONS);
const COLS = [COL.topic, COL.className, COL.date, COL.studentUrl, COL.cohort, COL.overall, ...Q];

function teamSheet() {
    return {
        'IP Domain - ML': [HEADERS.program,
            ['Domain', 'All topics', '', 'lead@ik.com', ''],
            ['Domain', 'Deep Learning I', 'me@ik.com', 'co@ik.com', ''],
            ['Domain', 'Unsupervised Learning', 'me@ik.com', '', ''],
            ['Domain', 'Supervised Learning I', 'other@ik.com', '', ''],
            ['Domain', 'Supervised Learning II', '', '', ''],
        ],
        SwitchUp: [HEADERS.program, ['Core', 'Unsupervised Learning', 'su@ik.com', '', '']],
        [TAB.decisions]: [HEADERS[TAB.decisions]],
        [TAB.drafted]: [HEADERS[TAB.drafted]],
        [TAB.unplaced]: [HEADERS[TAB.unplaced]],
        [TAB.settings]: [HEADERS[TAB.settings], ['lookback_days', '7']],
        [TAB.changes]: [HEADERS[TAB.changes]],
    };
}

// One Metabase row: [topic, class, date, url, cohort, overall, q1..q5]
const r = (id, topic, cls, date, overall, q = [5, 5, 5, 5, 5], cohort = 'ML IP Oct') =>
    [topic, cls, `${date}T00:00:00Z`, `https://uplevel.interviewkickstart.com/update_student/${id}/`, cohort, overall, ...q];

function fakes({ rowsByDate = {}, people = {}, metabaseSignedIn = true, uplevelSignedIn = true, gmailFails = new Set() } = {}) {
    const drafts = [];
    const sent = [];
    const lookups = [];
    return {
        drafts, lookups,
        metabase: {
            async check() { if (!metabaseSignedIn) throw new Error('Sign in to Metabase in this Chrome, then run again.'); },
            async fetchDay(date) { return { cols: COLS, rows: rowsByDate[date] || [], truncated: false }; },
        },
        uplevel: {
            async check() { if (!uplevelSignedIn) throw new Error('Sign in to Uplevel in this Chrome, then run again.'); },
            async lookup(id) { lookups.push(id); return people[id] || { error: 'HTTP 404' }; },
        },
        gmail: {
            async createDraft(raw) {
                const msg = Buffer.from(raw.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
                const to = msg.match(/^To: (.*)$/m)[1];
                if (gmailFails.has(to)) throw new Error('Gmail said no');
                drafts.push(msg);
                return `draft-${drafts.length}`;
            },
            async sendMessage(raw) {
                const msg = Buffer.from(raw.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
                sent.push(msg);
                return `msg-${sent.length}`;
            },
        },
        sent,
    };
}

async function run(api, f, extra = {}) {
    const store = new SheetStore(api, 'sheet1', ME.email);
    return runOnce({ store, metabase: f.metabase, uplevel: f.uplevel, gmail: f.gmail, me: ME, now: NOW, sleep: async () => {}, ...extra });
}

const drafted = (api) => api.tab(TAB.drafted).slice(1);

test('drafts for my topic, CCs the right people, and records it', async () => {
    const api = new FakeSheetsApi(teamSheet());
    const f = fakes({
        rowsByDate: { '2026-11-28': [r(101, 'Deep Learning I', 'Live Deep Learning I: 3D Athlete Tracking', '2026-11-28', 3.4, [3, 4, 4, 3, 4])] },
        people: { 101: { name: 'ravi kumar', email: 'ravi@example.com' } },
    });
    const s = await run(api, f);
    assert.equal(s.error, null);
    assert.equal(s.drafted.length, 1);
    assert.equal(f.drafts.length, 1);
    const msg = f.drafts[0];
    assert.match(msg, /^To: ravi@example\.com$/m);
    assert.match(msg, /^Cc: lead@ik\.com, co@ik\.com$/m);
    assert.match(msg, /^Subject: Interview Kickstart \| Your feedback on Live Deep Learning I: 3D Athlete Tracking$/m);
    const body = mailPart(msg);
    assert.match(body, /^Hello Ravi,/);
    const htmlBody = mailPart(msg, 'text/html');
    assert.match(htmlBody, /^<div dir="ltr"><div>Hello Ravi,<\/div><div><br><\/div>/);
    assert.match(htmlBody, /<ul [^>]*><li>Interactivity: /, 'the question bullets are a list');
    assert.match(body, /I’m Asha Rao, from the Curriculum Development Team/);
    // Question 600 here has no instructor column and the class name no "with …"
    assert.match(body, /attending the “Deep Learning I” live class with our instructor on November 28, 2026,/);
    // Rated 3 for content relevance and interactivity: those two get a question each, nothing else
    const bullets = body.split('\r\n').filter((l) => l.startsWith('• ')).map((l) => l.split(':')[0]);
    assert.deepEqual(bullets, ['• Interactivity', '• Content Relevance']);
    assert.match(body, /share a little more detail on the following\?\r\n\r\n• Interactivity: /);
    assert.match(body, /Warm regards,\r\nAsha Rao$/);
    const rows = drafted(api);
    assert.equal(rows.length, 1);
    assert.equal(rows[0][0], '101|2026-11-28|Live Deep Learning I: 3D Athlete Tracking');
    assert.equal(rows[0][6], 'me@ik.com');
    assert.equal(rows[0][7], 'drafted');
    assert.equal(rows[0][8], 'draft-1');
    assert.ok(!JSON.stringify(api.books).includes('ravi@example.com'), 'learner email never goes into the sheet');
});

test("someone else's topic is not drafted by me; a topic with no Sender is reported", async () => {
    const api = new FakeSheetsApi(teamSheet());
    const f = fakes({ rowsByDate: { '2026-11-27': [
        r(102, 'Supervised Learning I', 'Live SL1', '2026-11-27', 2),
        r(103, 'Supervised Learning II', 'Live SL2', '2026-11-27', 2),
    ] } });
    const s = await run(api, f);
    assert.equal(f.drafts.length, 0);
    assert.equal(s.others, 1);
    assert.deepEqual(s.noSender, [{ tab: 'IP Domain - ML', topic: 'Supervised Learning II' }]);
    assert.equal(f.lookups.length, 0);
});

test('a learner already drafted is skipped, and a second run adds nothing', async () => {
    const api = new FakeSheetsApi(teamSheet());
    const f = fakes({
        rowsByDate: { '2026-11-28': [r(101, 'Deep Learning I', 'Live DL1', '2026-11-28', 3)] },
        people: { 101: { name: 'Ravi', email: 'ravi@example.com' } },
    });
    await run(api, f);
    const s2 = await run(api, f);
    assert.equal(f.drafts.length, 1);
    assert.equal(s2.alreadyDone, 1);
    assert.equal(drafted(api).length, 1);
});

test('a topic in two tabs becomes one pending decision, not repeated, and drafts once decided', async () => {
    const api = new FakeSheetsApi(teamSheet());
    const cls = 'Live Unsupervised Learning: Fraud Detection for Airbnb';
    const f = fakes({
        rowsByDate: { '2026-11-26': [
            r(104, 'Unsupervised Learning', cls, '2026-11-26', 3, undefined, 'ML SwitchUp Sep'),
            r(105, 'Unsupervised Learning', cls, '2026-11-26', 5, undefined, 'ML IP Oct'),
        ] },
        people: { 104: { name: 'Neha', email: 'neha@example.com' } },
    });
    const s1 = await run(api, f);
    assert.equal(f.drafts.length, 0);
    assert.equal(s1.pendingDecisions.added, 1);
    assert.equal(s1.pendingDecisions.forMe, 1);
    const dec = api.tab(TAB.decisions);
    assert.equal(dec.length, 2);
    assert.equal(dec[1][0], cls);
    assert.equal(dec[1][2], '');
    assert.equal(dec[1][5], 'IP Domain - ML, SwitchUp');
    assert.equal(dec[1][6], 'ML SwitchUp Sep (1), ML IP Oct (1)');
    assert.equal(dec[1][7], '2026-11-26', 'the pick is for this session');

    const s2 = await run(api, f);
    assert.equal(s2.pendingDecisions.added, 0);
    assert.equal(api.tab(TAB.decisions).length, 2);

    const store = new SheetStore(api, 'sheet1', ME.email);
    await store.load();
    await store.decide(cls, '2026-11-26', 'IP Domain - ML', NOW);
    const s3 = await run(api, f);
    assert.equal(s3.drafted.length, 1);
    assert.equal(f.drafts.length, 1);
    const log = api.tab(TAB.changes);
    assert.ok(log.some((row) => row[2] === TAB.decisions && row[5] === 'IP Domain - ML' && row[1] === 'me@ik.com'));
});

test('each learner goes to the Sender of their own program, from their cohort, even in one session', async () => {
    const api = new FakeSheetsApi(teamSheet());
    const cls = 'Live Unsupervised Learning with Asha';
    const f = fakes({
        rowsByDate: { '2026-11-26': [
            r(501, 'Unsupervised Learning', cls, '2026-11-26', 2, undefined, 'Machine Learning Interview Prep - End-May 2026'),
            r(502, 'Unsupervised Learning', cls, '2026-11-26', 2, undefined, 'Machine Learning SwitchUp - IND Early-June 2024'),
        ] },
        people: { 501: { name: 'Kavya', email: 'kavya@example.com' } },
    });
    const s = await run(api, f);
    assert.equal(s.byCohort, 2);
    assert.equal(s.pendingDecisions.added, 0, 'nothing to pick');
    assert.equal(s.drafted.length, 1, 'my program (IP Domain - ML) learner is drafted by me');
    assert.equal(f.lookups.join(), '501');
    assert.equal(s.others, 1, 'the SwitchUp learner is for the SwitchUp Sender');
    // The Cohorts tab was created with the starting rows for tabs this sheet has
    const co = api.tab(TAB.cohorts);
    assert.deepEqual(co[0], HEADERS[TAB.cohorts]);
    assert.ok(co.some((row) => row[0] === 'Machine Learning SwitchUp' && row[1] === 'SwitchUp'));
    assert.ok(!co.some((row) => /FDE|Agentic/.test(row[1])), 'no rows for programs this sheet has no tab for');
});

test('a pick covers one session: the same class on another day is asked again', async () => {
    const api = new FakeSheetsApi(teamSheet());
    const cls = 'Live Unsupervised Learning: Fraud Detection for Airbnb';
    const f = fakes({
        rowsByDate: {
            '2026-11-24': [r(601, 'Unsupervised Learning', cls, '2026-11-24', 2, undefined, 'Mid-July 2020')],
            '2026-11-27': [r(602, 'Unsupervised Learning', cls, '2026-11-27', 2, undefined, 'Mid-July 2020')],
        },
        people: { 601: { name: 'Om', email: 'om@example.com' }, 602: { name: 'Ria', email: 'ria@example.com' } },
    });
    const s1 = await run(api, f);
    assert.equal(s1.pendingDecisions.added, 2);
    const store = new SheetStore(api, 'sheet1', ME.email);
    await store.load();
    await store.decide(cls, '2026-11-24', 'IP Domain - ML', NOW);
    const s2 = await run(api, f);
    assert.equal(s2.drafted.length, 1);
    assert.equal(s2.drafted[0].date, '2026-11-24');
    assert.equal(s2.pendingDecisions.waiting, 1, 'the 27 Nov session still waits');
});

test('an older pick without a date still covers every session of the class', async () => {
    const sheet = teamSheet();
    const cls = 'Live Unsupervised Learning: Fraud Detection for Airbnb';
    sheet[TAB.decisions].push([cls, 'Unsupervised Learning', 'IP Domain - ML', 'lead@ik.com', '2026-11-01T00:00:00Z', '', '']);
    const api = new FakeSheetsApi(sheet);
    const f = fakes({
        rowsByDate: {
            '2026-11-24': [r(701, 'Unsupervised Learning', cls, '2026-11-24', 2, undefined, 'Mid-July 2020')],
            '2026-11-27': [r(702, 'Unsupervised Learning', cls, '2026-11-27', 2, undefined, 'Mid-July 2020')],
        },
        people: { 701: { name: 'Om', email: 'om@example.com' }, 702: { name: 'Ria', email: 'ria@example.com' } },
    });
    const s = await run(api, f);
    assert.equal(s.drafted.length, 2);
    assert.equal(s.pendingDecisions.added, 0);
    assert.equal(api.tab(TAB.decisions)[0][7], 'Class date', 'older sheets get the new header');
});

test('an unknown topic is added to Unplaced once', async () => {
    const api = new FakeSheetsApi(teamSheet());
    const f = fakes({ rowsByDate: { '2026-11-25': [r(106, 'Brand New Topic', 'Live New', '2026-11-25', 2)] } });
    const s = await run(api, f);
    await run(api, f);
    assert.deepEqual(s.unplacedAdded, ['Brand New Topic']);
    const un = api.tab(TAB.unplaced);
    assert.equal(un.length, 2);
    assert.equal(un[1][0], 'Brand New Topic');
    assert.equal(un[1][2], 'Live New');
    assert.equal(un[1][4], 'Had low ratings when first seen');
    assert.deepEqual(s.unplacedLow, [{ topic: 'Brand New Topic', learners: 1 }]);
});

test('a topic in no tab is flagged even with only good ratings, once; placed topics are not', async () => {
    const api = new FakeSheetsApi(teamSheet());
    api.tab(TAB.unplaced).push(['Welcome to Interview Kickstart', 'setup', '', '', 'Orientation']);
    api.tab('IP Domain - ML')[2][5] = 'Deep Learning 1';
    const f = fakes({ rowsByDate: { '2026-11-25': [
        r(201, 'Workshop - 9', 'Live Workshop 9', '2026-11-25', 5),
        r(202, 'Workshop - 9', 'Live Workshop 9', '2026-11-25', 4.8),
        r(203, 'Deep Learning I', 'Live DL1', '2026-11-25', 5),
        r(204, 'Deep  Learning 1', 'Live DL1 again', '2026-11-25', 5),
        r(205, 'Welcome to Interview Kickstart', 'Welcome', '2026-11-25', 5),
    ] } });
    const s = await run(api, f);
    assert.deepEqual(s.unplacedAdded, ['Workshop - 9']);
    assert.deepEqual(s.unplacedLow, []);
    assert.equal(f.lookups.length, 0);
    const un = api.tab(TAB.unplaced);
    assert.equal(un.length, 3);
    assert.deepEqual(un[2].slice(0, 5), ['Workshop - 9', '2026-11-30', 'Live Workshop 9', 'ML IP Oct (2)', '']);

    const s2 = await run(api, f);
    assert.deepEqual(s2.unplacedAdded, []);
    assert.equal(api.tab(TAB.unplaced).length, 3);
});

test('low ratings on a topic already in Unplaced are still reported in each run', async () => {
    const api = new FakeSheetsApi(teamSheet());
    api.tab(TAB.unplaced).push(['Training Session', 'setup', '', '', '']);
    const f = fakes({ rowsByDate: { '2026-11-26': [
        r(301, 'Training Session', 'Training', '2026-11-26', 2),
        r(302, 'Training Session', 'Training', '2026-11-26', 5, [5, 5, 2, 5, 5]),
        r(303, 'Training Session', 'Training', '2026-11-26', 5),
    ] } });
    const s = await run(api, f);
    assert.deepEqual(s.unplacedAdded, []);
    assert.deepEqual(s.unplacedLow, [{ topic: 'Training Session', learners: 2 }]);
    assert.equal(api.tab(TAB.unplaced).length, 2);
});

test('a class with no topic in Uplevel is flagged once by its class name, and routes once that name is placed', async () => {
    const api = new FakeSheetsApi(teamSheet());
    const cls = 'Live Deep Learning Lab with Asha';
    const f = fakes({
        rowsByDate: { '2026-11-27': [r(401, '', cls, '2026-11-27', 2), r(402, '  ', cls, '2026-11-27', 5)] },
        people: { 401: { name: 'Kiran', email: 'kiran@example.com' } },
    });
    const s = await run(api, f);
    assert.deepEqual(s.unplacedAdded, [cls]);
    assert.deepEqual(s.unplacedLow, [{ topic: cls, learners: 1 }]);
    const un = api.tab(TAB.unplaced);
    assert.equal(un.length, 2);
    assert.equal(un[1][0], cls);
    assert.equal(un[1][4], `${NO_TOPIC_NOTE}. Had low ratings when first seen`);

    await run(api, f);
    assert.equal(api.tab(TAB.unplaced).length, 2, 'not added again');

    // The team adds the class name to Also matches of a topic I send for
    api.tab('IP Domain - ML')[2][5] = cls;
    const s3 = await run(api, f);
    assert.equal(s3.drafted.length, 1);
    assert.deepEqual(s3.unplacedLow, []);
    assert.equal(drafted(api)[0][4], cls);
});

// ---------- The team's minimum version ----------

test('a version below the team minimum does not run; at or above it, or with no minimum, it does', async () => {
    const api = new FakeSheetsApi(teamSheet());
    api.tab(TAB.settings).push(['min_version', '0.9.0']);
    const rows = { '2026-11-28': [r(101, 'Deep Learning I', 'Live DL', '2026-11-28', 2)] };
    const people = { 101: { name: 'Ravi', email: 'ravi@example.com' } };
    const old = await run(api, fakes({ rowsByDate: rows, people }), { version: '0.8.2' });
    assert.match(old.error, /needs version 0\.9\.0 or newer to run, and you have 0\.8\.2/);
    assert.equal(drafted(api).length, 0, 'nothing claimed or drafted');
    const ok = await run(api, fakes({ rowsByDate: rows, people }), { version: '0.9.0' });
    assert.equal(ok.error, null);
    assert.equal(ok.drafted.length, 1);
});

// ---------- New topics: dates, No emails, catch-up once placed ----------

test('a new topic records the dates of its low ratings ("none" without), and later runs add to them', async () => {
    const api = new FakeSheetsApi(teamSheet());
    const s = await run(api, fakes({ rowsByDate: { '2026-11-25': [
        r(601, 'Brand New Topic', 'Live New', '2026-11-25', 2),
        r(602, 'Good Topic', 'Live Good', '2026-11-25', 5),
    ] } }));
    assert.equal(s.newTopics, 2);
    const un = api.tab(TAB.unplaced);
    assert.equal(un[1][5], '2026-11-25');
    assert.equal(un[2][5], 'none');
    await run(api, fakes({ rowsByDate: { '2026-11-27': [r(603, 'Brand New Topic', 'Live New', '2026-11-27', 1), r(604, 'Good Topic', 'Live Good', '2026-11-27', 2)] } }));
    assert.equal(api.tab(TAB.unplaced)[1][5], '2026-11-25, 2026-11-27');
    assert.equal(api.tab(TAB.unplaced)[2][5], '2026-11-27');
});

test('a topic marked No emails is not reported, re-added or recorded', async () => {
    const api = new FakeSheetsApi(teamSheet());
    api.tab(TAB.unplaced).push(['Training Session', 'setup', '', '', '', 'none', 'No emails', 'x@ik.com', '2026-11-29']);
    const s = await run(api, fakes({ rowsByDate: { '2026-11-26': [r(701, 'Training Session', 'Training', '2026-11-26', 2), r(702, 'Training Session', 'Training', '2026-11-26', 1)] } }));
    assert.deepEqual(s.unplacedLow, []);
    assert.deepEqual(s.unplacedAdded, []);
    assert.equal(s.notEmailed, 2);
    assert.equal(s.newTopics, 0);
    assert.equal(api.tab(TAB.unplaced)[1][5], 'none');
});

test('once placed, a topic gets drafts for its low ratings from before the run (catch-up), that topic only, once', async () => {
    const api = new FakeSheetsApi(teamSheet());
    api.tab('IP Domain - ML').push(['Domain', 'SprintUp Topic', 'me@ik.com', '', '']);
    api.tab(TAB.unplaced).push(['SprintUp Topic', '2026-11-19', 'Live SU', 'SprintUp (3)', '', '2026-10-01, 2026-11-18, 2026-11-25', 'Placed', 'x@ik.com', '2026-11-29']);
    const fetched = [];
    const f = fakes({
        rowsByDate: { '2026-11-18': [
            r(801, 'SprintUp Topic', 'Live SU', '2026-11-18', 2),
            r(802, 'Deep Learning I', 'Live DL', '2026-11-18', 2),
        ] },
        people: { 801: { name: 'Meera', email: 'meera@example.com' }, 802: { name: 'Dev', email: 'dev@example.com' } },
    });
    const fetchDay = f.metabase.fetchDay;
    f.metabase.fetchDay = async (date, q) => { fetched.push(date); return fetchDay(date, q); };
    const s = await run(api, f);
    assert.equal(s.catchUpDays, 1, '2026-10-01 is over 30 days old; 2026-11-25 is in the run anyway');
    assert.equal(fetched.filter((d) => d === '2026-11-18').length, 1);
    assert.deepEqual(f.lookups.map(String), ['801'], "another topic's rating on that day waits for its own run");
    assert.equal(s.drafted.length, 1);
    assert.equal(drafted(api)[0][0], '801|2026-11-18|Live SU');

    const s2 = await run(api, f);
    assert.equal(s2.drafted.length, 0, 'not drafted twice');
    assert.equal(s2.alreadyDone, 1);
});

test('catch-up for a placed topic with no dates recorded covers First seen minus the lookback', async () => {
    const api = new FakeSheetsApi(teamSheet());
    api.tab('IP Domain - ML').push(['Domain', 'Older New Topic', 'me@ik.com', '', '']);
    api.tab(TAB.unplaced).push(['Older New Topic', '2026-11-24', 'Live ONT', '', 'Had low ratings when first seen']);
    const f = fakes({
        rowsByDate: { '2026-11-20': [r(901, 'Older New Topic', 'Live ONT', '2026-11-20', 2)] },
        people: { 901: { name: 'Lata', email: 'lata@example.com' } },
    });
    const s = await run(api, f);
    assert.equal(s.catchUpDays, 6, '2026-11-17 to 2026-11-22; the run covers 2026-11-23 on');
    assert.equal(s.drafted.length, 1);
});

test('a learner without an email is skipped and the claim says why', async () => {
    const api = new FakeSheetsApi(teamSheet());
    const f = fakes({ rowsByDate: { '2026-11-28': [r(107, 'Deep Learning I', 'Live DL1', '2026-11-28', 3)] } });
    const s = await run(api, f);
    assert.equal(f.drafts.length, 0);
    assert.equal(s.skipped.length, 1);
    assert.match(drafted(api)[0][7], /^skipped: /);
});

test('a Gmail failure is recorded and retried on the next run', async () => {
    const api = new FakeSheetsApi(teamSheet());
    const failing = new Set(['ravi@example.com']);
    const f = fakes({
        rowsByDate: { '2026-11-28': [r(101, 'Deep Learning I', 'Live DL1', '2026-11-28', 3)] },
        people: { 101: { name: 'Ravi', email: 'ravi@example.com' } },
        gmailFails: failing,
    });
    const s1 = await run(api, f);
    assert.equal(s1.failed.length, 1);
    assert.match(drafted(api)[0][7], /^failed: Gmail said no/);
    failing.clear();
    const s2 = await run(api, f);
    assert.equal(s2.drafted.length, 1);
    assert.equal(drafted(api).filter((row) => row[7] === 'drafted').length, 1);
});

test('not signed in to Metabase: stops before claiming anything', async () => {
    const api = new FakeSheetsApi(teamSheet());
    const f = fakes({ metabaseSignedIn: false });
    const s = await run(api, f);
    assert.match(s.error, /Sign in to Metabase/);
    assert.equal(drafted(api).length, 0);
});

test('not signed in to Uplevel: stops before claiming anything', async () => {
    const api = new FakeSheetsApi(teamSheet());
    const f = fakes({
        rowsByDate: { '2026-11-28': [r(101, 'Deep Learning I', 'Live DL1', '2026-11-28', 3)] },
        uplevelSignedIn: false,
    });
    const s = await run(api, f);
    assert.match(s.error, /Sign in to Uplevel/);
    assert.equal(drafted(api).length, 0);
});

test('someone else claimed the same learner first: I back off', async () => {
    const sheet = teamSheet();
    sheet[TAB.drafted].push(['101|2026-11-28|Live DL1', '101', '2026-11-28', 'Live DL1', 'Deep Learning I', 'IP Domain - ML', 'other@ik.com', 'claimed', '', new Date(NOW - 60e3).toISOString()]);
    const api = new FakeSheetsApi(sheet);
    const f = fakes({
        rowsByDate: { '2026-11-28': [r(101, 'Deep Learning I', 'Live DL1', '2026-11-28', 3)] },
        people: { 101: { name: 'Ravi', email: 'ravi@example.com' } },
    });
    const s = await run(api, f);
    assert.equal(f.drafts.length, 0);
    assert.equal(s.alreadyDone, 1);
});

test('the personal template override is used, and a bad template stops the run early', async () => {
    const api = new FakeSheetsApi(teamSheet());
    const f = fakes({
        rowsByDate: { '2026-11-28': [r(101, 'Deep Learning I', 'Live DL1', '2026-11-28', 3)] },
        people: { 101: { name: 'Ravi', email: 'ravi@example.com' } },
    });
    const bad = await run(api, f, { personal: { template: { subject: 'Hi {nope}', body: 'x' } } });
    assert.match(bad.error, /\{nope\}/);
    assert.equal(drafted(api).length, 0);
    const ok = await run(api, f, { personal: { template: { subject: 'About {topic}', body: 'Hello {first_name}' }, senderName: 'Team ML' } });
    assert.equal(ok.drafted.length, 1);
    assert.match(f.drafts[0], /^Subject: About Deep Learning I$/m);
});

test('a personal version still on the earlier default subject gets the Interview Kickstart one', async () => {
    const api = new FakeSheetsApi(teamSheet());
    const f = fakes({
        rowsByDate: { '2026-11-28': [r(101, 'Deep Learning I', 'Live DL1', '2026-11-28', 3)] },
        people: { 101: { name: 'Ravi', email: 'ravi@example.com' } },
    });
    const ok = await run(api, f, { personal: { template: { subject: 'Your feedback on {class_name}', body: 'Hello {first_name}' } } });
    assert.equal(ok.drafted.length, 1);
    assert.match(f.drafts[0], /^Subject: Interview Kickstart \| Your feedback on Live DL1$/m);
});

test('SheetStore.create builds every tab from the seed', async () => {
    const api = new FakeSheetsApi();
    const seed = {
        tabs: [{ name: 'DSA', sections: [{ name: 'US', topics: ['Dynamic Programming', 'Graphs'] }, { name: 'India', topics: ['Recursion'] }] }],
        unplaced: [{ topic: 'Mystery', reason: 'no KYP mentions it' }],
    };
    const id = await SheetStore.create(api, seed, ME.email, NOW);
    const dsa = api.tab('DSA', id);
    assert.deepEqual(dsa[0], HEADERS.program);
    assert.deepEqual(dsa.slice(1).map((x) => [x[0], x[1]]), [['US', 'All topics'], ['US', 'Dynamic Programming'], ['US', 'Graphs'], ['India', 'All topics'], ['India', 'Recursion']]);
    assert.equal(api.tab(TAB.unplaced, id)[1][0], 'Mystery');
    assert.equal(api.tab(TAB.unplaced, id)[1][4], 'no KYP mentions it');
    const settings = Object.fromEntries(api.tab(TAB.settings, id).slice(1));
    assert.equal(settings.overall_below, String(DEFAULT_SETTINGS.overall_below));
    assert.equal(settings.body, DEFAULT_SETTINGS.body);
    for (const t of Object.values(TAB)) assert.deepEqual(api.tab(t, id)[0], HEADERS[t]);
});

test('setTopicCell updates the cell, logs it, and refuses if the row moved', async () => {
    const api = new FakeSheetsApi(teamSheet());
    const store = new SheetStore(api, 'sheet1', ME.email);
    await store.load();
    await store.setTopicCell({ tab: 'IP Domain - ML', row: 5, section: 'Domain', topic: 'Supervised Learning I', field: 'sender', value: 'me@ik.com' }, NOW);
    assert.equal(api.tab('IP Domain - ML')[4][2], 'me@ik.com');
    const log = api.tab(TAB.changes);
    assert.deepEqual(log[log.length - 1].slice(1), ['me@ik.com', 'IP Domain - ML', 'Row 5, Supervised Learning I: Sender', 'other@ik.com', 'me@ik.com', 'extension']);
    await assert.rejects(
        store.setTopicCell({ tab: 'IP Domain - ML', row: 5, section: 'Domain', topic: 'Deep Learning I', field: 'cc', value: 'x@ik.com' }, NOW),
        /changed/,
    );
});

test('load reports missing system tabs and adds them', async () => {
    const sheet = teamSheet();
    delete sheet[TAB.unplaced];
    const api = new FakeSheetsApi(sheet);
    const store = new SheetStore(api, 'sheet1', ME.email);
    const model = await store.load();
    assert.deepEqual(api.tab(TAB.unplaced)[0], HEADERS[TAB.unplaced]);
    assert.ok(model.programTabs.includes('SwitchUp'));
});

test('send mode sends instead of drafting, records "sent", and never sends twice', async () => {
    const api = new FakeSheetsApi(teamSheet());
    const f = fakes({
        rowsByDate: { '2026-11-28': [r(101, 'Deep Learning I', 'Live DL1', '2026-11-28', 3)] },
        people: { 101: { name: 'Ravi', email: 'ravi@example.com' } },
    });
    const s = await run(api, f, { personal: { mode: 'send' } });
    assert.equal(s.mode, 'send');
    assert.equal(s.drafted.length, 1);
    assert.equal(f.sent.length, 1);
    assert.equal(f.drafts.length, 0);
    assert.match(f.sent[0], /^To: ravi@example\.com$/m);
    assert.equal(drafted(api)[0][7], 'sent');
    assert.equal(drafted(api)[0][8], 'msg-1');
    // Next run, in either mode: already done
    const s2 = await run(api, f, { personal: { mode: 'draft' } });
    assert.equal(s2.alreadyDone, 1);
    assert.equal(f.sent.length + f.drafts.length, 1);
});

test('draft is the default mode', async () => {
    const api = new FakeSheetsApi(teamSheet());
    const f = fakes({
        rowsByDate: { '2026-11-28': [r(101, 'Deep Learning I', 'Live DL1', '2026-11-28', 3)] },
        people: { 101: { name: 'Ravi', email: 'ravi@example.com' } },
    });
    const s = await run(api, f);
    assert.equal(s.mode, 'draft');
    assert.equal(f.sent.length, 0);
    assert.equal(f.drafts.length, 1);
});

test("the team's ratings question: its number from Settings, every cohort of learner and class; instructor from the class name", async () => {
    const sheet = teamSheet();
    sheet['Agentic - Pro-code'] = [HEADERS.program, ['Core', 'All topics', 'us@ik.com', ''], ['Core', 'Shared Topic', '', '']];
    sheet.FDE = [HEADERS.program, ['Core', 'All topics', 'me@ik.com', 'lead@ik.com'], ['Core', 'Shared Topic', '', '']];
    sheet[TAB.cohorts] = [HEADERS[TAB.cohorts], ['Forward Deployed Engineering', 'FDE', ''], ['Applied Agentic AI', 'Agentic - Pro-code', '']];
    sheet[TAB.settings].push(['metabase_question', '1234']);
    const api = new FakeSheetsApi(sheet);
    // As the team's SQL names them: no "?" at the end (Metabase reads "?" as a parameter)
    // Its instructor column is encrypted in Uplevel, so it must never reach the email
    const cols = [...COLS.map((c) => c.replace(/\?$/, '')), 'instructor', COL.learnerCohorts, COL.classCohorts];
    assert.ok(cols.some((c) => c === 'Was the session interactive'));
    const FDE = 'Forward Deployed Engineering - Mid-November 2026';
    const US = 'Applied Agentic AI for SWEs - Early-November 2026';
    const ENCRYPTED = 'gAAAAABpQ7xk2Rw9TfLmNc0vZ1s gAAAAABpQ7xkYh3PqUe8WbJr4tA';
    const row = (id, learner) => [...r(id, 'Shared Topic', 'Live Shared Topic Class with Sam Lee', '2026-11-28', 2.6, [3, 3, 2, 3, 2], learner.split(' | ')[0]),
        ENCRYPTED, learner, `${US} | ${FDE}`];
    const asked = [];
    const f = fakes({ people: { 7: { name: 'Meera N', email: 'meera@example.com' }, 8: { name: 'Raj', email: 'raj@example.com' } } });
    f.metabase.fetchDay = async (date, q) => {
        asked.push(q);
        return { cols, rows: date === '2026-11-28' ? [row(7, `EdgeUp LevelUp Cohort | ${FDE}`), row(8, `EdgeUp StepUp Cohort | ${US}`)] : [], truncated: false };
    };
    const s = await run(api, f);
    assert.equal(s.error, null);
    assert.ok(asked.every((q) => q === 1234), 'reads the question set in Settings');
    assert.equal(s.question, 1234);
    assert.equal(s.fullCohorts, true);
    assert.equal(s.byCohort, 2);
    assert.equal(s.others, 1, 'the Agentic learner went to the Agentic Sender');
    assert.equal(f.drafts.length, 1, 'only the FDE learner is mine');
    assert.match(f.drafts[0], /^To: meera@example\.com$/m);
    const body = mailPart(f.drafts[0]);
    assert.match(body, /the “Shared Topic” live class with Sam Lee on November 28, 2026/);
    assert.ok(!body.includes('gAAAA'), 'the encrypted instructor column is ignored');
    assert.equal(api.tab(TAB.decisions).length, 1, 'nothing waits for a pick');
});

test('an older sheet gets the current default email (unless the team edited it) and the new settings rows', async () => {
    const sheet = teamSheet();
    sheet[TAB.settings].push(['body', OLD_DEFAULT_BODIES[0].replace(/\n/g, '\r\n')], ['subject', 'Your feedback on {class_name}']);
    const api = new FakeSheetsApi(sheet);
    const m = await new SheetStore(api, 'sheet1', ME.email).load();
    assert.equal(m.settings.body, DEFAULT_SETTINGS.body);
    const rows = api.tab(TAB.settings);
    assert.equal(rows.find((x) => x[0] === 'body')[1], DEFAULT_SETTINGS.body);
    assert.equal(m.settings.subject, 'Interview Kickstart | Your feedback on {class_name}');
    assert.equal(rows.find((x) => x[0] === 'subject')[1], DEFAULT_SETTINGS.subject);
    assert.equal(rows.find((x) => x[0] === 'metabase_question')[1], '2680', "the team's question by default");
    assert.equal(rows.filter((x) => x[0] === 'lookback_days').length, 1, 'existing settings are not added again');
    assert.match(api.tab(TAB.changes).slice(1).map((x) => x[3]).join(), /body/);
    // Loading again changes nothing
    const n = api.calls.length;
    await new SheetStore(api, 'sheet1', ME.email).load();
    assert.ok(!api.calls.slice(n).some((c) => c[0] === 'append' || c[0] === 'updateValues'));

    const edited = teamSheet();
    edited[TAB.settings].push(['body', 'Hi {first_name}, our own words']);
    const api2 = new FakeSheetsApi(edited);
    assert.equal((await new SheetStore(api2, 'sheet1', ME.email).load()).settings.body, 'Hi {first_name}, our own words');
});

test('Settings: a key listed twice counts once, the first row', async () => {
    const sheet = teamSheet();
    sheet[TAB.settings].push(['lookback_days', '3']);
    const m = await new SheetStore(new FakeSheetsApi(sheet), 'sheet1', ME.email).load();
    assert.equal(m.settings.lookback_days, 7);
});

test("a sheet holding the team's earlier email (four fixed questions) gets the one that asks only about low areas", async () => {
    const sheet = teamSheet();
    sheet[TAB.settings].push(['body', OLD_DEFAULT_BODIES[0]]);
    const api = new FakeSheetsApi(sheet);
    const m = await new SheetStore(api, 'sheet1', ME.email).load();
    assert.equal(m.settings.body, DEFAULT_SETTINGS.body);
    assert.ok(m.settings.body.includes('{low_area_questions}'));
    assert.ok(!m.settings.body.includes('Overall Understanding'));
});

// ---------- Dates: today included, dates a person chose, Stop ----------

const FRIDAY = Date.parse('2026-12-04T07:35:00Z'); // Friday 13:05 IST

test('a run reads the last 7 days and today: a US Thursday-evening class is rated on Friday morning in India', async () => {
    assert.deepEqual(runDates(FRIDAY, 7), {
        from: '2026-11-27', to: '2026-12-04',
        list: ['2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'],
    });
    const api = new FakeSheetsApi(teamSheet());
    const f = fakes({
        rowsByDate: { '2026-12-04': [r(101, 'Deep Learning I', 'Live DL1 Review', '2026-12-04', 4.4, [5, 5, 3, 5, 4])] },
        people: { 101: { name: 'Ravi', email: 'ravi@example.com' } },
    });
    const s = await run(api, f, { now: FRIDAY });
    assert.equal(s.from, '2026-11-27');
    assert.equal(s.to, '2026-12-04');
    assert.equal(s.drafted.length, 1, "today's ratings are drafted the same day");
    // Later the same day more learners rate it: the next run drafts only them
    f.metabase.fetchDay = async (date) => ({ cols: COLS, truncated: false, rows: date === '2026-12-04' ? [
        r(101, 'Deep Learning I', 'Live DL1 Review', '2026-12-04', 4.4, [5, 5, 3, 5, 4]),
        r(102, 'Deep Learning I', 'Live DL1 Review', '2026-12-04', 3, [3, 3, 3, 3, 3]),
    ] : [] });
    f.lookups.length = 0;
    const s2 = await run(api, f, { now: FRIDAY + 3600e3, uplevel: { ...f.uplevel, lookup: async (id) => ({ name: 'Mira', email: `m${id}@example.com` }) } });
    assert.equal(s2.drafted.length, 1);
    assert.equal(s2.alreadyDone, 1);
});

test('checkRange: the last N days and today, or a from–to range; impossible ranges say why', () => {
    assert.deepEqual(checkRange({ days: 3 }, FRIDAY), { from: '2026-12-01', to: '2026-12-04' });
    assert.deepEqual(checkRange({ days: '1' }, FRIDAY), { from: '2026-12-03', to: '2026-12-04' });
    assert.deepEqual(checkRange({ from: '2026-11-20', to: '2026-11-22' }, FRIDAY), { from: '2026-11-20', to: '2026-11-22' });
    assert.deepEqual(checkRange({ from: '2026-12-04', to: '2026-12-04' }, FRIDAY), { from: '2026-12-04', to: '2026-12-04' });
    assert.throws(() => checkRange({ days: 0 }, FRIDAY), /1 to 62/);
    assert.throws(() => checkRange({ days: 63 }, FRIDAY), /1 to 62/);
    assert.throws(() => checkRange({ days: 2.5 }, FRIDAY), /1 to 62/);
    assert.throws(() => checkRange({ from: '2026-11-22', to: '2026-11-20' }, FRIDAY), /start date is after the end date/);
    assert.throws(() => checkRange({ from: '2026-12-01', to: '2026-12-05' }, FRIDAY), /after today/);
    assert.throws(() => checkRange({ from: '2026-09-01', to: '2026-09-02' }, FRIDAY), /last 62 days/);
    assert.throws(() => checkRange({ from: '', to: '2026-12-01' }, FRIDAY), /start and an end date/);
});

test('a run for dates the person chose reads only those dates, and says so', async () => {
    const api = new FakeSheetsApi(teamSheet());
    const f = fakes({
        rowsByDate: {
            '2026-11-20': [r(101, 'Deep Learning I', 'Live DL1', '2026-11-20', 3)],
            '2026-11-28': [r(102, 'Deep Learning I', 'Live DL1b', '2026-11-28', 3)],
        },
        people: { 101: { name: 'Ravi', email: 'ravi@example.com' }, 102: { name: 'Mira', email: 'mira@example.com' } },
    });
    const read = [];
    const fetchDay = f.metabase.fetchDay;
    f.metabase.fetchDay = async (date, q) => { read.push(date); return fetchDay(date, q); };
    const s = await run(api, f, { now: FRIDAY, range: { from: '2026-11-19', to: '2026-11-21' } });
    assert.deepEqual(read, ['2026-11-19', '2026-11-20', '2026-11-21']);
    assert.equal(s.chosenDates, true);
    assert.deepEqual([s.from, s.to], ['2026-11-19', '2026-11-21']);
    assert.deepEqual(s.drafted.map((d) => d.studentId), [101], 'a class older than the lookback, reached by picking its dates');
    read.length = 0;
    const s2 = await run(api, f, { now: FRIDAY, range: { days: 1 } });
    assert.deepEqual(read, ['2026-12-03', '2026-12-04']);
    assert.equal(s2.drafted.length, 0);
});

test('Stop: drafts already made stay; the learners not reached are released for the next run', async () => {
    const api = new FakeSheetsApi(teamSheet());
    const f = fakes({
        rowsByDate: { '2026-11-28': [
            r(101, 'Deep Learning I', 'Live DL1', '2026-11-28', 3),
            r(102, 'Deep Learning I', 'Live DL1', '2026-11-28', 3),
            r(103, 'Deep Learning I', 'Live DL1', '2026-11-28', 3),
        ] },
        people: { 101: { name: 'A', email: 'a@example.com' }, 102: { name: 'B', email: 'b@example.com' }, 103: { name: 'C', email: 'c@example.com' } },
    });
    // The person clicks Stop while the first draft is being written
    const s = await run(api, f, { shouldStop: async () => f.drafts.length >= 1 });
    assert.equal(s.stopped, true);
    assert.equal(s.error, null);
    assert.equal(s.drafted.length, 1);
    const status = drafted(api).map((x) => x[7]);
    assert.equal(status.filter((x) => x === 'drafted').length, 1);
    assert.equal(status.filter((x) => x.startsWith('released: the run was stopped')).length, 2);
    // The next run picks up the other two
    const s2 = await run(api, f);
    assert.equal(s2.drafted.length, 2);
    assert.equal(s2.alreadyDone, 1);
    assert.equal(f.drafts.length, 3, 'nobody drafted twice');
});

test('Stop before any learner is claimed leaves the Drafted tab untouched', async () => {
    const api = new FakeSheetsApi(teamSheet());
    const f = fakes({ rowsByDate: { '2026-11-28': [r(101, 'Deep Learning I', 'Live DL1', '2026-11-28', 3)] }, people: { 101: { name: 'A', email: 'a@example.com' } } });
    const s = await run(api, f, { shouldStop: async () => true });
    assert.equal(s.stopped, true);
    assert.equal(drafted(api).length, 0);
    assert.equal(f.drafts.length, 0);
});

test('a run records low ratings per tab and topic, and the tab and topic of skipped learners (Overview filters)', async () => {
    const api = new FakeSheetsApi(teamSheet());
    const f = fakes({ rowsByDate: { '2026-11-28': [
        r(101, 'Deep Learning I', 'Live DL1', '2026-11-28', 3),
        r(102, 'Deep Learning I', 'Live DL1', '2026-11-28', 3),
        r(103, 'Supervised Learning I', 'Live SL1', '2026-11-28', 2),
        r(104, 'Nowhere Topic', 'Live X', '2026-11-28', 2),
    ] }, people: { 101: { name: 'Ravi', email: 'ravi@example.com' } } });
    const s = await run(api, f);
    assert.deepEqual(s.lowBy.sort((a, b) => a.topic.localeCompare(b.topic)), [
        { tab: 'IP Domain - ML', topic: 'Deep Learning I', n: 2 },
        { tab: 'IP Domain - ML', topic: 'Supervised Learning I', n: 1 },
    ]);
    assert.equal(s.low, 4, 'the unplaced one counts in the total only');
    assert.deepEqual(s.skipped.map((x) => [x.studentId, x.tab, x.topic]), [[102, 'IP Domain - ML', 'Deep Learning I']]);
});
