import test from 'node:test';
import assert from 'node:assert/strict';
import { parseProgramTab, buildTopicIndex, parseDecisions, parseDrafted, parseSettings, isProgramTab } from '../lib/sheet-model.js';
import { route } from '../lib/routing.js';
import { takenKeys, winners } from '../lib/claims.js';
import { HEADERS, DEFAULT_SETTINGS } from '../lib/config.js';

const H = HEADERS.program;

test('isProgramTab skips the system tabs', () => {
    assert.ok(isProgramTab('DSA'));
    assert.ok(!isProgramTab('Drafted'));
    assert.ok(!isProgramTab('Change log'));
});

test('parseProgramTab: section defaults, inheritance and CC union', () => {
    const t = parseProgramTab('DSA', [
        H,
        ['US', 'All topics', 'owner@ik.com', 'co1@ik.com', ''],
        ['US', 'Dynamic Programming', '', 'co2@ik.com', ''],
        ['US', 'Graphs', 'other@ik.com', '', ''],
        ['India', 'Recursion', '', '', ''],
    ]);
    assert.deepEqual(t.problems, []);
    const dp = t.entries.find((e) => e.topic === 'Dynamic Programming');
    assert.equal(dp.sender, 'owner@ik.com');
    assert.equal(dp.senderInherited, true);
    assert.deepEqual(dp.cc, ['co1@ik.com', 'co2@ik.com']);
    assert.equal(dp.row, 3);
    assert.equal(dp.section, 'US');
    const g = t.entries.find((e) => e.topic === 'Graphs');
    assert.equal(g.sender, 'other@ik.com');
    assert.equal(g.senderInherited, false);
    assert.deepEqual(g.cc, ['co1@ik.com']);
    const r = t.entries.find((e) => e.topic === 'Recursion');
    assert.equal(r.sender, '');
    assert.equal(t.defaults.get('US').row, 2);
});

test('parseProgramTab: duplicate topic, bad email and two Senders are problems', () => {
    const t = parseProgramTab('SwitchUp', [
        H,
        ['Core', 'Unsupervised Learning', 'a@ik.com', '', ''],
        ['Core', 'unsupervised  learning', 'b@ik.com', '', ''],
        ['Core', 'Tree Based Models', 'not-an-email', 'x@ik.com, nope', ''],
        ['Core', 'ML Architectures', 'a@ik.com, b@ik.com', '', ''],
    ]);
    assert.equal(t.entries.length, 3);
    assert.equal(t.entries[0].sender, 'a@ik.com');
    const tree = t.entries.find((e) => e.topic === 'Tree Based Models');
    assert.equal(tree.sender, '');
    assert.deepEqual(tree.cc, ['x@ik.com']);
    assert.equal(t.entries.find((e) => e.topic === 'ML Architectures').sender, '');
    const msgs = t.problems.map((p) => `${p.row}:${p.message}`);
    assert.ok(msgs.some((m) => m.startsWith('3:') && /listed twice/.test(m)), msgs.join('|'));
    assert.ok(msgs.some((m) => m.startsWith('4:') && /not-an-email/.test(m)), msgs.join('|'));
    assert.ok(msgs.some((m) => m.startsWith('4:') && /nope/.test(m)), msgs.join('|'));
    assert.ok(msgs.some((m) => m.startsWith('5:') && /one Sender/.test(m)), msgs.join('|'));
});

function index() {
    const tabs = [
        parseProgramTab('IP Domain - ML', [H, ['Domain', 'Unsupervised Learning', 'ip@ik.com', 'ipco@ik.com', ''], ['Domain', 'Deep Learning I', 'ip@ik.com', '', '']]),
        parseProgramTab('SwitchUp', [H, ['Core', 'Unsupervised Learning', 'su@ik.com', '', '']]),
    ];
    return buildTopicIndex(tabs);
}

test('buildTopicIndex groups entries by topic across tabs', () => {
    const idx = index();
    assert.equal(idx.get('unsupervised learning').length, 2);
    assert.equal(idx.get('deep learning i').length, 1);
});

test('route: topic in one tab', () => {
    const r = route({ topic: 'Deep Learning I', className: 'X' }, index(), new Map());
    assert.equal(r.kind, 'routed');
    assert.equal(r.entry.tab, 'IP Domain - ML');
});

test('route: topic in two tabs without a decision needs a decision', () => {
    const r = route({ topic: 'Unsupervised Learning', className: 'Live Unsupervised Learning with Priye' }, index(), new Map());
    assert.equal(r.kind, 'decide');
    assert.deepEqual(r.candidates.map((e) => e.tab).sort(), ['IP Domain - ML', 'SwitchUp']);
});

test('route: decided class goes to the decided tab', () => {
    const decisions = parseDecisions([
        HEADERS['Class decisions'],
        ['Live Unsupervised Learning with Priye', 'Unsupervised Learning', 'SwitchUp', 'x@ik.com', '2026-11-30', '', ''],
    ]).byClass;
    const r = route({ topic: 'Unsupervised Learning', className: 'live unsupervised learning  with priye' }, index(), decisions);
    assert.equal(r.kind, 'routed');
    assert.equal(r.entry.tab, 'SwitchUp');
    assert.equal(r.entry.sender, 'su@ik.com');
});

test('route: decision naming a tab without the topic asks again and reports it', () => {
    const decisions = parseDecisions([
        HEADERS['Class decisions'],
        ['Live U', 'Unsupervised Learning', 'DSA', 'x@ik.com', '', '', ''],
    ]).byClass;
    const r = route({ topic: 'Unsupervised Learning', className: 'Live U' }, index(), decisions);
    assert.equal(r.kind, 'decide');
    assert.match(r.problem, /DSA/);
});

test('route: topic in two tabs with the same Sender needs no decision; CCs combine', () => {
    const idx = buildTopicIndex([
        parseProgramTab('Agentic - Low-code', [H, ['Core', 'Agent Memory', 'same@ik.com', 'em@ik.com', '']]),
        parseProgramTab('Agentic - No-code', [H, ['Core', 'Agent Memory', 'Same@ik.com', 'pm@ik.com', '']]),
    ]);
    const r = route({ topic: 'Agent Memory', className: 'X' }, idx, new Map());
    assert.equal(r.kind, 'routed');
    assert.equal(r.entry.sender, 'same@ik.com');
    assert.deepEqual(r.entry.cc, ['em@ik.com', 'pm@ik.com']);
});

test('route: topic in two tabs where nobody is Sender is reported as no Sender, not asked', () => {
    const idx = buildTopicIndex([
        parseProgramTab('A', [H, ['S', 'Shared', '', '', '']]),
        parseProgramTab('B', [H, ['S', 'Shared', '', '', '']]),
    ]);
    const r = route({ topic: 'Shared', className: 'X' }, idx, new Map());
    assert.equal(r.kind, 'routed');
    assert.equal(r.entry.sender, '');
});

test('route: unknown topic is unplaced', () => {
    assert.equal(route({ topic: 'Nope', className: 'X' }, index(), new Map()).kind, 'unplaced');
});

test('parseSettings merges with defaults and parses numbers', () => {
    const s = parseSettings([HEADERS.Settings, ['overall_below', '3.5'], ['lookback_days', '10'], ['subject', 'Hi {class_name}']]);
    assert.equal(s.values.overall_below, 3.5);
    assert.equal(s.values.lookback_days, 10);
    assert.equal(s.values.any_question_at_or_below, DEFAULT_SETTINGS.any_question_at_or_below);
    assert.equal(s.values.subject, 'Hi {class_name}');
    assert.equal(s.values.body, DEFAULT_SETTINGS.body);
    const bad = parseSettings([HEADERS.Settings, ['lookback_days', 'many']]);
    assert.equal(bad.values.lookback_days, DEFAULT_SETTINGS.lookback_days);
    assert.equal(bad.problems.length, 1);
});

const NOW = Date.parse('2026-11-30T05:00:00Z');
const iso = (msAgo) => new Date(NOW - msAgo).toISOString();
function drafted(rows) {
    return parseDrafted([HEADERS.Drafted, ...rows.map((r) => [r.key, '1', '2026-11-28', 'C', 'T', 'Tab', r.sender, r.status, '', r.time])]);
}

test('takenKeys: drafted and fresh claims count, stale claims and failures do not', () => {
    const d = drafted([
        { key: 'a', sender: 'x@ik.com', status: 'drafted', time: iso(5 * 864e5) },
        { key: 'b', sender: 'x@ik.com', status: 'claimed', time: iso(10 * 60e3) },
        { key: 'c', sender: 'x@ik.com', status: 'claimed', time: iso(3 * 3600e3) },
        { key: 'd', sender: 'x@ik.com', status: 'failed: Gmail said no', time: iso(60e3) },
        { key: 'e', sender: 'x@ik.com', status: 'sent', time: iso(9 * 864e5) },
        { key: 'f', sender: 'x@ik.com', status: 'released: Uplevel signed out', time: iso(60e3) },
    ]);
    assert.deepEqual([...takenKeys(d, NOW)].sort(), ['a', 'b', 'e']);
});

test('winners: the first live row per key wins', () => {
    const d = drafted([
        { key: 'k1', sender: 'other@ik.com', status: 'claimed', time: iso(60e3) },
        { key: 'k1', sender: 'me@ik.com', status: 'claimed', time: iso(30e3) },
        { key: 'k2', sender: 'me@ik.com', status: 'claimed', time: iso(30e3) },
        { key: 'k3', sender: 'other@ik.com', status: 'claimed', time: iso(3 * 3600e3) },
        { key: 'k3', sender: 'Me@IK.com', status: 'claimed', time: iso(30e3) },
    ]);
    const won = winners(d, ['k1', 'k2', 'k3'], 'me@ik.com', NOW);
    assert.deepEqual([...won.keys()].sort(), ['k2', 'k3']);
    assert.equal(won.get('k2'), 4);
    assert.equal(won.get('k3'), 6);
});
