// The Google Sheets calls SheetStore needs (see lib/sheet.js), for the team sheet.
import { googleCall, SHEETS } from './google-request.js';

export const sheetsApi = {
    async meta(id) {
        const j = await googleCall(`${SHEETS}/${encodeURIComponent(id)}?fields=properties.title,sheets.properties(title,sheetId)`);
        return { title: j.properties.title, sheets: j.sheets.map((s) => ({ title: s.properties.title, sheetId: s.properties.sheetId })) };
    },
    async batchGet(id, ranges) {
        const p = new URLSearchParams({ majorDimension: 'ROWS', valueRenderOption: 'FORMATTED_VALUE' });
        ranges.forEach((r) => p.append('ranges', r));
        const j = await googleCall(`${SHEETS}/${encodeURIComponent(id)}/values:batchGet?${p}`);
        return (j.valueRanges || []).map((v) => ({ range: v.range, values: v.values || [] }));
    },
    async append(id, range, rows) {
        await googleCall(`${SHEETS}/${encodeURIComponent(id)}/values/${encodeURIComponent(range)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
            method: 'POST', body: JSON.stringify({ values: rows }),
        });
    },
    async updateValues(id, data) {
        await googleCall(`${SHEETS}/${encodeURIComponent(id)}/values:batchUpdate`, {
            method: 'POST', body: JSON.stringify({ valueInputOption: 'RAW', data }),
        });
    },
    async create(title, tabTitles) {
        const j = await googleCall(SHEETS, {
            method: 'POST',
            body: JSON.stringify({ properties: { title }, sheets: tabTitles.map((t) => ({ properties: { title: t } })) }),
        });
        return j.spreadsheetId;
    },
    async addSheets(id, titles) {
        await googleCall(`${SHEETS}/${encodeURIComponent(id)}:batchUpdate`, {
            method: 'POST', body: JSON.stringify({ requests: titles.map((t) => ({ addSheet: { properties: { title: t } } })) }),
        });
    },
    /** Rename a tab (it keeps its place, contents and formatting). */
    async renameSheet(id, from, to) {
        const meta = await this.meta(id);
        const s = meta.sheets.find((x) => x.title === from);
        if (!s) throw new Error(`There's no tab called “${from}”. Refresh and try again.`);
        await googleCall(`${SHEETS}/${encodeURIComponent(id)}:batchUpdate`, {
            method: 'POST', body: JSON.stringify({ requests: [{ updateSheetProperties: { properties: { sheetId: s.sheetId, title: to }, fields: 'title' } }] }),
        });
    },
    /** Bold, frozen header rows; only the tabs named in `titles` when given. */
    async formatHeaders(id, titles = null) {
        const meta = await this.meta(id);
        const requests = meta.sheets.filter((s) => !titles || titles.includes(s.title)).flatMap((s) => [
            { updateSheetProperties: { properties: { sheetId: s.sheetId, gridProperties: { frozenRowCount: 1 } }, fields: 'gridProperties.frozenRowCount' } },
            { repeatCell: { range: { sheetId: s.sheetId, startRowIndex: 0, endRowIndex: 1 }, cell: { userEnteredFormat: { textFormat: { bold: true } } }, fields: 'userEnteredFormat.textFormat.bold' } },
            { autoResizeDimensions: { dimensions: { sheetId: s.sheetId, dimension: 'COLUMNS', startIndex: 0, endIndex: 5 } } },
        ]);
        await googleCall(`${SHEETS}/${encodeURIComponent(id)}:batchUpdate`, { method: 'POST', body: JSON.stringify({ requests }) });
    },
};
