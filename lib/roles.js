// What this person is on: Sender or CC, per tab + topic. Used for "What changed for you".

/** @returns {Object<string, {tab, topic, role}>} keyed by "tab|topic" */
export function myRoles(tabs, me) {
    const meKey = me.toLowerCase();
    const out = {};
    for (const t of tabs) {
        for (const e of t.entries) {
            const role = e.sender === meKey ? 'Sender' : e.cc.includes(meKey) ? 'CC' : '';
            if (role) out[`${e.tab}|${e.topic}`] = { tab: e.tab, topic: e.topic, role };
        }
    }
    return out;
}

/**
 * After this person's own edit: update the remembered roles for what their edit changed,
 * and keep everything else as it was, so other people's changes still show.
 */
export function absorbOwnChange(snapshot, before, after) {
    const out = { ...(snapshot || {}) };
    for (const d of diffRoles(before, after)) {
        const k = `${d.tab}|${d.topic}`;
        if (d.to) out[k] = after[k];
        else delete out[k];
    }
    return out;
}

/** Differences between two myRoles results. @returns {Array<{tab, topic, from, to}>} */
export function diffRoles(before, after) {
    const keys = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);
    const out = [];
    for (const k of keys) {
        const a = before && before[k];
        const b = after && after[k];
        const from = a ? a.role : '';
        const to = b ? b.role : '';
        if (from !== to) out.push({ tab: (a || b).tab, topic: (a || b).topic, from, to });
    }
    return out.sort((x, y) => (x.tab + x.topic).localeCompare(y.tab + y.topic));
}
