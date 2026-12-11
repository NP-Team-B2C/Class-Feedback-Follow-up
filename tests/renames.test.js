import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeSheetsApi } from './fake-api.js';
import { SheetStore } from '../lib/sheet.js';
import { parseProgramTab } from '../lib/sheet-model.js';
import { RENAMED, parseRenames, programNow, choiceNow, tabChoiceNow, seedForSheet, mapPlaces } from '../lib/renames.js';
import { HEADERS, TAB, ALL_TOPICS } from '../lib/config.js';

const H = HEADERS.program;
const ME = 'me@ik.com';
const NOW = Date.parse('2026-12-11T09:00:00Z');

// ---------- Pure ----------

const changes = [
    { time: '2026-12-11T08:00:00.000Z', tab: 'SprintUp', where: 'Renamed program', old: 'Sprint Up', new: 'SprintUp' },
    { time: '2026-12-11T08:01:00.000Z', tab: 'SprintUp', where: 'Renamed section', old: 'Pro-code', new: 'Interview Prep' },
    { time: '2026-12-11T08:02:00.000Z', tab: 'SprintUp', where: 'Renamed topic', old: 'DSA', new: 'Data Structures' },
    { time: '2026-12-11T08:03:00.000Z', tab: 'DSA', where: 'Row 2, All topics: Sender', old: '', new: 'x@ik.com' },
];

test('parseRenames: only the rename rows, in order', () => {
    assert.deepEqual(RENAMED, { program: 'Renamed program', section: 'Renamed section', topic: 'Renamed topic' });
    assert.deepEqual(parseRenames(changes).map((r) => `${r.kind}:${r.tab}:${r.old}>${r.new}`), [
        'program:SprintUp:Sprint Up>SprintUp', 'section:SprintUp:Pro-code>Interview Prep', 'topic:SprintUp:DSA>Data Structures',
    ]);
});

test('programNow: renames made after a time, chained', () => {
    const r = parseRenames([...changes, { time: '2026-12-11T10:00:00.000Z', tab: 'Sprint', where: 'Renamed program', old: 'SprintUp', new: 'Sprint' }]);
    assert.equal(programNow('Sprint Up', r), 'Sprint');
    assert.equal(programNow('Sprint Up', r, '2026-12-11T07:00:00.000Z'), 'Sprint');
    assert.equal(programNow('SprintUp', r, '2026-12-11T09:00:00.000Z'), 'Sprint');
    assert.equal(programNow('Sprint Up', r, '2026-12-11T11:00:00.000Z'), 'Sprint Up', 'a row from after the renames keeps its name');
    assert.equal(programNow('DSA', r), 'DSA');
});

test('choiceNow: follow-up choices follow program and topic renames; names that still exist stay', () => {
    const r = parseRenames(changes);
    const tabs = [parseProgramTab('SprintUp', [H, ['Interview Prep', 'Data Structures', '', '', '']]), parseProgramTab('DSA', [H, ['US', 'Graphs', '', '', '']])];
    assert.equal(choiceNow('Sprint Up', r, tabs), 'SprintUp');
    assert.equal(choiceNow('Sprint Up › DSA', r, tabs), 'SprintUp › Data Structures');
    assert.equal(choiceNow('DSA', r, tabs), 'DSA');
    assert.equal(choiceNow('DSA › Graphs', r, tabs), 'DSA › Graphs');
    assert.equal(choiceNow('Gone', r, tabs), 'Gone');
    assert.equal(tabChoiceNow('Sprint Up › DSA', r, ['SprintUp', 'DSA']), 'SprintUp › DSA', 'Overview topics are Uplevel names: only the program follows');
    assert.equal(tabChoiceNow('', r, ['SprintUp']), '');
});

test('seedForSheet: a renamed KYP program keeps getting topic list updates', () => {
    const seed = { version: 'v', tabs: [{ name: 'Sprint Up', sections: [] }, { name: 'DSA', sections: [] }] };
    const out = seedForSheet(seed, parseRenames(changes), ['SprintUp', 'DSA']);
    assert.deepEqual(out.tabs.map((t) => t.name), ['SprintUp', 'DSA']);
    assert.equal(seed.tabs[0].name, 'Sprint Up', 'the bundled list is not changed');
});

test('mapPlaces: "Tab" and "Tab › Section" lists', () => {
    const f = (p) => (p === 'A › Old' ? 'A › New' : p);
    assert.equal(mapPlaces('A › Old, B', f, ','), 'A › New, B');
    assert.equal(mapPlaces('A › Old; A', f, ';'), 'A › New; A');
    assert.equal(mapPlaces('', f, ','), '');
});

// ---------- In the sheet ----------

function sheet() {
    return {
        'Sprint Up': [H,
            ['Pro-code', ALL_TOPICS, 'su@ik.com', 'k@ik.com', 'note'],
            ['Pro-code', 'Claude Code', '', '', '', 'Claude'],
            ['Pro-code', 'DSA', 'me@ik.com', '', ''],
            ['Other', ALL_TOPICS, '', '', ''],
            ['Other', 'EM Leadership', '', '', ''],
        ],
        'India - Transformative GenAI': [H, ['Low-code', 'RAG', '', '', ''], ['No-code', 'RAG', '', '', '']],
        [TAB.decisions]: [HEADERS[TAB.decisions],
            ['Class A', 'RAG', 'India - Transformative GenAI › Low-code', ME, 't', 'India - Transformative GenAI › Low-code, India - Transformative GenAI › No-code, Sprint Up', '', '2026-12-01'],
            ['Class B', 'Claude Code', 'Sprint Up › Pro-code', ME, 't', 'Sprint Up › Pro-code, Sprint Up › Other', '', '2026-12-02'],
        ],
        [TAB.drafted]: [HEADERS[TAB.drafted],
            ['1|2026-12-01|C', '1', '2026-12-01', 'C', 'Claude Code', 'Sprint Up', ME, 'drafted', 'd', '2026-12-01T05:00:00.000Z', ''],
        ],
        [TAB.unplaced]: [HEADERS[TAB.unplaced]],
        [TAB.settings]: [HEADERS[TAB.settings]],
        [TAB.changes]: [HEADERS[TAB.changes]],
        [TAB.cohorts]: [HEADERS[TAB.cohorts], ['SprintUp', 'Sprint Up', ''], ['For EMs', 'India - Transformative GenAI › Low-code', ''], ['Mixed', 'Sprint Up › Pro-code; India - Transformative GenAI', '']],
        [TAB.followUps]: [HEADERS[TAB.followUps]],
    };
}
const setup = () => { const api = new FakeSheetsApi(sheet()); return { api, store: new SheetStore(api, 'sheet1', ME) }; };
const log = (api) => api.tab(TAB.changes).slice(1).map((r) => [r[2], r[3], r[4], r[5]]);

test('renameProgram: the tab, Class decisions and Cohorts follow; Drafted rows show the new name', async () => {
    const { api, store } = setup();
    await store.renameProgram('Sprint Up', 'SprintUp', NOW);
    const m = await store.load();
    assert.ok(m.programTabs.includes('SprintUp') && !m.programTabs.includes('Sprint Up'));
    assert.equal(m.programTabs.indexOf('SprintUp'), 0, 'the tab keeps its place');
    const dec = api.tab(TAB.decisions);
    assert.equal(dec[2][2], 'SprintUp › Pro-code');
    assert.equal(dec[2][5], 'SprintUp › Pro-code, SprintUp › Other');
    assert.equal(dec[1][5], 'India - Transformative GenAI › Low-code, India - Transformative GenAI › No-code, SprintUp');
    const coh = api.tab(TAB.cohorts);
    assert.deepEqual(coh.slice(1).map((r) => r[1]), ['SprintUp', 'India - Transformative GenAI › Low-code', 'SprintUp › Pro-code; India - Transformative GenAI']);
    assert.deepEqual(log(api), [['SprintUp', 'Renamed program', 'Sprint Up', 'SprintUp']]);
    assert.equal(m.drafted[0].tab, 'SprintUp', 'shown under the new name (the sheet keeps what was written)');
    assert.equal(api.tab(TAB.drafted)[1][5], 'Sprint Up');
    assert.deepEqual(m.problems.filter((p) => /not a tab/.test(p.message)), []);
    assert.equal(m.renames.length, 1);
});

test('renameProgram: refuses a taken name or a system tab; a change of capitals is fine', async () => {
    const { api, store } = setup();
    await assert.rejects(store.renameProgram('Sprint Up', 'india - transformative genai', NOW), /already a program/);
    await assert.rejects(store.renameProgram('Sprint Up', 'Drafted', NOW), /used by the extension/);
    await assert.rejects(store.renameProgram('Nope', 'X', NOW), /no program called “Nope”/);
    await store.renameProgram('Sprint Up', 'SPRINT UP', NOW);
    assert.ok(api.books.get('sheet1').has('SPRINT UP'));
});

test('renameSection: every row of it, and the places that name it', async () => {
    const { api, store } = setup();
    await store.renameSection('India - Transformative GenAI', 'Low-code', 'For EMs', NOW);
    assert.deepEqual(api.tab('India - Transformative GenAI').map((r) => r[0]), ['Section', 'For EMs', 'No-code']);
    assert.equal(api.tab(TAB.decisions)[1][2], 'India - Transformative GenAI › For EMs');
    assert.equal(api.tab(TAB.decisions)[1][5], 'India - Transformative GenAI › For EMs, India - Transformative GenAI › No-code, Sprint Up');
    assert.equal(api.tab(TAB.cohorts)[2][1], 'India - Transformative GenAI › For EMs');
    assert.deepEqual(log(api), [['India - Transformative GenAI', 'Renamed section', 'Low-code', 'For EMs']]);

    await store.renameSection('Sprint Up', 'pro-code', 'Interview Prep', NOW);
    assert.deepEqual(api.tab('Sprint Up').map((r) => r[0]), ['Section', 'Interview Prep', 'Interview Prep', 'Interview Prep', 'Other', 'Other']);
    assert.equal(api.tab('Sprint Up')[1][2], 'su@ik.com', 'Sender and CC stay');
    assert.equal(api.tab(TAB.cohorts)[3][1], 'Sprint Up › Interview Prep; India - Transformative GenAI');
});

test('renameSection: refuses blank, Older curriculum, a name the program has, and an unknown section', async () => {
    const { store } = setup();
    await assert.rejects(store.renameSection('Sprint Up', 'Pro-code', ' ', NOW), /Type a name/);
    await assert.rejects(store.renameSection('Sprint Up', 'Pro-code', 'other', NOW), /already has a section called “Other”/);
    await assert.rejects(store.renameSection('Sprint Up', 'Pro-code', 'Older curriculum', NOW), /Older curriculum/);
    await assert.rejects(store.renameSection('Sprint Up', 'Missing', 'X', NOW), /no section “Missing”/);
    await store.renameSection('Sprint Up', 'Pro-code', 'PRO-CODE', NOW);
});

test('renameTopic: keeps the old name in Also matches by default', async () => {
    const { api, store } = setup();
    await store.renameTopic({ tab: 'Sprint Up', row: 4, topic: 'DSA', section: 'Pro-code' }, 'Data Structures and Algorithms', true, NOW);
    assert.deepEqual(api.tab('Sprint Up')[3].slice(0, 6), ['Pro-code', 'Data Structures and Algorithms', 'me@ik.com', '', '', 'DSA']);
    assert.deepEqual(log(api), [['Sprint Up', 'Renamed topic', 'DSA', 'Data Structures and Algorithms']]);
    const m = await store.load();
    assert.equal(m.index.get('dsa')[0].topic, 'Data Structures and Algorithms', 'ratings under the old name still arrive');
});

test('renameTopic: to one of its own other names, without keeping the old one; refuses a name in the section', async () => {
    const { api, store } = setup();
    await store.renameTopic({ tab: 'Sprint Up', row: 3, topic: 'Claude Code', section: 'Pro-code' }, 'claude', false, NOW);
    assert.deepEqual(api.tab('Sprint Up')[2].slice(1, 6), ['claude', '', '', '', ''], 'the other name became the topic');
    await assert.rejects(store.renameTopic({ tab: 'Sprint Up', row: 4, topic: 'DSA', section: 'Pro-code' }, 'CLAUDE', true, NOW), /already in Pro-code/);
    await assert.rejects(store.renameTopic({ tab: 'Sprint Up', row: 4, topic: 'DSA', section: 'Pro-code' }, 'All topics', true, NOW), /can't be called/);
    await assert.rejects(store.renameTopic({ tab: 'Sprint Up', row: 5, topic: 'DSA', section: 'Pro-code' }, 'X', true, NOW), /sheet changed/);
});
