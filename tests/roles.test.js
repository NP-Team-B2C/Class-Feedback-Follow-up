import test from 'node:test';
import assert from 'node:assert/strict';
import { parseProgramTab } from '../lib/sheet-model.js';
import { myRoles, diffRoles, absorbOwnChange } from '../lib/roles.js';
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

test('absorbOwnChange takes in my own edit but keeps others\' changes visible', () => {
    const R = (role) => (topic) => ({ tab: 'DSA', topic, role });
    const snapshot = { 'DSA|Graphs': R('Sender')('Graphs') };
    // Someone else removed me from Graphs (not yet seen); then I made myself Sender of Trees
    const before = {};
    const after = { 'DSA|Trees': R('Sender')('Trees') };
    const next = absorbOwnChange(snapshot, before, after);
    assert.deepEqual(next, { 'DSA|Graphs': R('Sender')('Graphs'), 'DSA|Trees': R('Sender')('Trees') });
    assert.deepEqual(diffRoles(next, after), [{ tab: 'DSA', topic: 'Graphs', from: 'Sender', to: '' }]);
});
