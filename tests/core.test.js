import test from 'node:test';
import assert from 'node:assert/strict';
import { norm, normKey, splitEmails, isEmail, firstName, joinWords, prettyDate, addDays, istToday } from '../lib/text.js';
import { rowsToObjects, missingColumns, findLow, cohortsByClass, formatCohorts } from '../lib/ratings.js';
import { checkTemplate, fillTemplate } from '../lib/template.js';
import { buildRawEmail, bodyHtml } from '../lib/mime.js';
import { mailPart } from './fake-api.js';
import { nextSlot, lastSlot, cleanSlots, slotsOf, describeSlots, isDefaultSlots, parseDay } from '../lib/schedule.js';
import { COL, QUESTIONS, DEFAULT_SLOTS } from '../lib/config.js';

const Q = Object.keys(QUESTIONS);
const LIMITS = { overall_below: 4, any_question_at_or_below: 3 };

function row({ id = 1, date = '2026-11-28', cls = 'Live Class A', topic = 'Topic A', cohort = 'Cohort X', overall = 4.6, q = [5, 5, 5, 5, 5], url } = {}) {
    const r = {
        [COL.topic]: topic,
        [COL.className]: cls,
        [COL.date]: `${date}T00:00:00Z`,
        [COL.studentUrl]: url === undefined ? `https://uplevel.interviewkickstart.com/update_student/${id}/` : url,
        [COL.cohort]: cohort,
        [COL.overall]: overall,
    };
    Q.forEach((k, i) => { r[k] = q[i]; });
    return r;
}

test('text helpers', () => {
    assert.equal(norm('  a   b \n c '), 'a b c');
    assert.equal(normKey(' Deep  Learning I '), 'deep learning i');
    assert.deepEqual(splitEmails('a@x.com, b@y.com;c@z.com\nd@w.com'), ['a@x.com', 'b@y.com', 'c@z.com', 'd@w.com']);
    assert.deepEqual(splitEmails(''), []);
    assert.ok(isEmail('a.b@interviewkickstart.com'));
    assert.ok(!isEmail('not an email'));
    assert.equal(firstName('mAHESH kadam'), 'Mahesh');
    assert.equal(firstName(''), 'there');
    assert.equal(joinWords(['a']), 'a');
    assert.equal(joinWords(['a', 'b']), 'a and b');
    assert.equal(joinWords(['a', 'b', 'c']), 'a, b and c');
    assert.equal(prettyDate('2026-11-28'), '28 Nov 2026');
    assert.equal(addDays('2026-11-30', -1), '2026-11-29');
    assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

test('istToday uses India time', () => {
    assert.equal(istToday(Date.parse('2026-11-29T20:00:00Z')), '2026-11-30');
    assert.equal(istToday(Date.parse('2026-11-29T18:00:00Z')), '2026-11-29');
});

test('rowsToObjects and missingColumns', () => {
    const objs = rowsToObjects(['a', 'b'], [[1, 2], [3, 4]]);
    assert.deepEqual(objs, [{ a: 1, b: 2 }, { a: 3, b: 4 }]);
    const cols = [COL.topic, COL.className, COL.date, COL.studentUrl, COL.cohort, COL.overall, ...Q];
    assert.deepEqual(missingColumns(cols), []);
    assert.deepEqual(missingColumns(cols.filter((c) => c !== COL.overall)), [COL.overall]);
});

test('findLow: overall below 4 is low', () => {
    const { items } = findLow([row({ overall: 3.8, q: [4, 4, 4, 4, 3.0 + 1] })], LIMITS);
    assert.equal(items.length, 1);
    assert.deepEqual(items[0].areas, []);
});

test('findLow: high overall but one question at 3 is low, with the area', () => {
    const { items } = findLow([row({ overall: 4.6, q: [5, 5, 5, 3, 5] })], LIMITS);
    assert.equal(items.length, 1);
    assert.deepEqual(items[0].areas, [QUESTIONS[Q[3]]]);
    assert.equal(items[0].studentId, 1);
    assert.equal(items[0].date, '2026-11-28');
    assert.equal(items[0].key, '1|2026-11-28|Live Class A');
    assert.equal(items[0].topic, 'Topic A');
    assert.equal(items[0].cohort, 'Cohort X');
});

test('findLow: good rating is not low', () => {
    assert.equal(findLow([row({ overall: 4.2, q: [4, 4, 5, 4, 4] })], LIMITS).items.length, 0);
});

test('findLow: missing overall but a question at 2 is low', () => {
    assert.equal(findLow([row({ overall: null, q: [2, null, null, null, null] })], LIMITS).items.length, 1);
});

test('findLow: rows with the same key merge their areas', () => {
    const { items } = findLow([
        row({ q: [3, 5, 5, 5, 5] }),
        row({ q: [5, 5, 5, 5, 2] }),
    ], LIMITS);
    assert.equal(items.length, 1);
    assert.deepEqual(items[0].areas, [QUESTIONS[Q[0]], QUESTIONS[Q[4]]]);
});

test('findLow: rows without a student link are counted, not kept', () => {
    const r = findLow([row({ overall: 2, url: '' })], LIMITS);
    assert.equal(r.items.length, 0);
    assert.equal(r.noStudent, 1);
});

test('cohortsByClass counts cohorts per class across all rows', () => {
    const m = cohortsByClass([
        row({ id: 1, cohort: 'ML SwitchUp' }),
        row({ id: 2, cohort: 'ML SwitchUp' }),
        row({ id: 3, cohort: 'ML IP' }),
        row({ id: 4, cls: 'Other', cohort: 'Z' }),
    ]);
    assert.equal(formatCohorts(m.get('live class a')), 'ML SwitchUp (2), ML IP (1)');
});

test('template placeholders', () => {
    assert.deepEqual(checkTemplate('Hi {first_name}', 'About {class_name} {nope}'), ['nope']);
    assert.deepEqual(checkTemplate('Hi {first_name}', 'Thanks, {sender_name}'), []);
    assert.equal(fillTemplate('Hi {first_name}, {class_name}', { first_name: 'Asha', class_name: 'DP' }), 'Hi Asha, DP');
});

function decodeRaw(raw) {
    assert.ok(!/[+/=]/.test(raw), 'raw must be base64url without padding');
    return Buffer.from(raw.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
}

test('buildRawEmail makes a valid message', () => {
    const raw = buildRawEmail({
        to: ['learner@example.com'],
        cc: ['a@ik.com', 'b@ik.com'],
        subject: 'Your feedback on Live Class – DP',
        body: 'Hi Asha,\n\nThanks — really.\n',
    });
    const msg = decodeRaw(raw);
    const [head] = msg.split('\r\n\r\n');
    assert.match(head, /^To: learner@example\.com$/m);
    assert.match(head, /^Cc: a@ik\.com, b@ik\.com$/m);
    const subj = head.match(/^Subject: =\?UTF-8\?B\?([^?]+)\?=$/m);
    assert.ok(subj, 'non-ASCII subject is encoded');
    assert.equal(Buffer.from(subj[1], 'base64').toString('utf8'), 'Your feedback on Live Class – DP');
    const boundary = head.match(/^Content-Type: multipart\/alternative; boundary="([^"]+)"$/m)[1];
    assert.equal(msg.split(`--${boundary}\r\n`).length, 3, 'two parts');
    assert.ok(msg.endsWith(`--${boundary}--\r\n`));
    assert.equal(mailPart(msg, 'text/plain'), 'Hi Asha,\r\n\r\nThanks — really.\r\n');
    assert.equal(mailPart(msg, 'text/html'), '<div dir="ltr"><div>Hi Asha,</div><div><br></div><div>Thanks — really.</div><div><br></div></div>');
});

test('the HTML body: a block per line, bullets as one list, text escaped', () => {
    const html = bodyHtml('Hello <Jp> & co,\n\nPlease share:\n\n• Teaching Skills: a long question?\n- Interactivity: another?\nThanks,\n-- \nAsha');
    assert.equal(html, '<div dir="ltr"><div>Hello &lt;Jp&gt; &amp; co,</div><div><br></div><div>Please share:</div><div><br></div>'
        + '<ul style="margin:0;padding-left:24px"><li>Teaching Skills: a long question?</li><li>Interactivity: another?</li></ul>'
        + '<div>Thanks,</div><div>-- </div><div>Asha</div></div>');
    assert.ok(!/\n/.test(html), 'no hard line breaks');
});

test('buildRawEmail leaves out Cc when empty and keeps ASCII subjects plain', () => {
    const msg = decodeRaw(buildRawEmail({ to: ['x@y.com'], cc: [], subject: 'Plain', body: 'b' }));
    assert.ok(!/^Cc:/m.test(msg));
    assert.match(msg, /^Subject: Plain$/m);
});

test('schedule: Sunday noon → next Monday 10:00 IST, last Friday 12:00 IST', () => {
    const now = Date.parse('2026-11-29T06:30:00Z'); // Sun 12:00 IST
    assert.equal(new Date(nextSlot(now, DEFAULT_SLOTS)).toISOString(), '2026-11-30T04:30:00.000Z');
    assert.equal(new Date(lastSlot(now, DEFAULT_SLOTS)).toISOString(), '2026-11-27T06:30:00.000Z');
});

test('schedule: exactly Monday 10:00 IST counts as the last slot', () => {
    const now = Date.parse('2026-11-30T04:30:00Z');
    assert.equal(lastSlot(now, DEFAULT_SLOTS), now);
    assert.equal(new Date(nextSlot(now, DEFAULT_SLOTS)).toISOString(), '2026-12-04T06:30:00.000Z');
});

test('schedule: Wednesday → last Monday, next Friday', () => {
    const now = Date.parse('2026-12-02T09:00:00Z');
    assert.equal(new Date(lastSlot(now, DEFAULT_SLOTS)).toISOString(), '2026-11-30T04:30:00.000Z');
    assert.equal(new Date(nextSlot(now, DEFAULT_SLOTS)).toISOString(), '2026-12-04T06:30:00.000Z');
});

test('schedule: each person can pick their own days and times, or every weekday or every day', () => {
    const wed = Date.parse('2026-12-02T06:30:00Z'); // Wednesday 12:00 IST
    const weekdays = [{ day: 'weekdays', hour: 9, minute: 30 }];
    assert.equal(new Date(nextSlot(wed, weekdays)).toISOString(), '2026-12-03T04:00:00.000Z', 'Thursday 09:30 IST');
    assert.equal(new Date(lastSlot(wed, weekdays)).toISOString(), '2026-12-02T04:00:00.000Z', 'this morning 09:30 IST');
    const fri = Date.parse('2026-12-04T13:00:00Z'); // Friday 18:30 IST: the next weekday is Monday
    assert.equal(new Date(nextSlot(fri, weekdays)).toISOString(), '2026-12-07T04:00:00.000Z');
    const daily = [{ day: 'daily', hour: 18, minute: 0 }];
    assert.equal(new Date(nextSlot(fri, daily)).toISOString(), '2026-12-05T12:30:00.000Z', 'Saturday 18:00 IST');
    // A daily slot and a Friday slot at the same time count once
    const both = [{ day: 'daily', hour: 18, minute: 0 }, { day: 5, hour: 18, minute: 0 }];
    assert.equal(lastSlot(fri, both), Date.parse('2026-12-04T12:30:00Z'));
});

test('schedule: saved times are checked, de-duplicated and put in reading order', () => {
    assert.deepEqual(cleanSlots([
        { day: '5', hour: 12, minute: 0 }, { day: 1, hour: 10, minute: 0 }, { day: 1, hour: 10, minute: 0 },
        { day: 'daily', hour: 7, minute: 15 }, { day: 7, hour: 10, minute: 0 }, { day: 2, hour: 24, minute: 0 }, null,
    ]), [{ day: 'daily', hour: 7, minute: 15 }, { day: 1, hour: 10, minute: 0 }, { day: 5, hour: 12, minute: 0 }]);
    assert.deepEqual(cleanSlots([{ day: 0, hour: 9, minute: 0 }, { day: 6, hour: 9, minute: 0 }]).map((s) => s.day), [6, 0], 'Sunday last');
    assert.equal(parseDay('3'), 3);
    assert.equal(parseDay('weekdays'), 'weekdays');
    assert.equal(parseDay('8'), null);
});

test("schedule: a person's own times, else the team default", () => {
    assert.deepEqual(slotsOf({}), DEFAULT_SLOTS);
    assert.deepEqual(slotsOf({ slots: [] }), DEFAULT_SLOTS);
    assert.deepEqual(slotsOf({ slots: [{ day: 3, hour: 8, minute: 5 }] }), [{ day: 3, hour: 8, minute: 5 }]);
    assert.ok(isDefaultSlots([{ day: 5, hour: 12, minute: 0 }, { day: 1, hour: 10, minute: 0 }]));
    assert.equal(describeSlots(DEFAULT_SLOTS), 'Mondays 10:00 and Fridays 12:00');
    assert.equal(describeSlots([{ day: 'weekdays', hour: 9, minute: 30 }, { day: 6, hour: 11, minute: 0 }, { day: 0, hour: 8, minute: 5 }]),
        'Every weekday 09:30, Saturdays 11:00 and Sundays 08:05');
});
