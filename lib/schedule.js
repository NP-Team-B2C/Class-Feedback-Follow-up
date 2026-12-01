// Scheduled run times, in India time. Each person picks their own (Settings → Schedule); without a
// choice, the team default (DEFAULT_SLOTS). A slot is {day, hour, minute}, where day is 0-6
// (Sunday = 0), 'weekdays' (Monday to Friday) or 'daily'.
import { IST_OFFSET_MS, DEFAULT_SLOTS } from './config.js';

const DAY_MS = 24 * 60 * 60 * 1000;

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** The day choices, in the order a person reads them: Monday first, then the repeating ones. */
export const DAY_CHOICES = [
    ...[1, 2, 3, 4, 5, 6, 0].map((d) => ({ value: d, label: DAY_NAMES[d] })),
    { value: 'weekdays', label: 'Every weekday (Mon–Fri)' },
    { value: 'daily', label: 'Every day' },
];

/** Does a slot's day include this day of the week (0-6)? */
export function onDay(slot, dow) {
    if (slot.day === 'daily') return true;
    if (slot.day === 'weekdays') return dow >= 1 && dow <= 5;
    return slot.day === dow;
}

/** A day as stored or chosen: '3' or 3 → 3; 'daily' and 'weekdays' as they are; anything else → null. */
export function parseDay(v) {
    if (v === 'daily' || v === 'weekdays') return v;
    const n = typeof v === 'number' ? v : (/^\d$/.test(String(v)) ? Number(v) : NaN);
    return Number.isInteger(n) && n >= 0 && n <= 6 ? n : null;
}

const dayOrder = (d) => (d === 'daily' ? -2 : d === 'weekdays' ? -1 : (d + 6) % 7);

/** Valid slots only, each once, in reading order (repeating days first, then Monday to Sunday, by time). */
export function cleanSlots(list) {
    const seen = new Set();
    const out = [];
    for (const s of Array.isArray(list) ? list : []) {
        if (!s) continue;
        const day = parseDay(s.day);
        const hour = Number(s.hour);
        const minute = Number(s.minute);
        if (day === null || !Number.isInteger(hour) || hour < 0 || hour > 23 || !Number.isInteger(minute) || minute < 0 || minute > 59) continue;
        const k = `${day}|${hour}|${minute}`;
        if (seen.has(k)) continue;
        seen.add(k);
        out.push({ day, hour, minute });
    }
    return out.sort((a, b) => dayOrder(a.day) - dayOrder(b.day) || a.hour - b.hour || a.minute - b.minute);
}

/** A person's run times: their own choice, else the team default. */
export function slotsOf(personal) {
    const own = cleanSlots(personal && personal.slots);
    return own.length ? own : DEFAULT_SLOTS;
}

/** Is this the team default (Mondays 10:00 and Fridays 12:00)? */
export const isDefaultSlots = (slots) => JSON.stringify(cleanSlots(slots)) === JSON.stringify(cleanSlots(DEFAULT_SLOTS));

export const timeText = (s) => `${String(s.hour).padStart(2, '0')}:${String(s.minute).padStart(2, '0')}`;

/** "Mondays 10:00 and Fridays 12:00", "Every weekday 09:30", "Every day 18:00" */
export function describeSlots(slots) {
    const words = cleanSlots(slots).map((s) => {
        const day = s.day === 'daily' ? 'Every day' : s.day === 'weekdays' ? 'Every weekday' : `${DAY_NAMES[s.day]}s`;
        return `${day} ${timeText(s)}`;
    });
    if (words.length <= 1) return words.join('');
    return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

/** Every slot moment from `fromMs` to `toMs` (inclusive), as UTC milliseconds. */
export function slotTimes(fromMs, toMs, slots) {
    const out = new Set();
    // Walk India-time calendar days covering the range
    const startDay = Math.floor((fromMs + IST_OFFSET_MS) / DAY_MS) - 1;
    const endDay = Math.floor((toMs + IST_OFFSET_MS) / DAY_MS) + 1;
    for (let day = startDay; day <= endDay; day++) {
        const dow = new Date(day * DAY_MS).getUTCDay();
        for (const s of slots) {
            if (!onDay(s, dow)) continue;
            const t = day * DAY_MS + (s.hour * 60 + s.minute) * 60000 - IST_OFFSET_MS;
            if (t >= fromMs && t <= toMs) out.add(t);
        }
    }
    return [...out].sort((a, b) => a - b);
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
