import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    compareVersions, isRuntimeFile, extensionIdFromKey, latestVersion, downloadRelease, applyUpdate, versionProblem, checkFolder,
} from '../lib/updater.js';

const MANIFEST = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
const ID = 'cmpembfhccgcghbjjgejpjdnbefiliid';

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

test('isRuntimeFile: what the extension needs, not docs, tests, tools or dot files', () => {
    for (const p of ['manifest.json', 'lib/run.js', 'ui/kit.js', 'icons/icon16.png', 'seed/topics.json', 'README.md']) assert.ok(isRuntimeFile(p), p);
    for (const p of ['docs/SETUP.md', 'tests/run.test.js', 'tools/make-key.js', '.gitignore', 'private/x.sql', 'a/.hidden', '../x', 'a//b']) assert.ok(!isRuntimeFile(p), p);
});

test('extensionIdFromKey: the manifest key gives this extension\'s ID', async () => {
    assert.equal(await extensionIdFromKey(MANIFEST.key), ID);
});

// ---------- A fake GitHub and a fake folder ----------

function fakeGitHub(files, { version = '0.9.1', key = MANIFEST.key, truncated = false } = {}) {
    const all = { ...files, 'manifest.json': JSON.stringify({ ...MANIFEST, version, key }) };
    const calls = [];
    const fetchFn = async (url) => {
        calls.push(url);
        const ok = (body) => ({ ok: true, status: 200, json: async () => JSON.parse(body), text: async () => body, arrayBuffer: async () => new TextEncoder().encode(body).buffer });
        if (url.includes('api.github.com') && url.includes('/commits/main')) return ok(JSON.stringify({ sha: 'abc123' }));
        if (url.includes('api.github.com') && url.includes('/git/trees/abc123')) {
            return ok(JSON.stringify({ truncated, tree: [...Object.keys(all).map((path) => ({ path, type: 'blob' })), { path: 'lib', type: 'tree' }, { path: 'docs/SETUP.md', type: 'blob' }] }));
        }
        const m = url.match(/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/([^/]+)\/(.+?)(\?.*)?$/);
        if (m && (m[1] === 'abc123' || m[1] === 'main') && all[m[2]] != null) return ok(all[m[2]]);
        return { ok: false, status: 404, json: async () => ({}), text: async () => '', arrayBuffer: async () => new ArrayBuffer(0) };
    };
    return { fetchFn, calls };
}

class FakeDir {
    constructor(name = 'ext') { this.name = name; this.kind = 'directory'; this.dirs = new Map(); this.files = new Map(); }
    async getDirectoryHandle(name, { create = false } = {}) {
        if (!this.dirs.has(name)) { if (!create) throw Object.assign(new Error('NotFound'), { name: 'NotFoundError' }); this.dirs.set(name, new FakeDir(name)); }
        return this.dirs.get(name);
    }
    async getFileHandle(name, { create = false } = {}) {
        if (!this.files.has(name) && !create) throw Object.assign(new Error('NotFound'), { name: 'NotFoundError' });
        const dir = this;
        return {
            kind: 'file', name,
            async getFile() { const bytes = dir.files.get(name) || new Uint8Array(); return { text: async () => new TextDecoder().decode(bytes) }; },
            async createWritable() { let data = new Uint8Array(); return { async write(b) { data = new Uint8Array(b); }, async close() { dir.files.set(name, data); } }; },
        };
    }
    text(path) {
        const parts = path.split('/');
        let d = this;
        for (const p of parts.slice(0, -1)) d = d.dirs.get(p);
        return new TextDecoder().decode(d.files.get(parts[parts.length - 1]));
    }
}
const folderWith = (manifest) => { const d = new FakeDir(); d.files.set('manifest.json', new TextEncoder().encode(JSON.stringify(manifest))); return d; };

test('latestVersion: the version in the manifest on GitHub', async () => {
    const { fetchFn } = fakeGitHub({});
    assert.equal(await latestVersion(fetchFn), '0.9.1');
});

test('checkFolder: only the extension\'s own folder', async () => {
    assert.equal(await checkFolder(folderWith(MANIFEST), ID), true);
    await assert.rejects(checkFolder(folderWith({ ...MANIFEST, key: undefined }), ID), /isn't the folder/);
    await assert.rejects(checkFolder(new FakeDir(), ID), /isn't the folder/);
});

test('downloadRelease: one commit, runtime files only', async () => {
    const { fetchFn, calls } = fakeGitHub({ 'lib/a.js': 'export const a = 1;', 'icons/i.png': 'PNG' });
    const r = await downloadRelease(fetchFn);
    assert.equal(r.sha, 'abc123');
    assert.equal(r.version, '0.9.1');
    assert.deepEqual(r.files.map((f) => f.path).sort(), ['icons/i.png', 'lib/a.js', 'manifest.json']);
    assert.ok(calls.filter((u) => u.includes('raw.githubusercontent.com')).every((u) => u.includes('/abc123/')), 'files from the same commit');
});

test('applyUpdate: writes the new files, manifest last, into the checked folder', async () => {
    const { fetchFn } = fakeGitHub({ 'lib/a.js': 'export const a = 2;', 'ui/b.js': 'b' });
    const dir = folderWith({ ...MANIFEST, version: '0.8.2' });
    const steps = [];
    const r = await applyUpdate({ fetchFn, dir, extensionId: ID, currentVersion: '0.8.2', onProgress: (t) => steps.push(t), onWrite: (p) => steps.push(`w:${p}`) });
    assert.deepEqual(r, { version: '0.9.1', files: 3 });
    assert.equal(dir.text('lib/a.js'), 'export const a = 2;');
    assert.equal(JSON.parse(dir.text('manifest.json')).version, '0.9.1');
    assert.equal(steps.filter((s) => s.startsWith('w:')).pop(), 'w:manifest.json');
});

test('applyUpdate: refuses a wrong folder, a version that isn\'t newer, a changed key, or a partial list', async () => {
    const wrong = folderWith({ name: 'Something else' });
    await assert.rejects(applyUpdate({ fetchFn: fakeGitHub({}).fetchFn, dir: wrong, extensionId: ID, currentVersion: '0.8.2' }), /isn't the folder/);
    const dir = () => folderWith(MANIFEST);
    await assert.rejects(applyUpdate({ fetchFn: fakeGitHub({}, { version: '0.8.2' }).fetchFn, dir: dir(), extensionId: ID, currentVersion: '0.8.2' }), /already have the latest/);
    await assert.rejects(applyUpdate({ fetchFn: fakeGitHub({}, { key: 'AAAA' }).fetchFn, dir: dir(), extensionId: ID, currentVersion: '0.8.2' }), /different extension ID/);
    await assert.rejects(applyUpdate({ fetchFn: fakeGitHub({}, { truncated: true }).fetchFn, dir: dir(), extensionId: ID, currentVersion: '0.8.2' }), /too many files/);
    const untouched = dir();
    await assert.rejects(applyUpdate({ fetchFn: async () => ({ ok: false, status: 503 }), dir: untouched, extensionId: ID, currentVersion: '0.8.2' }), /GitHub/);
    assert.equal(JSON.parse(untouched.text('manifest.json')).version, MANIFEST.version, 'nothing written when the download fails');
});
