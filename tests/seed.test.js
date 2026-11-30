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
        ...seed.unplaced.map((u) => u.topic),
    ]);
    const missing = topics.filter((t) => !covered.has(t));
    assert.deepEqual(missing, []);
});
