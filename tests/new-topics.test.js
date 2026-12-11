import test from 'node:test';
import assert from 'node:assert/strict';
import { parseUnplaced, parseLowDates, parseProgramTab, buildTopicIndex } from '../lib/sheet-model.js';
import { mergeLowDates, formatLowDates, catchUpDays, cohortHint, insertTopicRows, similarTopics, looksLike } from '../lib/new-topics.js';
import { HEADERS, TAB, UNPLACED_STATUS } from '../lib/config.js';

const H = HEADERS.program;
const UH = HEADERS[TAB.unplaced];

// ---------- parseUnplaced ----------

test('Unplaced topics has the new columns', () => {
    assert.deepEqual(UH, ['Topic', 'First seen', 'Example class', 'Cohorts seen', 'Note', 'Low ratings on', 'Status', 'By', 'On']);
    assert.deepEqual(UNPLACED_STATUS, { placed: 'Placed', noEmails: 'No emails' });
});

test('parseUnplaced: open, No emails and placed rows', () => {
    const tab = parseProgramTab('SprintUp', [H, ['Core', 'Claude Code', 'me@ik.com', '', '']]);
    const index = buildTopicIndex([tab]);
    const u = parseUnplaced([
        UH,
        ['Welcome to Interview Kickstart', 'setup', '', '', 'Orientation', '', 'No emails', 'asha@ik.com', '2026-12-11'],
        ['Claude Code', '2026-12-07', 'Claude Code Live Class', 'SprintUp (11)', 'Had low ratings when first seen', '', 'Placed', 'asha@ik.com', '2026-12-11'],
        ['EM Leadership', '2026-12-07', 'EM Leadership Live Class', 'SprintUp EM (4)', ''],
        ['Knowledge Graphs and GraphRAG', '2026-12-12', 'Live KG', 'Agentic (5)', '', '2026-12-10, 2026-12-12'],
        ['EM Leadership', '2026-12-08', 'again', '', ''],
    ], index);
    assert.deepEqual(u.list.map((x) => x.topic), ['EM Leadership', 'Knowledge Graphs and GraphRAG'], 'open ones, each once');
    assert.deepEqual(u.noEmails.map((x) => x.topic), ['Welcome to Interview Kickstart']);
    assert.deepEqual(u.placed.map((x) => x.topic), ['Claude Code']);
    assert.ok(u.keys.has('em leadership') && u.keys.has('welcome to interview kickstart') && u.keys.has('claude code'));
    assert.deepEqual([...u.noEmailKeys], ['welcome to interview kickstart']);
    const kg = u.list[1];
    assert.equal(kg.row, 5);
    assert.deepEqual(kg.lowDates, ['2026-12-10', '2026-12-12']);
    assert.equal(kg.datesKnown, true);
    assert.equal(u.list[0].datesKnown, false, 'an old row has no dates recorded');
    assert.equal(u.noEmails[0].by, 'asha@ik.com');
    assert.equal(u.all.length, 5);
});

test('parseUnplaced: a No emails topic that someone later added to a program counts as placed', () => {
    const index = buildTopicIndex([parseProgramTab('X', [H, ['S', 'Training Session', '', '', '']])]);
    const u = parseUnplaced([UH, ['Training Session', 'setup', '', '', '', '', 'No emails', '', '']], index);
    assert.deepEqual(u.noEmails, []);
    assert.deepEqual(u.placed.map((x) => x.topic), ['Training Session']);
    assert.equal(u.noEmailKeys.size, 0);
});

// ---------- Low ratings on ----------

test('parseLowDates: empty is unknown, none is known and empty', () => {
    assert.deepEqual(parseLowDates(''), { known: false, dates: [] });
    assert.deepEqual(parseLowDates('none'), { known: true, dates: [] });
    assert.deepEqual(parseLowDates('2026-12-09, 2026-12-01\n2026-12-09'), { known: true, dates: ['2026-12-01', '2026-12-09'] });
});

test('mergeLowDates: adds, sorts, drops dates over 30 days old; leaves an unknown cell alone', () => {
    assert.equal(mergeLowDates('none', ['2026-12-10'], '2026-12-11'), '2026-12-10');
    assert.equal(mergeLowDates('2026-12-10', ['2026-12-01', '2026-12-10'], '2026-12-11'), '2026-12-01, 2026-12-10');
    assert.equal(mergeLowDates('2026-11-01, 2026-12-10', [], '2026-12-11'), '2026-12-10');
    assert.equal(mergeLowDates('2026-11-01', [], '2026-12-11'), 'none');
    assert.equal(mergeLowDates('', ['2026-12-10'], '2026-12-11'), null);
    assert.equal(formatLowDates([]), 'none');
    assert.equal(formatLowDates(['2026-12-09', '2026-12-02', '2026-12-09']), '2026-12-02, 2026-12-09');
});

// ---------- Catch-up days ----------

const placed = (topic, extra) => ({ topic, firstSeen: '2026-12-07', lowDates: [], datesKnown: true, ...extra });

test('catchUpDays: recorded dates outside the run, within 30 days', () => {
    const covered = new Set(['2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11']);
    const c = catchUpDays([
        placed('Claude Code', { lowDates: ['2026-11-01', '2026-11-28', '2026-12-05'] }),
        placed('EM Leadership', { lowDates: ['2026-12-09'] }),
        placed('Nothing low', {}),
    ], { today: '2026-12-11', lookbackDays: 7, covered });
    assert.deepEqual(c.list, ['2026-11-28']);
    assert.deepEqual([...c.keys], ['claude code']);
});

test('catchUpDays: a row with no dates recorded uses First seen minus the lookback, up to the day it was placed', () => {
    const covered = new Set(['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13']);
    const c = catchUpDays([
        placed('Data Structures and Algorithms', { datesKnown: false, on: '2026-12-05' }),
        placed('Welcome', { datesKnown: false, firstSeen: 'setup' }),
    ], { today: '2026-12-13', lookbackDays: 7, covered });
    assert.deepEqual(c.list, ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
    assert.deepEqual([...c.keys], ['data structures and algorithms']);
    // Placed by hand in the sheet (no On): up to First seen only
    const byHand = catchUpDays([placed('DSA', { datesKnown: false })], { today: '2026-12-13', lookbackDays: 7, covered });
    assert.deepEqual(byHand.list, ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
});

test('catchUpDays: an old row stops by itself (30 days)', () => {
    const old = catchUpDays([placed('Old', { datesKnown: false, firstSeen: '2026-09-01' })], { today: '2026-12-11', lookbackDays: 7, covered: new Set() });
    assert.deepEqual(old.list, [], 'placed by hand long ago: nothing to read');
    const late = catchUpDays([placed('Old', { datesKnown: false, firstSeen: '2026-09-01', on: '2026-12-11' })], { today: '2026-12-11', lookbackDays: 7, covered: new Set() });
    assert.equal(late.list[0], '2026-11-11', 'placed today: back 30 days at most');
    assert.equal(late.list.length, 31);
});

// ---------- Cohort hint ----------

test('cohortHint: the words the main cohorts start with', () => {
    const sprintUp = [
        'SprintUp Interview Prep Masterclass - Early-December 2026 (11), SprintUp Interview Prep - Early-December 2026 (2)',
        'SprintUp PM & TPM Interview Prep - Early-December 2026 (5), Interview Kickstart Mentor Community | TPM Instructor Cohort (1)',
        'SprintUp Interview Prep Masterclass - Early-December 2026 (12), SprintUp Interview Prep - Early-December 2026 (2)',
        'SprintUp Engineering Management Interview Prep - Early-December 2026 (4)',
        'SprintUp PM & TPM Interview Prep - Early-December 2026 (4)',
    ];
    assert.equal(cohortHint(sprintUp), 'SprintUp');
    assert.equal(cohortHint([sprintUp[3]]), 'SprintUp Engineering Management Interview Prep');
    assert.equal(cohortHint(['Applied Agentic AI for SWEs - 2nd Mid-October 2026 (5)']), 'Applied Agentic AI for SWEs');
    assert.equal(cohortHint(['Events (US) (3), Masterclass (US) (3)']), '');
    assert.equal(cohortHint(['(no cohort) (4)', '']), '');
    assert.equal(cohortHint([]), '');
});

// ---------- Inserting topic rows ----------

const tabValues = () => [
    H,
    ['Core', 'All topics', 'lead@ik.com', '', 'Sender/CC here apply to every topic in this section'],
    ['Core', 'Topic A', '', '', ''],
    ['Core', 'Topic B', '', '', '', 'B old name'],
    ['Extra', 'All topics', '', '', ''],
    ['Extra', 'Topic C', '', '', ''],
    ['Older curriculum', 'All topics', 'lead@ik.com', '', ''],
    ['Older curriculum', 'Old topic', '', '', ''],
];

test('insertTopicRows: into an existing section, after its last row', () => {
    const rows = insertTopicRows(tabValues(), { section: 'core', topics: [{ topic: 'Topic D', sender: 'me@ik.com', cc: ['a@ik.com', 'b@ik.com'] }, { topic: 'Topic E' }] });
    assert.deepEqual(rows.slice(3, 6).map((r) => r[1]), ['Topic B', 'Topic D', 'Topic E']);
    assert.deepEqual(rows[4], ['Core', 'Topic D', 'me@ik.com', 'a@ik.com, b@ik.com', '', ''], "the section's own spelling");
    assert.equal(rows.length, tabValues().length + 2);
});

test('insertTopicRows: a new section goes before Older curriculum, with its All topics row', () => {
    const rows = insertTopicRows(tabValues(), { section: 'Masterclass', topics: [{ topic: 'Claude Code' }], sectionDefaults: { sender: 'me@ik.com', cc: ['co@ik.com'] } });
    assert.deepEqual(rows[6].slice(0, 4), ['Masterclass', 'All topics', 'me@ik.com', 'co@ik.com']);
    assert.deepEqual(rows[7].slice(0, 3), ['Masterclass', 'Claude Code', '']);
    assert.equal(rows[8][0], 'Older curriculum');
});

test('insertTopicRows: a new section in a tab without Older curriculum goes at the end; an empty tab gets the header', () => {
    const rows = insertTopicRows([H, ['Core', 'Topic A', '', '', '']], { section: 'New', topics: [] , sectionDefaults: { sender: '', cc: [] } });
    assert.deepEqual(rows.map((r) => r[1]), ['Topic', 'Topic A', 'All topics']);
    const fresh = insertTopicRows([], { section: 'General', topics: [{ topic: 'X' }], sectionDefaults: { sender: 'me@ik.com', cc: [] } });
    assert.deepEqual(fresh[0], H);
    assert.deepEqual(fresh.map((r) => r[1]), ['Topic', 'All topics', 'X']);
});

test('insertTopicRows: refuses a topic already in the section; a blank section is General', () => {
    assert.throws(() => insertTopicRows(tabValues(), { section: 'Core', topics: [{ topic: 'topic a' }] }), /"topic a" is already in Core/);
    const rows = insertTopicRows([H, ['', 'Loose', '', '', '']], { section: 'General', topics: [{ topic: 'Next' }] });
    assert.deepEqual(rows.map((r) => r[1]), ['Topic', 'Loose', 'Next']);
    const once = insertTopicRows(tabValues(), { section: 'Extra', topics: [{ topic: 'Same' }, { topic: 'same' }] });
    assert.equal(once.length, tabValues().length + 1, 'a name typed twice is added once');
});

// ---------- Similar topics ----------

const proCode = parseProgramTab('Agentic - Pro-code', [
    H,
    ['Core modules', 'RAG Foundations & Knowledge Agents', '', '', '', 'RAG Powered Knowledge Agents'],
    ['Core modules', 'Multi-Agent Systems, Graph Engineering & Production Deployment', '', '', ''],
    ['Core modules', 'Agent Evaluation & Quality Engineering', '', '', '', 'Safe, Evaluated and Cost Optimized Agents'],
]);
const pm = parseProgramTab('IP Domain - PM', [H, ['Core', 'Product Sense', '', '', '']]);

test('similarTopics: names sharing words, closest first', () => {
    const hits = similarTopics('Knowledge Graphs and GraphRAG', [proCode, pm]);
    assert.deepEqual(hits.map((h) => h.entry.topic), ['RAG Foundations & Knowledge Agents', 'Multi-Agent Systems, Graph Engineering & Production Deployment']);
    assert.equal(hits[0].score, 0.5);
    const ps = similarTopics('Product Sense & Program Planning', [proCode, pm]);
    assert.equal(ps[0].entry.topic, 'Product Sense');
    assert.equal(ps[0].entry.tab, 'IP Domain - PM');
});

test('looksLike: two shared words or the same words; one shared word is not enough', () => {
    const dsa = parseProgramTab('DSA', [H, ['US', 'Graphs', '', '', ''], ['US', 'Recursion', '', '', '']]);
    assert.equal(looksLike('Knowledge Graphs and GraphRAG', [proCode, pm, dsa]), null);
    assert.equal(looksLike('Product Sense & Program Planning', [proCode, pm, dsa]).topic, 'Product Sense');
    assert.equal(looksLike('recursion', [dsa]).topic, 'Recursion');
    assert.equal(looksLike('Claude Code', [proCode, pm, dsa]), null);
});

test('similarTopics: Also matches names count; nothing in common gives nothing', () => {
    assert.equal(similarTopics('Cost Optimized Agents', [proCode])[0].entry.topic, 'Agent Evaluation & Quality Engineering');
    assert.deepEqual(similarTopics('Claude Code', [proCode, pm]), []);
    assert.deepEqual(similarTopics('&', [proCode]), []);
});
