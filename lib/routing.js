import { normKey } from './text.js';

/**
 * Decide which tab entry (and so which Sender and CC) a low rating belongs to.
 * Topic first. When the topic is in more than one tab with different Senders, the class
 * name decides, using the shared Class decisions tab.
 * @returns {{kind: 'routed', entry} | {kind: 'decide', candidates, problem?} | {kind: 'unplaced'}}
 */
export function route(item, index, decisions) {
    const entries = index.get(normKey(item.topic)) || [];
    if (entries.length === 0) return { kind: 'unplaced' };
    if (entries.length === 1) return { kind: 'routed', entry: entries[0] };

    // Same Sender in every tab (or no Sender anywhere): nothing to decide. CC everyone listed.
    const senders = new Set(entries.map((e) => e.sender));
    if (senders.size === 1) {
        return { kind: 'routed', entry: { ...entries[0], cc: [...new Set(entries.flatMap((e) => e.cc))] } };
    }

    const decision = decisions.get(normKey(item.className));
    if (decision && decision.tab) {
        const entry = entries.find((e) => normKey(e.tab) === normKey(decision.tab));
        if (entry) return { kind: 'routed', entry };
        return {
            kind: 'decide',
            candidates: entries,
            problem: `Class "${item.className}" was assigned to tab "${decision.tab}", but that tab doesn't list "${item.topic}"`,
        };
    }
    return { kind: 'decide', candidates: entries };
}
