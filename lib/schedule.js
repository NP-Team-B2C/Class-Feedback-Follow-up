// Scheduled run times, in India time. A slot is {day: 0-6 (Sunday = 0), hour, minute}.
import { IST_OFFSET_MS } from './config.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Every slot moment from `fromMs` to `toMs` (inclusive), as UTC milliseconds. */
export function slotTimes(fromMs, toMs, slots) {
    const out = [];
    // Walk India-time calendar days covering the range
    const startDay = Math.floor((fromMs + IST_OFFSET_MS) / DAY_MS) - 1;
    const endDay = Math.floor((toMs + IST_OFFSET_MS) / DAY_MS) + 1;
    for (let day = startDay; day <= endDay; day++) {
        const dow = new Date(day * DAY_MS).getUTCDay();
        for (const s of slots) {
            if (s.day !== dow) continue;
            const t = day * DAY_MS + (s.hour * 60 + s.minute) * 60000 - IST_OFFSET_MS;
            if (t >= fromMs && t <= toMs) out.push(t);
        }
    }
    return out.sort((a, b) => a - b);
}

/** The first slot strictly after `now`. */
export function nextSlot(now, slots) {
    return slotTimes(now + 1, now + 8 * DAY_MS, slots)[0];
}

/** The latest slot at or before `now`. */
export function lastSlot(now, slots) {
    const list = slotTimes(now - 8 * DAY_MS, now, slots);
    return list[list.length - 1];
}
