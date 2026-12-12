import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { compareVersions, latestVersion, versionProblem } from '../lib/updater.js';

const root = new URL('../', import.meta.url);

test('compareVersions: by number, part by part', () => {
    assert.equal(compareVersions('0.8.2', '0.8.2'), 0);
    assert.equal(compareVersions('0.8.2', '0.10.0'), -1);
    assert.equal(compareVersions('1.0', '0.9.9'), 1);
    assert.equal(compareVersions('0.9', '0.9.0'), 0);
});

test('versionProblem: below the team minimum, or none', () => {
    assert.equal(versionProblem('', '0.8.2'), '');
    assert.equal(versionProblem('0.8.0', '0.8.2'), '');
    assert.match(versionProblem('0.9.0', '0.8.2'), /needs version 0\.9\.0 or newer.*0\.8\.2/);
});

test('latestVersion: the version in the manifest on GitHub; a clear error when GitHub does not answer', async () => {
    const calls = [];
    const ok = async (url) => { calls.push(url); return { ok: true, status: 200, json: async () => ({ version: '0.9.2' }) }; };
    assert.equal(await latestVersion(ok), '0.9.2');
    assert.match(calls[0], /^https:\/\/raw\.githubusercontent\.com\/NP-Team-B2C\/Class-Feedback-Follow-up\/main\/manifest\.json\?t=\d+$/);
    await assert.rejects(latestVersion(async () => ({ ok: false, status: 503 })), /GitHub didn't send the latest version number \(HTTP 503\)/);
    await assert.rejects(latestVersion(async () => { throw new Error('offline'); }), /no answer/);
});

test('the updater file is there, in the extension folder, with Windows line endings, and runs tools/update.ps1', () => {
    const cmd = new URL('Update Class Feedback Follow-up.cmd', root);
    assert.ok(existsSync(cmd));
    const text = readFileSync(cmd, 'latin1');
    assert.match(text, /\r\n/, 'CRLF, as cmd.exe expects');
    assert.match(text, /powershell\.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\\update\.ps1" & exit \/b\r?\n?$/, 'ends right after PowerShell, so replacing this file mid-update is safe');
    const ps = readFileSync(new URL('tools/update.ps1', root), 'utf8');
    assert.match(ps, /NP-Team-B2C\/Class-Feedback-Follow-up/);
    assert.match(ps, /\$new\.key -ne \$old\.key/, 'refuses a download of another extension');
});
