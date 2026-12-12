# Class Feedback Follow-up (Chrome extension)

When learners rate a live class low, this extension writes them a personal "what went
wrong?" email from **your own Gmail**, with your colleagues on that topic CC'd.
- By default it saves **drafts** for you to review and send.
- Each person can switch their own emails to **send automatically** (Settings → How emails go out).

It runs in your normal Chrome, using **your own** Metabase, Uplevel and Google logins.
- Ratings come from Metabase question 2680 (live class Zoom poll answers, with every cohort of
  each learner and of each class; see SETUP part D). Question 600 also works, with one cohort
  per learner.
- Uplevel stores names and emails encrypted, so the instructor's name is taken from the class
  name ("… Live Class with Priya").
- Learner names and emails come from Uplevel, the same lookup as the eye icon on a student page.
- No API keys, Node, Claude or extra browser are needed.

**Setup:** see [docs/SETUP.md](docs/SETUP.md).

## How it decides who emails whom

- **Low rating:** overall average below 4, or any of the five questions rated 3 or lower.
  Both limits are in the team sheet's Settings tab.
- **One shared Google Sheet**, built into the extension (nobody pastes a link or makes a new
  one), has a tab per program group: DSA, System Design, Careers, interview prep domains, the
  agentic tracks, India, FDE, SwitchUp… Everyone who uses the extension needs Editor access to it.
  - Every topic has one **Sender** (whose Gmail gets the drafts) and a **CC** list.
  - A section's **All topics** row applies to every topic in it. A topic's own Sender
    replaces it, and its own CC adds to it.
  - Topics carry their latest KYP names. **Also matches** lists the other names the same
    classes have in Uplevel (older names, typos like "Retreival", India names), so their
    ratings come to the same row.
  - Topics from earlier KYPs that Uplevel still schedules sit in **Older curriculum** at the
    bottom of the tab, still routed.
  - A topic name appears once per section. Two sections of a tab may list the same name when
    they are different classes under one Uplevel name, like India Low-code and No-code.
- **Topic first.** A class goes to the Sender of its topic.
  - If every place that lists the topic has the same Sender, that's it.
  - If the topic is in more than one program with **different** Senders (e.g. "RAG Powered
    Knowledge Agents" in Agentic, India GenAI and FDE), **each learner goes to the Sender of
    their own program**. The team sheet's **Cohorts** tab says which program a cohort belongs
    to ("Forward Deployed Engineering" → FDE, "Transformative GenAI For EMs" → India Low-code…).
    The extension looks, in order, at:
    1. the learner's cohorts that the class was held for (the cohort they attended through),
    2. the cohorts the class was held for,
    3. all of the learner's cohorts.
    A more specific cohort wins over a membership (India "+ Interview Lab" or EdgeUp plus the
    learner's own track). So the same class taught to Agentic in December and FDE in January,
    or to a mix in one session, reaches the right Sender every time.
  - Question 600 shows only one of each learner's cohorts (any one, often an old one) and not
    the class's, so with it only step 3 applies, on that one cohort.
  - Only when that doesn't settle it (a cohort not in the Cohorts tab, or a learner in two
    programs that both teach the topic) does the session wait on the **Decisions**
    page. Anyone can pick; the pick covers that session (class + date) only. A pick is a
    program tab, or "Tab › Section" such as "India - Transformative GenAI › Low-code".
- **New topics (in no tab).** Every topic rated in a run is checked, low ratings or not. One that
  isn't in any tab (by its name or an Also matches name) is added once to the **Unplaced
  topics** tab, with the class dates of its low ratings (**Low ratings on**). Everyone sees it
  under **Topics → New topics** (with a count in the sidebar, on Overview and in the toolbar
  popup) until someone deals with it:
  - **Add to a program**: an existing tab and section, or a new section, with its Sender and CC.
  - **New program**: a new tab with its first section, Sender and CC, and a **Cohorts** row
    (the text its cohort names contain, filled in from the cohorts seen, e.g. "SprintUp").
  - **Same as a topic**: a new Uplevel name of a topic we have. It goes into that topic's Also
    matches. A **Looks like …** hint suggests one when the names share words.
  - **No emails**: a topic we don't send feedback emails about (orientations, events). It moves to
    **Not emailed**, where anyone can undo it.
  - Several can be ticked and placed together. **Unplaced topics** records what was done
    (Status *Placed* or *No emails*, By, On), and every change goes to the Change log.
  - Until then, low ratings on it email nobody; each run lists them in Activity.
  - **Once placed, its waiting low ratings are drafted**: the Sender's next run also reads the
    earlier days in Low ratings on (classes up to 30 days old; for rows from before dates were
    recorded, from First seen minus the lookback to when it was placed), for that topic only. The person placing it is
    offered **Run now** when they're the Sender.
  - Programs, sections and topics can also be added ahead of time: **+ New program**, and in a
    program **+ New section** and **+ Add topic**.
  - **Placed in the wrong program?** Click the topic (any topic) and, under *In the wrong place?*:
    **Move to another program or section** (its Sender, CC, notes and Also matches go with it),
    or **Send back to New topics** (it and its other names are new again, for anyone to place).
    The **×** on an Also matches name there takes a wrongly linked name out; it goes back to New topics.
- **Renaming.** On Topics, the ✎ next to a program's or a section's name renames it, and **Rename**
  in a topic's panel renames the topic.
  - A program is its tab; a section's rows all take the new name, so Senders and CCs stay.
  - Class decisions and Cohorts rows that name the program or section are updated in the sheet.
  - A renamed topic keeps getting ratings under its old name (it goes into Also matches) unless
    the box is unticked. Also matches names and cohort texts can't be renamed: they must match
    Uplevel, so they're removed and added instead.
  - Renames are written to the Change log, which everyone's extension reads, so names remembered
    elsewhere follow them: each person's follow-up topics and Overview filter, older Drafted rows
    (shown under the program's new name; the sheet keeps what was written), and the bundled KYP
    topic list for a renamed program. A later KYP update may still offer to put a renamed KYP
    topic or section back under its KYP name; its review shows that before anything changes.
  - "Older curriculum" can't be renamed, and two sections of a program can't share a name (move
    the topics instead).
  - A class with no topic in Uplevel goes by its class name instead.
- **Each learner gets one email per class.** Every draft or sent email is recorded in the
  sheet's **Drafted** tab, as Uplevel student IDs only, and claimed there first. So two people never
  email the same learner about the same class.
- **When:** each person picks their own days and times (Settings → Schedule, India time; by
  default Mondays 10:00 and Fridays 12:00), while Chrome is open. A missed run
  happens the next time Chrome opens. Each run looks at the last 7 days of classes and today
  (a US class on Thursday evening is rated on Friday morning in India), and skips anyone
  already done. **Run now** can also check dates you pick, and a run can be stopped midway:
  drafts already made stay, and the learners not reached yet are left for the next run.

## Follow-ups

When a learner hasn't replied, the Sender can follow up: a reply in the same Gmail thread, to the
same people, with "Re:" and the first email's subject.
- **Only while there's no reply.** Follow-up 1 goes only if the learner didn't answer the email;
  follow-up 2 only if they didn't answer follow-up 1; and so on, up to the number the person
  picked (1–3). Out-of-office replies don't count as replies, and colleagues in the thread don't either.
- **Days count from sending.** The wait (3 days unless the person changes it) starts when the
  email, or the last follow-up, was actually sent from Gmail, not when the draft was made. A
  follow-up draft waiting in Gmail holds back the next one.
- **Automatic or by hand.** Automatic follow-ups are **off** by default: each person turns them
  on in Settings → Follow-ups and chooses how many, the days, and the tabs or topics. The
  **Follow-ups** page lists every learner emailed about a class in the last 30 days with where
  they stand (due, waiting, replied, not sent yet…), and **Follow up now** sends the next
  follow-up to the ticked learners without waiting for the days.
- **Same mode as the emails:** drafts to review, or sent straight away for someone who chose sending.
- **Gmail read access.** To see sends and replies, follow-ups need to read the person's Gmail;
  each person allows it once (**Allow follow-ups**). Runs work without it. Only the feedback
  threads are read, plus a search of Sent mail for learners emailed before thread IDs were kept.
- **In the sheet:** the Drafted tab has a **Thread ID** column, and a **Follow-ups** tab
  records each follow-up (still no learner names or emails).

## Customising

| What | Where |
|---|---|
| Your topics, Senders, CC lists | Class Feedback Follow-up → Topics, or directly in the sheet. Both are logged in the Change log tab |
| New programs, sections and topics; new Uplevel names of a topic; topics with no emails | Class Feedback Follow-up → Topics (New topics, + New program, + New section, + Add topic) |
| Names of programs, sections and topics | Class Feedback Follow-up → Topics (✎ next to a program or section, **Rename** in a topic's panel) |
| Team email template, limits, lookback days, ratings question | The sheet's **Settings** tab (`subject`, `body`, `overall_below`, `any_question_at_or_below`, `lookback_days`, `metabase_question`) |
| Team follow-up texts | The sheet's **Settings** tab (`followup_1_body`, `followup_2_body`, `followup_3_body`) |
| Your own version of the email or a follow-up, your sign-off name | Class Feedback Follow-up → Email |
| Follow-ups: automatic or not, how many, days, topics | Class Feedback Follow-up → Settings → Follow-ups (your own) |
| Drafts or send automatically (your emails only) | Class Feedback Follow-up → Settings → How emails go out |
| Turn automatic runs off | Class Feedback Follow-up → Settings → Schedule |
| Updating to a newer version | Class Feedback Follow-up → Overview → **Update** when it says a version is available (also Settings → About). See docs/SETUP.md, "Updating to a new version" |
| Making everyone update before they run | The sheet's **Settings** tab, `min_version` (e.g. `0.9.0`; empty = any version runs) |
| Light or dark look | Class Feedback Follow-up → Settings → Appearance (System follows your computer) |
| Which numbers Overview shows | The filters above them: **period** (last run, today, last 7 or 30 days, chosen dates), **topics** (a tab or one topic), **person** (you, the whole team, or one person). Periods add up the team sheet's Drafted and Follow-ups tabs; the choice is remembered on this computer |

When the KYPs change, the topic list in `seed/topics.json` is updated and pushed. After
updating the extension, one person clicks **Topics → Review → Update the sheet**. New topics are
added, renamed ones keep their Sender and CC, and nothing is deleted. The sheet's Settings tab
then records `topic_list_version`. From then on, changes the team makes in the sheet stand:
The extension offers an update again only when a newer topic list ships. That update shows
everything that differs from the new list, including topics someone removed, so read the
list before clicking Update.

Template placeholders: `{first_name}` `{full_name}` `{class_name}` `{class_date}` `{topic}`
`{instructor}` `{low_areas}` `{low_area_questions}` `{sender_name}`. The team's default email is
the Curriculum Development follow-up; anyone can switch to their own version on the Email page.
- `{low_area_questions}` is one bulleted question for each thing the learner rated low (teaching
  skills, speaker's knowledge, interactivity, content relevance, questions answered), so the
  email asks only about those. If only the overall average was low, it asks about their
  lowest-rated ones. The wording is in `QUESTION_BULLETS` in `lib/config.js`.
- A sheet still holding an earlier default email, unedited, gets the current one on its next load.
- Follow-ups can use all of these except `{low_areas}` and `{low_area_questions}`: the sheet
  doesn't keep learners' ratings.

## Updates

New versions are pushed to the repository's `main` branch on GitHub. Each person's extension looks
there every 3 hours (and after every reload) and offers **Update**, which shows three steps: open the
extension's folder, double-click **Update Class Feedback Follow-up** there (it downloads the new
version from GitHub and copies it in), and click **Reload**. Until then they keep running the version
they have, unless the team sheet's `min_version` says it's too old to run. Whoever can push to
`main` decides what everyone is offered. Details: docs/SETUP.md, "Updating to a new version".

## Privacy

- Learner names and emails are only fetched at run time and used to create the drafts, or
  send the emails, from your Gmail. They're never written to the team sheet or stored by the extension.
- The sheet holds topics, colleagues' emails, class names and Uplevel student IDs.

## For developers

```
npm test              # unit and end-to-end run tests (Node 22+, no dependencies)
                      # testing the extension by hand: docs/TESTING.md
node tools/make-key.js    # only if the extension ID ever has to change (then redo the Google redirect URI)
```

- `lib/`: logic.
  - `run.js` is the whole run, with its dependencies injected.
  - `sheet.js` reads and writes the team sheet.
  - `routing.js`, `claims.js`, `ratings.js` and `schedule.js` are pure functions.
  - `new-topics.js`: new topics (rows to insert into a tab, cohort text, catch-up days, similar names), pure.
  - `renames.js`: renames read from the Change log, and the names that follow them, pure.
  - `updater.js`: the version on GitHub and the team's minimum version. `ui/update.js` is the
    Update button; the updating itself is `Update Class Feedback Follow-up.cmd` → `tools/update.ps1`.
  - `google.js` re-exports `google-auth.js` (sign-in), `google-request.js` (one API call),
    `google-sheets.js` and `gmail.js`.
  - `sites.js` calls Metabase and Uplevel with the browser's logins.
- `background.js`: schedule and runs. `dashboard.*` is the app shell and controller, `ui/page-*.js` are its pages, `ui/kit.js` is the small UI kit (templating, icons, dialogs, toasts), `ui.css` the design system (light and dark). `popup.*` is the toolbar popup.
- `seed/topics.json`: the topic list per tab (`sections`, plus `alsoMatches`, `retired`, `renamedSections` and `notes` used when updating an existing sheet; see `lib/topic-sync.js`). `seed/PLACEMENT_NOTES.md` says how it was made.
- `apps-script/ChangeLog.gs`: logs direct sheet edits.
- `docs/superpowers/`: the design spec and the implementation plan.
