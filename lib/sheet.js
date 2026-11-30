// Reads and writes the shared team sheet through a small Sheets `api`
// (lib/google.js in Chrome, tests/fake-api.js in tests).
import { TAB, SYSTEM_TABS, HEADERS, ALL_TOPICS, DEFAULT_SETTINGS } from './config.js';
import { normKey, istDate } from './text.js';
import {
    isProgramTab, parseProgramTab, buildTopicIndex, parseDecisions, parseDrafted, parseUnplaced, parseSettings,
} from './sheet-model.js';
import { takenKeys, winners } from './claims.js';

/** A1 range for a tab, e.g. a1("IP Domain - ML", "A:E") → 'IP Domain - ML'!A:E */
export const a1 = (title, range) => `'${title.replace(/'/g, "''")}'!${range}`;

const FIELD_COL = { sender: 'C', cc: 'D' };
const FIELD_NAME = { sender: 'Sender', cc: 'CC' };

export class SheetStore {
    /**
     * @param api Sheets calls: meta, batchGet, append, updateValues, create, addSheets, formatHeaders
     * @param {string} spreadsheetId
     * @param {string} me the signed-in person's email
     */
    constructor(api, spreadsheetId, me) {
        this.api = api;
        this.id = spreadsheetId;
        this.me = me.toLowerCase();
        this.model = null;
        this.claimTime = null;
    }

    /** Everything a run or the dashboard needs, read in one go. */
    async load() {
        const meta = await this.api.meta(this.id);
        let titles = meta.sheets.map((s) => s.title);
        const missing = SYSTEM_TABS.filter((t) => !titles.includes(t));
        if (missing.length) {
            await this.api.addSheets(this.id, missing);
            await this.api.updateValues(this.id, missing.map((t) => ({ range: a1(t, 'A1'), values: [HEADERS[t]] })));
            titles = [...titles, ...missing];
        }
        const programTabs = titles.filter(isProgramTab);
        const ranges = [...programTabs.map((t) => a1(t, 'A:E')), ...SYSTEM_TABS.map((t) => a1(t, 'A:J'))];
        const got = await this.api.batchGet(this.id, ranges);
        const values = (i) => (got[i] && got[i].values) || [];
        const sys = (t) => values(programTabs.length + SYSTEM_TABS.indexOf(t));

        const tabs = programTabs.map((t, i) => parseProgramTab(t, values(i)));
        const settings = parseSettings(sys(TAB.settings));
        const decisions = parseDecisions(sys(TAB.decisions));
        const changeRows = sys(TAB.changes).slice(1).map((r) => ({
            time: r[0] || '', who: (r[1] || '').toLowerCase(), tab: r[2] || '', where: r[3] || '', old: r[4] || '', new: r[5] || '', via: r[6] || '',
        }));
        const problems = [...tabs.flatMap((t) => t.problems), ...settings.problems];
        for (const d of decisions.list) {
            if (d.tab && !programTabs.some((t) => normKey(t) === normKey(d.tab))) {
                problems.push({ tab: TAB.decisions, row: d.row, message: `"${d.className}" is assigned to "${d.tab}", which is not a tab` });
            }
        }
        this.model = {
            title: meta.title,
            programTabs,
            tabs,
            index: buildTopicIndex(tabs),
            settings: settings.values,
            decisions,
            drafted: parseDrafted(sys(TAB.drafted)),
            unplaced: parseUnplaced(sys(TAB.unplaced)),
            changes: changeRows,
            problems,
        };
        return this.model;
    }

    async logChange(entries, now = Date.now()) {
        if (!entries.length) return;
        const t = new Date(now).toISOString();
        await this.api.append(this.id, a1(TAB.changes, 'A:G'),
            entries.map((e) => [t, this.me, e.tab, e.where, e.old ?? '', e.new ?? '', 'extension']));
    }

    /** New topics that aren't in any tab. list: [{topic, exampleClass, cohorts}] */
    async addUnplaced(list, now = Date.now()) {
        if (!list.length) return;
        await this.api.append(this.id, a1(TAB.unplaced, 'A:E'),
            list.map((u) => [u.topic, istDate(now), u.exampleClass || '', u.cohorts || '', '']));
    }

    /** Classes whose topic is in more than one tab. list: [{className, topic, candidates: [tab], cohorts}] */
    async addPendingDecisions(list) {
        if (!list.length) return;
        await this.api.append(this.id, a1(TAB.decisions, 'A:G'),
            list.map((d) => [d.className, d.topic, '', '', '', d.candidates.join(', '), d.cohorts || '']));
    }

    /** Assign a class to a tab (for everyone). */
    async decide(className, tab, now = Date.now()) {
        const [got] = await this.api.batchGet(this.id, [a1(TAB.decisions, 'A:G')]);
        const { list } = parseDecisions(got.values || []);
        const found = list.find((d) => normKey(d.className) === normKey(className));
        const at = new Date(now).toISOString();
        if (found) {
            await this.api.updateValues(this.id, [{ range: a1(TAB.decisions, `C${found.row}:E${found.row}`), values: [[tab, this.me, at]] }]);
        } else {
            await this.api.append(this.id, a1(TAB.decisions, 'A:G'), [[className, '', tab, this.me, at, '', '']]);
        }
        await this.logChange([{ tab: TAB.decisions, where: found ? `Row ${found.row}, ${className}: Tab` : `${className}: Tab`, old: found ? found.tab : '', new: tab }], now);
    }

    /**
     * Change a Sender or CC cell in a program tab. The row is checked first, so a row
     * that moved since the page loaded is never overwritten by mistake.
     */
    async setTopicCell({ tab, row, section, topic, field, value }, now = Date.now()) {
        if (!FIELD_COL[field]) throw new Error(`Unknown field ${field}`);
        const [got] = await this.api.batchGet(this.id, [a1(tab, `A${row}:D${row}`)]);
        const cells = (got.values && got.values[0]) || [];
        if (normKey(cells[1]) !== normKey(topic) || (section && normKey(cells[0]) !== normKey(section))) {
            throw new Error(`The sheet changed since this page loaded (row ${row} of "${tab}" is no longer "${topic}"). Reload and try again.`);
        }
        const old = cells[field === 'sender' ? 2 : 3] || '';
        await this.api.updateValues(this.id, [{ range: a1(tab, `${FIELD_COL[field]}${row}`), values: [[value]] }]);
        await this.logChange([{ tab, where: `Row ${row}, ${topic}: ${FIELD_NAME[field]}`, old, new: value }], now);
    }

    /**
     * Claim learners in the Drafted tab, then re-read it and keep only the ones this
     * person won. items: [{key, studentId, date, className, topic, tab}]
     * @returns {Promise<Set<string>>} keys won
     */
    async claim(items, now = Date.now()) {
        if (!items.length) return new Set();
        this.claimTime = new Date(now).toISOString();
        await this.api.append(this.id, a1(TAB.drafted, 'A:J'),
            items.map((i) => [i.key, String(i.studentId), i.date, i.className, i.topic, i.tab, this.me, 'claimed', '', this.claimTime]));
        const rows = await this.readDrafted();
        const keys = items.map((i) => i.key);
        const won = winners(rows, keys, this.me, now);
        // My rows that lost (someone else was first, or I already had a claim): mark them
        const losing = rows.filter((r) => r.sender === this.me && r.time === this.claimTime && keys.includes(r.key) && won.get(r.key) !== r.row);
        if (losing.length) {
            await this.api.updateValues(this.id, losing.map((r) => ({ range: a1(TAB.drafted, `H${r.row}`), values: [['lost']] })));
        }
        this.wonRows = new Map([...won.entries()].map(([k, row]) => [k, rows.find((r) => r.row === row).time]));
        return new Set(won.keys());
    }

    async readDrafted() {
        const [got] = await this.api.batchGet(this.id, [a1(TAB.drafted, 'A:J')]);
        return parseDrafted(got.values || []);
    }

    /**
     * Record what happened to claimed learners. updates: [{key, status, draftId}].
     * Rows are found again by key + me + claim time, so sorting the tab mid-run is safe.
     */
    async updateDrafted(updates) {
        if (!updates.length) return;
        const rows = await this.readDrafted();
        const data = [];
        for (const u of updates) {
            const time = (this.wonRows && this.wonRows.get(u.key)) || this.claimTime;
            const r = rows.find((x) => x.key === u.key && x.sender === this.me && x.time === time);
            if (r) data.push({ range: a1(TAB.drafted, `H${r.row}:I${r.row}`), values: [[u.status, u.draftId || '']] });
        }
        if (data.length) await this.api.updateValues(this.id, data);
    }

    /** Keys already drafted or claimed by someone (from the last load). */
    takenKeys(now = Date.now()) {
        return takenKeys(this.model.drafted, now);
    }

    /** Build a new team sheet from the seed. Returns its spreadsheet id. */
    static async create(api, seed, me, now = Date.now()) {
        const programTabs = seed.tabs.map((t) => t.name);
        const id = await api.create('Low-rating outreach – team sheet', [...programTabs, ...SYSTEM_TABS]);
        const data = [];
        for (const t of seed.tabs) {
            const rows = [HEADERS.program];
            for (const s of t.sections) {
                rows.push([s.name, ALL_TOPICS, '', '', 'Sender/CC here apply to every topic in this section']);
                for (const topic of s.topics) rows.push([s.name, topic, '', '', '']);
            }
            data.push({ range: a1(t.name, 'A1'), values: rows });
        }
        for (const t of SYSTEM_TABS) {
            let rows = [HEADERS[t]];
            if (t === TAB.settings) rows = rows.concat(Object.entries(DEFAULT_SETTINGS).map(([k, v]) => [k, String(v)]));
            if (t === TAB.unplaced) rows = rows.concat((seed.unplaced || []).map((u) => [u.topic, 'setup', '', '', u.reason || '']));
            data.push({ range: a1(t, 'A1'), values: rows });
        }
        await api.updateValues(id, data);
        await api.formatHeaders(id);
        const store = new SheetStore(api, id, me);
        await store.logChange([{ tab: '', where: 'Created the team sheet', old: '', new: `${programTabs.length} program tabs` }], now);
        return id;
    }
}
