// What this person is on: Sender or CC, per tab + topic. Used for "What changed for you".

// A topic listed in more than one section of a tab is told apart by its section.
const keyOf = (r) => (r.section ? `${r.tab}|${r.topic}|${r.section}` : `${r.tab}|${r.topic}`);

/** @returns {Object<string, {tab, topic, role, section?}>} keyed by "tab|topic" ("tab|topic|section" for a shared name) */
export function myRoles(tabs, me) {
    const meKey = me.toLowerCase();
    const out = {};
    for (const t of tabs) {
        for (const e of t.entries) {
            const role = e.sender === meKey ? 'Sender' : e.cc.includes(meKey) ? 'CC' : '';
            if (!role) continue;
            const r = e.shared ? { tab: e.tab, topic: e.topic, role, section: e.section } : { tab: e.tab, topic: e.topic, role };
            out[keyOf(r)] = r;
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
        const k = keyOf(d);
        if (d.to) out[k] = after[k];
        else delete out[k];
    }
    return out;
}

/** Differences between two myRoles results. @returns {Array<{tab, topic, from, to, section?}>} */
export function diffRoles(before, after) {
    const keys = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);
    const out = [];
    for (const k of keys) {
        const a = before && before[k];
        const b = after && after[k];
        const from = a ? a.role : '';
        const to = b ? b.role : '';
        if (from === to) continue;
        const { tab, topic, section } = a || b;
        out.push(section ? { tab, topic, from, to, section } : { tab, topic, from, to });
    }
    return out.sort((x, y) => (x.tab + x.topic + (x.section || '')).localeCompare(y.tab + y.topic + (y.section || '')));
}
