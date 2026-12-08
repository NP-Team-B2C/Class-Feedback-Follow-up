# Follow-ups Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Senders can follow up, automatically or by hand, with learners who haven't replied to the feedback email, as replies in the same Gmail thread.

**Architecture:** A pure module `lib/followups.js` works out each learner's state from their Gmail thread (sent? replied? follow-ups done? due?) and creates the next follow-up through the same `gmail` adapter runs use. Runs call it at the end when the person turned automatic follow-ups on; the new Follow-ups page calls it through the service worker. The team sheet records thread IDs (Drafted, column K) and each follow-up (new Follow-ups tab). Spec: `docs/superpowers/specs/2026-12-08-follow-ups-design.md`.

**Tech Stack:** Chrome MV3 extension, plain ES modules, Gmail REST API, Google Sheets API, `node --test`.

## Global Constraints

- No learner names or emails in the team sheet; thread IDs and Uplevel student IDs only.
- Drafts by default; follow-ups go out the way the person's first emails do (`personal.mode`).
- Automatic follow-ups off by default; default number 1; maximum 3; default wait 3 days.
- Gmail read-only scope is asked only when a person first uses follow-ups; runs without it keep working.
- The repo is public: no colleague names or real emails in tests or docs.

---

### Task 1: Sheet columns and Gmail adapter

**Files:** `lib/config.js`, `lib/sheet-model.js`, `lib/sheet.js`, `lib/google.js`, `lib/mime.js`, `lib/run.js`, `tests/run.test.js`, `tests/core.test.js`, `tests/fake-api.js`

**Interfaces (produces):**
- `TAB.followUps = 'Follow-ups'`, `HEADERS[TAB.followUps] = ['Key','Follow-up','Sender','Status','Gmail ID','Thread ID','Time']`; Drafted gains `'Thread ID'` (column K). `GMAIL_READ_SCOPE`.
- `DEFAULT_SETTINGS.followup_1_body … followup_3_body`; `FOLLOW_UP_PLACEHOLDERS` (first-email placeholders minus the two rating ones); `MAX_FOLLOW_UPS = 3`; `FOLLOW_UP_WINDOW_DAYS = 30`.
- `parseDrafted` → rows carry `threadId`; `parseFollowUps(values)` → `[{key, n, sender, status, gmailId, threadId, time, row}]`; `model.followUps`.
- `SheetStore.updateDrafted([{key, status, draftId, threadId}])` also writes K; `SheetStore.setThreadIds([{key, threadId}])` (my rows only); `SheetStore.addFollowUps(rows)`.
- `buildRawEmail({to, cc, subject, body, headers})`: extra headers (In-Reply-To, References).
- `gmail.createDraft(raw, threadId?)` and `gmail.sendMessage(raw, threadId?)` → `{id, threadId}`; `gmail.getThread(id)` → `{id, messages: [{id, labels, at, headers}]}` or `null` (404); `gmail.getDraft(id)` → `{threadId}` or `null`; `gmail.findSent(email, afterDate)` → `[{threadId, subject}]`.
- `allowGmailRead()` (interactive consent), `hasGmailRead()`.

- [ ] Write failing tests: first draft records its thread ID in K; Follow-ups tab is created on load; `buildRawEmail` writes extra headers.
- [ ] Implement; `node --test tests/*.test.js` passes.

### Task 2: Follow-up engine

**Files:** create `lib/followups.js`, `tests/followups.test.js`

**Interfaces (produces):**
- `followUpPrefs(personal)` → `{auto, count, days, topics: 'all' | string[]}` (`'Tab'` or `'Tab › Topic'`).
- `threadState(thread, me)` → `{state: 'not-sent'|'deleted'|'replied'|'bounced'|'draft-waiting'|'waiting', followUpsDone, lastSentAt, first: {subject, to, cc}, lastMessageId, references}`.
- `nextFollowUp(st, prefs, now, {force})` → `{n, due, dueAt, done}`.
- `inMyTopics(row, topics, index)`.
- `followUps({store, gmail, uplevel, me, personal, model?, now, keys?, force?, create, shouldStop, onProgress, sleep})` → `{list: [learner status], created: [], failed: [], problems: [], needsPermission}`; with `create: false` it only reports (the page's Check for replies).

- [ ] Failing tests: each thread state; auto-reply ignored; bounce; due rule counts days from *sent*; chain of 2 follow-ups needs a sent follow-up 1 and no reply; manual (`force`) skips the wait but never a replied learner or one at the limit; topic filter; reply draft has `Re:` subject, In-Reply-To, References, the first email's Cc, thread ID; old row found by draft lookup, then by Sent search, and K written; unknown placeholder stops with a reason; Stop.
- [ ] Implement; tests pass.

### Task 3: Automatic follow-ups in runs

**Files:** `lib/run.js`, `background.js`, `tests/run.test.js`

- `runOnce` deps add `canReadGmail`; after drafting (no early return), when `followUpPrefs(personal).auto`: `summary.followUps = await followUps({... create: true})`, or `{needsPermission: true}` without the scope. Errors there go to `summary.followUps.error`, not `summary.error`.
- Service worker: passes `canReadGmail`; messages `followups:list` and `followups:send {keys}` (uses the run lock and progress).

- [ ] Failing tests: a run with auto on creates due follow-ups and reports them; off → none; no permission → `needsPermission`.
- [ ] Implement; tests pass.

### Task 4: Pages

**Files:** create `ui/page-followups.js`; modify `dashboard.js`, `ui/page-settings.js`, `ui/page-email.js`, `ui/page-overview.js`, `ui/page-activity.js`, `ui/kit.js` (reply icon), `ui.css`

- Follow-ups page: Allow follow-ups card; counts; filter by tab/topic; groups (Due now, Waiting, Draft not sent, Replied, Done); tick + Follow up now; Check for replies; Open in Gmail.
- Settings: Follow-ups group (auto toggle, 1/2/3, days, topics).
- Email: tabs First email / Follow-up 1–3; follow-up subject shown as "Re: …", not editable.
- Overview/Activity: follow-ups in the last-run summary.

- [ ] Browser check with a fake sheet and fake Gmail: every screen, no page errors, screenshots reviewed.

### Task 5: Docs and version

- README, SETUP (reconnect for follow-ups), TESTING (follow-up test); version 0.7.0.
