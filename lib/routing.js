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

/** Is entry e at this place ("Tab" or "Tab › Section")? */
const isAt = (e, place) => {
    const k = normKey(place);
    return normKey(e.tab) === k || normKey(`${e.tab}${PLACE_SEP}${e.section}`) === k;
};

/** The programs a learner's cohort belongs to (Cohorts tab): the longest matching text wins. */
export function programsOf(cohort, rules) {
    const c = normKey(cohort);
    if (!c || !rules || !rules.length) return [];
    let best = null;
    for (const r of rules) if (r.key && c.includes(r.key) && (!best || r.key.length > best.key.length)) best = r;
    return best ? best.places : [];
}

/**
 * The entries of `pool` that these cohorts point to, or null when none points into it.
 * When one cohort is more specific than the others (an India track inside the India membership,
 * say) its entries are used; when they point to different programs, all of them.
 */
export function narrowByCohorts(pool, cohorts, rules) {
    const sets = [];
    for (const c of cohorts || []) {
        const programs = programsOf(c, rules);
        const hit = programs.length ? pool.filter((e) => programs.some((p) => isAt(e, p))) : [];
        if (hit.length) sets.push(hit);
    }
    if (!sets.length) return null;
    sets.sort((a, b) => a.length - b.length);
    const [narrowest] = sets;
    if (sets.every((s) => narrowest.every((e) => s.includes(e)))) return narrowest;
    return pool.filter((e) => sets.some((s) => s.includes(e)));
}

/**
 * What a rating says about the learner's program, strongest first: the cohorts they attended the
 * class through (theirs and the class's), the cohorts the class was held for, all their cohorts.
 * Question 600 gives only one cohort per learner and none for the class, so only the last one applies.
 */
export function cohortEvidence(item) {
    const learner = item.learnerCohorts && item.learnerCohorts.length ? item.learnerCohorts : (item.cohort ? [item.cohort] : []);
    const held = item.classCohorts || [];
    const heldKeys = new Set(held.map(normKey));
    return [learner.filter((c) => heldKeys.has(normKey(c))), held, learner];
}

/** A class decision for this rating: the session's own, else one for every session of the class. */
function decisionFor(decisions, item) {
    if (!decisions) return null;
    if (decisions instanceof Map) return decisions.get(normKey(item.className)) || null;
    return decisions.find(item.className, item.date);
}

/**
 * Decide which tab entry (and so which Sender and CC) a low rating belongs to.
 * 1. Topic first: one place, or the same Sender everywhere, settles it.
 * 2. Otherwise the program, from cohorts (Cohorts tab): the ones the learner attended this class
 *    through, then the ones the class was held for, then all the learner's cohorts. So the same
 *    class taught to different programs at different times, or to a mix, reaches each program's Sender.
 * 3. Otherwise a pick in Class decisions: for this session, or for every session of the class.
 * `item`: {topic, className, date, cohort, learnerCohorts?, classCohorts?}.
 * `decisions`: parseDecisions() result (or a Map of class name → decision). `rules`: Cohorts rules.
 * @returns {{kind: 'routed', entry, via?} | {kind: 'decide', candidates, problem?} | {kind: 'unplaced'}}
 */
export function route(item, index, decisions, rules = []) {
    const entries = index.get(normKey(item.topic)) || [];
    if (entries.length === 0) return { kind: 'unplaced' };
    if (entries.length === 1) return { kind: 'routed', entry: entries[0] };

    // Same Sender everywhere (or no Sender anywhere): nothing to decide. CC everyone listed.
    if (oneSender(entries)) return { kind: 'routed', entry: merged(entries) };

    // Each piece of cohort evidence narrows it down; once one Sender is left, done
    let candidates = entries;
    for (const cohorts of cohortEvidence(item)) {
        const hit = narrowByCohorts(candidates, cohorts, rules);
        if (!hit) continue;
        candidates = hit;
        if (oneSender(candidates)) return { kind: 'routed', entry: merged(candidates), via: 'cohort' };
    }

    const decision = decisionFor(decisions, item);
    if (decision && decision.tab) {
        const at = entriesAt(candidates, decision.tab);
        if (oneSender(at)) return { kind: 'routed', entry: merged(at) };
        // A person's pick counts even if it names another program than the cohort's
        const all = entriesAt(entries, decision.tab);
        if (oneSender(all)) return { kind: 'routed', entry: merged(all) };
        return {
            kind: 'decide',
            candidates,
            problem: all.length
                ? `Class "${item.className}" was assigned to "${decision.tab}", which now lists "${item.topic}" in more than one section with different Senders; pick the section on the Decisions page`
                : `Class "${item.className}" was assigned to "${decision.tab}", but that doesn't list "${item.topic}"`,
        };
    }
    return { kind: 'decide', candidates };
}

/** A decided class whose place no longer settles it (it now matches sections with different Senders, or none). */
export function needsNewDecision(d, index) {
    if (!d.tab) return false;
    const entries = index.get(normKey(d.topic)) || [];
    if (entries.length < 2 || oneSender(entries)) return false;
    return !oneSender(entriesAt(entries, d.tab));
}
