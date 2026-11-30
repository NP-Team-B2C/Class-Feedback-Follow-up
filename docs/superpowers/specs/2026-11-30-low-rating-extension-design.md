# Low-rating outreach Chrome extension: design

Date: 2026-11-30
Status: approved in conversation, building

## Goal

Every Monday 10:00 IST and Friday 12:00 IST, each program team member's own Chrome
creates Gmail drafts, in their own Gmail, to learners who rated a live class low, with
the right colleagues CC'd. Each learner gets one email per class, from exactly one person.
Later the same setup can send automatically instead of drafting.

It runs in each person's normal Chrome profile using their own logins:
- **Metabase** (question 600, "Zoom poll answers - live classes"): the ratings;
- **Uplevel** (the same call as the eye icon on a student page): learner name and email;
- **Google**: Gmail drafts and one shared Google Sheet.

No Node, no Claude, no debug Chrome, no Metabase or Uplevel API keys.

## Who emails whom

**Low rating:** overall average below 4, or any of the five questions rated 3 or lower.
Both limits are team settings in the sheet.

**One Sender per topic.** The shared sheet has one tab per program group. Each tab lists
topics in sections. Every topic has exactly one **Sender**, whose Gmail gets the drafts, and
a **CC** list. A section has an "All topics" row: a topic with a blank Sender or CC
uses its section's value. This is the "apply to all" default.

**Routing a rating (topic first):**
1. Find the class's topic name in every program tab (case-insensitive, extra spaces ignored).
2. In exactly one tab: that tab decides.
3. In more than one tab (e.g. "Unsupervised Learning" is both a SwitchUp core class and an
   ML interview prep class): look up the **class name** in the Class decisions tab. If it
   has been decided, that tab decides. If not, the class becomes a pending decision. Every
   Sender of a candidate tab sees it in their extension, with the class name and the
   learners' cohorts as hints. The first answer is saved for everyone, is logged, and can
   be changed. Drafts for that class wait until it's decided.
4. In no tab: the topic is added to the Unplaced topics tab for someone to place.

The learner's cohort is only a hint. Question 600 shows one of a learner's cohorts at random
when they're enrolled in several programs, and SwitchUp learners attend ML interview prep
classes with their SwitchUp cohort.

**Deduplication.** The Drafted tab records every learner + class + date that has a draft,
and who made it. A run claims its rows first, then re-reads the tab. If someone else
claimed the same key first, it backs off. A claim older than 2 hours that never became a
draft counts as abandoned. Failed drafts are retried on the next run.

## The shared Google Sheet

Program tabs (agreed with the user). Columns: Section | Topic | Sender | CC | Notes.
- DSA (US and India sections), System Design (US, India), Careers (US, India)
- IP Domain - <domain>, one per interview prep domain (domain topics only)
- Agentic - Pro-code (SWE; also Data Engineering and AI Engineering), Agentic - Low-code (EM),
  Agentic - No-code (PM/TPM), Agentic Interview Prep (all agentic tracks)
- India - Transformative GenAI (sections per track)
- FDE (sections per track)
- SwitchUp (Flagship ML and Advanced ML core modules only; their interview prep phase
  classes route to the interview prep tabs)
- No EdgeUP tab: EdgeUP topics live in the interview prep and agentic tabs.

System tabs (fixed names):
- **Class decisions**: Class name | Topic | Tab | Decided by | Decided at | Candidate tabs | Cohorts seen
- **Drafted**: Key | Student ID | Class date | Class name | Topic | Tab | Sender | Status | Gmail draft ID | Time
  (Uplevel student IDs only; no learner names or emails are stored in the sheet)
- **Unplaced topics**: Topic | First seen | Example class | Cohorts seen
- **Settings**: Key | Value (limits, lookback days, team email template)
- **Change log**: Time | Who | Tab | Where | Old | New | Via (extension / sheet)

Any tab not in the system list is a program tab. New program tabs can be added by copying
the layout.

**Editing.** Anyone with edit access can change anything, from the extension or the sheet.
- The extension logs its own edits to the Change log.
- A small Apps Script attached to the sheet (simple `onEdit` trigger, pasted once) logs
  direct edits: who, when, which cell, old value and new value. Google's own version
  history is the backup, for example for multi-cell pastes, where old values aren't available.
- The extension reads the sheet fresh on every run and every time its pages open, so direct
  edits take effect immediately.
- Each person's extension remembers the topics they were Sender or CC on last time, and
  shows "what changed for you" when that changes, however it changed.
- Problems are flagged rather than guessed: a topic listed twice in a tab, an invalid
  email, a Sender cell with two emails, or a class decision naming a tab that doesn't
  have the topic.

**Seeding.** `seed/topics.json` places the 222 topics from the last 180 days into tabs,
using the KYPs. Anything uncertain goes to Unplaced topics. The first person clicks
**Create team sheet** in the extension, which builds the sheet with all tabs, then shares
it with the team.

## A run

Triggered by the schedule (chrome.alarms), **Run now**, or Chrome starting after a missed run.
1. Read the sheet: program tabs, class decisions, Drafted, Settings.
2. Fetch question 600 one day at a time for the last `lookback_days` (default 7), up to yesterday.
   One day per request stays well under Metabase's 2,000-row cap, and hitting the cap is reported.
3. Keep low ratings. Group them by student ID + date + class name, collecting the low areas.
4. Route each one. Keep those whose Sender is me and that aren't in Drafted.
   Record new pending decisions and unplaced topics in the sheet.
5. Claim the keys in Drafted, re-read, and keep only the ones I won.
6. Look up name and email on Uplevel (150 ms apart).
7. Create the Gmail drafts (To learner, CC list minus me and the learner).
   Mark them drafted, or failed with the reason.
8. Save a summary: drafts created, skipped (with reasons), pending decisions, unplaced
   topics and problems. Show a Chrome notification.

Email: one team template in Settings; each person can override it in their extension.
Placeholders: {first_name} {full_name} {class_name} {class_date} {topic} {low_areas}
{sender_name}. {sender_name} defaults to the person's Google name.

## Extension pieces

- `manifest.json` (MV3) with a fixed `key`, so the extension ID is the same for everyone.
  Permissions: storage, alarms, identity, notifications, scripting, tabs. Host access:
  metabase.interviewkickstart.com, uplevel.interviewkickstart.com and the Google APIs.
- `lib/` pure logic (testable in Node): rating filter, grouping, routing, sheet parsing
  and validation, template filling, schedule maths, email (MIME) building.
- `lib/sites.js`: calls Metabase and Uplevel with the person's logins. It tries a direct
  fetch from the extension first. If the site doesn't see the login there, it runs the same
  fetch inside a tab of that site (an existing tab, or a background tab it opens and closes).
- `lib/google.js`: sign-in through `chrome.identity.launchWebAuthFlow`. The token is
  refreshed silently, so scheduled runs need no clicks. Gmail drafts and Sheets read/write.
  Scopes: gmail.compose, spreadsheets, userinfo.email, userinfo.profile.
- `background.js`: schedule, runs, notifications.
- `popup.html`: status of the four connections, Run now, last run summary, counts needing attention.
- `dashboard.html`: Setup, My topics (claim sections or topics, edit Sender/CC),
  Decisions, Last run, Template, What changed for me.
- `apps-script/ChangeLog.gs`: the sheet's edit logger.
- `docs/SETUP.md`: the one-time Google Cloud setup (Internal app, OAuth client of type
  "Web application" with redirect `https://<extension-id>.chromiumapp.org/`), sheet
  creation, and installing the extension (Developer mode → Load unpacked).

## Errors

- Not signed in to Metabase or Uplevel: the run stops with "Sign in to Metabase/Uplevel in
  this Chrome", plus a notification. Nothing is claimed.
- Google token expired and silent refresh fails: "Reconnect Google" button.
- Question 600 missing a column, or its date filters changed: the run stops, naming what changed.
- A learner with no valid email on Uplevel: skipped, the claim is released, listed in the summary.
- One draft failing doesn't stop the others.

## Testing

- Node unit tests (`node --test`) for everything in `lib/` that doesn't need Chrome.
- Manual end-to-end with one Sender on one tab, using **Run now** on a past week, then
  checking the drafts in Gmail and the rows in the Drafted tab.

## Drafts or send (added 2026-11-30)

Each person chooses in Setup: **drafts** (default) or **send straight away**, for the topics
they're Sender for.
- Sending uses Gmail `messages.send`, which the `gmail.compose` permission already covers,
  so nobody has to reconnect.
- Sent emails are recorded in Drafted as status `sent` with the Gmail message id. That counts
  as done for deduplication, exactly like `drafted`.
- Safeguards: turning sending on asks for confirmation, and so does Run now while sending is on.
  The popup and Runs page show the mode, and the summary and notification say "sent".

## Later (not in this build)

- Adding the class's own scheduled cohort to question 600, to place clashing topics without asking.
