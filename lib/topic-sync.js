// Brings program tabs up to date with the topic list in seed/topics.json, without losing
// anyone's Sender or CC. No network here: SheetStore.updateTopics does the reading and writing.
//
// A seed tab lists its current topics by section (the latest KYP names), and may add:
//   alsoMatches: { "KYP topic": ["Other name", ...] }. Uplevel often keeps an older name or a
//            typo for the same classes. Those names go in the row's "Also matches" column so
//            ratings still match. A row the tab already has under such a name is folded into
//            the KYP topic's row, which takes over its Sender, CC and notes.
//   retired: older topics with no place in the current KYP. They move to the "Older curriculum"
//            section with the Sender and CC they have today (section defaults included), so
//            ratings from cohorts still on the old curriculum reach the same people.
//   renamedSections: { "New section": ["Old section"] }. The old section, with its
//            "All topics" Sender and CC, takes the new name.
// A topic name may sit in more than one section (India Low-code and No-code teach different
// classes under the same names). Each section then gets its own row. A row with that name in
// some other section (say an older shared "Low-code & No-code") is copied into each of them
// with the people it has today, and the emptied section goes away.
// Topics the team added themselves are never moved or removed.
import { ALL_TOPICS, HEADERS } from './config.js';
import { norm, normKey, splitEmails } from './text.js';
import { splitNames } from './sheet-model.js';

export const OLDER = 'Older curriculum';
export const SECTION_NOTE = 'Sender/CC here apply to every topic in this section';
export const OLDER_NOTE = 'Topics from earlier KYPs. Kept so ratings from cohorts on the old curriculum still reach someone.';

const isAll = (topic) => normKey(topic) === normKey(ALL_TOPICS);
const WIDTH = HEADERS.program.length;
const push = (m, k, v) => { if (!m.has(k)) m.set(k, []); m.get(k).push(v); };

/**
 * Old section → new section name, for each renamedSections entry whose new name the tab
 * doesn't have yet and whose old name it does.
 * @param presentKeys normKey of every section in the tab ("All topics" rows included)
 * @returns {Map<string, string>} normKey(old) → new name
 */
export function sectionRenames(seedTab, presentKeys) {
    const out = new Map();
    for (const [neu, olds] of Object.entries(seedTab.renamedSections || {})) {
        if (presentKeys.has(normKey(neu))) continue;
        const old = olds.find((o) => presentKeys.has(normKey(o)) && !out.has(normKey(o)));
        if (old) out.set(normKey(old), neu);
    }
    return out;
}

/**
 * What would change in one tab. Pure; used for the preview and for the write.
 * @param seedTab {name, sections: [{name, topics}], alsoMatches?, retired?, renamedSections?}
 * @param entries [{section, topic, ownSender, ownCc, aliases, ref?}] the tab's topics now ("All topics" rows excluded)
 * @param renames from sectionRenames
 * @returns {{tab,
 *   added: Array<{section, topic, aliases, merged: string[], moved: string[], folds, sender, cc, shownSender}>,
 *          merged: older names folded in; moved: sections a same-named row is copied from
 *   merged: Array<{topic, into, section, intoSection, ref, moved}>,   existing rows folded into a KYP topic
 *   linked: Array<{topic, section, aliases, folds, ref}>,              existing KYP topics that get more Also matches names
 *   retired: Array<{topic, section, ref?, missing?}>,
 *   matched: Array<{section, topic, ref}>}}                             KYP topics the tab already has
 */
export function diffTab(seedTab, entries, renames = sectionRenames(seedTab, new Set(entries.map((e) => normKey(e.section))))) {
    const home = (e) => normKey(renames.get(normKey(e.section)) || e.section);
    const olderK = normKey(OLDER);
    const seedSecs = new Map(); // topic key → keys of the sections listing it
    for (const s of seedTab.sections) for (const t of s.topics) push(seedSecs, normKey(t), normKey(s.name));
    const isShared = (k) => new Set(seedSecs.get(k)).size > 1;
    const seedSectionKeys = new Set(seedTab.sections.map((s) => normKey(s.name)));
    const named = new Map();
    const aliased = new Map();
    for (const e of entries) {
        push(named, normKey(e.topic), e);
        for (const a of e.aliases || []) push(aliased, normKey(a), e);
    }
    const uplevel = new Map(Object.entries(seedTab.alsoMatches || {}).map(([k, v]) => [normKey(k), v]));
    const usedIn = new Set(); // "section|name": Uplevel names given to a KYP topic in this update
    const usedNames = new Set();

    const added = [];
    const merged = [];
    const linked = [];
    const matched = [];
    for (const s of seedTab.sections) {
        const sk = normKey(s.name);
        for (const topic of s.topics) {
            const k = normKey(topic);
            const shared = isShared(k);
            // For a name in several sections, the rows this section's copy takes over: its own, and
            // rows in a section that isn't in the KYP (like an older shared "Low-code & No-code")
            const mine = (e) => home(e) === sk || (!seedSectionKeys.has(home(e)) && home(e) !== olderK);
            let ex = null;
            const sources = [];
            if (!shared) ex = (named.get(k) || [])[0] || (aliased.get(k) || [])[0] || null;
            else {
                ex = [...(named.get(k) || []), ...(aliased.get(k) || [])].find((e) => home(e) === sk) || null;
                if (!ex) sources.push(...(named.get(k) || []).filter(mine));
            }
            let sender = ex ? ex.ownSender || '' : '';
            const cc = [];
            const folds = [];
            const moved = [];
            const take = (old) => {
                if (old.ownSender && sender && old.ownSender !== sender) return false; // both have their own, different Senders
                sender = sender || old.ownSender || '';
                cc.push(...(old.ownCc || []));
                folds.push(old);
                return true;
            };
            for (const e of sources) if (take(e)) moved.push(e);

            const target = ex ? home(ex) : sk;
            const names = [];
            for (const name of uplevel.get(k) || []) {
                const nk = normKey(name);
                if (nk === k || (seedSecs.get(nk) || []).includes(target) || usedIn.has(`${target}|${nk}`)) continue;
                // Already answered to by a row that stays (this topic's own row, or another in the same section)
                const holders = (aliased.get(nk) || []).filter((h) => !folds.includes(h));
                if (holders.some((h) => h === ex || home(h) === target)) continue;
                if (!shared && holders.length) continue;
                if (!seedSecs.has(nk)) {
                    // An older name with a row of its own: fold that row in
                    const olds = (named.get(nk) || []).filter((o) => o !== ex && !folds.includes(o) && (!shared || mine(o)));
                    if (olds.some((o) => !take(o))) continue;
                    if (shared && (named.get(nk) || []).some((o) => home(o) === target && !folds.includes(o))) continue;
                }
                usedIn.add(`${target}|${nk}`);
                usedNames.add(nk);
                names.push(name);
            }
            for (const old of folds) merged.push({ topic: old.topic, into: topic, section: old.section, intoSection: s.name, ref: old.ref, moved: moved.includes(old) });
            if (!ex) {
                // Who gets these ratings today, section defaults included (known when entries come from the loaded model)
                const shownSender = sender || folds.map((o) => o.sender).find(Boolean) || '';
                added.push({
                    section: s.name, topic, aliases: names,
                    merged: folds.filter((o) => !moved.includes(o)).map((o) => o.topic),
                    moved: [...new Set(moved.map((o) => o.section))],
                    folds: folds.map((o) => o.ref), sender, cc: [...new Set(cc)], shownSender,
                });
            } else {
                matched.push({ section: s.name, topic, ref: ex.ref });
                if (names.length) linked.push({ topic: ex.topic, section: ex.section, aliases: names, folds: folds.map((o) => o.ref), ref: ex.ref });
            }
        }
    }
    const retiredKeys = new Set((seedTab.retired || []).map(normKey).filter((k) => !seedSecs.has(k) && !usedNames.has(k)));
    const retired = entries
        .filter((e) => retiredKeys.has(normKey(e.topic)) && normKey(e.section) !== olderK)
        .map((e) => ({ topic: e.topic, section: e.section, ref: e.ref }));
    // Older names Uplevel still schedules that the tab doesn't have at all: add them to Older curriculum
    const known = new Set([...named.keys(), ...aliased.keys()]);
    for (const name of seedTab.retired || []) {
        const k = normKey(name);
        if (retiredKeys.has(k) && !known.has(k)) { retired.push({ topic: name, section: '', missing: true }); known.add(k); }
    }
    return { tab: seedTab.name, added, merged, linked, retired, matched };
}

/** The KYP date of a seed version ("2026-12-01.2" is the second list made from the KYPs of 2026-12-01). */
export const kypDate = (version) => String(version || '').split('.')[0];

/** True when the sheet already has this topic list or a newer one. */
export const appliedAlready = (applied, version) => !!applied && String(applied).localeCompare(String(version || ''), 'en', { numeric: true }) >= 0;

const changed = (d) => d.added.length + d.merged.length + d.linked.length + d.retired.length > 0;

/** Counts of added topics: brand new, renamed from an older name, or moved from another section. */
export function addedKinds(added) {
    return {
        fresh: added.filter((a) => !a.merged.length && !a.moved.length).length,
        renamed: added.filter((a) => a.merged.length).length,
        moved: added.filter((a) => !a.merged.length && a.moved.length).length,
    };
}

/**
 * Pending updates for the whole sheet, from the loaded model. Tabs missing from the sheet are skipped.
 * @returns {{tabs, added, merged, linked, retired, fresh, renamed, moved}} counts; fresh + renamed + moved = added
 */
export function pendingUpdates(seed, modelTabs) {
    const byName = new Map(modelTabs.map((t) => [normKey(t.name), t]));
    const tabs = [];
    for (const st of (seed && seed.tabs) || []) {
        const t = byName.get(normKey(st.name));
        if (!t) continue;
        const present = new Set([...(t.defaults ? t.defaults.keys() : []), ...t.entries.map((e) => e.section)].map(normKey));
        const d = diffTab(st, t.entries, sectionRenames(st, present));
        if (changed(d)) tabs.push(d);
    }
    const sum = (f) => tabs.reduce((n, t) => n + t[f].length, 0);
    const added = tabs.flatMap((t) => t.added);
    return { tabs, added: added.length, merged: sum('merged'), linked: sum('linked'), retired: sum('retired'), ...addedKinds(added) };
}

const text = (v) => (v == null ? '' : String(v));
const pad = (r, n = WIDTH) => { const out = (r || []).map(text); while (out.length < n) out.push(''); return out; };
const joinCc = (...lists) => [...new Set(lists.flat().filter(Boolean))].join(', ');
/** An Also matches cell: the names once each, without the topic's own name. */
const aliasCell = (topic, ...lists) => [...new Set(lists.flat().map(norm).filter((n) => n && normKey(n) !== normKey(topic)))].join('\n');
/** Notes joined once each, so copied rows don't repeat what the seed says. */
const joinNotes = (...notes) => [...new Set(notes.flatMap((n) => norm(n).split(/\.\s+/)).map((p) => p.replace(/\.$/, '').trim()).filter(Boolean))].join('. ');

/**
 * The new contents of one tab, from its current cells (header row included).
 * Seed sections come first in seed order, then sections the team made, then "Older curriculum".
 * @returns {{tab, added, merged, linked, retired, rows: string[][] | null}} rows is null when nothing changes
 */
export function planTab(seedTab, values) {
    const vals = values || [];
    const hasHeader = vals.length && normKey(vals[0] && vals[0][0]) === 'section';
    const header = hasHeader ? pad(vals[0]) : [...HEADERS.program];
    HEADERS.program.forEach((h, c) => { if (!norm(header[c])) header[c] = h; });
    const items = [];
    const loose = [];
    vals.forEach((r, i) => {
        if (i === 0 && hasHeader) return;
        const row = pad(r);
        const topic = norm(row[1]);
        if (!topic) { if (row.some((c) => norm(c))) loose.push(row); return; }
        items.push({ i, row, section: norm(row[0]) || 'General', topic, all: isAll(topic) });
    });

    const renames = sectionRenames(seedTab, new Set(items.map((it) => normKey(it.section))));
    const entries = items.filter((it) => !it.all).map((it) => ({
        section: it.section, topic: it.topic, ownSender: norm(it.row[2]), ownCc: splitEmails(it.row[3]), aliases: splitNames(it.row[5]), ref: it.i,
    }));
    const diff = diffTab(seedTab, entries, renames);
    if (!changed(diff)) return { ...diff, rows: null };

    for (const it of items) {
        it.was = it.section;
        const neu = renames.get(normKey(it.section));
        if (neu) { it.section = neu; it.row = [...it.row]; it.row[0] = neu; }
    }
    const byRef = new Map(items.map((it) => [it.i, it]));
    const firstAll = new Map();
    for (const it of items) if (it.all && !firstAll.has(normKey(it.section))) firstAll.set(normKey(it.section), it);

    const at = (section, topic) => `${normKey(section)}|${normKey(topic)}`;
    const moving = new Set(diff.retired.filter((r) => r.ref != null).map((r) => r.ref));
    const addedAt = new Map(diff.added.map((a) => [at(a.section, a.topic), a]));
    const matchedAt = new Map(diff.matched.map((m) => [at(m.section, m.topic), byRef.get(m.ref)]));
    const linkedByRef = new Map(diff.linked.map((l) => [l.ref, l]));

    // A section's defaults, and who an old row really reaches today (its own Sender/CC or its section's)
    const defaults = (section) => {
        const d = firstAll.get(normKey(section));
        return { sender: d ? norm(d.row[2]) : '', cc: d ? splitEmails(d.row[3]) : [] };
    };
    const reach = (it) => {
        const d = defaults(it.section);
        return { sender: norm(it.row[2]) || d.sender, cc: [...new Set([...d.cc, ...splitEmails(it.row[3])])] };
    };
    /** Own Sender/CC for a KYP topic in `section` taking over `folds`, so the same people keep getting these ratings. */
    const takeOver = (section, ownSender, ownCc, folds) => {
        const d = defaults(section);
        const was = folds.map(reach);
        const wasSender = was.map((w) => w.sender).find(Boolean) || '';
        const sender = ownSender || (wasSender && wasSender !== d.sender ? wasSender : '');
        const cc = joinCc(ownCc, ...was.map((w) => w.cc.filter((e) => !d.cc.includes(e))));
        return { sender, cc };
    };

    const out = [header];
    const used = new Set(diff.merged.map((m) => m.ref));
    const keep = (it) => {
        const l = linkedByRef.get(it.i);
        if (!l) return it.row;
        // An existing KYP topic: add the Also matches names, and take over folded rows' Sender/CC if it has none
        const row = [...it.row];
        const folds = l.folds.map((r) => byRef.get(r));
        const t = takeOver(it.section, norm(row[2]), splitEmails(row[3]), folds);
        row[2] = t.sender;
        row[3] = t.cc;
        row[5] = aliasCell(it.topic, splitNames(row[5]), l.aliases, ...folds.map((f) => splitNames(f.row[5])));
        return row;
    };
    const emitRest = (sk) => {
        for (const it of items) {
            if (used.has(it.i) || moving.has(it.i) || normKey(it.section) !== sk) continue;
            out.push(keep(it));
            used.add(it.i);
        }
    };

    // Seed sections, in seed order
    for (const s of seedTab.sections) {
        const sk = normKey(s.name);
        const all = firstAll.get(sk);
        if (all) { out.push(all.row); used.add(all.i); } else out.push(pad([s.name, ALL_TOPICS, '', '', SECTION_NOTE, '']));
        for (const topic of s.topics) {
            const a = addedAt.get(at(s.name, topic));
            if (!a) {
                // Stays wherever the team has it; if that's this section, keep KYP order
                const ex = matchedAt.get(at(s.name, topic));
                if (ex && normKey(ex.section) === sk && !used.has(ex.i)) { out.push(keep(ex)); used.add(ex.i); }
                continue;
            }
            const folds = a.folds.map((r) => byRef.get(r));
            const was = a.merged.length ? `Was ${a.merged.map((t) => `"${t}"`).join(', ')}` : a.moved.length ? '' : 'New in the latest KYP';
            const seedNote = (seedTab.notes || {})[topic];
            const foldNotes = folds.map((f) => f.row[4]);
            // A copied row keeps its own note first; a renamed one says what it was
            const note = a.moved.length && !a.merged.length ? joinNotes(...foldNotes, seedNote) : joinNotes(was, seedNote, ...foldNotes);
            // Own Sender only where it differs from this section's, so the row follows the section like its neighbours
            const t = takeOver(s.name, '', a.cc, folds);
            out.push(pad([s.name, topic, t.sender, t.cc, note, aliasCell(topic, a.aliases, ...folds.map((f) => splitNames(f.row[5])))]));
        }
        emitRest(sk);
    }

    // Sections the team made (or older seed sections), in the order they appear. One whose topics
    // all moved out with this update (a shared section split in two) goes, "All topics" row too:
    // its Sender and CC went with the topics.
    const seedSections = new Set(seedTab.sections.map((s) => normKey(s.name)));
    const otherSections = [...new Set(items.map((it) => normKey(it.section)))]
        .filter((sk) => !seedSections.has(sk) && sk !== normKey(OLDER));
    for (const sk of otherSections) {
        const topics = items.filter((it) => !it.all && normKey(it.section) === sk);
        if (topics.length && topics.every((it) => used.has(it.i) || moving.has(it.i))) {
            for (const it of items) if (it.all && normKey(it.section) === sk) used.add(it.i);
        }
        emitRest(sk);
    }

    // Older curriculum: what was there already, then the topics moving now
    const olderK = normKey(OLDER);
    const olderAll = firstAll.get(olderK);
    const missing = diff.retired.filter((r) => r.missing);
    if (olderAll) { out.push(olderAll.row); used.add(olderAll.i); } else if (moving.size || missing.length) out.push(pad([OLDER, ALL_TOPICS, '', '', OLDER_NOTE, '']));
    emitRest(olderK);
    for (const r of missing) out.push(pad([OLDER, r.topic, '', '', 'From an earlier KYP. Uplevel still has classes under this name', '']));
    for (const it of items) {
        if (!moving.has(it.i)) continue;
        const d = firstAll.get(normKey(it.section));
        const row = [...it.row];
        row[0] = OLDER;
        row[2] = norm(it.row[2]) || (d ? norm(d.row[2]) : '');
        row[3] = joinCc(d ? splitEmails(d.row[3]) : [], splitEmails(it.row[3]));
        row[4] = norm(it.row[4]) || `Was in "${it.was}"`;
        out.push(row);
        used.add(it.i);
    }

    // Rows with no topic but some text: keep them at the bottom
    out.push(...loose);
    return { ...diff, rows: out };
}
