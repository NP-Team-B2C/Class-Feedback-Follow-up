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
// Topics the team added themselves are never moved or removed.
import { ALL_TOPICS, HEADERS } from './config.js';
import { norm, normKey, splitEmails } from './text.js';
import { splitNames } from './sheet-model.js';

export const OLDER = 'Older curriculum';
export const SECTION_NOTE = 'Sender/CC here apply to every topic in this section';
export const OLDER_NOTE = 'Topics from earlier KYPs. Kept so ratings from cohorts on the old curriculum still reach someone.';

const isAll = (topic) => normKey(topic) === normKey(ALL_TOPICS);
const WIDTH = HEADERS.program.length;

/**
 * What would change in one tab. Pure; used for the preview and for the write.
 * @param seedTab {name, sections: [{name, topics}], alsoMatches?, retired?, renamedSections?}
 * @param entries [{section, topic, ownSender, ownCc, aliases}] the tab's topics now ("All topics" rows excluded)
 * @returns {{tab,
 *   added: Array<{section, topic, aliases, merged: string[], sender, cc}>,
 *   merged: Array<{topic, into, section}>,      existing rows folded into a KYP topic
 *   linked: Array<{topic, aliases}>,             existing KYP topics that get more Also matches names
 *   retired: Array<{topic, section}>}}
 */
export function diffTab(seedTab, entries) {
    const have = new Map();
    const aliasOf = new Map();
    for (const e of entries) {
        if (!have.has(normKey(e.topic))) have.set(normKey(e.topic), e);
        for (const a of e.aliases || []) if (!aliasOf.has(normKey(a))) aliasOf.set(normKey(a), e);
    }
    const current = new Set(seedTab.sections.flatMap((s) => s.topics.map(normKey)));
    const uplevel = new Map(Object.entries(seedTab.alsoMatches || {}).map(([k, v]) => [normKey(k), v]));
    const used = new Set();

    const added = [];
    const merged = [];
    const linked = [];
    for (const s of seedTab.sections) {
        for (const topic of s.topics) {
            const k = normKey(topic);
            const ex = have.get(k) || aliasOf.get(k);
            let sender = ex ? ex.ownSender || '' : '';
            const cc = [];
            const fold = [];
            const names = [];
            for (const name of uplevel.get(k) || []) {
                const nk = normKey(name);
                if (nk === k || current.has(nk) || used.has(nk)) continue;
                const holder = aliasOf.get(nk);
                if (holder) continue; // already matched by some row
                const old = have.get(nk);
                if (old) {
                    // Fold the old row in, unless both have their own, different Senders
                    if (old.ownSender && sender && old.ownSender !== sender) continue;
                    sender = sender || old.ownSender || '';
                    cc.push(...(old.ownCc || []));
                    fold.push(old);
                }
                used.add(nk);
                names.push(name);
            }
            for (const old of fold) merged.push({ topic: old.topic, into: topic, section: old.section });
            // Who gets these ratings today, section defaults included (known when entries come from the loaded model)
            const shownSender = sender || fold.map((o) => o.sender).find(Boolean) || '';
            if (!ex) added.push({ section: s.name, topic, aliases: names, merged: fold.map((o) => o.topic), sender, cc: [...new Set(cc)], shownSender });
            else if (names.length) linked.push({ topic: ex.topic, aliases: names });
        }
    }
    const retiredKeys = new Set((seedTab.retired || []).map(normKey).filter((k) => !current.has(k) && !used.has(k)));
    const retired = entries
        .filter((e) => retiredKeys.has(normKey(e.topic)) && normKey(e.section) !== normKey(OLDER))
        .map((e) => ({ topic: e.topic, section: e.section }));
    // Older names Uplevel still schedules that the tab doesn't have at all: add them to Older curriculum
    const known = new Set([...have.keys(), ...aliasOf.keys()]);
    for (const name of seedTab.retired || []) {
        const k = normKey(name);
        if (retiredKeys.has(k) && !known.has(k)) { retired.push({ topic: name, section: '', missing: true }); known.add(k); }
    }
    return { tab: seedTab.name, added, merged, linked, retired };
}

const changed = (d) => d.added.length + d.merged.length + d.linked.length + d.retired.length > 0;

/**
 * Pending updates for the whole sheet, from the loaded model. Tabs missing from the sheet are skipped.
 * @returns {{tabs, added, merged, linked, retired, fresh, renamed}} counts; fresh + renamed = added
 */
export function pendingUpdates(seed, modelTabs) {
    const byName = new Map(modelTabs.map((t) => [normKey(t.name), t]));
    const tabs = [];
    for (const st of (seed && seed.tabs) || []) {
        const t = byName.get(normKey(st.name));
        if (!t) continue;
        const d = diffTab(st, t.entries);
        if (changed(d)) tabs.push(d);
    }
    const sum = (f) => tabs.reduce((n, t) => n + t[f].length, 0);
    const added = tabs.flatMap((t) => t.added);
    return {
        tabs, added: added.length, merged: sum('merged'), linked: sum('linked'), retired: sum('retired'),
        fresh: added.filter((a) => !a.merged.length).length, renamed: added.filter((a) => a.merged.length).length,
    };
}

const text = (v) => (v == null ? '' : String(v));
const pad = (r, n = WIDTH) => { const out = (r || []).map(text); while (out.length < n) out.push(''); return out; };
const joinCc = (...lists) => [...new Set(lists.flat().filter(Boolean))].join(', ');
const joinNames = (...lists) => [...new Set(lists.flat().map(norm).filter(Boolean))].join('\n');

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

    const entries = items.filter((it) => !it.all).map((it) => ({
        section: it.section, topic: it.topic, ownSender: norm(it.row[2]), ownCc: splitEmails(it.row[3]), aliases: splitNames(it.row[5]),
    }));
    const diff = diffTab(seedTab, entries);
    if (!changed(diff)) return { ...diff, rows: null };

    // Renamed sections: when the tab has the old section and not the new one, rename it
    const present = new Set(items.map((it) => normKey(it.section)));
    const alias = new Map();
    for (const [neu, olds] of Object.entries(seedTab.renamedSections || {})) {
        if (present.has(normKey(neu))) continue;
        const old = olds.find((o) => present.has(normKey(o)) && !alias.has(normKey(o)));
        if (old) alias.set(normKey(old), neu);
    }
    for (const it of items) {
        it.was = it.section;
        const neu = alias.get(normKey(it.section));
        if (neu) { it.section = neu; it.row = [...it.row]; it.row[0] = neu; }
    }

    const firstAll = new Map();
    for (const it of items) if (it.all && !firstAll.has(normKey(it.section))) firstAll.set(normKey(it.section), it);
    const firstTopic = new Map();
    for (const it of items) if (!it.all && !firstTopic.has(normKey(it.topic))) firstTopic.set(normKey(it.topic), it);
    const byAlias = new Map();
    for (const it of items) if (!it.all) for (const a of splitNames(it.row[5])) if (!byAlias.has(normKey(a))) byAlias.set(normKey(a), it);
    const find = (topic) => firstTopic.get(normKey(topic)) || byAlias.get(normKey(topic));

    const retiring = new Set(diff.retired.map((r) => normKey(r.topic)));
    const moving = new Set(items.filter((it) => !it.all && retiring.has(normKey(it.topic)) && normKey(it.section) !== normKey(OLDER)).map((it) => it.i));
    const folded = new Map(); // item index -> KYP topic it folds into
    for (const m of diff.merged) folded.set(firstTopic.get(normKey(m.topic)).i, m.into);
    const addedByKey = new Map(diff.added.map((a) => [normKey(a.topic), a]));
    const linkedByKey = new Map(diff.linked.map((l) => [normKey(l.topic), l]));
    const notesOf = (topics) => topics.map((t) => norm(firstTopic.get(normKey(t)).row[4])).filter(Boolean);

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
    const used = new Set(folded.keys());
    const keep = (it) => {
        const l = linkedByKey.get(normKey(it.topic));
        if (!l) return it.row;
        // An existing KYP topic: add the Also matches names, and take over folded rows' Sender/CC if it has none
        const row = [...it.row];
        const folds = diff.merged.filter((m) => normKey(m.into) === normKey(it.topic)).map((m) => firstTopic.get(normKey(m.topic)));
        const t = takeOver(it.section, norm(row[2]), splitEmails(row[3]), folds);
        row[2] = t.sender;
        row[3] = t.cc;
        row[5] = joinNames(splitNames(row[5]), l.aliases);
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
            const ex = find(topic);
            if (ex) {
                // Stays wherever the team has it; if that's this section, keep KYP order
                if (normKey(ex.section) === sk && !used.has(ex.i)) { out.push(keep(ex)); used.add(ex.i); }
                continue;
            }
            const a = addedByKey.get(normKey(topic));
            const was = a.merged.length ? `Was ${a.merged.map((t) => `"${t}"`).join(', ')}` : 'New in the latest KYP';
            const note = [was, (seedTab.notes || {})[topic], ...notesOf(a.merged)].filter(Boolean).join('. ');
            const t = takeOver(s.name, a.sender, a.cc, a.merged.map((m) => firstTopic.get(normKey(m))));
            out.push(pad([s.name, topic, t.sender, t.cc, note, joinNames(a.aliases)]));
        }
        emitRest(sk);
    }

    // Sections the team made (or older seed sections), in the order they appear
    const seedSections = new Set(seedTab.sections.map((s) => normKey(s.name)));
    const otherSections = [...new Set(items.map((it) => normKey(it.section)))]
        .filter((sk) => !seedSections.has(sk) && sk !== normKey(OLDER));
    for (const sk of otherSections) emitRest(sk);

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
