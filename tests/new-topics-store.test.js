import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeSheetsApi } from './fake-api.js';
import { SheetStore } from '../lib/sheet.js';
import { programNameProblem } from '../lib/new-topics.js';
import { HEADERS, TAB, ALL_TOPICS } from '../lib/config.js';

const ME = 'me@ik.com';
const NOW = Date.parse('2026-12-11T06:00:00Z');
const H = HEADERS.program;

function sheet() {
    return {
        'IP Domain - PM': [H,
            ['Core', ALL_TOPICS, 'lead@ik.com', 'co@ik.com', ''],
            ['Core', 'Product Sense', '', '', '', 'Product sense'],
            ['Older curriculum', ALL_TOPICS, 'lead@ik.com', '', ''],
            ['Older curriculum', 'Old PM topic', '', '', ''],
        ],
        [TAB.decisions]: [HEADERS[TAB.decisions]],
        [TAB.drafted]: [HEADERS[TAB.drafted]],
        // An older sheet: Unplaced topics without the new columns
        [TAB.unplaced]: [['Topic', 'First seen', 'Example class', 'Cohorts seen', 'Note'],
            ['Claude Code', '2026-12-07', 'Claude Code Live Class', 'SprintUp (11)', 'Had low ratings when first seen'],
            ['Product Sense & Program Planning', '2026-12-07', 'PSPP Live Class', 'SprintUp PM (5)', ''],
            ['Welcome to Interview Kickstart', 'setup', '', '', 'Orientation'],
        ],
        [TAB.settings]: [HEADERS[TAB.settings]],
        [TAB.changes]: [HEADERS[TAB.changes]],
        [TAB.cohorts]: [HEADERS[TAB.cohorts], ['Applied Agentic AI', 'Agentic - Pro-code', '']],
        [TAB.followUps]: [HEADERS[TAB.followUps]],
    };
}
const setup = () => { const api = new FakeSheetsApi(sheet()); return { api, store: new SheetStore(api, 'sheet1', ME) }; };
const log = (api) => api.tab(TAB.changes).slice(1).map((r) => [r[1], r[2], r[3], r[5]]);

test('programNameProblem: blank, too long, taken (any case) or a system tab', () => {
    const titles = ['DSA', 'IP Domain - PM', TAB.drafted];
    assert.equal(programNameProblem('SprintUp', titles), '');
    assert.match(programNameProblem('  ', titles), /Type a name/);
    assert.match(programNameProblem('dsa', titles), /already a program called “DSA”/);
    assert.match(programNameProblem('Settings', titles), /used by the extension/);
    assert.match(programNameProblem('x'.repeat(61), titles), /60 characters/);
});

test('load: an older Unplaced topics tab gets the new header cells', async () => {
    const { api, store } = setup();
    const m = await store.load();
    assert.deepEqual(api.tab(TAB.unplaced)[0], HEADERS[TAB.unplaced]);
    assert.deepEqual(m.unplaced.list.map((u) => u.topic), ['Claude Code', 'Product Sense & Program Planning', 'Welcome to Interview Kickstart']);
});

test('addTopics: into an existing section, logged', async () => {
    const { api, store } = setup();
    await store.addTopics('IP Domain - PM', 'Core', [{ topic: 'Product Sense & Program Planning', sender: 'pm@ik.com', cc: [] }], null, NOW);
    const tab = api.tab('IP Domain - PM');
    assert.deepEqual(tab.map((r) => r[1]), ['Topic', ALL_TOPICS, 'Product Sense', 'Product Sense & Program Planning', ALL_TOPICS, 'Old PM topic']);
    assert.deepEqual(tab[3].slice(0, 3), ['Core', 'Product Sense & Program Planning', 'pm@ik.com']);
    assert.equal(tab[2][5], 'Product sense', 'other cells kept');
    assert.deepEqual(log(api), [[ME, 'IP Domain - PM', 'Core: Product Sense & Program Planning', 'Added, Sender pm@ik.com']]);
    const m = await store.load();
    assert.equal(m.index.get('product sense & program planning')[0].sender, 'pm@ik.com');
});

test('addTopics: a new section goes above Older curriculum; a topic already there is refused', async () => {
    const { api, store } = setup();
    await store.addTopics('IP Domain - PM', 'SprintUp', [{ topic: 'How Interviews Work' }], { sender: 'su@ik.com', cc: ['co@ik.com'] }, NOW);
    const tab = api.tab('IP Domain - PM');
    assert.deepEqual(tab[3].slice(0, 4), ['SprintUp', ALL_TOPICS, 'su@ik.com', 'co@ik.com']);
    assert.deepEqual(tab[4].slice(0, 2), ['SprintUp', 'How Interviews Work']);
    assert.equal(tab[5][0], 'Older curriculum');
    assert.deepEqual(log(api).map((l) => l[2]), ['New section SprintUp', 'SprintUp: How Interviews Work']);
    await assert.rejects(store.addTopics('IP Domain - PM', 'Core', [{ topic: 'product sense' }], null, NOW), /already in Core/);
    await assert.rejects(store.addTopics('Nope', 'Core', [{ topic: 'X' }], null, NOW), /no program called “Nope”/);
});

test('createProgram: a tab with its section and topics, and a Cohorts row', async () => {
    const { api, store } = setup();
    const r = await store.createProgram({ name: 'SprintUp', section: 'Interview Prep', sender: 'su@ik.com', cc: ['co@ik.com', 'x@ik.com'], topics: [{ topic: 'Claude Code' }, { topic: 'Data Structures and Algorithms' }], cohortText: 'SprintUp' }, NOW);
    assert.deepEqual(r, { cohortAdded: true, cohortExisting: '' });
    assert.deepEqual(api.tab('SprintUp'), [
        H,
        ['Interview Prep', ALL_TOPICS, 'su@ik.com', 'co@ik.com, x@ik.com', 'Sender/CC here apply to every topic in this section', ''],
        ['Interview Prep', 'Claude Code', '', '', '', ''],
        ['Interview Prep', 'Data Structures and Algorithms', '', '', '', ''],
    ]);
    assert.deepEqual(api.tab(TAB.cohorts)[2], ['SprintUp', 'SprintUp', 'Added with the program, from the extension']);
    assert.deepEqual(log(api).map((l) => l[2]), ['New program, section Interview Prep with 2 topics', 'SprintUp → SprintUp']);
    const m = await store.load();
    assert.ok(m.programTabs.includes('SprintUp'));
    assert.equal(m.index.get('claude code')[0].sender, 'su@ik.com');
    assert.deepEqual(m.cohorts.rules.map((x) => x.text), ['Applied Agentic AI', 'SprintUp']);
});

test('createProgram: refuses a taken name; leaves an existing Cohorts text alone; no cohort text is fine', async () => {
    const { api, store } = setup();
    await assert.rejects(store.createProgram({ name: 'ip domain - pm', section: 'X', topics: [] }, NOW), /already a program/);
    const r = await store.createProgram({ name: 'Agentic B2B', section: '', topics: [{ topic: 'Build your first Agentic Bot' }], cohortText: 'applied agentic ai' }, NOW);
    assert.deepEqual(r, { cohortAdded: false, cohortExisting: 'Agentic - Pro-code' });
    assert.equal(api.tab(TAB.cohorts).length, 2);
    assert.equal(api.tab('Agentic B2B')[1][0], 'General', 'a blank section is General');
    await store.createProgram({ name: 'Events', section: 'All', topics: [] }, NOW);
    assert.equal(api.tab(TAB.cohorts).length, 2);
});

test('addAlsoMatches: adds the name on a new line; checks the row first', async () => {
    const { api, store } = setup();
    await store.addAlsoMatches({ tab: 'IP Domain - PM', row: 3, topic: 'Product Sense', section: 'Core' }, 'Product Sense & Program Planning', NOW);
    assert.equal(api.tab('IP Domain - PM')[2][5], 'Product sense\nProduct Sense & Program Planning');
    await store.addAlsoMatches({ tab: 'IP Domain - PM', row: 3, topic: 'Product Sense', section: 'Core' }, 'product sense & program planning', NOW);
    assert.equal(api.tab('IP Domain - PM')[2][5], 'Product sense\nProduct Sense & Program Planning', 'not added twice');
    await assert.rejects(store.addAlsoMatches({ tab: 'IP Domain - PM', row: 2, topic: 'Product Sense', section: 'Core' }, 'Y', NOW), /sheet changed/);
    assert.deepEqual(log(api), [[ME, 'IP Domain - PM', 'Row 3, Product Sense: Also matches', 'Product sense\nProduct Sense & Program Planning']]);
    const m = await store.load();
    assert.equal(m.index.get('product sense & program planning')[0].topic, 'Product Sense');
    assert.deepEqual(m.unplaced.placed.map((u) => u.topic), ['Product Sense & Program Planning']);
});

test('setUnplacedStatus: No emails with a reason, Placed, and undo', async () => {
    const { api, store } = setup();
    await store.load();
    await store.setUnplacedStatus(['Welcome to Interview Kickstart'], 'No emails', 'orientation, no feedback needed', NOW);
    const row = api.tab(TAB.unplaced)[3];
    assert.deepEqual(row.slice(4, 9), ['Orientation. No emails: orientation, no feedback needed', '', 'No emails', ME, '2026-12-11']);
    assert.deepEqual(log(api), [[ME, TAB.unplaced, 'Welcome to Interview Kickstart', 'No emails']]);
    let m = await store.load();
    assert.deepEqual(m.unplaced.noEmails.map((u) => u.topic), ['Welcome to Interview Kickstart']);
    assert.ok(!m.unplaced.list.some((u) => u.topic === 'Welcome to Interview Kickstart'));

    await store.setUnplacedStatus(['Welcome to Interview Kickstart'], '', '', NOW);
    assert.deepEqual(api.tab(TAB.unplaced)[3].slice(4, 9), ['Orientation', '', '', '', ''], 'undo takes the reason out of Note');
    m = await store.load();
    assert.ok(m.unplaced.list.some((u) => u.topic === 'Welcome to Interview Kickstart'));

    await store.setUnplacedStatus(['Claude Code', 'Not in the tab'], 'Placed', '', NOW);
    assert.deepEqual(api.tab(TAB.unplaced)[1].slice(6, 9), ['Placed', ME, '2026-12-11']);
    assert.equal(log(api).length, 2, 'Placed is logged with the program change, not here');
});

test('setUnplacedDates and addUnplaced write Low ratings on', async () => {
    const { api, store } = setup();
    await store.load();
    await store.setUnplacedDates([{ row: 2, text: '2026-12-08, 2026-12-10' }]);
    assert.equal(api.tab(TAB.unplaced)[1][5], '2026-12-08, 2026-12-10');
    await store.addUnplaced([{ topic: 'New One', exampleClass: 'C', cohorts: 'X (1)', note: '', lowDates: 'none' }], NOW);
    assert.deepEqual(api.tab(TAB.unplaced)[4], ['New One', '2026-12-11', 'C', 'X (1)', '', 'none']);
});
