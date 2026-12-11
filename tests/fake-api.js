// In-memory stand-in for the Google Sheets calls SheetStore makes (see lib/google.js).

function colToIndex(col) {
    let n = 0;
    for (const ch of col) n = n * 26 + (ch.charCodeAt(0) - 64);
    return n - 1;
}

/** The decoded content of one part (text/plain or text/html) of a message from buildRawEmail */
export function mailPart(msg, type = 'text/plain') {
    const at = msg.indexOf(`Content-Type: ${type};`);
    if (at < 0) return null;
    const start = msg.indexOf('\r\n\r\n', at) + 4;
    const end = msg.indexOf('\r\n--', start);
    return Buffer.from(msg.slice(start, end).replace(/\r\n/g, ''), 'base64').toString('utf8');
}

export function parseA1(range) {
    const m = range.match(/^'((?:[^']|'')+)'!([A-Z]+)(\d*)(?::([A-Z]+)(\d*))?$/);
    if (!m) throw new Error(`bad range ${range}`);
    return {
        title: m[1].replace(/''/g, "'"),
        c1: colToIndex(m[2]), r1: m[3] ? Number(m[3]) : 1,
        c2: colToIndex(m[4] || m[2]), r2: m[5] ? Number(m[5]) : (m[3] && !m[4] ? Number(m[3]) : Infinity),
    };
}

export class FakeSheetsApi {
    constructor(tabs = {}) {
        this.books = new Map();
        this.calls = [];
        if (Object.keys(tabs).length) this.books.set('sheet1', new Map(Object.entries(tabs).map(([t, v]) => [t, v.map((r) => [...r])])));
    }

    tab(title, id = 'sheet1') {
        const t = this.books.get(id).get(title);
        if (!t) throw new Error(`no tab ${title}`);
        return t;
    }

    async meta(id) {
        this.calls.push(['meta']);
        return { title: 'Team sheet', sheets: [...this.books.get(id).keys()].map((title, i) => ({ title, sheetId: i })) };
    }

    async batchGet(id, ranges) {
        this.calls.push(['batchGet', ranges.length]);
        return ranges.map((range) => {
            const a = parseA1(range);
            const rows = this.tab(a.title, id);
            const out = [];
            for (let r = a.r1; r <= Math.min(a.r2, rows.length); r++) {
                const row = rows[r - 1] || [];
                out.push(row.slice(a.c1, a.c2 + 1).map((v) => (v == null ? '' : String(v))));
            }
            return { range, values: out };
        });
    }

    async append(id, range, rows) {
        this.calls.push(['append', parseA1(range).title, rows.length]);
        const t = this.tab(parseA1(range).title, id);
        rows.forEach((r) => t.push(r.map((v) => (v == null ? '' : String(v)))));
    }

    async updateValues(id, data) {
        this.calls.push(['updateValues', data.length]);
        for (const { range, values } of data) {
            const a = parseA1(range);
            const t = this.tab(a.title, id);
            values.forEach((vals, i) => {
                const r = a.r1 + i;
                while (t.length < r) t.push([]);
                vals.forEach((v, j) => { t[r - 1][a.c1 + j] = v == null ? '' : String(v); });
            });
        }
    }

    async create(title, tabTitles) {
        const id = `sheet${this.books.size + 1}`;
        this.books.set(id, new Map(tabTitles.map((t) => [t, []])));
        return id;
    }

    async renameSheet(id, from, to) {
        const book = this.books.get(id);
        if (!book.has(from)) throw new Error(`There's no tab called “${from}”.`);
        // Rebuilt so the tab keeps its place
        const entries = [...book.entries()].map(([t, rows]) => [t === from ? to : t, rows]);
        book.clear();
        for (const [t, rows] of entries) book.set(t, rows);
    }

    async addSheets(id, titles) {
        for (const t of titles) this.books.get(id).set(t, []);
    }

    async formatHeaders() {}
}
