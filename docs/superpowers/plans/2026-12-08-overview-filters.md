# Overview Filters Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Filter the Overview numbers by period, tab or topic, and person.

**Architecture:** A pure `lib/stats.js` turns the last run summary, or the team sheet's Drafted and Follow-ups tabs, into the four numbers for a filter. Overview draws a filter bar and the numbers; the dashboard remembers the filter. Spec: `docs/superpowers/specs/2026-12-08-overview-filters-design.md`.

**Tech Stack:** plain ES modules, `node --test`, Playwright + Edge for the browser check.

## Global Constraints

- Opens on Last run · All topics · Me (unchanged look).
- Last run exists only for Me.
- Periods count rows by when the extension wrote them, as India dates.

---

### Task 1: Totals logic

**Files:** create `lib/stats.js`, `tests/stats.test.js`; modify `lib/run.js`, `lib/followups.js`, `tests/run.test.js`

**Interfaces (produces):**
- `PERIODS` `[{value, label}]`: `last`, `today`, `7`, `30`, `dates`.
- `periodDates(filter, now)` → `{from, to}` (YYYY-MM-DD, India) or `null` for `last`.
- `matchesTopic({tab, topic}, choice)`: choice `''` (all), `'Tab'`, or `'Tab › Topic'`.
- `periodTotals(model, filter, me, now)` → `{emails, followUps, skipped, failed}`.
- `lastRunTotals(run, topicChoice)` → `{low (number|null), drafted, skipped, failed, followUps (number|null)}`.
- `topicOptions(drafted, person, me)` → `[{tab, topics: [..]}]`; `peopleIn(drafted, me)` → `[email]`.
- Run summary: `lowBy: [{tab, topic, n}]`; skipped/failed entries carry `tab`, `topic`; follow-up created/failed entries carry `tab`.

- [ ] Failing tests for each function and the summary fields.
- [ ] Implement; `node --test tests/*.test.js` passes.

### Task 2: Filter bar

**Files:** `ui/page-overview.js`, `dashboard.js`, `ui.css`

- Three selects (period, topics, person) plus from/to date inputs when the period is Chosen dates; saved to `overviewFilter` in local storage; person ≠ me moves `last` to `7`.
- Last run cards (narrowed by topic) or period cards (Emails, Follow-ups, Skipped, Failed).

- [ ] Browser check with a fake sheet: every option, no page errors, screenshots reviewed.
