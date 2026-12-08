// In-memory Gmail: drafts and messages in threads, shaped like lib/google.js's gmail adapter.
// Tests move time with `now`, send drafts with send(), and answer as the learner with reply().

const decode = (raw) => Buffer.from(raw.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');

/** The top headers of a raw message, lowercase names */
export function headersOfRaw(msg) {
    const head = msg.split('\r\n\r\n')[0];
    const out = {};
    for (const line of head.split('\r\n')) {
        const i = line.indexOf(':');
        if (i > 0) out[line.slice(0, i).toLowerCase()] = line.slice(i + 1).trim();
    }
    return out;
}

export class FakeGmail {
    constructor(me, now = 0) {
        this.me = me;
        this.now = now;
        this.threads = new Map(); // id → [{id, labels, at, headers, raw, draftId}]
        this.drafts = new Map(); // draft id → {threadId, messageId}
        this.n = 0;
        this.calls = [];
    }

    add(threadId, m) {
        if (!this.threads.has(threadId)) this.threads.set(threadId, []);
        this.threads.get(threadId).push(m);
        return m;
    }

    message(raw, labels, threadId) {
        const k = ++this.n;
        const msg = decode(raw);
        const h = headersOfRaw(msg);
        const tid = threadId || `t${k}`;
        const m = this.add(tid, {
            id: `m${k}`, labels, at: this.now, raw: msg,
            headers: { from: this.me, to: h.to || '', cc: h.cc || '', subject: h.subject || '', 'message-id': `<m${k}@mail.gmail.com>`, references: h.references || '', 'in-reply-to': h['in-reply-to'] || '' },
        });
        return { m, tid, k };
    }

    async createDraft(raw, threadId) {
        this.calls.push(['createDraft', threadId || null]);
        const { m, tid, k } = this.message(raw, ['DRAFT'], threadId);
        const id = `r${k}`;
        m.draftId = id;
        this.drafts.set(id, { threadId: tid, messageId: m.id });
        return { id, threadId: tid };
    }

    async sendMessage(raw, threadId) {
        this.calls.push(['sendMessage', threadId || null]);
        const { m, tid } = this.message(raw, ['SENT'], threadId);
        return { id: m.id, threadId: tid };
    }

    /** The person sends a draft from Gmail */
    send(draftId, at = this.now) {
        const d = this.drafts.get(draftId);
        const m = this.threads.get(d.threadId).find((x) => x.id === d.messageId);
        m.labels = ['SENT'];
        m.at = at;
        this.drafts.delete(draftId);
    }

    /** The person deletes a draft in Gmail */
    discard(draftId) {
        const d = this.drafts.get(draftId);
        const left = this.threads.get(d.threadId).filter((x) => x.id !== d.messageId);
        if (left.length) this.threads.set(d.threadId, left); else this.threads.delete(d.threadId);
        this.drafts.delete(draftId);
    }

    /** Someone answers in the thread. headers: extra ones (e.g. auto-submitted) */
    reply(threadId, from, at = this.now, headers = {}) {
        const k = ++this.n;
        this.add(threadId, { id: `m${k}`, labels: ['INBOX'], at, headers: { from, subject: 'Re: …', 'message-id': `<m${k}@x>`, ...headers } });
    }

    /** A thread made outside this fake's record of draft ids (an email sent before thread IDs were kept) */
    forgetDrafts() { this.drafts.clear(); }

    async getThread(threadId) {
        this.calls.push(['getThread', threadId]);
        const msgs = this.threads.get(threadId);
        if (!msgs || !msgs.length) return null;
        return { id: threadId, messages: msgs.map((m) => ({ id: m.id, labels: [...m.labels], at: m.at, headers: { ...m.headers } })) };
    }

    async getDraft(draftId) {
        this.calls.push(['getDraft', draftId]);
        const d = this.drafts.get(draftId);
        return d ? { threadId: d.threadId } : null;
    }

    async findSent(email, afterDate) {
        this.calls.push(['findSent', email, afterDate]);
        const out = [];
        for (const [threadId, msgs] of this.threads) {
            for (const m of msgs) if (m.labels.includes('SENT') && m.headers.to.toLowerCase().includes(email.toLowerCase())) out.push({ threadId, subject: m.headers.subject, at: m.at });
        }
        return out.sort((a, b) => b.at - a.at);
    }

    /** Raw messages of a thread, oldest first */
    rawOf(threadId) { return (this.threads.get(threadId) || []).map((m) => m.raw); }
}
