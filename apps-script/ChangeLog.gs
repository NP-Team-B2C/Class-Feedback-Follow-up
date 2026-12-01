/**
 * Class Feedback Follow-up: logs direct edits of the team sheet in its "Change log" tab.
 *
 * Install once (whoever owns the sheet):
 *   Extensions → Apps Script → replace everything with this file → Save.
 * That's all: Google runs onEdit by itself after every edit someone makes in the sheet.
 * Edits made by the extension are logged by the extension itself (marked "extension").
 *
 * For multi-cell edits (paste, fill-down) Google doesn't provide the old values; use
 * File → Version history in the sheet to see those.
 */
var LOG_TAB = 'Change log';
var MAX_TEXT = 500;

function onEdit(e) {
  if (!e || !e.range) return;
  var sheet = e.range.getSheet();
  var tab = sheet.getName();
  if (tab === LOG_TAB) return;
  var log = e.source.getSheetByName(LOG_TAB);
  if (!log) return;

  var who = '';
  try { who = (e.user && e.user.getEmail && e.user.getEmail()) || Session.getActiveUser().getEmail(); } catch (err) { who = ''; }

  var single = e.range.getNumRows() === 1 && e.range.getNumColumns() === 1;
  var row = e.range.getRow();
  var where;
  if (single && row > 1) {
    var header = String(sheet.getRange(1, e.range.getColumn()).getDisplayValue() || '');
    var label = String(sheet.getRange(row, 2).getDisplayValue() || sheet.getRange(row, 1).getDisplayValue() || '');
    where = 'Row ' + row + (label ? ', ' + label : '') + (header ? ': ' + header : '');
  } else {
    where = e.range.getA1Notation();
  }

  var oldValue, newValue;
  if (single) {
    oldValue = e.oldValue === undefined ? '' : String(e.oldValue);
    newValue = String(e.range.getDisplayValue());
  } else {
    oldValue = '(several cells; see File → Version history)';
    newValue = e.range.getDisplayValues().map(function (r) { return r.join(' | '); }).join(' / ');
  }

  log.appendRow([new Date().toISOString(), String(who || '(unknown)').toLowerCase(), tab, where, cut(oldValue), cut(newValue), 'sheet']);
}

function cut(s) {
  s = String(s);
  return s.length > MAX_TEXT ? s.slice(0, MAX_TEXT - 1) + '…' : s;
}
