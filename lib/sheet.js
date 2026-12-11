// Reads and writes the shared team sheet through a small Sheets `api`
// (lib/google.js in Chrome, tests/fake-api.js in tests).
import { TAB, SYSTEM_TABS, HEADERS, ALL_TOPICS, DEFAULT_SETTINGS, DEFAULT_COHORTS, OLD_DEFAULT_BODIES, OLD_DEFAULT_SUBJECTS, UNPLACED_STATUS } from './config.js';
import { norm, normKey, istDate, splitEmails } from './text.js';
import { insertTopicRows, programNameProblem } from './new-topics.js';
import { RENAMED, parseRenames, programNow, mapPlaces, programPlace, sectionPlace } from './renames.js';
import {
    isProgramTab, parseProgramTab, buildTopicIndex, parseDecisions, parseDrafted, parseUnplaced, parseSettings,
    parseCohorts, splitNames, sessionKey, parseFollowUps,
} from './sheet-model.js';
import { takenKeys, winners } from './claims.js';
import { planTab, addedKinds, kypDate, OLDER, OLDER_NOTE, SECTION_NOTE } from './topic-sync.js';
import { PLACE_SEP } from './routing.js';

/** A1 range for a tab, e.g. a1("IP Domain - ML", "A:E") → 'IP Domain - ML'!A:E */
export const a1 = (title, range) => `'${title.replace(/'/g, "''")}'!${range}`;

/** One write that replaces a program tab's rows (`before`: what it holds now, so leftover cells are blanked). */
function rewrite(title, before, rows) {
    const width = Math.min(26, Math.max(HEADERS.program.length, ...before.map((r) => r.length), ...rows.map((r) => r.length)));
    const height = Math.max(before.length, rows.length);
    const values = [];
    for (let r = 0; r < height; r++) {
        const src = rows[r] || [];
        values.push(Array.from({ length: width }, (_, c) => (src[c] == null ? '' : String(src[c]))));
    }
    return { range: a1(title, `A1:${String.fromCharCode(64 + width)}${height}`), values };
}

const FIELD_COL = { sender: 'C', cc: 'D' };
const FIELD_NAME = { sender: 'Sender', cc: 'CC' };

/** The Cohorts rows to start with: only programs this sheet has tabs for (see DEFAULT_COHORTS). */
export function startingCohorts(programTabs) {
    const has = (place) => programTabs.some((t) => normKey(t) === normKey(place.split(PLACE_SEP.trim())[0]));
    return DEFAULT_COHORTS
        .map(([text, program, note]) => [text, splitNames(program).filter(has).join('; '), note])
        .filter((r) => r[1]);
}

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
        const programTabs = titles.filter(isProgramTab);
        if (missing.length) {
            await this.api.addSheets(this.id, missing);
            await this.api.updateValues(this.id, missing.map((t) => ({
                range: a1(t, 'A1'),
                values: t === TAB.cohorts ? [HEADERS[t], ...startingCohorts(programTabs)] : [HEADERS[t]],
            })));
            titles = [...titles, ...missing];
        }
        const ranges = [...programTabs.map((t) => a1(t, 'A:F')), ...SYSTEM_TABS.map((t) => a1(t, 'A:K'))];
        const got = await this.api.batchGet(this.id, ranges);
        const values = (i) => (got[i] && got[i].values) || [];
        const sys = (t) => values(programTabs.length + SYSTEM_TABS.indexOf(t));

        const tabs = programTabs.map((t, i) => parseProgramTab(t, values(i)));
        const settings = parseSettings(await this.upgradeSettings(sys(TAB.settings)));
        const decisions = parseDecisions(sys(TAB.decisions));
        const cohorts = parseCohorts(sys(TAB.cohorts));
        await this.addMissingHeader(TAB.decisions, sys(TAB.decisions));
        await this.addMissingHeader(TAB.drafted, sys(TAB.drafted));
        const changeRows = sys(TAB.changes).slice(1).map((r) => ({
            time: r[0] || '', who: (r[1] || '').toLowerCase(), tab: r[2] || '', where: r[3] || '', old: r[4] || '', new: r[5] || '', via: r[6] || '',
        }));
        const problems = [...tabs.flatMap((t) => t.problems), ...settings.problems];
        for (const d of decisions.list) {
            const tabPart = d.tab.split(PLACE_SEP.trim())[0];
            if (d.tab && !programTabs.some((t) => normKey(t) === normKey(tabPart))) {
                problems.push({ tab: TAB.decisions, row: d.row, message: `"${d.className}" is assigned to "${d.tab}", which is not a tab` });
            }
        }
        for (const r of cohorts.rules) {
            const unknown = r.places.filter((p) => !programTabs.some((t) => normKey(t) === normKey(p.split(PLACE_SEP.trim())[0])));
            if (unknown.length) problems.push({ tab: TAB.cohorts, row: r.row, message: `"${r.text}" goes to ${unknown.map((u) => `"${u}"`).join(', ')}, which is not a tab` });
        }
        const index = buildTopicIndex(tabs);
        await this.addMissingHeader(TAB.unplaced, sys(TAB.unplaced));
        // A topic someone has since added to a program is no longer listed (its row stays, for catch-up)
        const unplaced = parseUnplaced(sys(TAB.unplaced), index);
        // Programs renamed since a learner was emailed: their rows show under the name the program has now
        const renames = parseRenames(changeRows);
        const drafted = parseDrafted(sys(TAB.drafted));
        if (renames.some((r) => r.kind === 'program')) for (const d of drafted) d.tab = programNow(d.tab, renames, d.time);
        this.model = {
            title: meta.title,
            programTabs,
            tabs,
            index,
            settings: settings.values,
            decisions,
            cohorts,
            drafted,
            followUps: parseFollowUps(sys(TAB.followUps)),
            unplaced,
            changes: changeRows,
            renames,
            problems,
        };
        return this.model;
    }

    /** Sheets made by older versions lack newer header cells (e.g. Class date); fill them in. Best effort. */
    async addMissingHeader(tab, values) {
        const want = HEADERS[tab];
        const have = (values && values[0]) || [];
        if (!have.length || have.length >= want.length) return;
        const col = String.fromCharCode(65 + have.length);
        const end = String.fromCharCode(64 + want.length);
        try {
            await this.api.updateValues(this.id, [{ range: a1(tab, `${col}1:${end}1`), values: [want.slice(have.length)] }]);
        } catch (e) { /* someone without edit access: the column still works without its header */ }
    }

    /**
     * Sheets made by older versions: swap an unedited earlier default email or subject for the current one, and
     * add settings that didn't exist then (e.g. metabase_question). Best effort: without edit access
     * the new values still apply for this person. @returns the Settings rows to use
     */
    async upgradeSettings(values) {
        const rows = (values || []).map((r) => [...r]);
        if (!rows.length) return rows;
        const keyAt = new Map();
        rows.forEach((r, i) => { const k = String(r[0] || '').trim(); if (k && !keyAt.has(k)) keyAt.set(k, i); });
        const clean = (v) => String(v ?? '').replace(/\r\n/g, '\n').trim();
        const updates = [];
        const log = [];
        const bi = keyAt.get('body');
        if (bi != null && OLD_DEFAULT_BODIES.some((b) => clean(b) === clean(rows[bi][1]))) {
            rows[bi][1] = DEFAULT_SETTINGS.body;
            updates.push({ range: a1(TAB.settings, `B${bi + 1}`), values: [[DEFAULT_SETTINGS.body]] });
            log.push({ tab: TAB.settings, where: 'body', old: 'The earlier default email', new: 'The current default email' });
        }
        const si = keyAt.get('subject');
        if (si != null && OLD_DEFAULT_SUBJECTS.includes(clean(rows[si][1]))) {
            log.push({ tab: TAB.settings, where: 'subject', old: rows[si][1], new: DEFAULT_SETTINGS.subject });
            rows[si][1] = DEFAULT_SETTINGS.subject;
            updates.push({ range: a1(TAB.settings, `B${si + 1}`), values: [[DEFAULT_SETTINGS.subject]] });
        }
        // Defaults written out so the team can see and change them (the same values apply without them)
        const add = Object.keys(DEFAULT_SETTINGS).filter((k) => !keyAt.has(k)).map((k) => [k, String(DEFAULT_SETTINGS[k])]);
        rows.push(...add);
        try {
            if (updates.length) await this.api.updateValues(this.id, updates);
            if (add.length) await this.api.append(this.id, a1(TAB.settings, 'A:B'), add);
            if (log.length) await this.logChange(log);
        } catch (e) { /* no edit access */ }
        return rows;
    }

    async logChange(entries, now = Date.now()) {
        if (!entries.length) return;
        const t = new Date(now).toISOString();
        await this.api.append(this.id, a1(TAB.changes, 'A:G'),
            entries.map((e) => [t, this.me, e.tab, e.where, e.old ?? '', e.new ?? '', 'extension']));
    }

    /** New topics that aren't in any tab. list: [{topic, exampleClass, cohorts, note?, lowDates?}] (lowDates: the cell's text) */
    async addUnplaced(list, now = Date.now()) {
        if (!list.length) return;
        await this.api.append(this.id, a1(TAB.unplaced, 'A:F'),
            list.map((u) => [u.topic, istDate(now), u.exampleClass || '', u.cohorts || '', u.note || '', u.lowDates || '']));
    }

    /** Low ratings on of existing Unplaced rows. list: [{row, text}] */
    async setUnplacedDates(list) {
        if (!list.length) return;
        await this.api.updateValues(this.id, list.map((u) => ({ range: a1(TAB.unplaced, `F${u.row}`), values: [[u.text]] })));
    }

    /**
     * Status of new topics, for everyone: 'Placed', 'No emails' (with an optional reason, added to
     * Note) or '' (back in the list). Topics with no row in Unplaced topics are skipped.
     */
    async setUnplacedStatus(topics, status, reason = '', now = Date.now()) {
        const [got] = await this.api.batchGet(this.id, [a1(TAB.unplaced, 'A:I')]);
        const rows = got.values || [];
        const data = [];
        const log = [];
        for (const topic of topics) {
            const i = rows.findIndex((r, j) => j > 0 && normKey(r && r[0]) === normKey(topic));
            if (i < 0) continue;
            const r = rows[i];
            let note = r[4] || '';
            const noEmails = UNPLACED_STATUS.noEmails;
            // Undo also takes away the reason a No emails added
            if (!status) note = note.replace(new RegExp(`(^|\\.\\s*)${noEmails}: .*$`), '').trim();
            if (status && reason.trim()) note = `${note ? `${note.replace(/[.\s]+$/, '')}. ` : ''}${status}: ${reason.trim()}`;
            data.push({ range: a1(TAB.unplaced, `E${i + 1}:I${i + 1}`), values: [[note, r[5] || '', status, status ? this.me : '', status ? istDate(now) : '']] });
            if (status !== UNPLACED_STATUS.placed) log.push({ tab: TAB.unplaced, where: r[0], old: r[6] || '', new: status || 'Back in New topics' });
        }
        if (data.length) await this.api.updateValues(this.id, data);
        await this.logChange(log, now);
    }

    /** The program tab's rows now, read fresh; throws if there's no such tab. */
    async programRows(tab) {
        const meta = await this.api.meta(this.id);
        const title = meta.sheets.map((s) => s.title).find((t) => t === tab);
        if (!title || !isProgramTab(title)) throw new Error(`There's no program called “${tab}”. Refresh and try again.`);
        const [got] = await this.api.batchGet(this.id, [a1(tab, 'A:Z')]);
        return got.values || [];
    }

    /**
     * Add topics to a program's section; a new section gets an All topics row from `sectionDefaults`
     * ({sender, cc}). topics: [{topic, sender?, cc?: string[]}]. The tab is read fresh and rewritten.
     */
    async addTopics(tab, section, topics, sectionDefaults = null, now = Date.now()) {
        const before = await this.programRows(tab);
        const known = before.some((r, i) => i > 0 && norm(r && r[1]) && normKey(norm(r[0]) || 'General') === normKey(norm(section) || 'General'));
        const rows = insertTopicRows(before, { section, topics, sectionDefaults });
        await this.api.updateValues(this.id, [rewrite(tab, before, rows)]);
        const name = norm(section) || 'General';
        const log = [];
        if (!known) log.push({ tab, where: `New section ${name}`, old: '', new: sectionDefaults && sectionDefaults.sender ? `Sender ${sectionDefaults.sender}` : 'No Sender yet' });
        const seen = new Set();
        for (const t of topics) {
            if (!norm(t.topic) || seen.has(normKey(t.topic))) continue;
            seen.add(normKey(t.topic));
            log.push({ tab, where: `${name}: ${norm(t.topic)}`, old: '', new: t.sender ? `Added, Sender ${t.sender}` : 'Added' });
        }
        await this.logChange(log, now);
    }

    /**
     * A new program: its tab (same columns as the others), its first section with Sender and CC, its
     * topics, and a Cohorts row so learners in its cohorts reach it when a topic name is shared.
     * @returns {{cohortAdded: boolean, cohortExisting: string}} cohortExisting: the program an
     *   existing Cohorts row with the same text already points to (left as it is)
     */
    async createProgram({ name, section = '', sender = '', cc = [], topics = [], cohortText = '' }, now = Date.now()) {
        const meta = await this.api.meta(this.id);
        const problem = programNameProblem(name, meta.sheets.map((s) => s.title));
        if (problem) throw new Error(problem);
        const title = norm(name);
        const sec = norm(section) || 'General';
        const rows = insertTopicRows([], { section: sec, topics, sectionDefaults: { sender, cc } });
        await this.api.addSheets(this.id, [title]);
        await this.api.updateValues(this.id, [{ range: a1(title, 'A1'), values: rows }]);
        try { await this.api.formatHeaders(this.id, [title]); } catch (e) { /* only looks */ }
        const n = rows.length - 2;
        const log = [{ tab: title, where: `New program, section ${sec} with ${n} topic${n === 1 ? '' : 's'}`, old: '', new: sender ? `Sender ${sender}` : 'No Sender yet' }];
        const out = { cohortAdded: false, cohortExisting: '' };
        const text = norm(cohortText);
        if (text) {
            const [got] = await this.api.batchGet(this.id, [a1(TAB.cohorts, 'A:C')]);
            const same = (got.values || []).slice(1).find((r) => normKey(r && r[0]) === normKey(text));
            if (same) {
                out.cohortExisting = norm(same[1]);
            } else {
                await this.api.append(this.id, a1(TAB.cohorts, 'A:C'), [[text, title, 'Added with the program, from the extension']]);
                out.cohortAdded = true;
                log.push({ tab: TAB.cohorts, where: `${text} → ${title}`, old: '', new: 'Cohort names containing this go to the program' });
            }
        }
        await this.logChange(log, now);
        return out;
    }

    /**
     * Class decisions (Tab, Candidate tabs) and Cohorts (Program) with `fn` applied to every place
     * they name ("Tab" or "Tab › Section"). Only changed cells are written. @returns how many cells changed
     */
    async renamePlaces(fn) {
        const [dec, coh] = await this.api.batchGet(this.id, [a1(TAB.decisions, 'A:H'), a1(TAB.cohorts, 'A:C')]);
        const data = [];
        (dec.values || []).forEach((r, i) => {
            if (i === 0) return;
            const tab = mapPlaces(r[2], fn, ',');
            const cands = mapPlaces(r[5], fn, ',');
            if (tab !== (r[2] || '')) data.push({ range: a1(TAB.decisions, `C${i + 1}`), values: [[tab]] });
            if (cands !== (r[5] || '')) data.push({ range: a1(TAB.decisions, `F${i + 1}`), values: [[cands]] });
        });
        (coh.values || []).forEach((r, i) => {
            if (i === 0) return;
            const places = mapPlaces(r[1], fn, ';');
            if (places !== (r[1] || '')) data.push({ range: a1(TAB.cohorts, `B${i + 1}`), values: [[places]] });
        });
        if (data.length) await this.api.updateValues(this.id, data);
        return data.length;
    }

    /** Rename a program (its tab). Class decisions and Cohorts follow; the rename is logged for everything else. */
    async renameProgram(oldName, newName, now = Date.now()) {
        const meta = await this.api.meta(this.id);
        const titles = meta.sheets.map((s) => s.title);
        if (!titles.includes(oldName) || !isProgramTab(oldName)) throw new Error(`There's no program called “${oldName}”. Refresh and try again.`);
        const name = norm(newName);
        const problem = programNameProblem(name, titles.filter((t) => t !== oldName));
        if (problem) throw new Error(problem);
        if (name === oldName) return;
        await this.api.renameSheet(this.id, oldName, name);
        await this.renamePlaces(programPlace(oldName, name));
        await this.logChange([{ tab: name, where: RENAMED.program, old: oldName, new: name }], now);
    }

    /** Rename a section of a program: every row of it, and the Class decisions and Cohorts that name it. */
    async renameSection(tab, oldName, newName, now = Date.now()) {
        const before = await this.programRows(tab);
        const sec = (r) => norm(r && r[0]) || 'General';
        const rows = [];
        before.forEach((r, i) => { if (i > 0 && norm(r && r[1]) && normKey(sec(r)) === normKey(oldName)) rows.push(i); });
        if (!rows.length) throw new Error(`There's no section “${oldName}” in ${tab} any more. Refresh and try again.`);
        const from = sec(before[rows[0]]);
        const name = norm(newName);
        if (!name) throw new Error('Type a name for the section.');
        if (normKey(from) === normKey(OLDER) || normKey(name) === normKey(OLDER)) throw new Error(`“${OLDER}” is kept for topics from earlier KYPs; it can't be renamed, and no section can take its name.`);
        if (normKey(name) === normKey(ALL_TOPICS)) throw new Error(`A section can't be called “${ALL_TOPICS}”.`);
        const taken = before.find((r, i) => i > 0 && norm(r && r[1]) && normKey(sec(r)) === normKey(name) && normKey(sec(r)) !== normKey(from));
        if (taken) throw new Error(`${tab} already has a section called “${sec(taken)}”. Move the topics there instead.`);
        if (name === from) return;
        await this.api.updateValues(this.id, rows.map((i) => ({ range: a1(tab, `A${i + 1}`), values: [[name]] })));
        await this.renamePlaces(sectionPlace(tab, from, name));
        await this.logChange([{ tab, where: RENAMED.section, old: from, new: name }], now);
    }

    /**
     * Rename a topic. With `keepOld` its old name goes into Also matches, so ratings Uplevel files
     * under it keep arriving. A new name that was one of its Also matches names leaves that list.
     */
    async renameTopic(src, newName, keepOld = true, now = Date.now()) {
        const { before, i, cells } = await this.topicRow(src);
        const old = norm(cells[1]);
        const name = norm(newName);
        if (!name) throw new Error('Type a name for the topic.');
        if (normKey(name) === normKey(ALL_TOPICS)) throw new Error(`A topic can't be called “${ALL_TOPICS}”.`);
        const sec = (r) => norm(r && r[0]) || 'General';
        const section = sec(cells);
        if (before.some((r, j) => j > 0 && j !== i && normKey(sec(r)) === normKey(section) && normKey(r[1]) === normKey(name))) {
            throw new Error(`"${name}" is already in ${section}. Pick another name.`);
        }
        if (name === old) return;
        const others = splitNames(cells[5]).filter((a) => normKey(a) !== normKey(name));
        if (keepOld && normKey(old) !== normKey(name) && !others.some((a) => normKey(a) === normKey(old))) others.push(old);
        const also = others.join('\n');
        await this.api.updateValues(this.id, [
            { range: a1(src.tab, `B${src.row}`), values: [[name]] },
            { range: a1(src.tab, `F${src.row}`), values: [[also]] },
        ]);
        await this.logChange([{ tab: src.tab, where: RENAMED.topic, old, new: name }], now);
    }

    /** A topic's row as it is now, checked against what the page showed. @returns {{before, i, cells}} */
    async topicRow({ tab, row, topic, section }) {
        const before = await this.programRows(tab);
        const i = Number(row) - 1;
        const cells = before[i] || [];
        const sec = norm(cells[0]) || 'General';
        if (i < 1 || normKey(cells[1]) !== normKey(topic) || normKey(topic) === normKey(ALL_TOPICS) || (section && normKey(sec) !== normKey(section))) {
            throw new Error(`The sheet changed since this page loaded (row ${row} of "${tab}" is no longer "${topic}"). Reload and try again.`);
        }
        return { before, i, cells };
    }

    /**
     * New topics again, for everyone: their Unplaced rows lose Placed / No emails; names without a
     * row get one (`note` says where they were). Nothing is logged here.
     */
    async markNew(names, note, now = Date.now()) {
        if (!names.length) return;
        const [got] = await this.api.batchGet(this.id, [a1(TAB.unplaced, 'A:I')]);
        const rows = got.values || [];
        const data = [];
        const add = [];
        for (const name of names) {
            const i = rows.findIndex((r, j) => j > 0 && normKey(r && r[0]) === normKey(name));
            if (i > 0) data.push({ range: a1(TAB.unplaced, `G${i + 1}:I${i + 1}`), values: [['', '', '']] });
            else if (!add.some((r) => normKey(r[0]) === normKey(name))) add.push([norm(name), istDate(now), '', '', note, '']);
        }
        if (data.length) await this.api.updateValues(this.id, data);
        if (add.length) await this.api.append(this.id, a1(TAB.unplaced, 'A:F'), add);
    }

    /**
     * Move a topic to another section, of the same program or another one. Its notes and Also
     * matches go with it; its own Sender and CC are `to.sender` / `to.cc` (kept when not given).
     * A new section gets an All topics row from `to.sectionDefaults`. Both tabs change in one write.
     */
    async moveTopic(src, to, now = Date.now()) {
        const { before, i, cells } = await this.topicRow(src);
        const fromSection = norm(cells[0]) || 'General';
        if (to.tab === src.tab && normKey(norm(to.section) || 'General') === normKey(fromSection)) {
            throw new Error(`"${norm(cells[1])}" is already in ${fromSection}. Pick another program or section.`);
        }
        const moved = {
            topic: norm(cells[1]),
            sender: to.sender != null ? to.sender : (cells[2] || ''),
            cc: to.cc != null ? to.cc : splitEmails(cells[3]),
            note: cells[4] || '', also: cells[5] || '', extra: cells.slice(6),
        };
        const without = before.filter((_, j) => j !== i);
        const data = [];
        if (to.tab === src.tab) {
            data.push(rewrite(src.tab, before, insertTopicRows(without, { section: to.section, topics: [moved], sectionDefaults: to.sectionDefaults })));
        } else {
            const target = await this.programRows(to.tab);
            data.push(rewrite(to.tab, target, insertTopicRows(target, { section: to.section, topics: [moved], sectionDefaults: to.sectionDefaults })));
            data.push(rewrite(src.tab, before, without));
        }
        await this.api.updateValues(this.id, data);
        await this.logChange([{ tab: src.tab, where: `${moved.topic}: moved`, old: `${src.tab} › ${fromSection}`, new: `${to.tab} › ${norm(to.section) || 'General'}` }], now);
    }

    /** Take a topic out of its program: it and its Also matches names are New topics again. */
    async sendBack(src, now = Date.now()) {
        const { before, i, cells } = await this.topicRow(src);
        const topic = norm(cells[1]);
        await this.api.updateValues(this.id, [rewrite(src.tab, before, before.filter((_, j) => j !== i))]);
        await this.markNew([topic], `Sent back from ${src.tab}`, now);
        await this.markNew(splitNames(cells[5]), `Was another name of ${topic} (${src.tab})`, now);
        await this.logChange([{ tab: src.tab, where: `${norm(cells[0]) || 'General'}: ${topic}`, old: 'In the program', new: 'Sent back to New topics' }], now);
    }

    /** A name linked to the wrong topic: out of its Also matches, and a New topic again. */
    async removeAlsoMatches(src, name, now = Date.now()) {
        const { cells } = await this.topicRow(src);
        const old = cells[5] || '';
        const names = splitNames(old);
        const gone = names.find((a) => normKey(a) === normKey(name));
        if (!gone) throw new Error(`“${name}” isn't an Also matches name of ${src.topic} any more. Reload and try again.`);
        const value = names.filter((a) => a !== gone).join('\n');
        await this.api.updateValues(this.id, [{ range: a1(src.tab, `F${src.row}`), values: [[value]] }]);
        await this.markNew([gone], `Was another name of ${norm(cells[1])} (${src.tab})`, now);
        await this.logChange([{ tab: src.tab, where: `Row ${src.row}, ${norm(cells[1])}: Also matches`, old, new: value }], now);
    }

    /** Add another Uplevel name to a topic's Also matches (a new line). The row is checked first. */
    async addAlsoMatches({ tab, row, topic, section }, name, now = Date.now()) {
        const [got] = await this.api.batchGet(this.id, [a1(tab, `A${row}:F${row}`)]);
        const cells = (got.values && got.values[0]) || [];
        if (normKey(cells[1]) !== normKey(topic) || (section && normKey(cells[0]) !== normKey(section))) {
            throw new Error(`The sheet changed since this page loaded (row ${row} of "${tab}" is no longer "${topic}"). Reload and try again.`);
        }
        const old = cells[5] || '';
        if (normKey(name) === normKey(topic) || splitNames(old).some((a) => normKey(a) === normKey(name))) return;
        const value = old ? `${old.replace(/\s+$/, '')}\n${norm(name)}` : norm(name);
        await this.api.updateValues(this.id, [{ range: a1(tab, `F${row}`), values: [[value]] }]);
        await this.logChange([{ tab, where: `Row ${row}, ${topic}: Also matches`, old, new: value }], now);
    }

    /** Class sessions that need a program picked. list: [{className, date, topic, candidates: [place], cohorts}] */
    async addPendingDecisions(list) {
        if (!list.length) return;
        await this.api.append(this.id, a1(TAB.decisions, 'A:H'),
            list.map((d) => [d.className, d.topic, '', '', '', d.candidates.join(', '), d.cohorts || '', d.date || '']));
    }

    /**
     * Assign a class session (className + date) to a program, for everyone. With no date the
     * pick covers every session of the class (rows from before sessions were picked one by one).
     */
    async decide(className, date, tab, now = Date.now()) {
        const [got] = await this.api.batchGet(this.id, [a1(TAB.decisions, 'A:H')]);
        const { list } = parseDecisions(got.values || []);
        const k = sessionKey(className, date || '');
        const found = list.find((d) => sessionKey(d.className, d.date || '') === k);
        const at = new Date(now).toISOString();
        const label = date ? `${className} (${date})` : className;
        if (found) {
            await this.api.updateValues(this.id, [{ range: a1(TAB.decisions, `C${found.row}:E${found.row}`), values: [[tab, this.me, at]] }]);
        } else {
            await this.api.append(this.id, a1(TAB.decisions, 'A:H'), [[className, '', tab, this.me, at, '', '', date || '']]);
        }
        await this.logChange([{ tab: TAB.decisions, where: found ? `Row ${found.row}, ${label}: Tab` : `${label}: Tab`, old: found ? found.tab : '', new: tab }], now);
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
        const [got] = await this.api.batchGet(this.id, [a1(TAB.drafted, 'A:K')]);
        return parseDrafted(got.values || []);
    }

    /**
     * Record what happened to claimed learners. updates: [{key, status, draftId, threadId}].
     * Rows are found again by key + me + claim time, so sorting the tab mid-run is safe.
     */
    async updateDrafted(updates) {
        if (!updates.length) return;
        const rows = await this.readDrafted();
        const data = [];
        for (const u of updates) {
            const time = (this.wonRows && this.wonRows.get(u.key)) || this.claimTime;
            const r = rows.find((x) => x.key === u.key && x.sender === this.me && x.time === time);
            if (!r) continue;
            data.push({ range: a1(TAB.drafted, `H${r.row}:I${r.row}`), values: [[u.status, u.draftId || '']] });
            if (u.threadId) data.push({ range: a1(TAB.drafted, `K${r.row}`), values: [[u.threadId]] });
        }
        if (data.length) await this.api.updateValues(this.id, data);
    }

    /** Thread IDs found later for my own emailed learners. list: [{key, threadId}] */
    async setThreadIds(list) {
        if (!list.length) return;
        const rows = await this.readDrafted();
        const data = [];
        for (const t of list) {
            const r = rows.find((x) => x.key === t.key && x.sender === this.me && (x.status === 'drafted' || x.status === 'sent'));
            if (r && r.threadId !== t.threadId) data.push({ range: a1(TAB.drafted, `K${r.row}`), values: [[t.threadId]] });
        }
        if (data.length) await this.api.updateValues(this.id, data);
    }

    /** Record follow-ups made. list: [{key, n, status, gmailId, threadId}] */
    async addFollowUps(list, now = Date.now()) {
        if (!list.length) return;
        const t = new Date(now).toISOString();
        await this.api.append(this.id, a1(TAB.followUps, 'A:G'),
            list.map((f) => [f.key, String(f.n), this.me, f.status, f.gmailId || '', f.threadId || '', t]));
    }

    /**
     * Bring program tabs up to date with the seed topic list (see lib/topic-sync.js).
     * Each tab is read fresh and rewritten in one call, keeping every Sender, CC and note.
     * @returns {Promise<Array<{tab, added, retired}>>} what changed, per tab
     */
    async updateTopics(seed, now = Date.now()) {
        const meta = await this.api.meta(this.id);
        const titles = new Set(meta.sheets.map((s) => s.title));
        const tabs = seed.tabs.filter((t) => titles.has(t.name));
        if (!tabs.length) return [];
        const got = await this.api.batchGet(this.id, tabs.map((t) => a1(t.name, 'A:Z')));
        const data = [];
        const done = [];
        tabs.forEach((t, i) => {
            const values = (got[i] && got[i].values) || [];
            const plan = planTab(t, values);
            if (!plan.rows) return;
            data.push(rewrite(t.name, values, plan.rows));
            done.push({ tab: t.name, added: plan.added, merged: plan.merged, linked: plan.linked, retired: plan.retired });
        });
        if (data.length) await this.api.updateValues(this.id, data);
        await this.setTopicListVersion(seed.version);
        if (!data.length) return [];
        const version = seed.version ? ` (KYPs as of ${kypDate(seed.version)})` : '';
        await this.logChange(done.map((d) => {
            const k = addedKinds(d.added);
            return {
                tab: d.tab,
                where: `Updated the topic list${version}: ` + [
                    `${k.fresh} new`,
                    k.renamed ? `${k.renamed} renamed` : '',
                    k.moved ? `${k.moved} moved to their own section` : '',
                    d.linked.length ? `${d.linked.length} linked to more Uplevel names` : '',
                    d.retired.length ? `${d.retired.length} moved to Older curriculum` : '',
                ].filter(Boolean).join(', '),
                old: '', new: '',
            };
        }), now);
        return done;
    }

    /** Remember which bundled topic list this sheet has, so later edits in the sheet aren't offered for undoing. */
    async setTopicListVersion(version) {
        if (!version) return;
        const key = 'topic_list_version';
        const [got] = await this.api.batchGet(this.id, [a1(TAB.settings, 'A:B')]);
        const rows = got.values || [];
        const i = rows.findIndex((r) => normKey(r && r[0]) === key);
        if (i >= 0) await this.api.updateValues(this.id, [{ range: a1(TAB.settings, `B${i + 1}`), values: [[version]] }]);
        else await this.api.append(this.id, a1(TAB.settings, 'A:B'), [[key, version]]);
    }

    /** Keys already drafted or claimed by someone (from the last load). */
    takenKeys(now = Date.now()) {
        return takenKeys(this.model.drafted, now);
    }

    /** Build a new team sheet from the seed. Returns its spreadsheet id. */
    static async create(api, seed, me, now = Date.now()) {
        const programTabs = seed.tabs.map((t) => t.name);
        const id = await api.create('Class Feedback Follow-up – team sheet', [...programTabs, ...SYSTEM_TABS]);
        const data = [];
        for (const t of seed.tabs) {
            const rows = [HEADERS.program];
            for (const s of t.sections) {
                rows.push([s.name, ALL_TOPICS, '', '', SECTION_NOTE]);
                for (const topic of s.topics) rows.push([s.name, topic, '', '', (t.notes || {})[topic] || '', ((t.alsoMatches || {})[topic] || []).join('\n')]);
            }
            if (t.retired && t.retired.length) {
                rows.push([OLDER, ALL_TOPICS, '', '', OLDER_NOTE]);
                for (const topic of t.retired) rows.push([OLDER, topic, '', '', '']);
            }
            data.push({ range: a1(t.name, 'A1'), values: rows });
        }
        for (const t of SYSTEM_TABS) {
            let rows = [HEADERS[t]];
            if (t === TAB.settings) rows = rows.concat(Object.entries({ ...DEFAULT_SETTINGS, topic_list_version: seed.version || '' }).map(([k, v]) => [k, String(v)]));
            if (t === TAB.unplaced) rows = rows.concat((seed.unplaced || []).map((u) => [u.topic, 'setup', '', '', u.reason || '']));
            if (t === TAB.cohorts) rows = rows.concat(startingCohorts(programTabs));
            data.push({ range: a1(t, 'A1'), values: rows });
        }
        await api.updateValues(id, data);
        await api.formatHeaders(id);
        const store = new SheetStore(api, id, me);
        await store.logChange([{ tab: '', where: 'Created the team sheet', old: '', new: `${programTabs.length} program tabs` }], now);
        return id;
    }
}
