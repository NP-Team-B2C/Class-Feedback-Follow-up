import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeSheetsApi } from './fake-api.js';
import { SheetStore, startingCohorts } from '../lib/sheet.js';
import { parseProgramTab, buildTopicIndex, parseDecisions, parseCohorts } from '../lib/sheet-model.js';
import { route, programsOf, narrowByCohorts, cohortEvidence } from '../lib/routing.js';
import { HEADERS, TAB } from '../lib/config.js';

// Agentic US (one Sender), India Pro-code and Low-code (two Senders), FDE: all list "Shared Topic"
const P = HEADERS.program;
const tabs = [
    parseProgramTab('Agentic - Pro-code', [P, ['Core', 'All topics', 'us@ik.com', ''], ['Core', 'Shared Topic', '', '']]),
    parseProgramTab('India - Transformative GenAI', [P,
        ['Pro-code', 'All topics', 'inpro@ik.com', ''], ['Pro-code', 'Shared Topic', '', ''],
        ['Low-code', 'All topics', 'inlow@ik.com', ''], ['Low-code', 'Shared Topic', '', '']]),
    parseProgramTab('FDE', [P, ['Core', 'All topics', 'fde@ik.com', 'lead@ik.com'], ['Core', 'Shared Topic', '', '']]),
];
const index = buildTopicIndex(tabs);
const { rules } = parseCohorts([HEADERS[TAB.cohorts],
    ['Forward Deployed Engineering', 'FDE', ''],
    ['Applied Agentic AI', 'Agentic - Pro-code', ''],
    ['Transformative GenAI', 'India - Transformative GenAI', ''],
    ['Transformative GenAI For SWEs', 'India - Transformative GenAI › Pro-code', ''],
    ['Transformative GenAI For EMs', 'India - Transformative GenAI › Low-code', ''],
    ['', 'FDE', 'ignored: no text'],
]);
const none = parseDecisions([HEADERS[TAB.decisions]]);
const item = (cohort, date = '2026-11-28') => ({ topic: 'Shared Topic', className: 'Live Shared Topic with Sam', date, cohort });

test('parseCohorts: one rule per row with text and a program; several programs split on ";"', () => {
    assert.equal(rules.length, 5);
    const multi = parseCohorts([['EdgeUp LevelUp', 'Agentic - Pro-code; Agentic Interview Prep', 'US']]).rules[0];
    assert.deepEqual(multi.places, ['Agentic - Pro-code', 'Agentic Interview Prep']);
});

test('programsOf: case-insensitive, the longest matching text wins', () => {
    assert.deepEqual(programsOf('forward deployed engineering - Mid-October 2026', rules), ['FDE']);
    assert.deepEqual(programsOf('Transformative GenAI For SWEs - IND July 2027', rules), ['India - Transformative GenAI › Pro-code']);
    assert.deepEqual(programsOf('Transformative GenAI + Interview Lab (LevelUp)', rules), ['India - Transformative GenAI']);
    assert.deepEqual(programsOf('Mid-July 2020', rules), []);
    assert.deepEqual(programsOf('', rules), []);
});

test('route: the learner\'s cohort picks the program, so one class reaches each program\'s Sender', () => {
    const fde = route(item('Forward Deployed Engineering - Mid-October 2026'), index, none, rules);
    assert.equal(fde.kind, 'routed');
    assert.equal(fde.via, 'cohort');
    assert.equal(fde.entry.sender, 'fde@ik.com');
    assert.deepEqual(fde.entry.cc, ['lead@ik.com']);
    assert.equal(route(item('Applied Agentic AI for SWEs - Early-July 2027'), index, none, rules).entry.sender, 'us@ik.com');
    assert.equal(route(item('Transformative GenAI For SWEs - IND July 2027'), index, none, rules).entry.sender, 'inpro@ik.com');
});

test('route: a cohort that leaves two Senders, or matches nothing, waits for a pick for that session', () => {
    const india = route(item('Transformative GenAI + Interview Lab (LevelUp)'), index, none, rules);
    assert.equal(india.kind, 'decide');
    assert.deepEqual(india.candidates.map((e) => e.sender), ['inpro@ik.com', 'inlow@ik.com'], 'only the India sections are offered');
    const unknown = route(item('Mid-July 2020'), index, none, rules);
    assert.equal(unknown.kind, 'decide');
    assert.equal(unknown.candidates.length, 4);

    const picked = parseDecisions([HEADERS[TAB.decisions],
        ['Live Shared Topic with Sam', 'Shared Topic', 'India - Transformative GenAI › Low-code', 'a@ik.com', '', '', '', '2026-11-28']]);
    assert.equal(route(item('Transformative GenAI + Interview Lab (LevelUp)'), index, picked, rules).entry.sender, 'inlow@ik.com');
    assert.equal(route(item('Transformative GenAI + Interview Lab (LevelUp)', '2026-12-05'), index, picked, rules).kind, 'decide', 'another session is asked again');
    // A person's pick counts even when it names another program than the cohort's
    const other = parseDecisions([HEADERS[TAB.decisions], ['Live Shared Topic with Sam', 'Shared Topic', 'FDE', 'a@ik.com', '', '', '', '2026-11-28']]);
    assert.equal(route(item('Transformative GenAI + Interview Lab (LevelUp)'), index, other, rules).entry.sender, 'fde@ik.com');
});

test('parseDecisions.find: the session\'s own pick first, then a pick for every session', () => {
    const d = parseDecisions([HEADERS[TAB.decisions],
        ['Class A', 'T', 'FDE', '', '', '', '', ''],
        ['Class A', 'T', 'Agentic - Pro-code', '', '', '', '', '2026-11-28']]);
    assert.equal(d.find('class a', '2026-11-28').tab, 'Agentic - Pro-code');
    assert.equal(d.find('Class A', '2026-11-30').tab, 'FDE');
    assert.equal(d.find('Class B', '2026-11-28'), null);
});

test('startingCohorts keeps only programs the sheet has; the Cohorts tab flags programs that are not tabs', async () => {
    const start = startingCohorts(['FDE', 'SwitchUp']);
    assert.ok(start.length > 0);
    assert.ok(start.every((r) => /^(FDE|SwitchUp)$/.test(r[1])), JSON.stringify(start));

    const api = new FakeSheetsApi({
        FDE: [P, ['Core', 'All topics', 'fde@ik.com', '']],
        [TAB.cohorts]: [HEADERS[TAB.cohorts], ['Forward Deployed Engineering', 'FDE', ''], ['Applied Agentic AI', 'Agentic - Pro-code', '']],
    });
    const m = await new SheetStore(api, 'sheet1', 'me@ik.com').load();
    assert.equal(m.cohorts.rules.length, 2);
    const p = m.problems.filter((x) => x.tab === TAB.cohorts);
    assert.equal(p.length, 1);
    assert.match(p[0].message, /"Applied Agentic AI" goes to "Agentic - Pro-code", which is not a tab/);
});

test('decide(className, date, tab) records one session; a second pick for it updates the same row', async () => {
    const api = new FakeSheetsApi({ FDE: [P], [TAB.decisions]: [HEADERS[TAB.decisions]] });
    const store = new SheetStore(api, 'sheet1', 'me@ik.com');
    await store.load();
    await store.decide('Class A', '2026-11-28', 'FDE', Date.parse('2026-12-01T00:00:00Z'));
    await store.decide('Class A', '2026-11-28', 'Agentic - Pro-code', Date.parse('2026-12-01T00:00:00Z'));
    await store.decide('Class A', '2026-12-05', 'FDE', Date.parse('2026-12-01T00:00:00Z'));
    const rows = api.tab(TAB.decisions).slice(1);
    assert.equal(rows.length, 2);
    assert.deepEqual([rows[0][2], rows[0][7]], ['Agentic - Pro-code', '2026-11-28']);
    assert.deepEqual([rows[1][2], rows[1][7]], ['FDE', '2026-12-05']);
});

// With the team's ratings question: every cohort of the learner, and the cohorts the class was held for
const full = (learnerCohorts, classCohorts, date = '2026-11-28') => ({ ...item(learnerCohorts[0] || '', date), learnerCohorts, classCohorts });
const LAB = 'Transformative GenAI + Interview Lab (LevelUp)';
const SWE = 'Transformative GenAI For SWEs - IND Mid-October 2026';
const EM = 'Transformative GenAI For EMs - IND Mid-October 2026';
const FDE_IN = 'Forward Deployed Engineering - IND Mid-October 2026';
const FDE_US = 'Forward Deployed Engineering - Mid-November 2026';
const US = 'Applied Agentic AI for SWEs - Early-November 2026';

test("cohortEvidence: cohorts the learner attended through, then the class's, then all the learner's", () => {
    assert.deepEqual(cohortEvidence(full([LAB, EM], [SWE, EM, FDE_IN])), [[EM], [SWE, EM, FDE_IN], [LAB, EM]]);
    assert.deepEqual(cohortEvidence(item('Mid-July 2020')), [[], [], ['Mid-July 2020']], 'question 600: one cohort, nothing for the class');
});

test('narrowByCohorts: a track inside a membership wins; different programs keep both', () => {
    const entries = index.get('shared topic');
    assert.deepEqual(narrowByCohorts(entries, [LAB, SWE], rules).map((e) => e.sender), ['inpro@ik.com']);
    assert.deepEqual(narrowByCohorts(entries, [US, FDE_US], rules).map((e) => e.sender), ['us@ik.com', 'fde@ik.com']);
    assert.equal(narrowByCohorts(entries, ['Mid-July 2020'], rules), null);
});

test('route: a joint India session reaches the Sender of the track each learner attended through', () => {
    const held = [SWE, EM, FDE_IN];
    const em = route(full([LAB, EM], held), index, none, rules);
    assert.deepEqual([em.kind, em.via, em.entry.sender], ['routed', 'cohort', 'inlow@ik.com']);
    assert.equal(route(full([LAB, SWE], held), index, none, rules).entry.sender, 'inpro@ik.com');
    assert.equal(route(full([FDE_IN], held), index, none, rules).entry.sender, 'fde@ik.com');
});

test("route: a learner from outside the class's cohorts goes to the program the class was held for", () => {
    // A US member at an FDE class: the FDE team ran it
    assert.equal(route(full(['EdgeUp LevelUp Cohort', US], [FDE_US]), index, none, rules).entry.sender, 'fde@ik.com');
    // An alumnus whose old cohort matches nothing, at a class held for two India tracks: their own cohorts can't help
    const alum = route(full(['Early-September 2020'], [SWE, EM]), index, none, rules);
    assert.equal(alum.kind, 'decide');
    assert.deepEqual(alum.candidates.map((e) => e.sender), ['inpro@ik.com', 'inlow@ik.com']);
    // A class with no cohorts on record: the learner's own cohorts decide
    assert.equal(route(full([LAB, SWE], []), index, none, rules).entry.sender, 'inpro@ik.com');
});

test('route: a learner in two programs that both teach the topic, at a class held for both, waits for a pick', () => {
    const r = route(full([US, FDE_US], [US, FDE_US]), index, none, rules);
    assert.equal(r.kind, 'decide');
    assert.deepEqual(r.candidates.map((e) => e.sender), ['us@ik.com', 'fde@ik.com']);
});

test('findLow keeps every cohort of the learner and the class, and the instructor', async () => {
    const { findLow, instructorOf, splitCohorts } = await import('../lib/ratings.js');
    const { COL, QUESTIONS } = await import('../lib/config.js');
    const { longDate } = await import('../lib/text.js');
    const row = {
        [COL.topic]: 'Shared Topic', [COL.className]: 'Live Shared Topic Class with Sam Lee', [COL.date]: '2026-11-28T00:00:00Z',
        [COL.studentUrl]: 'https://uplevel.interviewkickstart.com/update_student/9/', [COL.cohort]: EM, [COL.overall]: 2,
        [COL.learnerCohorts]: `${LAB} | ${EM}`, [COL.classCohorts]: `${SWE}|${EM}`,
        ...Object.fromEntries(Object.keys(QUESTIONS).map((q) => [q, 2])),
    };
    const [it] = findLow([row], { overall_below: 4, any_question_at_or_below: 3 }).items;
    assert.deepEqual(it.learnerCohorts, [LAB, EM]);
    assert.deepEqual(it.classCohorts, [SWE, EM]);
    assert.equal(it.instructor, 'Sam Lee', 'from the class name');
    assert.equal(instructorOf({ ...row, instructor: 'gAAAAABpQ7xk2Rw9TfLmNc0vZ1s' }), 'Sam Lee', 'the encrypted instructor column is ignored');
    assert.equal(instructorOf({ [COL.className]: 'Working with Graphs Live Class With  Priya ' }), 'Priya', 'what follows the last "with"');
    assert.equal(instructorOf({ [COL.className]: 'Live Dynamic Programming' }), '');
    assert.deepEqual(splitCohorts(null), []);
    assert.equal(longDate('2026-11-05'), 'November 5, 2026');
});

test('lowAreaQuestions: a bullet for each low question in the email order; if only the overall was low, the lowest ones', async () => {
    const { lowAreaQuestions } = await import('../lib/ratings.js');
    const { QUESTIONS } = await import('../lib/config.js');
    const [relevance, knowledge, teaching, interactive, answered] = Object.keys(QUESTIONS);
    const lines = (t) => t.split('\n').map((l) => l.split(':')[0]);
    assert.deepEqual(lines(lowAreaQuestions({ lowQuestions: [answered, teaching], scores: {} })), ['• Teaching Skills', '• Questions Answered']);
    assert.deepEqual(lines(lowAreaQuestions({ lowQuestions: [], scores: { [knowledge]: 3.5, [interactive]: 3.5, [relevance]: 4 } })),
        ["• Speaker’s Knowledge", '• Interactivity']);
    assert.equal(lines(lowAreaQuestions({ lowQuestions: [], scores: {} })).length, 5, 'no ratings at all: every question');
});

test('findLow: the low questions of a learner who rated the same class twice are merged', async () => {
    const { findLow } = await import('../lib/ratings.js');
    const { COL, QUESTIONS } = await import('../lib/config.js');
    const [relevance, , teaching] = Object.keys(QUESTIONS);
    const base = { [COL.topic]: 'T', [COL.className]: 'C', [COL.date]: '2026-11-28', [COL.studentUrl]: 'https://uplevel.interviewkickstart.com/update_student/5/', [COL.cohort]: '', [COL.overall]: 4 };
    const all = (v) => Object.fromEntries(Object.keys(QUESTIONS).map((q) => [q, v]));
    const { items } = findLow([{ ...base, ...all(5), [relevance]: 2 }, { ...base, ...all(5), [teaching]: 3 }], { overall_below: 4, any_question_at_or_below: 3 });
    assert.equal(items.length, 1);
    assert.deepEqual(items[0].lowQuestions, [relevance, teaching]);
    assert.equal(items[0].scores[relevance], 2);
});
