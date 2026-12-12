# Setup

There are four parts. Parts A, B and D are done **once for the whole team**, and all three are
already done. Part C is done by **each person**.

| Part | Who | Time |
|---|---|---|
| A. Google Cloud: let the extension use Gmail and Sheets | One person with an interviewkickstart.com Google account | about 15 min |
| B. The team sheet | Done: built into the extension. Its owner shares it as Editor | – |
| C. Install and connect | Everyone | about 5 min each |
| D. The team's ratings question | Done: Metabase question 2680 | – |

The extension's ID is fixed: **`cmpembfhccgcghbjjgejpjdnbefiliid`**. It's the same on
every computer, which is why one Google Cloud setup works for everyone.

---

## A. Google Cloud (once)

This doesn't send anything or give anyone access to anyone else's email. It registers the
extension with Google, so that each person can approve it for **their own** Gmail.

1. Open <https://console.cloud.google.com/>, signed in with your **interviewkickstart.com** account.
2. Create a project: project picker (top left) → **New project** → name it
   `Class Feedback Follow-up` → Create, then select it.
   - If you're not allowed to create projects, ask IT. They can create one and add you to it.
3. **Turn on the two APIs.** Go to **APIs & Services → Library**, search for **Gmail API**
   and click **Enable**, then do the same for **Google Sheets API**.
4. **Consent screen.** Go to **APIs & Services → OAuth consent screen** (it may be called
   **Google Auth Platform**), then **Get started**.
   - App name: `Class Feedback Follow-up`. Support email: yours.
   - Audience: **Internal**. Only people in our Google Workspace can use it, and Google
     doesn't need to review it.
   - Contact email: yours → Create.
5. **Client ID.** Go to **Clients** (or **Credentials → Create credentials → OAuth client ID**).
   - Application type: **Web application**. Name: `Class Feedback Follow-up extension`.
   - **Authorized redirect URIs → Add URI:** `https://cmpembfhccgcghbjjgejpjdnbefiliid.chromiumapp.org/`
     (Use the **Authorized redirect URIs** box, keeping the `/` at the end. Leave **Authorized
     JavaScript origins** empty: that box rejects the `/` and isn't needed.)
   - Create, then copy the **Client ID** (it ends in `.apps.googleusercontent.com`).
6. Put the Client ID in the extension, so nobody else has to:
   - open `lib/config.js` and paste it between the quotes of `GOOGLE_CLIENT_ID = ''`;
   - commit and push it to the GitHub repo.

**If IT has restricted third-party apps** in the Google Admin console, they may need to mark
this app as trusted (Admin console → Security → API controls → App access control). Internal
apps are usually allowed.

---

## B. The team sheet (done)

The team sheet already exists and is built into the extension (`TEAM_SHEET_ID` in
`lib/config.js`), so nobody pastes a link and nobody can create another one. It holds:
- every program tab, with each topic's Sender and CC;
- the tabs the extension uses: Class decisions, Drafted, Unplaced topics, Settings, Change log
  and Cohorts (which program each learner cohort belongs to).

For the sheet's owner:
1. **Share it as Editor** with everyone who uses the extension (or with a team Google Group).
   The extension records every email it creates in the sheet, so view-only access isn't enough:
   their runs stop with "No edit access to the team sheet".
2. **Turn on the edit log for direct sheet edits** (once):
   1. In the sheet: **Extensions → Apps Script**.
   2. Delete what's there and paste everything from `apps-script/ChangeLog.gs`.
   3. Click **Save** (the disk icon). There's nothing to authorise.
   4. From now on, every edit made directly in the sheet is added to the **Change log** tab:
      who, when, which cell, old value and new value. The extension logs its own edits.
3. Now and then, look at **Settings → Topics not in any tab** in the extension (or the
   **Unplaced topics** tab). Add each topic to the right tab, or to Also matches of a topic
   (copy its name exactly). Nobody is emailed about a topic until it's in a tab.

If the sheet ever has to be replaced, put the new sheet's ID in `TEAM_SHEET_ID` and ship a new
version. (`SheetStore.create` in `lib/sheet.js` can build a fresh one from the seed.)

---

## C. Install and connect (everyone)

Use your normal Chrome profile, the one where you use Gmail, Metabase and Uplevel.

1. **Get the files.** On the GitHub repo page: **Code → Download ZIP**. Unzip it somewhere
   permanent, e.g. `Documents\class-feedback-follow-up`. Chrome runs the extension from this folder,
   so don't delete it.
   - If you use git: `git clone` it instead. Either way, later versions come through the
     extension's own **Update** button (see "Updating to a new version" below).
2. **Install.** Open `chrome://extensions`, turn on **Developer mode** (top right), click
   **Load unpacked**, and choose the folder that contains `manifest.json`.
   - If "Load unpacked" is greyed out, your company's Chrome policy blocks it. Ask IT.
   - Click the puzzle-piece icon and pin **Class Feedback Follow-up**, so its button stays visible.
     (Versions before December 2026 were called "Low-rating outreach"; it's the same extension.)
3. **Class Feedback Follow-up** opens with a short checklist on its Overview page:
   1. **Connect Google:** pick your interviewkickstart.com account and allow what it asks.
      That's creating Gmail drafts, the team sheet, and your name and email.
   2. **Connect to the team sheet:** happens by itself in the background once Google is
      connected (no tab opens) and turns green. If it says "No edit access", ask the sheet's
      owner to share it with you as an Editor.
   3. **Check Metabase and Uplevel:** sign in to both in normal tabs, then click **Check**.
   4. **Choose your topics** (next step).
   In **Settings** you'll also find:
   - **How emails go out:** start with **Save as drafts**, so emails appear in your Gmail Drafts
     for you to review and send. Once you trust them, you can switch to **Send automatically**.
     This only affects topics where you're the Sender, and it asks you to confirm first.
   - **Schedule:** leave it on. It runs on Mondays 10:00 and Fridays 12:00 (India time) unless
     you pick your own days and times there: any day, every weekday or every day, as many
     times as you like. Your times don't change anyone else's.
4. **Claim your topics.** Go to **Topics**, pick a program on the left (or search), then:
   - **Take** a topic to become its Sender;
   - **CC me** to be copied on a topic someone else sends;
   - click any topic, or **Edit section**, to set the Sender and CC list for someone else.
     Type an email and press Enter, or pick from the suggestions.
5. **First test, in drafts mode.** On **Overview**, click **Run now**. Then check your Gmail
   **Drafts**, and the **Drafted** tab of the sheet.
6. **Follow-ups (optional).** Open **Follow-ups** and click **Allow follow-ups**. Google asks
   once more, this time to *read* your Gmail: the extension uses it only to see whether each
   feedback email was sent and whether the learner replied. Then:
   - follow up by hand from the **Follow-ups** page (tick learners → **Follow up now**), or
   - turn on **Settings → Follow-ups → Follow up automatically** (off by default), and pick how
     many follow-ups (1–3), how many days to wait, and which topics.
   The follow-up texts are on the **Email** page (Follow-up 1, 2, 3).

---

## D. The team's ratings question (done: question 2680)

The ratings come from Metabase question **2680**, "Class ratings – Class Feedback Follow-up", in
**Our analytics** next to question 600. Nothing to do unless it ever has to be rebuilt.

Why not question 600: it shows only one of each learner's cohorts (any one of them, often an old
one) and not the cohorts the class was held for. So when a topic is taught in programs with
different Senders, many sessions would wait for a pick. Question 2680 lists every cohort of each
learner and of each class, so nearly every learner goes to the right Sender by themselves.

Good to know:
- Uplevel stores names and emails encrypted. So learners' names and emails come from Uplevel at
  run time, and the instructor's name from the class name ("… Live Class with Priya").
- The SQL isn't in this repo, because the repo is public and the SQL describes Uplevel's
  database. To rebuild the question: **+ New → SQL query**, database **Uplevel** (check the
  database picker above the editor), paste the SQL, set **from_Date** and **to_Date** to type
  **Date**, run it for a recent day, and save it in **Our analytics**. If it gets a new number,
  put that number in the `metabase_question` row of the team sheet's **Settings** tab.
- The SQL has no "?" anywhere: Metabase's database driver reads one as a parameter.
- To go back to question 600, set `metabase_question` to 600.

### Updating to a new version

1. When a newer version is on GitHub (the extension looks every 3 hours, after every reload, and when
   the dashboard opens), Overview shows **Version … is available**, the toolbar popup says so, and
   the toolbar icon shows **↑**. Until someone updates, they keep running the version they have.
2. Click **Update**. It shows three steps:
   1. **Open the extension's folder.** **Show me where** opens Chrome's Extensions page, where
      Class Feedback Follow-up shows the folder next to **Loaded from**: click that path.
   2. **Double-click “Update Class Feedback Follow-up”** in the folder. A window downloads the
      latest version from GitHub and copies it in (a git copy runs `git pull` instead). It checks
      the download is this extension, keeps a backup, and puts the old files back if copying fails.
      When it says **Done**, press Enter. If Windows asks whether to run it, choose Run.
   3. **Click Reload.** The extension restarts and opens with **Updated to version …**. Settings,
      sign-ins and drafts stay.
3. On a Mac (no updater file), the Update box shows the hand steps: download the ZIP from GitHub,
   copy its contents over the folder, then Reload.

Why not inside the extension: version 0.9.0 wrote the new files into its folder itself, and Windows
Defender took one of them (the Google sign-in code) for a threat and quarantined it, which broke the
extension. Files the updater downloads with PowerShell, or that git writes, aren't affected. Since
0.9.2 the Google code is also split into smaller files, which Defender accepts either way.

**Requiring an update.** To stop older copies from running (say a change the old version would
get wrong), put the version in the team sheet's **Settings** tab, `min_version` (e.g. `0.9.0`).
Anyone below it sees **Update needed to run**: their runs and Follow up now stop until they update.
Leave it empty to let every version run.

**Who decides what's offered:** whoever can push to the repository's `main` branch on GitHub
(**Settings → Collaborators** on GitHub). Everyone's extension offers what's there.

---

## Troubleshooting

| You see | Do this |
|---|---|
| "Not signed in to Metabase/Uplevel in this Chrome" | Open the site in a normal tab of this Chrome profile, sign in, then Run now |
| "Google needs you to reconnect" | Settings → Switch account (or Connect Google) |
| "Google did not allow reading Gmail" (Allow follow-ups) | Click it again and tick every box Google shows. If Google refuses the app outright, add the scope `https://www.googleapis.com/auth/gmail.readonly` under **Data access** on the Google Cloud consent screen (part A, step 4) |
| "No edit access to the team sheet" | Ask the sheet's owner to share it with you as an Editor |
| "The Google client ID is not set yet" | Part A, step 6 |
| Google says "redirect_uri_mismatch" | In part A, step 5, the address must be under **Authorized redirect URIs** (not JavaScript origins), exactly `https://cmpembfhccgcghbjjgejpjdnbefiliid.chromiumapp.org/`. Changes can take a few minutes to apply |
| Class sessions listed under **Decisions** | Their topic is in programs with different Senders and the learners' cohorts don't say which. Pick the program for that session. To avoid it next time, add the cohort to the **Cohorts** tab |
| Settings → Learner programs says "Only one cohort per learner" | The sheet's Settings tab points `metabase_question` at a question without every cohort (like 600). Set it to 2680 (part D) |
| "Topics had low ratings but no Sender" | Someone should take those topics (Topics → No Sender filter) |
