// Builds the plain-text email that Gmail's API takes as `raw` (base64url, RFC 2822).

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

/**
 * @param {{to: string[], cc: string[], subject: string, body: string}} email
 * @returns {string} base64url message for gmail users.drafts.create
 */
export function buildRawEmail({ to, cc = [], subject, body }) {
    const lines = [`To: ${to.map(headerSafe).join(', ')}`];
    if (cc.length) lines.push(`Cc: ${cc.map(headerSafe).join(', ')}`);
    lines.push(
        `Subject: ${encodeHeader(headerSafe(subject))}`,
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset="UTF-8"',
        'Content-Transfer-Encoding: base64',
    );
    const crlfBody = String(body).replace(/\r?\n/g, '\r\n');
    const message = `${lines.join('\r\n')}\r\n\r\n${wrap(utf8Base64(crlfBody))}`;
    return utf8Base64(message).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
