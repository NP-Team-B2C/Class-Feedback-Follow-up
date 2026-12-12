// Gmail for the person using this Chrome: feedback emails as drafts (or sent, if they chose that),
// and for follow-ups, the threads of those emails. Never the text of anyone's messages.
import { googleCall, orNull } from './google-request.js';

const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me';
const headersOf = (m) => Object.fromEntries(((m.payload && m.payload.headers) || []).map((h) => [h.name.toLowerCase(), h.value]));
// What follow-ups read of each message: who, when, threading and auto-reply markers
const THREAD_HEADERS = ['From', 'To', 'Cc', 'Subject', 'Message-ID', 'References', 'Auto-Submitted', 'X-Autoreply', 'X-Autorespond', 'Precedence'];

export const gmail = {
    /** A draft in this person's Gmail (in a thread, for a follow-up). @returns {{id, threadId}} id: the draft's */
    async createDraft(raw, threadId) {
        const j = await googleCall(`${GMAIL}/drafts`, {
            method: 'POST', body: JSON.stringify({ message: threadId ? { raw, threadId } : { raw } }),
        });
        return { id: j.id, threadId: (j.message && j.message.threadId) || threadId || '' };
    },
    /** For someone who chose sending: the email goes from their Gmail straight away. @returns {{id, threadId}} */
    async sendMessage(raw, threadId) {
        const j = await googleCall(`${GMAIL}/messages/send`, {
            method: 'POST', body: JSON.stringify(threadId ? { raw, threadId } : { raw }),
        });
        return { id: j.id, threadId: j.threadId || threadId || '' };
    },

    // ---- Follow-ups: need the Gmail read permission (allowGmailRead) ----

    /** A thread's messages: labels (SENT, DRAFT…), time, and the headers follow-ups use. null if it's gone. */
    async getThread(threadId) {
        const p = new URLSearchParams({ format: 'metadata' });
        THREAD_HEADERS.forEach((h) => p.append('metadataHeaders', h));
        const j = await orNull(() => googleCall(`${GMAIL}/threads/${encodeURIComponent(threadId)}?${p}`));
        if (!j) return null;
        return {
            id: j.id,
            messages: (j.messages || []).map((m) => ({ id: m.id, labels: m.labelIds || [], at: Number(m.internalDate) || 0, headers: headersOf(m) })),
        };
    },
    /** The thread of a draft that still exists (not sent yet). null once it's sent or deleted. */
    async getDraft(draftId) {
        const j = await orNull(() => googleCall(`${GMAIL}/drafts/${encodeURIComponent(draftId)}?format=minimal`));
        return j ? { threadId: (j.message && j.message.threadId) || '' } : null;
    },
    /** Feedback emails this person sent to an address since a date (YYYY-MM-DD), newest first: [{threadId, subject, at}] */
    async findSent(email, afterDate) {
        const q = `in:sent to:${email}${afterDate ? ` after:${afterDate.replace(/-/g, '/')}` : ''}`;
        const j = await googleCall(`${GMAIL}/messages?${new URLSearchParams({ q, maxResults: '10' })}`);
        const out = [];
        for (const m of j.messages || []) {
            const full = await googleCall(`${GMAIL}/messages/${encodeURIComponent(m.id)}?format=metadata&metadataHeaders=Subject`);
            out.push({ threadId: m.threadId, subject: headersOf(full).subject || '', at: Number(full.internalDate) || 0 });
        }
        return out;
    },
};
