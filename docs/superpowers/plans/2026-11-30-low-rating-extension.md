# Low-rating outreach extension: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:subagent-driven-development
> (recommended) or superpowers:executing-plans to carry out this plan task by task.
> Steps use checkbox (`- [ ]`) syntax. This plan is being carried out inline in the
> session that wrote it, at the user's request ("proceed with building it"). The code
> in the repo is the source of truth for each step.

**Goal:** A Chrome extension (Manifest V3). Each team member's Chrome creates Gmail drafts
to learners who rated a class low, routed through a shared Google Sheet of topic Senders
and CC lists.

**Architecture:**
- Pure logic lives in `lib/` as ES modules and is tested with `node --test`.
- Chrome- and network-specific code (`lib/google.js`, `lib/sites.js`) sits behind small
  interfaces that the run orchestrator (`lib/run.js`) receives as parameters. That lets
  the whole run be tested in Node with fakes.
- The service worker (`background.js`) schedules and runs.
- `popup` and `dashboard` are plain HTML/JS pages.

**Tech stack:** Chrome MV3, vanilla JS ES modules, Google Sheets API v4, Gmail API v1,
`chrome.identity.launchWebAuthFlow`, Node 24 built-in test runner (no npm dependencies).

## Global constraints

- Low rating: overall average below 4, or any question rated 3 or lower. Both are team settings.
- One email per learner per class. Dedupe key: `studentId|classDate|className`.
- The sheet stores Uplevel student IDs only. Learner names and emails are never written to the sheet.
- Drafts only: nothing is sent.
- The topic decides. Cohort is only a hint, and clashing topics are decided per class name.
- Schedule: Monday 10:00 and Friday 12:00 IST. Missed runs catch up when Chrome is next open.
- Metabase question 600 columns used:
  - "Topic Name", "Class Name", "submit_date", "student_url", "cohort", "overall_average";
  - the five questions: "Did you find the content relevant?",
    "Please rate the speaker on knowledge", "Please rate the speaker on teaching skills.",
    "Was the session interactive?", "Were all your questions addressed?".
- Uplevel learner lookup: `GET /api/v1/pii/?entity=student&id=<id>&info_type=name%2Cemail`
  returns `{data:{name,email}}`.

## File map

| File | Responsibility |
|---|---|
| `manifest.json` | MV3 manifest, fixed `key`, permissions |
| `lib/config.js` | Constants: URLs, question id, columns, question labels, default settings and template, system tab names, Google scopes, client id |
| `lib/text.js` | `norm`, `normKey`, `isEmail`, `splitEmails`, `firstName`, `joinWords`, `prettyDate`, `addDays`, `istToday` |
| `lib/ratings.js` | `rowsToObjects`, `missingColumns`, `findLow`, `cohortsByClass` |
| `lib/sheet-model.js` | `parseProgramTab`, `buildTopicIndex`, `parseDecisions`, `parseDrafted`, `parseSettings`, `parseUnplaced`, `isProgramTab` |
| `lib/routing.js` | `route(item, index, decisions)` |
| `lib/claims.js` | `takenKeys(drafted, now)`, `winners(drafted, keys, me, now)` |
| `lib/template.js` | `checkTemplate`, `fillTemplate` |
| `lib/mime.js` | `buildRawEmail({to, cc, subject, body})` → base64url |
| `lib/schedule.js` | `slotTimes`, `nextSlot`, `lastSlot` (IST) |
| `lib/sheet.js` | `SheetStore`: load the team sheet, append or update rows, change log, create the team sheet from the seed |
| `lib/run.js` | `runOnce(deps)`: the whole run with injected dependencies |
| `lib/google.js` | Google sign-in, token refresh, Sheets and Gmail REST calls (Chrome only) |
| `lib/sites.js` | Metabase and Uplevel calls with the person's logins (direct fetch, tab fallback) |
| `background.js` | Alarms, catch-up, run lock, messages, notifications |
| `popup.html/js`, `dashboard.html/js`, `ui.css` | User interface |
| `apps-script/ChangeLog.gs` | Logs direct sheet edits |
| `seed/topics.json` | Topic placement (produced by the research helper) |
| `tools/make-key.js` | One-time: generate the manifest key and print the extension ID |
| `tests/*.test.js` | Unit and run-flow tests |
| `docs/SETUP.md`, `README.md` | Setup and usage |

## Tasks

### Task 1: Scaffold and fixed ID
- [ ] `package.json` (`"type": "module"`, `"test": "node --test tests/"`), `.gitignore`.
- [ ] `tools/make-key.js`: RSA-2048 key pair, SPKI DER → base64 for `manifest.key`. The ID is
      the first 32 hex characters of SHA-256(DER), mapped 0-f → a-p. The private key is
      discarded (not needed for unpacked installs).
- [ ] `manifest.json` with the key, permissions `storage alarms identity notifications scripting tabs`,
      host permissions for Metabase, Uplevel, `https://www.googleapis.com/*`,
      `https://sheets.googleapis.com/*`, `https://gmail.googleapis.com/*`.
      Background service worker of type module; popup; options page = dashboard.
- [ ] Commit.

### Task 2: Text, ratings, template, MIME, schedule (pure), TDD
Tests first, in `tests/core.test.js`:
- `findLow`:
  - overall 3.8 counts as low;
  - overall 4.6 with one question = 3 counts as low, and the area label is collected;
  - overall 4.2 with all questions 4+ is not low;
  - null overall but a question = 2 is low;
  - two rows with the same key merge their areas;
  - a row without an `update_student/<id>` URL is counted as `noStudent`.
- `missingColumns` lists absent required columns.
- `cohortsByClass` counts cohorts per class name across all rows.
- `checkTemplate` rejects unknown `{placeholders}`. `fillTemplate` fills known ones.
- `buildRawEmail`: decoding it gives the To/Cc/Subject headers; a non-ASCII subject is
  RFC 2047 encoded; the body is UTF-8 base64; the output is base64url (no `+ / =`).
- `nextSlot`/`lastSlot`:
  - Sunday 2026-11-29 12:00 IST → next is Monday 2026-11-30 10:00 IST;
  - Monday 10:00:00 exactly → `lastSlot` is that moment;
  - Wednesday → last is Monday 10:00, next is Friday 12:00.
- `istToday` uses UTC+5:30 (2026-11-29T20:00Z is 2026-11-30 in IST).
- [ ] Run `npm test`: expect fails. Implement. Run: expect all pass. Commit.

### Task 3: Sheet model, routing, claims (pure), TDD
Tests first, in `tests/model.test.js`:
- `parseProgramTab`:
  - an "All topics" row gives section defaults;
  - a topic with a blank Sender inherits;
  - CC is the union of section and topic CC;
  - a duplicate topic in a tab gives a problem, and the first one wins;
  - an invalid email gives a problem and is ignored;
  - a Sender cell with two emails gives a problem and no Sender;
  - each row keeps its 1-based `row`.
- `buildTopicIndex` maps `normKey(topic)` → entries across tabs.
- `route`:
  - one tab → `routed`;
  - two tabs, no decision → `decide` with candidates;
  - two tabs with a decision → `routed` to the decided tab;
  - a decision naming a tab without the topic → `decide` plus a problem;
  - no tab → `unplaced`.
- `takenKeys`:
  - `drafted` is taken;
  - a fresh `claimed` (under 2 h) is taken;
  - a stale claim and `failed` are not taken.
- `winners`: the first live row per key wins. My key is lost if another person's earlier
  live row exists.
- [ ] Fail, implement, pass, commit.

### Task 4: SheetStore + run orchestrator, TDD with fakes
`SheetStore(api, spreadsheetId, me)`. The `api` interface (implemented by `lib/google.js`, faked in tests):
- `meta(id)` → `{sheets: [{title}]}`
- `batchGet(id, ranges)` → `[{range, values}]`
- `append(id, range, rows)`
- `updateValues(id, data)`
- `create(title)` → id
- `addSheets(id, titles)`
- `formatHeaders(id)`

Methods:
- `load()` → `{settings, tabs, index, decisions, drafted, unplaced, problems}`
- `addUnplaced(list)`
- `addPendingDecisions(list)`
- `decide(className, tab)`
- `claim(items)` → won items with their rows
- `updateDrafted(updates)`
- `setTopicCell(tab, row, topic, field, value)`, which checks the row still holds that topic
- `logChange(entries)`
- `static createFromSeed(api, seed, me)` → spreadsheetId

`runOnce({store, metabase, uplevel, gmail, me, personal, now, onProgress})` → summary.
Tests in `tests/run.test.js`, with an in-memory fake API plus fake Metabase/Uplevel/Gmail:
- a low rating on a topic where I'm Sender → one draft, Drafted row `drafted` with the
  draft id, CC excludes me and the learner;
- a topic with someone else as Sender → no draft; counted as `others`;
- a key already drafted → skipped;
- a clashing topic → a pending decision row is added once (and not duplicated on a second run);
- an unknown topic → an Unplaced row is added once;
- a learner with no email → no draft; the claim is marked `skipped: no email`;
- a Gmail failure → marked `failed: ...`; the next run retries it;
- a Metabase not-signed-in error → the run stops before claiming anything.
- [ ] Fail, implement, pass, commit.

### Task 5: Google and site clients (Chrome-only)
- `lib/google.js`:
  - `connect(interactive)` uses `launchWebAuthFlow` (implicit token, `prompt=none` +
    `login_hint` for silent refresh);
  - `me()` returns the userinfo;
  - `sheetsApi` implements the SheetStore `api` interface;
  - `gmail.createDraft(raw)`.
  - A 401 triggers one silent refresh, then the error "Reconnect Google".
- `lib/sites.js`: `onSite(origin, fn, args)` tries `fn(...args)` directly, then falls
  back to `chrome.scripting.executeScript` in a tab of that origin (it reuses an existing
  tab, or opens a background one and closes it after the run). It provides:
  - `metabase.check()`, `metabase.fetchDay(date)` (reads the card's date-filter ids once
    per run, uses the existing logic), `uplevel.check()`, `uplevel.lookup(id)`.
- [ ] Syntax check with `node --check`. Commit.

### Task 6: Background, popup, dashboard
- `background.js`:
  - a 15-minute `tick` alarm plus `onStartup`: if `lastSlot(now)` is later than the last
    scheduled run, auto-run is on and setup is complete, then run;
  - a run lock in `storage.session`;
  - messages `run`, `status`, `connect`, `createSheet`, `decide`, `setCell`;
  - a notification after a scheduled run.
- `popup`: connection status, Run now, last run, attention counts, Open dashboard.
- `dashboard` sections:
  - Setup: client id if not built in, Connect Google, sheet link or Create team sheet,
    Metabase/Uplevel checks, auto-run on/off;
  - My topics: pick a tab; per row and section: me as Sender, add me to CC, remove me, edit;
  - Decisions;
  - Last run;
  - Template: personal override and preview;
  - What changed for me: snapshot diff, recent change log entries naming me, problems,
    unplaced topics.
- [ ] Load-test the pages in Node for syntax. Commit.

### Task 7: Seed + Apps Script
- [ ] Check that `seed/topics.json` covers all 222 topics (test in `tests/seed.test.js`):
      valid shape, no duplicate topic within a tab, every owners.csv topic placed or unplaced.
- [ ] `apps-script/ChangeLog.gs`: `onEdit(e)` appends
      [time, editor email, tab, A1 range, oldValue, newValue, "sheet"], skipping the Change log tab itself.
- [ ] Commit.

### Task 8: Docs and final checks
- [ ] `docs/SETUP.md`:
  1. Google Cloud project (Internal consent screen; enable the Gmail and Sheets APIs; OAuth
     client of type Web application with redirect `https://<id>.chromiumapp.org/`); put
     the client id in `lib/config.js`.
  2. Load unpacked.
  3. Connect Google.
  4. Create team sheet, share it, paste the Apps Script.
  5. Each person claims topics.
  6. First test with Run now.
- [ ] `README.md`: what it does, the rules, customising.
- [ ] `npm test` all green; `node --check` on every JS file; commit.
