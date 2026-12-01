# Setup

There are three parts. Parts A and B are done **once for the whole team**. Part C is done by
**each person**.

| Part | Who | Time |
|---|---|---|
| A. Google Cloud: let the extension use Gmail and Sheets | One person with an interviewkickstart.com Google account | about 15 min |
| B. Create the team sheet | One person (after A) | about 5 min |
| C. Install and connect | Everyone | about 5 min each |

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

## B. Create the team sheet (once)

1. Do part C for yourself first (install, then Connect Google).
2. On the extension's **Setup** page, open **"Setting this up for the first time? Create the team sheet"**
   and click **Create team sheet**. It appears in your Google Drive with:
   - every program tab, its topics already filled in (from the KYPs and the last 180 days of classes);
   - the tabs the extension uses: Class decisions, Drafted, Unplaced topics, Settings, Change log.
3. Open the sheet → **Share** → add everyone who'll use the extension as an **Editor** (or a
   team Google Group).
4. **Turn on the edit log for direct sheet edits:**
   1. In the sheet: **Extensions → Apps Script**.
   2. Delete what's there and paste everything from `apps-script/ChangeLog.gs`.
   3. Click **Save** (the disk icon). There's nothing to authorise.
   4. From now on, every edit made directly in the sheet is added to the **Change log** tab:
      who, when, which cell, old value and new value. The extension logs its own edits.
5. Send the sheet's link to the team.
6. Look at the **Unplaced topics** tab: those are the topics the setup couldn't place. Add
   each one to the right tab, or to Also matches of a topic (copy its name exactly), then
   delete its row. Runs add any rated topic that isn't in a tab yet, low ratings or not.

---

## C. Install and connect (everyone)

Use your normal Chrome profile, the one where you use Gmail, Metabase and Uplevel.

1. **Get the files.** On the GitHub repo page: **Code → Download ZIP**. Unzip it somewhere
   permanent, e.g. `Documents\class-feedback-follow-up`. Chrome runs the extension from this folder,
   so don't delete it.
   - If you use git: `git clone` it instead, and `git pull` later to update.
2. **Install.** Open `chrome://extensions`, turn on **Developer mode** (top right), click
   **Load unpacked**, and choose the folder that contains `manifest.json`.
   - If "Load unpacked" is greyed out, your company's Chrome policy blocks it. Ask IT.
   - Click the puzzle-piece icon and pin **Class Feedback Follow-up**, so its button stays visible.
     (Versions before December 2026 were called "Low-rating outreach"; it's the same extension.)
3. **Class Feedback Follow-up** opens with a short checklist on its Overview page:
   1. **Connect Google:** pick your interviewkickstart.com account and allow what it asks.
      That's creating Gmail drafts, the team sheet, and your name and email.
   2. **Add the team sheet:** paste the link you were sent (Settings → Team sheet).
   3. **Check Metabase and Uplevel:** sign in to both in normal tabs, then click **Check**.
   4. **Choose your topics** (next step).
   In **Settings** you'll also find:
   - **How emails go out:** start with **Save as drafts**, so emails appear in your Gmail Drafts
     for you to review and send. Once you trust them, you can switch to **Send automatically**.
     This only affects topics where you're the Sender, and it asks you to confirm first.
   - **Schedule:** leave it on, so it runs on Mondays 10:00 and Fridays 12:00 (India time).
4. **Claim your topics.** Go to **Topics**, pick a program on the left (or search), then:
   - **Take** a single topic, or **Take open sections** for the whole tab;
   - **CC me** to be copied on a topic someone else sends;
   - click any topic, or **Edit section**, to set the Sender and CC list for someone else.
     Type an email and press Enter, or pick from the suggestions.
5. **First test, in drafts mode.** On **Overview**, click **Run now**. Then check your Gmail
   **Drafts**, and the **Drafted** tab of the sheet.

### Updating to a new version

Download the ZIP again (or `git pull`), replace the folder's contents, then click the reload
icon on the extension in `chrome://extensions`. Your settings stay.

---

## Troubleshooting

| You see | Do this |
|---|---|
| "Not signed in to Metabase/Uplevel in this Chrome" | Open the site in a normal tab of this Chrome profile, sign in, then Run now |
| "Google needs you to reconnect" | Settings → Switch account (or Connect Google) |
| "No edit access to the team sheet" | Ask the sheet's owner to share it with you as an Editor |
| "The Google client ID is not set yet" | Part A, step 6 |
| Google says "redirect_uri_mismatch" | In part A, step 5, the address must be under **Authorized redirect URIs** (not JavaScript origins), exactly `https://cmpembfhccgcghbjjgejpjdnbefiliid.chromiumapp.org/`. Changes can take a few minutes to apply |
| Classes listed under **Decisions** | Their topic is in more than one tab with different Senders. Pick the tab once and it's remembered for that class |
| "Topics had low ratings but no Sender" | Someone should take those topics (Topics → No Sender filter) |
