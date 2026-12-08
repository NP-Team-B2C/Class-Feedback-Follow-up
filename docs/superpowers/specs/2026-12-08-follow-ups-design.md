# Follow-ups: design

Date: 2026-12-08 · Status: approved and built (0.7.0)

## What it does

When a learner hasn't replied to the feedback email, the Sender can send them a follow-up: a
reply in the same Gmail thread. There can be up to three follow-ups, one after the other, and
each one goes only if the learner hasn't replied to anything yet.

- **Automatic follow-ups** happen during the person's runs (scheduled or Run now). They are
  **off** by default. Each person turns them on for themselves.
- **Manual follow-ups**: a new **Follow-ups** page lists the person's learners and where each
  one stands. They can tick learners and click **Follow up now**, whether or not automatic
  follow-ups are on.
- Follow-ups go out the same way as the person's first emails: as **drafts** to review in Gmail
  (the default), or sent straight away if the person chose sending in Settings.

## Decisions made with the user

| Question | Decision |
|---|---|
| When does a follow-up go? | Only if the learner hasn't replied. Follow-up 1 needs no reply to the email; follow-up 2 needs no reply to follow-up 1; and so on. A reply stops all further follow-ups. |
| Automatic or manual? | Both. Automatic can be turned off; manual is always available. |
| Default | Automatic follow-ups **off**. Once turned on, **1** follow-up unless the person picks more. |
| How many? | Each person picks 1, 2 or 3. |
| Wording | Each follow-up (1st, 2nd, 3rd) has its own text. The team sets defaults; each person can edit their own version, like the first email. |
| Which learners? | Each person picks "All my topics" (default), or ticks whole tabs and/or single topics among those they're Sender for. |

## Where a learner stands: read from Gmail

Everything is worked out from the learner's Gmail thread, so it is always true to what happened,
even if the person edited, sent or deleted things by hand in Gmail.

For each learner the person emailed (their own rows in the Drafted tab):

1. **Find the thread.** New drafts record their Gmail thread ID in the Drafted tab. For learners
   emailed before this update, the extension looks the learner up in Uplevel (as runs already
   do) and searches the person's Sent mail for the feedback email to them, then records the
   thread ID so it never searches again.
2. **Read the thread** (sender, recipients, date and labels of each message; not used for
   anything else):
   - **Not sent yet**: the first email is still a draft. No follow-up; the page shows it so the
     person can send it.
   - **Deleted**: the draft was deleted without sending. Nothing more happens.
   - **Replied**: a message in the thread came from someone outside interviewkickstart.com
     (the learner, even from another address). Automatic out-of-office replies don't count.
     No more follow-ups, ever.
   - **Follow-up waiting in drafts**: a follow-up draft exists but isn't sent yet. Nothing new is
     created until it's sent (or deleted).
   - Otherwise the learner is **waiting for a reply**. Follow-ups done = emails the person sent in
     the thread, minus the first one.
3. **Due** = waiting for a reply, fewer follow-ups done than the person's number, and at least
   **N days** since the last email was *sent* (N = 3 by default; each person can change it).
   Days count from when the person actually sent the email, not from when the draft was made.

## Automatic follow-ups

At the end of each run, if the person turned them on: every due learner in their chosen topics
gets the next follow-up. The run summary (Overview, Activity, notification) adds "N follow-ups
drafted/sent". **Stop** stops this part too.

## Follow-ups page (new, in the sidebar)

- One row per learner the person emailed: class, class date, topic, the learner's Uplevel link
  (as Activity shows today), status, and **Open in Gmail** (the thread).
- Grouped: **Due now**, **Waiting** (with the date the next one is due), **Not sent yet**,
  **Replied**, **Done** (all follow-ups sent, no reply).
- Filter by tab or topic. Tick learners and click **Follow up now**: each gets its next
  follow-up straight away, even if the wait isn't over. A learner who replied, or who already
  had the person's number of follow-ups, is never sent another.
- **Check for replies** re-reads Gmail.

## Settings (each person's own)

A new **Follow-ups** group in Settings:
- **Follow up automatically**: on/off (off by default).
- **Number of follow-ups**: 1, 2 or 3 (default 1).
- **Days to wait** before each follow-up (default 3).
- **Topics**: All my topics, or choose tabs and topics.

## Wording (Email page)

The Email page gets tabs: **First email**, **Follow-up 1**, **Follow-up 2**, **Follow-up 3**.
- Team defaults live in the team sheet's Settings tab (`followup_1_body` … `followup_3_body`),
  added automatically like other new settings. Each person can switch to their own version.
- The first email's placeholders ({first_name}, {topic}, {class_date}, {instructor},
  {sender_name}, …) except {low_areas} and {low_area_questions}: the sheet doesn't keep learners'
  ratings, so follow-ups can't fill them. (Changed while building; the defaults don't use them.)
- The subject is always "Re: " + the first email's subject, so Gmail keeps it in the same
  thread. It isn't editable.
- Proposed defaults:
  - **Follow-up 1:** "Hi {first_name}, I wanted to follow up on my earlier email about the
    “{topic}” live class with {instructor} on {class_date}. Your feedback really matters to us,
    and even a few lines on what didn't work for you would help us improve future sessions.
    Thank you, {sender_name}"
  - **Follow-up 2:** "Hi {first_name}, just a gentle reminder about the “{topic}” class on
    {class_date}. If you have a moment, a short reply on what could have been better would mean
    a lot to us. Warm regards, {sender_name}"
  - **Follow-up 3:** "Hi {first_name}, one last note about the “{topic}” class on {class_date}.
    If you'd like to share anything about your experience, just reply to this email. Thank you
    for learning with Interview Kickstart. Warm regards, {sender_name}"

## Team sheet changes

- **Drafted** tab: a new **Thread ID** column (K), filled for new drafts and for older ones
  once found. Still no learner names or emails in the sheet.
- New **Follow-ups** tab, added automatically: Key | Follow-up | Sender | Status | Gmail ID |
  Thread ID | Time. One row per follow-up created, so the team can see what went out.

## Gmail permission

Reading threads needs Gmail **read-only** access, on top of today's "drafts and send". The
extension uses it only to read the threads of the feedback emails and to search the person's
Sent mail for learners emailed before this update.
- The Google app is Internal to the Workspace, so Google needs no review.
- It's asked **only when a person first uses follow-ups** (turning them on, or opening the
  Follow-ups page): one **Allow follow-ups** button opens Google's consent screen. People who
  never use follow-ups never see it, and their runs keep working as today.

## Errors

- No read permission yet: the Follow-ups page and automatic follow-ups show **Allow follow-ups**
  instead of failing the run.
- Gmail or Uplevel errors for one learner: that learner is marked failed and retried next time;
  the rest continue (as for first emails).
- A follow-up template with an unknown placeholder: no follow-ups go out, and the reason is shown
  (as for the first email).

## Testing

- Unit tests with a fake Gmail: thread states (not sent, deleted, replied, auto-reply, waiting
  draft, waiting), the "due" rule (count, days since *sent*), chain of 2–3 follow-ups,
  topic filter, finding old threads by search, the Follow-ups tab and Thread ID column, Stop.
- Browser check of the Follow-ups page, Settings group and Email tabs with a fake sheet.
- A real check by one person in drafts mode before the team updates.

## Not included

- Follow-ups for learners someone else emailed (only the Sender's own Gmail has the thread).
- Changing the follow-up subject.
- More than three follow-ups.
