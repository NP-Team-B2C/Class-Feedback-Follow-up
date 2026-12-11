# New topics: place them from the extension

Date: 2026-12-11 · Status: approved and built (0.8.0)

## The problem

New programs launch every month, sometimes every week, with topic names no program tab has yet.
Since 2026-12-07 SprintUp classes (Claude Code, EM Leadership, Data Structures and Algorithms,
How Interviews Work…, Product Sense & Program Planning) have been rated, four of them low, and
nobody was emailed. Runs already add such topics to the **Unplaced topics** tab, but:

- the list only shows under Settings, and an Overview card points there;
- the only fix is editing the sheet by hand (add rows to a tab, or an Also matches name);
- there is no way to say "we don't send feedback emails for this topic", so those stay listed forever;
- a run looks back 7 days, so low ratings older than that are lost once the topic is placed.

## What it does

Anyone can deal with a new topic from the **Topics** page, and set up programs, sections and
topics ahead of time. A new topic stays highlighted for everyone until someone acts on it.

## Decisions made with the user

| Question | Decision |
|---|---|
| Where? | In the Topics page (not a separate page). |
| How far back are drafts made once a topic is placed? | Back to when it was first seen, for classes up to **30 days** old. |
| Does a new program record its cohorts? | **Yes.** The new-program form asks for the text cohort names contain (filled in from the cohorts seen, e.g. "SprintUp"), written to the Cohorts tab. |

## Words used

- **Program** = a tab of the team sheet (DSA, SwitchUp, later SprintUp…).
- **Section** = a group inside a program, with its own default Sender and CC (its "All topics" row).
- **New topic** = a topic name rated in Uplevel that no program lists (by its name or an Also
  matches name) and nobody has marked "No emails". Same as today's unplaced topic.

## Highlighting new topics (everyone, until someone acts)

The list comes from the shared sheet, so everyone with the extension sees the same thing.

- **Topics page:** a **New topics** item pinned at the top of the program list, with a count.
  When there are any, a banner on the Topics page says "N new topics aren't in any program" with
  a Review button.
- **Overview:** the existing "N topics not in any tab" card now opens Topics → New topics.
- **Toolbar popup:** a line "N new topics need a program", opening the same place.
- **Settings:** the old "Topics not in any tab" list is removed (it moved to Topics).

Each new topic shows: its name, the example class, cohorts seen, first seen date, the class dates
with low ratings (if any), and a warning when it had low ratings that nobody was emailed about.

## The four actions

Each new topic has a **Place** button. Topics can also be ticked and placed together (for
actions 1, 2 and 4), e.g. all SprintUp topics at once.

1. **Add to a program.** Pick a program, then a section, or type a new section name. Sender and
   CC: the section's (shown), or the topic's own. A new section gets an "All topics" row with
   the Sender and CC typed for it.
2. **New program.** Program name, first section name, the section's Sender and CC, and
   **Cohort names containing** (filled in with the words the main cohorts seen start with, e.g.
   "SprintUp" for "SprintUp PM & TPM Interview Prep…" and "SprintUp Interview Prep…"; a cohort
   with under a fifth of the learners, like a one-off mentor cohort, is ignored; can be edited
   or cleared). Creates the tab (same columns as the others), its "All topics"
   row, the topics, and a Cohorts row (text → program).
3. **Same as an existing topic** (a new Uplevel name for a topic we already have). Search the
   topics of every program and pick one. The new name is added to that topic's **Also matches**,
   so it gets that topic's Sender and CC. One topic at a time. Before anything is typed, the
   closest existing topics are suggested (names sharing words with the new one, Also matches
   names included), and a new topic whose name shares at least half its words with an existing
   topic shows **Looks like: …** in the list. The suggestion is only a hint: a person picks.
4. **No emails needed.** Optional reason. The topic leaves the list and goes to a collapsed
   **Not emailed** list under it, where anyone can **Undo**. Its low ratings are skipped silently
   (not reported as "topics not in any tab" in each run).

Checks before writing: a program name that already exists (any case), or is a system tab name;
a topic already in the chosen section; Sender and CC must be email addresses. A topic with no
Sender at all (none of its own and none on the section) is allowed, with the existing warning
that nobody gets its emails until someone takes it.

When the topic name is already listed in another program, the form says so: learners are then
routed by cohort (the Cohorts tab), as for any shared topic.

## Adding ahead of time

- **+ New program** under the program list: the same form as action 2, with topic names typed in
  (one per line) instead of picked.
- In a program: **+ New section** (name, Sender, CC) and **+ Add topic** on each section
  (topic name(s), own Sender and CC optional).
- If a typed name is a new topic waiting in the list, it is placed by this too.

## Drafting once a topic is placed

- **Recording dates.** While a topic is new, each run writes the class dates of its low ratings
  into the Unplaced row's new **Low ratings on** column (dates kept for 30 days).
- **Catch-up.** A run also reads every Unplaced row whose topic is now in a program (placed from
  the extension or by hand in the sheet). For each, its **catch-up days** are the dates in Low ratings on;
  rows with none recorded (empty: from before this version, or written by an older version) use
  every day from (First seen − lookback days) to the day it was placed (On), or to First seen when
  it was placed by hand, so the extra reading stops by itself. A new row with no low ratings says
  `none`. Days older than 30 days and days the run already covers are dropped. The run
  reads those extra days from Metabase but keeps **only the ratings of those topics**, then
  routes, claims and drafts them as usual, so nobody is emailed twice.
- **Who drafts.** As always, emails are made in the **Sender's** Gmail by the Sender's own run.
  After placing, if the person placing is the Sender of a topic that had low ratings, a dialog
  offers **Run now**. If someone else is the Sender, they get the existing "Your topics changed"
  notice, and their next run (scheduled or Run now) drafts them.
- The run summary says how many earlier days were checked for newly placed topics (Activity).

## In the sheet

- **Unplaced topics** gets four columns: `Topic | First seen | Example class | Cohorts seen |
  Note | Low ratings on | Status | By | On`. Status is blank (new), `Placed` or `No emails`.
  Rows are kept as a record. Older sheets get the header cells added on load.
- Adding topics or a section rewrites that program tab in one call (read fresh, rows inserted
  after the section's last row, or as a new section before "Older curriculum"), like the topic
  list update does. A new program is a new tab with the program header.
- Also matches: the name is added on a new line of the row's Also matches cell. The row is
  checked first, as Sender/CC edits are.
- Every action is written to the **Change log** tab (who, what, where).
- KYP topic list updates (`seed/topics.json`) never touch programs or topics the team added
  (already true of `lib/topic-sync.js`).

## Code

- `lib/sheet-model.js`: `parseUnplaced` reads the new columns; returns open topics, no-email
  topic keys, and placed rows with their catch-up dates.
- `lib/new-topics.js` (new, pure): rows to insert into a program tab, the cohort text shared by
  cohort names, catch-up days, merging Low ratings on dates, similar existing topics.
- `lib/sheet.js`: `addTopics`, `createProgram`, `addAlsoMatches`, `setUnplacedStatus`,
  `recordUnplacedDates`.
- `lib/run.js`: record dates for new topics; skip No-emails topics; catch-up days.
- `ui/page-new-topics.js` (new; `ui/page-topics.js` is already 400+ lines): New topics view,
  Place drawer, New program / New section / Add topic forms. `ui/page-topics.js` links to it from
  the program list and its section cards.
- `dashboard.js`: the operations; Overview card, popup line, Settings list removed.

## Testing

- Unit tests: parsing the new columns; inserting rows into a tab (existing section, new section,
  before Older curriculum); shared cohort text; catch-up days (30-day cap, rows without dates,
  days already covered).
- Store tests with the fake Sheets API: each action writes the expected cells and Change log rows.
- Run tests: a placed topic's older low ratings are drafted once; other topics on those days are
  not; No-emails topics are not reported; dates are recorded for new topics.
- By hand in Chrome (docs/TESTING.md): place one SprintUp topic in a test copy of the sheet.
