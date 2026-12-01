// One topic name in two sections of a tab: India Low-code and No-code teach different classes
// under the same module names.
import test from 'node:test';
import assert from 'node:assert/strict';
import { planTab, pendingUpdates, appliedAlready, kypDate } from '../lib/topic-sync.js';
import { parseProgramTab, buildTopicIndex } from '../lib/sheet-model.js';
import { route, placesOf, needsNewDecision } from '../lib/routing.js';
import { myRoles, diffRoles } from '../lib/roles.js';
import { SheetStore } from '../lib/sheet.js';
import { TAB, SYSTEM_TABS, HEADERS } from '../lib/config.js';
import { FakeSheetsApi } from './fake-api.js';

const TAB_NAME = 'India - Transformative GenAI';
const H = HEADERS.program;
const LOW = 'low@ik.com';
const NO = 'no@ik.com';
const SHARED = 'shared@ik.com';
const PRO = 'pro@ik.com';
const X = 'x@ik.com';

const seedTab = {
    name: TAB_NAME,
    sections: [
        { name: 'Pro-code', topics: ['Multimodal Conversational System'] },
        { name: 'Low-code', topics: ['RAG Knowledge Agents', 'Multi-Agent Orchestration I', 'LLMOps Part 1'] },
        { name: 'No-code', topics: ['RAG Knowledge Agents', 'Multi-Agent Orchestration I', 'AI Product Architecture'] },
    ],
    alsoMatches: {
        'Multi-Agent Orchestration I': ['Multi-Agent Orchestration'],
        'Multimodal Conversational System': ['RAG Knowledge Agents'],
    },
    notes: { 'Multi-Agent Orchestration I': 'Part 1 of 2' },
};

// What the tab looked like after the first KYP update: one shared section for both tracks
const sharedSheet = () => [
    H,
    ['Pro-code', 'All topics', PRO, '', ''],
    ['Pro-code', 'Multimodal Conversational System', '', '', '', ''],
    ['Low-code & No-code', 'All topics', SHARED, X, ''],
    ['Low-code & No-code', 'RAG Knowledge Agents', '', '', 'New in the latest KYP', ''],
    ['Low-code & No-code', 'Multi-Agent Orchestration I', NO, '', 'New in the latest KYP. Part 1 of 2', 'Multi-Agent Orchestration'],
    ['Low-code', 'All topics', LOW, '', ''],
    ['Low-code', 'LLMOps Part 1', '', '', ''],
    ['No-code', 'All topics', NO, '', ''],
    ['No-code', 'AI Product Architecture', '', '', ''],
];

const parsed = (rows) => parseProgramTab(TAB_NAME, rows);
const rowsOf = (rows, topic) => rows.filter((r) => r[1] === topic);

test('a topic name may be listed once in each section; twice in one section is a problem', () => {
    const t = parsed([
        H,
        ['Low-code', 'RAG Knowledge Agents', LOW, '', '', 'Old RAG'],
        ['No-code', 'RAG Knowledge Agents', NO, '', '', 'Old RAG'],
        ['No-code', 'RAG Knowledge Agents', X, '', '', ''],
        ['No-code', 'Other', '', '', '', 'Old RAG'],
    ]);
    assert.deepEqual(t.entries.map((e) => [e.section, e.topic, e.sender, e.aliases]), [
        ['Low-code', 'RAG Knowledge Agents', LOW, ['Old RAG']],
        ['No-code', 'RAG Knowledge Agents', NO, ['Old RAG']],
        ['No-code', 'Other', '', []],
    ]);
    assert.deepEqual(t.entries.map((e) => e.shared), [true, true, false]);
    assert.equal(t.problems.length, 2);
    assert.match(t.problems[0].message, /listed twice in section "No-code"/);
    assert.match(t.problems[1].message, /"Old RAG".*already used in section "No-code"/);
});

test('the shared section splits into Low-code and No-code, each keeping the people it had', () => {
    const plan = planTab(seedTab, sharedSheet());
    assert.ok(plan.rows);
    const rows = plan.rows;
    // The shared section is gone, "All topics" row included
    assert.ok(!rows.some((r) => r[0] === 'Low-code & No-code'));
    // RAG: no own Sender before, so it reached the shared section's Sender and CC
    assert.deepEqual(rowsOf(rows, 'RAG Knowledge Agents').map((r) => r.slice(0, 4)), [
        ['Low-code', 'RAG Knowledge Agents', SHARED, X],
        ['No-code', 'RAG Knowledge Agents', SHARED, X],
    ]);
    // Orchestration had its own Sender NO: kept in Low-code; in No-code it's the section default anyway
    const mao = rowsOf(rows, 'Multi-Agent Orchestration I');
    assert.deepEqual(mao.map((r) => r.slice(0, 4)), [
        ['Low-code', 'Multi-Agent Orchestration I', NO, X],
        ['No-code', 'Multi-Agent Orchestration I', '', X],
    ]);
    assert.ok(mao.every((r) => r[5] === 'Multi-Agent Orchestration'), 'Also matches goes with both copies');
    assert.ok(mao.every((r) => r[4] === 'New in the latest KYP. Part 1 of 2'), 'notes are not repeated');
    // KYP order within each section; Pro-code linked to the name Uplevel files its classes under
    assert.deepEqual(rows.filter((r) => r[0] === 'Low-code').map((r) => r[1]), ['All topics', 'RAG Knowledge Agents', 'Multi-Agent Orchestration I', 'LLMOps Part 1']);
    assert.deepEqual(rows.filter((r) => r[0] === 'No-code').map((r) => r[1]), ['All topics', 'RAG Knowledge Agents', 'Multi-Agent Orchestration I', 'AI Product Architecture']);
    assert.equal(rowsOf(rows, 'Multimodal Conversational System')[0][5], 'RAG Knowledge Agents');
    assert.deepEqual(plan.added.map((a) => [a.section, a.topic, a.moved]), [
        ['Low-code', 'RAG Knowledge Agents', ['Low-code & No-code']],
        ['Low-code', 'Multi-Agent Orchestration I', ['Low-code & No-code']],
        ['No-code', 'RAG Knowledge Agents', ['Low-code & No-code']],
        ['No-code', 'Multi-Agent Orchestration I', ['Low-code & No-code']],
    ]);

    // Nobody's ratings change hands: every Uplevel name reaches the same Sender as before
    const before = buildTopicIndex([parsed(sharedSheet())]);
    const after = buildTopicIndex([parsed(rows)]);
    assert.deepEqual(parsed(rows).problems, []);
    // (Pro-code joins in for RAG only because this test's seed links it to that name)
    for (const name of ['rag knowledge agents', 'multi-agent orchestration i', 'multi-agent orchestration']) {
        const was = [...new Set(before.get(name).map((e) => e.sender))];
        const now = [...new Set(after.get(name).filter((e) => e.section !== 'Pro-code').map((e) => e.sender))];
        assert.deepEqual(now, was, name);
    }

    // Applying it again changes nothing
    assert.equal(planTab(seedTab, rows).rows, null);
});

test('from the original tab: a row the team had under EM goes to Low-code only', () => {
    const seed = {
        ...seedTab,
        alsoMatches: { ...seedTab.alsoMatches, 'RAG Knowledge Agents': ['Week 2 RAG Knowledge Agents'] },
        renamedSections: { 'Low-code': ['EM'], 'No-code': ['Tech Professionals (Low/No-code)'] },
    };
    const plan = planTab(seed, [
        H,
        ['EM', 'All topics', LOW, '', ''],
        ['EM', 'Week 2 RAG Knowledge Agents', X, '', ''],
        ['Tech Professionals (Low/No-code)', 'All topics', NO, '', ''],
    ]);
    const rag = rowsOf(plan.rows, 'RAG Knowledge Agents');
    assert.deepEqual(rag.map((r) => r.slice(0, 3)), [['Low-code', 'RAG Knowledge Agents', X], ['No-code', 'RAG Knowledge Agents', '']]);
    assert.ok(rag.every((r) => r[5] === 'Week 2 RAG Knowledge Agents'), 'both still match the Uplevel name');
    assert.match(rag[0][4], /^Was "Week 2 RAG Knowledge Agents"/);
    assert.equal(rag[1][4], 'New in the latest KYP');
    assert.equal(rowsOf(plan.rows, 'Week 2 RAG Knowledge Agents').length, 0);
});

test('pendingUpdates counts the split as moved topics, and agrees with the plan', () => {
    const u = pendingUpdates({ tabs: [seedTab] }, [parsed(sharedSheet())]);
    assert.equal(u.tabs.length, 1);
    assert.deepEqual({ fresh: u.fresh, renamed: u.renamed, moved: u.moved, linked: u.linked }, { fresh: 0, renamed: 0, moved: 4, linked: 1 });
    assert.equal(pendingUpdates({ tabs: [seedTab] }, [parsed(planTab(seedTab, sharedSheet()).rows)]).tabs.length, 0);
});

test('routing: different Senders in two sections of a tab are decided per class, by section', () => {
    const t = parsed([
        H,
        ['Low-code', 'RAG Knowledge Agents', LOW, '', ''],
        ['No-code', 'RAG Knowledge Agents', NO, X, ''],
    ]);
    const index = buildTopicIndex([t]);
    const item = { topic: 'RAG Knowledge Agents', className: 'RAG Knowledge Agents Live Class with Instructor A' };
    const r = route(item, index, new Map());
    assert.equal(r.kind, 'decide');
    assert.deepEqual(placesOf(r.candidates), [`${TAB_NAME} › Low-code`, `${TAB_NAME} › No-code`]);

    const decided = (tab) => new Map([[item.className.toLowerCase(), { tab }]]);
    const no = route(item, index, decided(`${TAB_NAME} › No-code`));
    assert.equal(no.kind, 'routed');
    assert.equal(no.entry.sender, NO);
    assert.deepEqual(no.entry.cc, [X]);

    // A decision made before the split names only the tab: no longer enough, so it's asked again
    const old = route(item, index, decided(TAB_NAME));
    assert.equal(old.kind, 'decide');
    assert.match(old.problem, /more than one section/);
    assert.equal(needsNewDecision({ tab: TAB_NAME, topic: item.topic }, index), true);
    assert.equal(needsNewDecision({ tab: `${TAB_NAME} › Low-code`, topic: item.topic }, index), false);
});

test('routing: the same Sender in both sections needs no decision, and an old tab-only decision still works', () => {
    const t = parsed([
        H,
        ['Low-code', 'RAG Knowledge Agents', LOW, '', ''],
        ['No-code', 'RAG Knowledge Agents', LOW, X, ''],
    ]);
    const other = parseProgramTab('Agentic - Low-code', [H, ['Core', 'RAG Knowledge Agents', NO, '', '']]);
    const index = buildTopicIndex([t, other]);
    const item = { topic: 'RAG Knowledge Agents', className: 'c' };
    const r = route(item, index, new Map([['c', { tab: TAB_NAME }]]));
    assert.equal(r.kind, 'routed');
    assert.equal(r.entry.sender, LOW);
    assert.deepEqual(r.entry.cc, [X]);
    assert.deepEqual(placesOf(index.get('rag knowledge agents')), [`${TAB_NAME} › Low-code`, `${TAB_NAME} › No-code`, 'Agentic - Low-code']);
});

test('my roles tell the two sections apart', () => {
    const t = parsed([
        H,
        ['Low-code', 'RAG Knowledge Agents', LOW, '', ''],
        ['No-code', 'RAG Knowledge Agents', '', LOW, ''],
        ['No-code', 'AI Product Architecture', LOW, '', ''],
    ]);
    const roles = myRoles([t], LOW);
    assert.deepEqual(Object.keys(roles).sort(), [
        `${TAB_NAME}|AI Product Architecture`,
        `${TAB_NAME}|RAG Knowledge Agents|Low-code`,
        `${TAB_NAME}|RAG Knowledge Agents|No-code`,
    ]);
    assert.deepEqual(diffRoles({}, roles).map((d) => [d.topic, d.section, d.to]), [
        ['AI Product Architecture', undefined, 'Sender'],
        ['RAG Knowledge Agents', 'Low-code', 'Sender'],
        ['RAG Knowledge Agents', 'No-code', 'CC'],
    ]);
});

test('updateTopics remembers the topic list version in Settings; a newer list is offered again', async () => {
    const tabs = { [TAB_NAME]: sharedSheet() };
    for (const t of SYSTEM_TABS) tabs[t] = [HEADERS[t]];
    const api = new FakeSheetsApi(tabs);
    const store = new SheetStore(api, 'sheet1', 'me@ik.com');
    await store.updateTopics({ version: '2026-12-01.2', tabs: [seedTab] });
    const m = await store.load();
    assert.equal(m.settings.topic_list_version, '2026-12-01.2');
    assert.equal(api.tab(TAB.settings).filter((r) => r[0] === 'topic_list_version').length, 1);
    await store.updateTopics({ version: '2026-12-09', tabs: [seedTab] });
    assert.equal((await store.load()).settings.topic_list_version, '2026-12-09');
    assert.equal(api.tab(TAB.settings).filter((r) => r[0] === 'topic_list_version').length, 1);

    assert.equal(appliedAlready('2026-12-01.2', '2026-12-01.2'), true);
    assert.equal(appliedAlready('2026-12-01.2', '2026-12-01.10'), false);
    assert.equal(appliedAlready('2026-12-01', '2026-12-01.2'), false);
    assert.equal(appliedAlready('', '2026-12-01'), false);
    assert.equal(kypDate('2026-12-01.2'), '2026-12-01');
});
