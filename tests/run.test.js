import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeSheetsApi } from './fake-api.js';
import { SheetStore } from '../lib/sheet.js';
import { runOnce, NO_TOPIC_NOTE } from '../lib/run.js';
import { HEADERS, TAB, COL, QUESTIONS, DEFAULT_SETTINGS } from '../lib/config.js';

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
    assert.match(msg, /^Subject: Your feedback on Live Deep Learning I: 3D Athlete Tracking$/m);
    const body = Buffer.from(msg.split('\r\n\r\n')[1].replace(/\r\n/g, ''), 'base64').toString('utf8');
    assert.match(body, /^Hi Ravi,/);
    assert.match(body, /on 28 Nov 2026/);
    assert.match(body, /especially around how relevant the content was and how interactive the session was/);
    assert.match(body, /Thanks,\r\nAsha Rao/);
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

    const s2 = await run(api, f);
    assert.equal(s2.pendingDecisions.added, 0);
    assert.equal(api.tab(TAB.decisions).length, 2);

    const store = new SheetStore(api, 'sheet1', ME.email);
    await store.load();
    await store.decide(cls, 'IP Domain - ML', NOW);
    const s3 = await run(api, f);
    assert.equal(s3.drafted.length, 1);
    assert.equal(f.drafts.length, 1);
    const log = api.tab(TAB.changes);
    assert.ok(log.some((row) => row[2] === TAB.decisions && row[5] === 'IP Domain - ML' && row[1] === 'me@ik.com'));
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
