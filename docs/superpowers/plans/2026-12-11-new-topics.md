# New topics Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> Executed inline in the session that wrote it (the user asked to build straight away).

**Goal:** Let anyone place a new topic (add to a program, new program, same as an existing topic,
no emails) from the Topics page, keep new topics highlighted for everyone until handled, and
draft low ratings from before a topic was placed (up to 30 days back).

**Architecture:** The team sheet stays the only store. Pure helpers in `lib/new-topics.js`
(row insertion, cohort hint, catch-up days, dates cell, similar topics); `SheetStore` gets the
writes; `runOnce` records dates, skips No-emails topics and adds catch-up days; a new
`ui/page-new-topics.js` holds the New topics view and the Place drawer.

**Tech Stack:** Chrome MV3 extension, plain ES modules, Google Sheets REST, `node --test`.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-12-11-new-topics-design.md`.
- Catch-up: classes up to **30 days** old; only ratings of the placed topics are kept from the extra days.
- Unplaced topics header: `Topic | First seen | Example class | Cohorts seen | Note | Low ratings on | Status | By | On`.
- Status values exactly `Placed` and `No emails`. Low ratings on: dates `YYYY-MM-DD` joined by `, `, or `none`; empty = not known (rows from before this version).
- No learner names or emails in the sheet. Every write is logged in Change log.
- Version 0.8.0. Tests: `npm test`, no dependencies.

---

### Task 1: Unplaced model and pure helpers

**Files:**
- Modify: `lib/config.js` (HEADERS[TAB.unplaced], `UNPLACED_STATUS`, `CATCH_UP_DAYS = 30`)
- Modify: `lib/sheet-model.js` (`parseUnplaced(values, index)`)
- Create: `lib/new-topics.js`
- Test: `tests/new-topics.test.js`

**Interfaces (produces):**
- `parseUnplaced(values, index = new Map())` → `{ all, list, noEmails, placed, keys, noEmailKeys }`;
  each row `{topic, firstSeen, exampleClass, cohorts, note, lowDates: string[], datesKnown: bool, status, by, on, row}`.
  `list` = not in index and not No emails; `noEmails` = status No emails and not in index;
  `placed` = in index; `keys` = every row's normKey; `noEmailKeys` = keys of `noEmails`.
- `parseLowDates(text)` → `{known, dates}`; `mergeLowDates(text, newDates, today)` → cell text (or null when the cell is unknown and must stay empty).
- `catchUpDays(placed, {today, lookbackDays, covered: Set})` → `{list: string[], keys: Set<string>}`.
- `cohortHint(cohortTexts: string[])` → string.
- `insertTopicRows(values, {section, topics: [{topic, sender, cc}], sectionDefaults})` → rows; throws on a topic already in the section.
- `similarTopics(name, tabs, max = 3)` → `[{entry, score}]`, best first, score ≥ 0.34.

- [ ] Tests: parseUnplaced splits rows (open / No emails / placed; old 5-column rows); parseLowDates/mergeLowDates (none, unknown stays null, 30-day pruning, dedupe and sort); catchUpDays (dates known, legacy fallback from First seen − lookback, `setup` skipped, covered days and >30-day days dropped); cohortHint (SprintUp example ignores the one-learner mentor cohort; "Program - Batch" cut; empty); insertTopicRows (existing section, new section before Older curriculum, new section at end, duplicate throws, blank section = General); similarTopics (Knowledge Graphs → Pro-code topics, aliases count, no match → []).
- [ ] Run `npm test` → new tests fail; implement; run → pass. Commit.

### Task 2: Sheet writes

**Files:** Modify `lib/sheet.js`, `lib/google.js` (`formatHeaders(id, titles?)`), `tests/fake-api.js` if needed. Test: `tests/new-topics-store.test.js`.

**Interfaces (produces), all on `SheetStore`, each logs to Change log:**
- `addTopics(tab, section, topics, sectionDefaults = null)`: rewrites the tab via `insertTopicRows`.
- `createProgram({name, section, sender, cc, topics, cohortText})` → `{cohortAdded: bool, cohortExisting: string}`: validates name (blank, > 60 chars, existing tab in any case, system tab), adds the tab, header + All topics row + topics, Cohorts row unless that text already has one.
- `addAlsoMatches({tab, row, topic, section}, name)`: checks the row, adds the name on a new line of F.
- `setUnplacedStatus(topics, status, reason = '')`: G:I = status, me, IST date ('' clears); a reason is added to Note as `No emails: <reason>`.
- `setUnplacedDates(list: [{row, text}])`; `addUnplaced` writes A:F (with Low ratings on).
- `load()` passes the index to `parseUnplaced` and adds the header cells to old Unplaced tabs.

- [ ] Tests with `FakeSheetsApi`: each method's cells and Change log rows; createProgram refusals; addTopics into a section of a tab with Older curriculum; addAlsoMatches refuses a moved row; status set and cleared; load of an old 5-column Unplaced tab gets the header. Run → fail → implement → pass. Commit.

### Task 3: Runs

**Files:** Modify `lib/run.js`. Test: `tests/run.test.js`.

- Items routed `unplaced` whose key is in `noEmailKeys` are counted in `summary.notEmailed` and not reported in `unplacedLow`.
- `unplacedLow` entries carry `dates`; new Unplaced rows get Low ratings on (dates or `none`); open rows with known dates get new dates merged (`setUnplacedDates`).
- Catch-up: `catchUpDays(model.unplaced.placed, …)` days not in the run's dates are fetched, and only rows of `keys` are kept; `summary.catchUpDays`.
- `summary.newTopics` = open new topics after the run.

- [ ] Tests: dates recorded for a new topic (and `none` without low ratings); a placed topic with a 12-day-old low rating is drafted once, another topic's rating that day is not; legacy row fallback; No-emails topic not reported; a second run doesn't draft again. Fail → implement → pass. Commit.

### Task 4: Screens

**Files:** Create `ui/page-new-topics.js`; modify `ui/page-topics.js`, `dashboard.js`, `ui/page-overview.js`, `ui/page-settings.js`, `popup.js`, `background.js`, `ui.css`.

- Topics: pinned **New topics** item (count), banner, **+ New program**, **+ New section**, **+ Add topic** per section.
- New topics view: rows with tick boxes, Looks like hint, Place button; bulk bar; Not emailed list with Undo.
- Place drawer: modes Add to a program / New program / Same as a topic / No emails; typed-names mode for adding ahead of time.
- `ctx.ops.placeTopics(plan)`: store writes, mark Placed / No emails, reload, absorb own role change, then offer **Run now** when I'm the Sender of a topic with low ratings.
- Overview card and popup line open Topics → New topics; Settings list removed; badge text unchanged.

- [ ] `npm test` still passes; load the unpacked extension and check the screens (docs/TESTING.md). Commit.

### Task 5: Docs, version, push

- README (Topics in no tab → New topics; Customising row), docs/TESTING.md steps, `manifest.json` 0.8.0.
- [ ] `npm test` → all pass. Commit; push after the user's OK.
