import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { SYSTEM_TABS, ALL_TOPICS } from '../lib/config.js';
import { normKey } from '../lib/text.js';

const seed = JSON.parse(readFileSync(new URL('../seed/topics.json', import.meta.url), 'utf8'));

test('seed has a valid shape', () => {
    assert.ok(Array.isArray(seed.tabs) && seed.tabs.length > 0);
    for (const t of seed.tabs) {
        assert.ok(t.name && !SYSTEM_TABS.includes(t.name), `bad tab name ${t.name}`);
        assert.ok(t.name.length <= 100 && !/[[\]*?/\\:]/.test(t.name), `tab name not allowed by Sheets: ${t.name}`);
        for (const s of t.sections) {
            assert.ok(s.name, `section without a name in ${t.name}`);
            for (const topic of s.topics) {
                assert.equal(typeof topic, 'string');
                assert.notEqual(normKey(topic), normKey(ALL_TOPICS));
            }
        }
    }
    assert.ok(Array.isArray(seed.unplaced));
});

test('seed has no topic twice in the same tab', () => {
    for (const t of seed.tabs) {
        const seen = new Set();
        for (const s of t.sections) {
            for (const topic of s.topics) {
                assert.ok(!seen.has(normKey(topic)), `"${topic}" twice in ${t.name}`);
                seen.add(normKey(topic));
            }
        }
    }
});

// Only on the machine that has the 180-day topic list from the earlier Node tool
const OWNERS = 'C:/Users/Admin/Downloads/uplevel-low-rating-outreach/owners.csv';
test('every recent class topic is placed or listed as unplaced', { skip: !existsSync(OWNERS) }, () => {
    const lines = readFileSync(OWNERS, 'utf8').split(/\r?\n/).slice(1).filter(Boolean);
    const topics = lines.map((l) => (l.match(/^"((?:[^"]|"")*)"/) || [, l.split(',')[0]])[1].replace(/""/g, '"'));
    const covered = new Set([
        ...seed.tabs.flatMap((t) => t.sections.flatMap((s) => s.topics)),
        ...seed.tabs.flatMap((t) => t.retired || []),
        ...seed.tabs.flatMap((t) => Object.values(t.alsoMatches || {}).flat()),
        ...seed.unplaced.map((u) => u.topic),
    ]);
    const missing = topics.filter((t) => !covered.has(t));
    assert.deepEqual(missing, []);
});

test('retired, alsoMatches and renamedSections entries are consistent', () => {
    for (const t of seed.tabs) {
        const current = new Set(t.sections.flatMap((s) => s.topics.map(normKey)));
        const retired = new Set((t.retired || []).map(normKey));
        for (const r of retired) assert.ok(!current.has(r), `"${r}" is both current and retired in ${t.name}`);
        const names = new Set();
        for (const [topic, olds] of Object.entries(t.alsoMatches || {})) {
            assert.ok(current.has(normKey(topic)), `alsoMatches key "${topic}" is not a current topic in ${t.name}`);
            for (const o of olds) {
                assert.ok(!current.has(normKey(o)), `Also-matches name "${o}" is also a current topic in ${t.name}`);
                assert.ok(!names.has(normKey(o)), `Also-matches name "${o}" is listed twice in ${t.name}`);
                names.add(normKey(o));
            }
        }
        const sections = new Set(t.sections.map((s) => normKey(s.name)));
        for (const neu of Object.keys(t.renamedSections || {})) assert.ok(sections.has(normKey(neu)), `renamedSections target "${neu}" is not a section of ${t.name}`);
    }
});

test('a team sheet made from the seed needs no topic update', async () => {
    const { FakeSheetsApi } = await import('./fake-api.js');
    const { SheetStore } = await import('../lib/sheet.js');
    const { pendingUpdates } = await import('../lib/topic-sync.js');
    const api = new FakeSheetsApi();
    const id = await SheetStore.create(api, seed, 'me@ik.com');
    const m = await new SheetStore(api, id, 'me@ik.com').load();
    assert.deepEqual(m.problems, []);
    assert.equal(pendingUpdates(seed, m.tabs).tabs.length, 0);
});
