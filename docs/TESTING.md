# Testing Class Feedback Follow-up safely

Keep **Settings → How emails go out** on **Save as drafts** while you test. Drafts sit in your
Gmail and nobody receives anything until you press Send.

## Before the first run

1. Go to `chrome://extensions` and click the reload icon on **Class Feedback Follow-up**.
2. Open Class Feedback Follow-up and check **Settings**:
   - **Google account** shows your work email.
   - **Team sheet** shows the shared sheet, and **Topic lists are up to date**. If it says
     *New topics from the latest KYPs*, click **Review**, then **Update the sheet**.
   - **Metabase and Uplevel**: click **Check now**. Both should say *Signed in*. If one says
     *Not signed in*, click **Sign in**, log in in that tab, and check again.
   - **How emails go out**: *Save as drafts*.
3. Go to **Topics** and switch to **Mine**. These are the topics whose low ratings will become
   drafts in *your* Gmail. A run only drafts for these topics.

## Test 1: one run

1. Go to **Overview** and click **Run now**. The bar shows each step: reading Metabase, looking
   up learners in Uplevel, then writing drafts. It covers the classes of the last 7 days and
   today. **Stop** ends it early: drafts already made stay, and the rest wait for the next run.
2. When it finishes, **Last run** shows the numbers. Open **Activity** and click the run to see
   each class and learner it drafted or skipped, and why.
3. Open Gmail → **Drafts** and check one email:
   - To: the learner. CC: the topic's CC list.
   - Subject and body: the template with the learner's first name, the class and the date filled in.
4. Open the team sheet → **Drafted** tab. Each draft has a row with Status *drafted*.

If the run drafted nothing, the Activity details say why. The usual reasons:
- None of your topics had a low rating in the last 7 days.
- The topics with low ratings have another Sender, or no Sender.
- A class session needs a pick first. It appears under **Decisions** when its topic is in
  programs with different Senders and the learner's cohort doesn't say which one (see the
  sheet's **Cohorts** tab). Anyone can pick, and the pick covers that session only.

## Test 2: nothing is drafted twice

Click **Run now** again. This run should draft **0**. The learners from Test 1 count as
*already done*, and Gmail has no new drafts.

## Test 3: with a co-owner

Ask someone who shares a topic with you, as a CC, or as the Sender of another topic, to install
Class Feedback Follow-up and click **Run now**.
- They get drafts only for the topics where *they* are the Sender.
- Learners you already drafted show as *already done* for them.

## Test 4: follow-ups

Use a learner whose feedback email you sent from Gmail a few days ago (or send one of the
Test 1 drafts to yourself first, by changing To).
1. Open **Follow-ups** and click **Allow follow-ups**; Google asks to read your Gmail.
2. The page lists your emailed learners: **Due now**, **Waiting for a reply** (with the date the
   next one is due), **First email not sent yet** (drafts still in Gmail), **Replied**…
   Click **Gmail** on a row to open its thread.
3. Tick one learner under **Due now** or **Waiting for a reply** and click **Follow up now**.
   In Gmail, the thread now has a draft reply: "Re: …" subject, same To and CC, the
   Follow-up 1 text. The team sheet's **Follow-ups** tab has a row for it.
4. Click **Check for replies**: that learner now shows under **Follow-up waiting in your Gmail
   drafts**. Nothing more goes to them until you send it, and none at all once they reply.

## Test 5: new topics

1. Open **Topics**. **New topics** at the top of the list shows how many rated topics no program
   lists yet (the sidebar and Overview show it too). Open it.
2. Tick the SprintUp topics and click **Place N topics** → **New program**. Type the name and the
   first section, set the Sender to yourself, and check **Cohort names containing** says
   "SprintUp". Click **Create program**.
   - The team sheet has a new **SprintUp** tab with the section and the topics, and the
     **Cohorts** tab a "SprintUp" row. **Unplaced topics** marks the topics *Placed*.
   - If they had low ratings, the extension asks **Draft the waiting emails now?** Click **Run
     now**: the run also reads the earlier days those ratings were on (Activity says how many),
     for classes up to 30 days old, and drafts them in your Gmail.
3. For a topic that is a new name of one we have (the **Looks like …** hint, or **Place** → **Same
   as a topic**): pick the topic. Its row in the sheet gets the new name in **Also matches**.
4. For a topic we don't email about: **No emails** with a reason. It moves to **Not emailed**
   under the list; **Undo** brings it back.
5. In any program: **+ New section** and **+ Add topic** add topics ahead of time.
6. Fixing a placement: click a topic, then **Move to another program or section**, pick the right
   one and click **Move topic**. The topic leaves the old tab and appears in the new one with its
   Sender, CC and Also matches. **Send back to New topics** puts it back in the list; the **×**
   on an Also matches name puts only that name back.
7. Renaming: the ✎ next to a section's name (e.g. SprintUp's first section) renames every row of
   it; the ✎ next to a program's name renames its tab; **Rename** in a topic's panel renames the
   topic and, with the box ticked, puts the old name in Also matches. Each shows in the Change log,
   and Class decisions and Cohorts rows that named it show the new name.
8. Ask a colleague to open their extension: they see the same New topics list, without what you placed.

## Test 6: updating

Needs a version on GitHub newer than yours (after the next release is pushed).
1. Overview shows **Version … is available**; the toolbar icon shows **↑**; Settings → About says
   the same, with **Check now**.
2. Click **Update**. The box shows the newest version number and three steps. **Show me where**
   opens Chrome's Extensions page with the folder next to **Loaded from**.
3. In that folder, double-click **Update Class Feedback Follow-up**. The window ends with
   **Done: updated from … to …**. Press Enter.
4. Click **Reload**. The dashboard opens with **Updated to version …**; `chrome://extensions` shows
   the new version. Your settings are as they were. (Clicking Reload without step 3 says
   **Still on version …**.)
5. Optional: put a version above yours in the team sheet's Settings tab, `min_version`. Overview
   says **Update needed to run**, and Run now stops with the same message. Then empty it again.

## Want more data to test with?

On **Overview**, click **Choose dates** under Run now. Pick the last few days (up to 62), or a
from–to range, and run just that once. Nobody else's runs change, and no learner is ever
emailed twice either way. (The team-wide default, `lookback_days`, is in the team sheet's
**Settings** tab.)

## Cleaning up after a test

- Deleting a test draft in Gmail is fine. The learner still counts as done for that class,
  so no new draft is made for them.
- To make that draft again, delete the learner's row in the **Drafted** tab, then run again.

## Before you turn on sending

Read a few drafts first. Then switch **Settings → How emails go out → Send automatically**.
From then on, your runs send instead of drafting, your scheduled runs included. You can
switch back to drafts at any time.
