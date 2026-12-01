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
   up learners in Uplevel, then writing drafts. It covers the classes of the last 7 days.
2. When it finishes, **Last run** shows the numbers. Open **Activity** and click the run to see
   each class and learner it drafted or skipped, and why.
3. Open Gmail → **Drafts** and check one email:
   - To: the learner. CC: the topic's CC list.
   - Subject and body: the template with the learner's first name, the class and the date filled in.
4. Open the team sheet → **Drafted** tab. Each draft has a row with Status *drafted*.

If the run drafted nothing, the Activity details say why. The usual reasons:
- None of your topics had a low rating in the last 7 days.
- The topics with low ratings have another Sender, or no Sender.
- A class needs a decision first. It appears under **Decisions**. India Low-code and No-code
  classes share topic names, so if those two sections have different Senders, each class is
  asked about once ("India - Transformative GenAI › Low-code" or "› No-code").

## Test 2: nothing is drafted twice

Click **Run now** again. This run should draft **0**. The learners from Test 1 count as
*already done*, and Gmail has no new drafts.

## Test 3: with a co-owner

Ask someone who shares a topic with you, as a CC, or as the Sender of another topic, to install
Class Feedback Follow-up and click **Run now**.
- They get drafts only for the topics where *they* are the Sender.
- Learners you already drafted show as *already done* for them.

## Want more data to test with?

The run looks back `lookback_days` days, which is 7 unless changed. The value is in the team sheet's
**Settings** tab. You can set it to 30 for one test run and back to 7 afterwards. It is
shared, so tell the team, because their runs use it too while it is changed. No learner is ever
emailed twice either way.

## Cleaning up after a test

- Deleting a test draft in Gmail is fine. The learner still counts as done for that class,
  so no new draft is made for them.
- To make that draft again, delete the learner's row in the **Drafted** tab, then run again.

## Before you turn on sending

Read a few drafts first. Then switch **Settings → How emails go out → Send automatically**.
From then on, your runs send instead of drafting, the Monday and Friday runs included. You can
switch back to drafts at any time.
