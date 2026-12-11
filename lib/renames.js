// Renames of programs, sections and topics made in the extension. Each is written to the Change log
// (Where: "Renamed program" / "Renamed section" / "Renamed topic"; Tab: the program, by its new name
// for a program rename), a tab every version reads. Names remembered elsewhere follow them: Drafted
// rows, each person's follow-up choices and Overview filter, and the bundled KYP topic list.
// Class decisions and Cohorts are changed in the sheet itself when the rename is made (lib/sheet.js).
import { norm, normKey } from './text.js';
import { PLACE_SEP } from './routing.js';

export const RENAMED = { program: 'Renamed program', section: 'Renamed section', topic: 'Renamed topic' };

/** Change log rows ({time, tab, where, old, new}) → the renames, oldest first: [{kind, tab, old, new, time}] */
export function parseRenames(changes) {
    const kinds = Object.entries(RENAMED);
    const out = [];
    for (const c of changes || []) {
        const hit = kinds.find(([, w]) => normKey(c.where) === normKey(w));
        if (!hit || !norm(c.old) || !norm(c.new)) continue;
        out.push({ kind: hit[0], tab: norm(c.tab), old: norm(c.old), new: norm(c.new), time: String(c.time || '') });
    }
    return out;
}

/** A program's name now, for a name written at `at` (ISO time; '' = whenever): renames made after it, in turn. */
export function programNow(name, renames, at = '') {
    let n = name;
    for (const r of renames || []) {
        if (r.kind === 'program' && (!at || r.time > at) && normKey(r.old) === normKey(n)) n = r.new;
    }
    return n;
}

/** A program and topic's names now: program renames, and topic renames in that program, in turn. */
function topicNow(tab, topic, renames) {
    let t = tab;
    let p = topic;
    for (const r of renames || []) {
        if (r.kind === 'program' && normKey(r.old) === normKey(t)) t = r.new;
        else if (r.kind === 'topic' && p != null && normKey(r.tab) === normKey(t) && normKey(r.old) === normKey(p)) p = r.new;
    }
    return { tab: t, topic: p };
}

const split = (choice) => {
    const i = String(choice).indexOf(PLACE_SEP);
    return i < 0 ? { tab: choice, topic: null } : { tab: choice.slice(0, i), topic: choice.slice(i + PLACE_SEP.length) };
};
const join = (tab, topic) => (topic == null ? tab : `${tab}${PLACE_SEP}${topic}`);

/**
 * A follow-up choice ('Tab' or 'Tab › Topic', the sheet's topic name) after the renames. A name the
 * sheet still has stays as it is (a new program may have taken an old name).
 * @param tabs the model's program tabs ({name, entries})
 */
export function choiceNow(choice, renames, tabs) {
    if (!choice) return choice;
    const { tab, topic } = split(choice);
    const t = (tabs || []).find((x) => normKey(x.name) === normKey(tab));
    if (t && (topic == null || t.entries.some((e) => normKey(e.topic) === normKey(topic)))) return choice;
    const now = topicNow(tab, topic, renames);
    return join(now.tab, now.topic);
}

/** An Overview topic choice ('' / 'Tab' / 'Tab › Topic', Uplevel topic names): only the program follows renames. */
export function tabChoiceNow(choice, renames, programTabs) {
    if (!choice) return choice;
    const { tab, topic } = split(choice);
    if ((programTabs || []).some((x) => normKey(x) === normKey(tab))) return choice;
    return join(programNow(tab, renames), topic);
}

/** The bundled topic list with renamed programs under their names now, so their KYP updates keep coming. */
export function seedForSheet(seed, renames, programTabs) {
    if (!seed || !seed.tabs) return seed;
    const has = (n) => (programTabs || []).some((x) => normKey(x) === normKey(n));
    return { ...seed, tabs: seed.tabs.map((t) => (has(t.name) ? t : { ...t, name: programNow(t.name, renames) })) };
}

/** A list of places ("Tab" or "Tab › Section") with `fn` applied to each; `sep` ',' or ';' as the cell uses. */
export function mapPlaces(text, fn, sep) {
    const s = String(text || '');
    if (!s.trim()) return s;
    const parts = s.split(sep === ';' ? /[\n;]+/ : /,/).map(norm).filter(Boolean);
    return parts.map(fn).join(sep === ';' ? '; ' : ', ');
}

/** A place renamed when its program is ("Old" or "Old › Section"). */
export const programPlace = (oldName, newName) => (p) => {
    const { tab, topic } = split(p);
    return normKey(tab) === normKey(oldName) ? join(newName, topic) : p;
};

/** A place renamed when its section is ("Tab › Old"). */
export const sectionPlace = (tabName, oldName, newName) => (p) => {
    const { tab, topic } = split(p);
    return topic != null && normKey(tab) === normKey(tabName) && normKey(topic) === normKey(oldName) ? join(tab, newName) : p;
};
