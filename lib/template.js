import { PLACEHOLDERS } from './config.js';

/** Placeholders used in the template that the extension doesn't know. Empty = fine. */
export function checkTemplate(subject, body) {
    const used = [...`${subject}\n${body}`.matchAll(/\{([a-z_]+)\}/g)].map((m) => m[1]);
    return [...new Set(used.filter((k) => !PLACEHOLDERS.includes(k)))];
}

export const fillTemplate = (text, values) => String(text).replace(/\{([a-z_]+)\}/g, (_, k) => values[k] ?? '');
