import { PLACEHOLDERS, DEFAULT_SETTINGS, OLD_DEFAULT_SUBJECTS } from './config.js';

/** A subject still on an earlier default gets the current one; anything else is kept as written */
export const currentSubject = (subject) => (OLD_DEFAULT_SUBJECTS.includes(String(subject ?? '').trim()) ? DEFAULT_SETTINGS.subject : subject);

/** Placeholders used in the template that the extension doesn't know. Empty = fine. */
export function checkTemplate(subject, body) {
    const used = [...`${subject}\n${body}`.matchAll(/\{([a-z_]+)\}/g)].map((m) => m[1]);
    return [...new Set(used.filter((k) => !PLACEHOLDERS.includes(k)))];
}

export const fillTemplate = (text, values) => String(text).replace(/\{([a-z_]+)\}/g, (_, k) => values[k] ?? '');
