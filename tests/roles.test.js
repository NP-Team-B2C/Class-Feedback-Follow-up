import test from 'node:test';
import assert from 'node:assert/strict';
import { parseProgramTab } from '../lib/sheet-model.js';
import { myRoles, diffRoles } from '../lib/roles.js';
import { HEADERS } from '../lib/config.js';

const tab = (rows) => parseProgramTab('DSA', [HEADERS.program, ...rows]);

test('myRoles finds where I am Sender or CC, including section defaults', () => {
    const roles = myRoles([tab([
        ['US', 'All topics', 'Me@ik.com', '', ''],
        ['US', 'Graphs', '', '', ''],
        ['US', 'Trees', 'x@ik.com', 'me@ik.com', ''],
        ['US', 'DP', 'x@ik.com', '', ''],
    ])], 'me@ik.com');
    assert.deepEqual(roles, {
        'DSA|Graphs': { tab: 'DSA', topic: 'Graphs', role: 'Sender' },
        'DSA|Trees': { tab: 'DSA', topic: 'Trees', role: 'CC' },
    });
});

test('diffRoles lists added, removed and changed roles', () => {
    const before = { 'DSA|Graphs': { tab: 'DSA', topic: 'Graphs', role: 'Sender' }, 'DSA|DP': { tab: 'DSA', topic: 'DP', role: 'CC' } };
    const after = { 'DSA|Graphs': { tab: 'DSA', topic: 'Graphs', role: 'CC' }, 'DSA|Trees': { tab: 'DSA', topic: 'Trees', role: 'Sender' } };
    assert.deepEqual(diffRoles(before, after), [
        { tab: 'DSA', topic: 'DP', from: 'CC', to: '' },
        { tab: 'DSA', topic: 'Graphs', from: 'Sender', to: 'CC' },
        { tab: 'DSA', topic: 'Trees', from: '', to: 'Sender' },
    ]);
    assert.deepEqual(diffRoles(after, after), []);
});
