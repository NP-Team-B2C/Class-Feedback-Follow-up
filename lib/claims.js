// Who gets to draft a learner + class: the shared Drafted tab is the lock.
import { STALE_CLAIM_MS } from './config.js';

/** A row that still holds its key: a draft, a sent email, or a claim younger than STALE_CLAIM_MS. */
export function isLive(r, now) {
    if (r.status === 'drafted' || r.status === 'sent') return true;
    if (r.status === 'claimed') {
        const t = Date.parse(r.time);
        return !Number.isNaN(t) && now - t < STALE_CLAIM_MS;
    }
    return false;
}

/** Keys someone already has. */
export function takenKeys(drafted, now) {
    return new Set(drafted.filter((r) => isLive(r, now)).map((r) => r.key));
}

/**
 * After appending my claims and re-reading the tab: the keys I won, with my row number.
 * The first live row for a key wins (rows are in the order they were added).
 */
export function winners(drafted, myKeys, me, now) {
    const want = new Set(myKeys);
    const won = new Map();
    const decided = new Set();
    const meKey = me.toLowerCase();
    for (const r of drafted) {
        if (!want.has(r.key) || decided.has(r.key) || !isLive(r, now)) continue;
        decided.add(r.key);
        if (r.sender.toLowerCase() === meKey && r.status === 'claimed') won.set(r.key, r.row);
    }
    return won;
}
