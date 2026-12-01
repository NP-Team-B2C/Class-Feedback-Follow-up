import { normKey } from './text.js';

/** Separates tab and section in a decided place, e.g. "India - Transformative GenAI › Low-code". */
export const PLACE_SEP = ' › ';

/**
 * How a candidate is named in Class decisions: its tab, or "Tab › Section" when the tab
 * lists the topic in more than one section (for instance India Low-code and No-code).
 */
export function placeOf(e, entries) {
    const sameTab = entries.filter((x) => normKey(x.tab) === normKey(e.tab));
    return sameTab.length > 1 ? `${e.tab}${PLACE_SEP}${e.section}` : e.tab;
}

/** Each candidate place once, in order. */
export const placesOf = (entries) => [...new Set(entries.map((e) => placeOf(e, entries)))];

/** The entries a decided place points to: "Tab › Section" exactly, or every entry in "Tab". */
export function entriesAt(entries, place) {
    const k = normKey(place);
    const exact = entries.filter((e) => normKey(`${e.tab}${PLACE_SEP}${e.section}`) === k);
    return exact.length ? exact : entries.filter((e) => normKey(e.tab) === k);
}

const oneSender = (list) => list.length > 0 && new Set(list.map((e) => e.sender)).size === 1;
const merged = (list) => (list.length === 1 ? list[0] : { ...list[0], cc: [...new Set(list.flatMap((e) => e.cc))] });

/**
 * Decide which tab entry (and so which Sender and CC) a low rating belongs to.
 * Topic first. When the topic is in more than one place with different Senders, the class
 * name decides, using the shared Class decisions tab.
 * @returns {{kind: 'routed', entry} | {kind: 'decide', candidates, problem?} | {kind: 'unplaced'}}
 */
export function route(item, index, decisions) {
    const entries = index.get(normKey(item.topic)) || [];
    if (entries.length === 0) return { kind: 'unplaced' };
    if (entries.length === 1) return { kind: 'routed', entry: entries[0] };

    // Same Sender everywhere (or no Sender anywhere): nothing to decide. CC everyone listed.
    if (oneSender(entries)) return { kind: 'routed', entry: merged(entries) };

    const decision = decisions.get(normKey(item.className));
    if (decision && decision.tab) {
        const at = entriesAt(entries, decision.tab);
        if (oneSender(at)) return { kind: 'routed', entry: merged(at) };
        return {
            kind: 'decide',
            candidates: entries,
            problem: at.length
                ? `Class "${item.className}" was assigned to "${decision.tab}", which now lists "${item.topic}" in more than one section with different Senders; pick the section on the Decisions page`
                : `Class "${item.className}" was assigned to "${decision.tab}", but that doesn't list "${item.topic}"`,
        };
    }
    return { kind: 'decide', candidates: entries };
}

/** A decided class whose place no longer settles it (it now matches sections with different Senders, or none). */
export function needsNewDecision(d, index) {
    if (!d.tab) return false;
    const entries = index.get(normKey(d.topic)) || [];
    if (entries.length < 2 || oneSender(entries)) return false;
    return !oneSender(entriesAt(entries, d.tab));
}
