# Overview filters: design

Date: 2026-12-08 · Status: approved

## What it does

A filter bar above the Overview numbers, with three choices, remembered per computer:

- **Period:** Last run · Today · Last 7 days · Last 30 days · Chosen dates (from–to, India dates).
- **Topics:** All topics · a whole tab · one topic (Tab › Topic).
- **Person:** Me · Whole team · one person (anyone with rows in the Drafted tab).

It opens on **Last run · All topics · Me**, which is what Overview shows today.

## Numbers

**Last run** (only for Me; picking another person moves the period to Last 7 days):
- The four cards as today: Low ratings found, Drafts created (or Emails sent), Skipped, Failed,
  plus the follow-ups row when the run made follow-ups.
- With a tab or topic chosen, each count keeps only that tab or topic. Runs record, from now on,
  the tab and topic of skipped and failed learners and how many low ratings each tab and topic
  had (`summary.lowBy`). Older runs lack these, so they count what they can and show "—" for
  low ratings.

**Any other period** (from the team sheet, by when the extension wrote each row, India date):
- **Emails:** Drafted-tab rows with status drafted or sent.
- **Follow-ups:** Follow-ups-tab rows with status drafted or sent; their tab and topic come from
  the learner's Drafted row.
- **Skipped** and **Failed:** Drafted-tab rows with those statuses.
- Low ratings found isn't stored, so it isn't shown for periods.
- Person: Me = my rows; Whole team = everyone's; one person = theirs.

## Pieces

- `lib/stats.js` (pure): `periodDates`, `periodTotals`, `lastRunTotals`, `matchesTopic`,
  `topicOptions`, `peopleIn`.
- `lib/run.js`: `summary.lowBy`, and tab/topic on skipped and failed entries.
- `lib/followups.js`: tab on created and failed follow-ups.
- `ui/page-overview.js`: the filter bar and the two card sets; `dashboard.js`: the remembered
  filter (`overviewFilter` in local storage).

## Testing

Unit tests for every function in `lib/stats.js` and the new run summary fields; a browser check of
the bar, each period, a tab, a topic, Whole team and one person, and chosen dates.
