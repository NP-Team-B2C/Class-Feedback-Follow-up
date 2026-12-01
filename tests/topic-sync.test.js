import test from 'node:test';
import assert from 'node:assert/strict';
import { planTab, diffTab, pendingUpdates, OLDER } from '../lib/topic-sync.js';
import { parseProgramTab, buildTopicIndex } from '../lib/sheet-model.js';
import { route } from '../lib/routing.js';
import { SheetStore } from '../lib/sheet.js';
import { TAB, SYSTEM_TABS, HEADERS } from '../lib/config.js';
import { FakeSheetsApi } from './fake-api.js';

const H5 = ['Section', 'Topic', 'Sender', 'CC', 'Notes'];
const A = 'a@ik.com';
const B = 'b@ik.com';
const C = 'c@ik.com';

// The tab as it looks today (made before the Also matches column existed):
// section default A with CC C, one topic with its own Sender B
const today = () => [
    H5,
    ['Core modules', 'All topics', A, C, 'Sender/CC here apply to every topic in this section'],
    ['Core modules', 'Old Foundations', '', '', ''],
    ['Core modules', 'Old RAG', B, '', 'B owns RAG'],
    ['Core modules', 'Old Safety Week', '', '', ''],
    ['Core modules', 'Team Added Topic', '', '', 'added by hand'],
    ['Capstone', 'All topics', '', '', ''],
    ['Capstone', 'Capstone 1', '', '', ''],
];

// Latest KYP: Uplevel still calls weeks 1-2 by their old names; "Old Safety Week" is gone
const seedTab = {
    name: 'Agentic - Pro-code',
    sections: [
        { name: 'Core modules', topics: ['New Foundations', 'New RAG', 'Harness Engineering'] },
        { name: 'Capstone', topics: ['Capstone 1'] },
    ],
    alsoMatches: { 'New Foundations': ['Old Foundations'], 'New RAG': ['Old RAG', 'Old RAG Typo'] },
    retired: ['Old Safety Week'],
};

const parsed = (rows) => parseProgramTab('Agentic - Pro-code', rows);
const entry = (rows, topic) => parsed(rows).entries.find((e) => e.topic === topic);
const routeTo = (rows, topic) => route({ topic, className: 'x' }, buildTopicIndex([parsed(rows)]), new Map());

test('KYP topics replace the old rows, keep their Sender and still match the old Uplevel names', () => {
    const plan = planTab(seedTab, today());
    assert.deepEqual(plan.added.map((a) => a.topic), ['New Foundations', 'New RAG', 'Harness Engineering']);
    assert.deepEqual(plan.merged.map((m) => [m.topic, m.into]), [['Old Foundations', 'New Foundations'], ['Old RAG', 'New RAG']]);
    assert.deepEqual(plan.retired.map((r) => r.topic), ['Old Safety Week']);

    const rows = plan.rows;
    assert.deepEqual(rows[0], HEADERS.program, 'the header gains the Uplevel names column');
    assert.deepEqual(rows.map((r) => r[1]), [
        'Topic', 'All topics', 'New Foundations', 'New RAG', 'Harness Engineering', 'Team Added Topic',
        'All topics', 'Capstone 1',
        'All topics', 'Old Safety Week',
    ]);
    assert.deepEqual(parsed(rows).problems, []);

    // New RAG took over B and the note; both Uplevel names route to it
    const rag = entry(rows, 'New RAG');
    assert.equal(rag.ownSender, B);
    assert.deepEqual(rag.aliases, ['Old RAG', 'Old RAG Typo']);
    assert.match(rows.find((r) => r[1] === 'New RAG')[4], /Was "Old RAG"\. B owns RAG/);
    assert.equal(routeTo(rows, 'Old RAG').entry.sender, B);
    assert.equal(routeTo(rows, 'old rag typo').entry.topic, 'New RAG');
    assert.equal(routeTo(rows, 'New RAG').entry.sender, B);

    // New Foundations uses the section's Sender, as Old Foundations did
    assert.equal(routeTo(rows, 'Old Foundations').entry.sender, A);
    assert.equal(entry(rows, 'New Foundations').senderInherited, true);

    // The dropped week moves to Older curriculum with the Sender and CC it had
    const old = entry(rows, 'Old Safety Week');
    assert.equal(old.section, OLDER);
    assert.equal(old.sender, A);
    assert.deepEqual(old.cc, [C]);
    assert.equal(rows.find((r) => r[1] === 'Old Safety Week')[4], 'Was in "Core modules"');

    // A topic the team added stays, untouched
    assert.deepEqual(rows.find((r) => r[1] === 'Team Added Topic'), ['Core modules', 'Team Added Topic', '', '', 'added by hand', '']);
});

test('updating twice changes nothing the second time', () => {
    const once = planTab(seedTab, today()).rows;
    const twice = planTab(seedTab, once);
    assert.equal(twice.rows, null);
    assert.equal(pendingUpdates({ tabs: [seedTab] }, [parsed(once)]).tabs.length, 0);
});

test('a KYP topic already in the sheet gets the Uplevel names, and takes the old row over only if it has no Sender of its own', () => {
    const rows = today();
    rows.push(['Core modules', 'New RAG', C, '', '']); // someone already added the new name, with Sender C
    const plan = planTab(seedTab, rows);
    // Old RAG has a different own Sender (B): it is not folded in, and its name is not added
    assert.ok(!plan.merged.some((m) => m.topic === 'Old RAG'));
    assert.deepEqual(plan.linked.map(({ topic, aliases }) => ({ topic, aliases })), [{ topic: 'New RAG', aliases: ['Old RAG Typo'] }]);
    const p = parsed(plan.rows);
    assert.deepEqual(p.problems, []);
    assert.equal(entry(plan.rows, 'New RAG').sender, C);
    assert.equal(entry(plan.rows, 'Old RAG').sender, B);
});

test('a topic the team moved to another section stays there', () => {
    const rows = today();
    rows.push(['Extras', 'Harness Engineering', C, '', '']);
    const plan = planTab(seedTab, rows);
    assert.ok(!plan.added.some((a) => a.topic === 'Harness Engineering'));
    const hits = plan.rows.filter((r) => r[1] === 'Harness Engineering');
    assert.equal(hits.length, 1);
    assert.equal(hits[0][0], 'Extras');
});

test('a tab with nothing to change is left alone', () => {
    const plan = planTab({ name: 'X', sections: [{ name: 'Core modules', topics: ['Old Foundations', 'Old RAG'] }] }, today());
    assert.equal(plan.rows, null);
});

test('a new section gets its own "All topics" row', () => {
    const seed = { ...seedTab, sections: [...seedTab.sections, { name: 'Floater sessions', topics: ['Fine-Tuning'] }] };
    const rows = planTab(seed, today()).rows;
    const i = rows.findIndex((r) => r[0] === 'Floater sessions');
    assert.deepEqual(rows[i].slice(0, 2), ['Floater sessions', 'All topics']);
    assert.deepEqual(rows[i + 1].slice(0, 2), ['Floater sessions', 'Fine-Tuning']);
});

test('a renamed section keeps its Sender and CC defaults', () => {
    const rows = [
        H5,
        ['SWE (Pro-code)', 'All topics', A, C, ''],
        ['SWE (Pro-code)', 'Python for Gen AI', '', '', ''],
        ['SWE (Pro-code)', 'Kept Topic', '', '', ''],
        ['EM', 'All topics', B, '', ''],
        ['EM', 'Week 1 Old', '', '', ''],
    ];
    const seed = {
        name: 'India - Transformative GenAI',
        sections: [{ name: 'Pro-code', topics: ['New Pro Topic'] }, { name: 'Low-code', topics: ['New Low Topic'] }],
        retired: ['Python for Gen AI'],
        alsoMatches: { 'New Low Topic': ['Week 1 Old'] },
        renamedSections: { 'Pro-code': ['SWE (Pro-code)'], 'Low-code': ['EM'] },
    };
    const out = planTab(seed, rows).rows;
    const p = parseProgramTab('India', out);
    assert.deepEqual(p.problems, []);
    assert.equal(p.entries.find((e) => e.topic === 'New Pro Topic').sender, A);
    assert.deepEqual(p.entries.find((e) => e.topic === 'New Pro Topic').cc, [C]);
    assert.equal(p.entries.find((e) => e.topic === 'Kept Topic').section, 'Pro-code');
    assert.equal(p.entries.find((e) => e.topic === 'New Low Topic').sender, B);
    assert.deepEqual(p.entries.find((e) => e.topic === 'New Low Topic').aliases, ['Week 1 Old']);
    const older = p.entries.find((e) => e.topic === 'Python for Gen AI');
    assert.equal(older.section, OLDER);
    assert.equal(older.sender, A);
    assert.equal(out.find((r) => r[1] === 'Python for Gen AI')[4], 'Was in "SWE (Pro-code)"');
    assert.ok(!out.some((r) => r[0] === 'SWE (Pro-code)' || r[0] === 'EM'));
    assert.equal(planTab(seed, out).rows, null);
});

test('pendingUpdates reads the loaded model and matches the write plan', () => {
    const seed = { tabs: [seedTab, { name: 'Missing tab', sections: [{ name: 'S', topics: ['T'] }] }] };
    const p = pendingUpdates(seed, [parsed(today())]);
    assert.equal(p.tabs.length, 1);
    assert.equal(p.added, 3);
    assert.equal(p.merged, 2);
    assert.equal(p.retired, 1);
    assert.deepEqual(p.tabs[0], diffTab(seedTab, parsed(today()).entries));
});

test('SheetStore.updateTopics rewrites the tab, clears left-over rows and logs it', async () => {
    const start = today();
    start.push([], [], ['', '', '', '', 'a note with no topic'], [], [], [], [], ['', '', '', '', '']);
    const tabs = { 'Agentic - Pro-code': start };
    for (const t of SYSTEM_TABS) tabs[t] = [HEADERS[t]];
    const api = new FakeSheetsApi(tabs);
    const store = new SheetStore(api, 'sheet1', 'me@ik.com');

    const done = await store.updateTopics({ version: '2026-12-01', tabs: [seedTab] });
    assert.equal(done.length, 1);
    assert.equal(done[0].added.length, 3);

    const m = await store.load();
    const t = m.tabs.find((x) => x.name === 'Agentic - Pro-code');
    assert.deepEqual(t.problems, []);
    assert.equal(t.entries.length, 6);
    assert.equal(m.index.get('old rag')[0].topic, 'New RAG');
    assert.equal(m.index.get('old rag')[0].sender, B);
    // 16 rows before (8 + blanks + a note); 11 after (header, 5 core, 2 capstone, 2 older, the note)
    const raw = api.tab('Agentic - Pro-code');
    assert.equal(raw.length, 16);
    assert.equal(raw[10][4], 'a note with no topic');
    assert.ok(raw.slice(11).every((r) => r.every((c) => c === '')), 'rows below the new list are cleared');
    assert.equal(raw[0][5], 'Also matches');

    const log = api.tab(TAB.changes).slice(1);
    assert.equal(log.length, 1);
    assert.match(log[0][3], /Updated the topic list \(KYPs as of 2026-12-01\): 1 new, 2 renamed, 1 moved to Older curriculum/);

    // Second update: nothing to do, nothing written
    const calls = api.calls.length;
    assert.deepEqual(await store.updateTopics({ tabs: [seedTab] }), []);
    assert.ok(!api.calls.slice(calls).some((c) => c[0] === 'updateValues' || c[0] === 'append'));
});

test('Also matches: a name used twice in one tab is reported and ignored', () => {
    const p = parseProgramTab('T', [
        HEADERS.program,
        ['S', 'Topic One', '', '', '', 'Shared Name'],
        ['S', 'Topic Two', '', '', '', 'Shared Name\nTopic One'],
    ]);
    assert.deepEqual(p.entries.find((e) => e.topic === 'Topic One').aliases, ['Shared Name']);
    assert.deepEqual(p.entries.find((e) => e.topic === 'Topic Two').aliases, []);
    assert.equal(p.problems.length, 2);
});

test('an older name the tab never had is added to Older curriculum, and seed notes go on new rows', () => {
    const seed = { ...seedTab, retired: ['Old Safety Week', 'Still Scheduled Old Week'], notes: { 'Harness Engineering': 'No Uplevel topic yet' } };
    const plan = planTab(seed, today());
    assert.deepEqual(plan.retired.map((r) => [r.topic, !!r.missing]), [['Old Safety Week', false], ['Still Scheduled Old Week', true]]);
    const p = parsed(plan.rows);
    assert.deepEqual(p.problems, []);
    assert.equal(p.entries.find((e) => e.topic === 'Still Scheduled Old Week').section, OLDER);
    assert.match(plan.rows.find((r) => r[1] === 'Harness Engineering')[4], /New in the latest KYP\. No Uplevel topic yet/);
    assert.equal(planTab(seed, plan.rows).rows, null);
});

test('a renamed topic in a new section keeps the Sender and CC its old row inherited', () => {
    const seed = {
        name: 'Agentic - Pro-code',
        sections: [{ name: 'Core modules', topics: ['New Foundations'] }, { name: 'Floater sessions', topics: ['Voice Agents'] }],
        alsoMatches: { 'Voice Agents': ['Old Voice Week'] },
    };
    const rows = [H5, ['Core modules', 'All topics', A, C, ''], ['Core modules', 'New Foundations', '', '', ''], ['Core modules', 'Old Voice Week', '', B.replace('b@', 'd@'), '']];
    const before = routeTo(rows, 'Old Voice Week').entry;
    const out = planTab(seed, rows).rows;
    const after = routeTo(out, 'Old Voice Week').entry;
    assert.equal(after.topic, 'Voice Agents');
    assert.equal(after.section, 'Floater sessions');
    assert.equal(after.sender, before.sender);
    assert.deepEqual([...after.cc].sort(), [...before.cc].sort());
    // In the same section it stays inherited rather than copied
    const same = planTab({ ...seed, sections: [{ name: 'Core modules', topics: ['New Foundations', 'Voice Agents'] }] }, rows).rows;
    assert.equal(entry(same, 'Voice Agents').senderInherited, true);
});
