import test from 'node:test';
import assert from 'node:assert/strict';
import { periodDates, periodTotals, lastRunTotals, matchesTopic, topicOptions, peopleIn, cleanFilter, DEFAULT_FILTER } from '../lib/stats.js';

const NOW = Date.parse('2026-12-08T08:00:00Z'); // Tuesday 13:30 IST
const ME = 'me@ik.com';
const at = (ymd, hhmm = '06:00') => new Date(`${ymd}T${hhmm}:00Z`).toISOString();
const row = (key, sender, tab, topic, status, time) => ({ key, sender, tab, topic, status, time });

const model = {
    drafted: [
        row('1|a', ME, 'DSA', 'Dynamic Programming', 'drafted', at('2026-12-08')),
        row('2|a', ME, 'DSA', 'Graphs', 'sent', at('2026-12-05')),
        row('3|a', ME, 'DSA', 'Graphs', 'skipped: no valid email on Uplevel', at('2026-12-05')),
        row('4|a', ME, 'IP Domain - ML', 'Deep Learning I', 'failed: Gmail said no', at('2026-11-20')),
        row('5|a', ME, 'DSA', 'Graphs', 'released: stopped', at('2026-12-07')),
        row('6|a', 'other@ik.com', 'FDE', 'RAG Powered Knowledge Agents', 'drafted', at('2026-12-07')),
        row('7|a', 'other@ik.com', 'DSA', 'Graphs', 'drafted', at('2026-12-01')),
        // 18:45 UTC on 7 Dec is 00:15 on 8 Dec in India: counts as today
        row('8|a', ME, 'DSA', 'Dynamic Programming', 'drafted', at('2026-12-07', '18:45')),
    ],
    followUps: [
        { key: '2|a', n: 1, sender: ME, status: 'drafted', time: at('2026-12-08') },
        { key: '2|a', n: 2, sender: ME, status: 'failed: x', time: at('2026-12-08') },
        { key: '6|a', n: 1, sender: 'other@ik.com', status: 'sent', time: at('2026-12-08') },
    ],
};
const totals = (f) => periodTotals(model, { ...DEFAULT_FILTER, ...f }, ME, NOW);

test('periodDates: India dates, both ends included; chosen dates in either order', () => {
    assert.deepEqual(periodDates({ period: 'today' }, NOW), { from: '2026-12-08', to: '2026-12-08' });
    assert.deepEqual(periodDates({ period: '7' }, NOW), { from: '2026-12-02', to: '2026-12-08' });
    assert.deepEqual(periodDates({ period: '30' }, NOW), { from: '2026-11-09', to: '2026-12-08' });
    assert.deepEqual(periodDates({ period: 'dates', from: '2026-12-05', to: '2026-12-01' }, NOW), { from: '2026-12-01', to: '2026-12-05' });
    assert.equal(periodDates({ period: 'dates', from: '2026-12-05', to: '' }, NOW), null);
    assert.equal(periodDates({ period: 'last' }, NOW), null);
});

test('periodTotals: mine by default; emails = drafted or sent; released rows are not counted', () => {
    assert.deepEqual(totals({ period: 'today' }), { emails: 2, followUps: 1, skipped: 0, failed: 0 });
    assert.deepEqual(totals({ period: '7' }), { emails: 3, followUps: 1, skipped: 1, failed: 0 });
    assert.deepEqual(totals({ period: '30' }), { emails: 3, followUps: 1, skipped: 1, failed: 1 });
});

test('periodTotals: the whole team, or one person', () => {
    assert.deepEqual(totals({ period: '7', person: 'team' }), { emails: 4, followUps: 2, skipped: 1, failed: 0 }, "the other person's 1 Dec email is outside the 7 days");
    assert.deepEqual(totals({ period: '7', person: 'other@ik.com' }), { emails: 1, followUps: 1, skipped: 0, failed: 0 });
    assert.deepEqual(totals({ period: '30', person: 'other@ik.com' }), { emails: 2, followUps: 1, skipped: 0, failed: 0 });
});

test("periodTotals: a tab or a topic; follow-ups take the learner's tab and topic", () => {
    assert.deepEqual(totals({ period: '7', topic: 'DSA' }), { emails: 3, followUps: 1, skipped: 1, failed: 0 });
    assert.deepEqual(totals({ period: '7', topic: 'DSA › Graphs' }), { emails: 1, followUps: 1, skipped: 1, failed: 0 });
    assert.deepEqual(totals({ period: '7', topic: 'DSA › Dynamic Programming' }), { emails: 2, followUps: 0, skipped: 0, failed: 0 });
    assert.deepEqual(totals({ period: '7', topic: 'FDE', person: 'team' }), { emails: 1, followUps: 1, skipped: 0, failed: 0 });
    assert.deepEqual(totals({ period: 'dates', from: '2026-12-01', to: '2026-12-05', person: 'team' }), { emails: 2, followUps: 0, skipped: 1, failed: 0 });
});

test('matchesTopic: a whole tab, or one topic in it', () => {
    const x = { tab: 'DSA', topic: 'Graphs' };
    assert.ok(matchesTopic(x, ''));
    assert.ok(matchesTopic(x, 'dsa'));
    assert.ok(matchesTopic(x, 'DSA › Graphs'));
    assert.ok(!matchesTopic(x, 'DSA › Trees'));
    assert.ok(!matchesTopic(x, 'FDE'));
});

test('lastRunTotals: everything, or kept to a tab or topic; older runs show what they can', () => {
    const run = {
        low: 9,
        lowBy: [{ tab: 'DSA', topic: 'Graphs', n: 3 }, { tab: 'DSA', topic: 'Trees', n: 2 }, { tab: 'FDE', topic: 'RAG', n: 1 }],
        drafted: [{ tab: 'DSA', topic: 'Graphs' }, { tab: 'DSA', topic: 'Trees' }],
        skipped: [{ tab: 'DSA', topic: 'Graphs' }],
        failed: [],
        followUps: { created: [{ tab: 'DSA', topic: 'Graphs' }, { tab: 'FDE', topic: 'RAG' }], failed: [] },
    };
    assert.deepEqual(lastRunTotals(run, ''), { low: 9, drafted: 2, skipped: 1, failed: 0, followUps: 2 });
    assert.deepEqual(lastRunTotals(run, 'DSA'), { low: 5, drafted: 2, skipped: 1, failed: 0, followUps: 1 });
    assert.deepEqual(lastRunTotals(run, 'DSA › Graphs'), { low: 3, drafted: 1, skipped: 1, failed: 0, followUps: 1 });
    const old = { low: 9, drafted: [{ tab: 'DSA', topic: 'Graphs' }], skipped: [{ className: 'x' }], failed: [] };
    assert.deepEqual(lastRunTotals(old, 'DSA'), { low: null, drafted: 1, skipped: 0, failed: 0, followUps: null });
});

test('topic and person choices come from the Drafted tab', () => {
    assert.deepEqual(topicOptions(model.drafted, 'me', ME), [
        { tab: 'DSA', topics: ['Dynamic Programming', 'Graphs'] },
        { tab: 'IP Domain - ML', topics: ['Deep Learning I'] },
    ]);
    assert.deepEqual(topicOptions(model.drafted, 'team', ME).map((t) => t.tab), ['DSA', 'FDE', 'IP Domain - ML']);
    assert.deepEqual(peopleIn(model.drafted, ME), ['other@ik.com']);
});

test('cleanFilter: opens on the last run; the last run is only for me', () => {
    assert.deepEqual(cleanFilter(null), DEFAULT_FILTER);
    assert.equal(cleanFilter({ period: 'last', person: 'team' }).period, '7');
    assert.equal(cleanFilter({ period: 'nonsense' }).period, 'last');
});
