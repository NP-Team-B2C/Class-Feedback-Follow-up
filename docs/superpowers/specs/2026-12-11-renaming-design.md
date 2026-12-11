# Renaming programs, sections and topics

Date: 2026-12-11 · Status: approved and built (0.8.2)

## What it does

On the Topics page, the ✎ next to a program's name or a section's name renames it, and **Rename**
in a topic's side panel renames the topic. Each rename is for everyone (it's in the team sheet).

## Decisions made with the user

| Question | Decision |
|---|---|
| What can be renamed? | Everything that is a name we choose: programs (tabs), sections, topics. Also matches names and cohort texts must match Uplevel, so they are removed and added rather than renamed. |
| A renamed topic and Uplevel's old name | Ratings under the old name keep arriving: the old name goes into Also matches (a box, ticked to start with, in the rename dialog). |

## How each rename works

- **Program**: the tab is renamed (same place, contents, formatting). Class decisions (Tab,
  Candidate tabs) and Cohorts (Program) that name it, alone or as "Program › Section", are updated.
  Refused: a name another tab has (any capitals), a system tab name, over 60 characters.
- **Section**: column A of every row of the section (its All topics row too, so Senders and CCs
  stay), and "Program › Section" in Class decisions and Cohorts. Refused: blank, "All topics", a
  name another section of the program has (move the topics instead), and "Older curriculum"
  either way (KYP updates rely on it).
- **Topic**: the Topic cell; the old name is added to Also matches when kept; if the new name was
  one of its Also matches names, it leaves that list. Refused: blank, "All topics", a name another
  topic of the section has. The row is checked first, as for Sender/CC edits.

## Names remembered elsewhere

Each rename is a Change log row (Where: `Renamed program` / `Renamed section` / `Renamed topic`,
Tab: the program, by its new name for a program rename, Old, New). Every version reads the Change
log, so no new tab is needed (an older version would take a new tab for a program). From those rows
(`lib/renames.js`):

- **Drafted rows** written before a program rename show under its new name (the sheet keeps what
  was written; the time of each row decides which renames apply).
- **Each person's follow-up topics** ('Tab' / 'Tab › Topic') follow program and topic renames, at
  run time and saved on the next dashboard load. A name the sheet still has is left alone.
- **Overview's topic filter** follows program renames (its topics are Uplevel names, which don't change).
- **The KYP topic list**: a renamed program keeps getting updates under its new name. A later KYP
  update may still offer to put a renamed KYP topic or section back under its KYP name; its review
  shows that before anything changes.

## Testing

`tests/renames.test.js`: parsing renames, chained program renames by time, follow-up and Overview
choices, the KYP list, place lists; each rename's cells, log row and refusals with the fake Sheets
API. Checked by hand in the dashboard with a fake sheet: section, topic and program renames.
