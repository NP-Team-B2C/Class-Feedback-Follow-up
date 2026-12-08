// Builds the email that Gmail's API takes as `raw` (base64url, RFC 2822).
// It carries the body twice: as plain text, and as simple HTML that Gmail shows and edits like an
// email typed in Gmail. Plain text alone gets hard-wrapped by Gmail at about 70 characters, which
// breaks lines in the middle of sentences.

function utf8Base64(text) {
    const bytes = new TextEncoder().encode(text);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(bin);
}

const isAscii = (s) => /^[\x20-\x7e]*$/.test(s);
const headerSafe = (s) => String(s).replace(/[\r\n]+/g, ' ');
const encodeHeader = (s) => (isAscii(s) ? s : `=?UTF-8?B?${utf8Base64(s)}?=`);
const wrap = (s, n = 76) => s.replace(new RegExp(`(.{${n}})`, 'g'), '$1\r\n').replace(/\r\n$/, '');
const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// A line starting with "• " or "- " is a bullet
const BULLET = /^\s*[•-]\s+/;

/**
 * The body as HTML, laid out the way Gmail lays out what you type: one block per line, an empty
 * line as a blank block, and bullet lines as a list (so a long bullet wraps under its own text).
 */
export function bodyHtml(text) {
    const out = [];
    let items = null;
    const endList = () => {
        if (items) out.push(`<ul style="margin:0;padding-left:24px">${items.join('')}</ul>`);
        items = null;
    };
    for (const line of String(text).replace(/\r\n?/g, '\n').split('\n')) {
        const bullet = line.match(BULLET);
        if (bullet) {
            (items ||= []).push(`<li>${escapeHtml(line.slice(bullet[0].length))}</li>`);
            continue;
        }
        endList();
        out.push(line.trim() ? `<div>${escapeHtml(line)}</div>` : '<div><br></div>');
    }
    endList();
    return `<div dir="ltr">${out.join('')}</div>`;
}

/**
 * @param {{to: string[], cc: string[], subject: string, body: string, headers?: Object<string, string>}} email
 *   headers: extra ones, e.g. In-Reply-To and References for a reply in the learner's thread
 * @returns {string} base64url message for gmail users.drafts.create
 */
export function buildRawEmail({ to, cc = [], subject, body, headers = {} }) {
    // "=_" can't occur in base64 content, so the boundary never clashes with a part
    const boundary = `=_cff_${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
    const lines = [`To: ${to.map(headerSafe).join(', ')}`];
    if (cc.length) lines.push(`Cc: ${cc.map(headerSafe).join(', ')}`);
    lines.push(`Subject: ${encodeHeader(headerSafe(subject))}`);
    for (const [k, v] of Object.entries(headers)) if (v) lines.push(`${k}: ${headerSafe(v)}`);
    lines.push(
        'MIME-Version: 1.0',
        `Content-Type: multipart/alternative; boundary="${boundary}"`,
    );
    const part = (type, content) => [
        `--${boundary}`,
        `Content-Type: ${type}; charset="UTF-8"`,
        'Content-Transfer-Encoding: base64',
        '',
        wrap(utf8Base64(content)),
    ].join('\r\n');
    const plain = String(body).replace(/\r?\n/g, '\r\n');
    const message = [
        lines.join('\r\n'),
        '',
        part('text/plain', plain),
        part('text/html', bodyHtml(body)),
        `--${boundary}--`,
        '',
    ].join('\r\n');
    return utf8Base64(message).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
