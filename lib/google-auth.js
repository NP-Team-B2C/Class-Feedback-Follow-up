// Signing in to Google, for the person using this Chrome. Uses chrome.identity.launchWebAuthFlow, so it
// works with whichever Google account the person picks (not only the one Chrome is signed in to).
// Access lasts an hour; scheduled runs renew it without a window (prompt=none).
import { GOOGLE_CLIENT_ID, GOOGLE_SCOPES, GMAIL_READ_SCOPE } from './config.js';

export class NeedsGoogle extends Error {}

/** Has this person allowed reading Gmail (for follow-ups)? */
export async function hasGmailRead() {
    const { gmailRead } = await chrome.storage.local.get('gmailRead');
    return !!gmailRead;
}

const scopesNow = async () => (await hasGmailRead() ? [...GOOGLE_SCOPES, GMAIL_READ_SCOPE] : GOOGLE_SCOPES);

export async function getClientId() {
    if (GOOGLE_CLIENT_ID) return GOOGLE_CLIENT_ID;
    const { clientId } = await chrome.storage.local.get('clientId');
    return clientId || '';
}

/** Google's sign-in window (or, when not interactive, a silent renewal). Keeps the access it gives for this session. */
async function signIn(interactive, loginHint, scopes) {
    const clientId = await getClientId();
    if (!clientId) throw new NeedsGoogle("Google sign-in isn't set up in this copy of the extension yet. Ask whoever shared it with you.");
    const p = new URLSearchParams({
        client_id: clientId,
        response_type: 'token',
        redirect_uri: chrome.identity.getRedirectURL(),
        scope: (scopes || await scopesNow()).join(' '),
        include_granted_scopes: 'true',
        prompt: interactive ? 'select_account' : 'none',
    });
    if (loginHint) p.set('login_hint', loginHint);
    let redirect;
    try {
        redirect = await chrome.identity.launchWebAuthFlow({
            url: `https://accounts.google.com/o/oauth2/v2/auth?${p}`,
            interactive,
            ...(interactive ? {} : { timeoutMsForNonInteractive: 15000 }),
        });
    } catch (e) {
        throw new NeedsGoogle(interactive ? `Google sign-in did not finish: ${e.message || e}` : 'Google needs you to reconnect. Open the extension and click Connect Google.');
    }
    const answer = new URLSearchParams(new URL(redirect).hash.slice(1));
    if (answer.get('error') || !answer.get('access_token')) {
        throw new NeedsGoogle(`Google sign-in failed (${answer.get('error') || 'no access given'}). Click Connect Google.`);
    }
    const access = answer.get('access_token');
    const expiresAt = Date.now() + Number(answer.get('expires_in') || 3600) * 1000;
    await chrome.storage.session.set({ googleToken: { token: access, expiresAt } });
    // Google says which permissions it gave: notice if reading Gmail was taken back
    const granted = answer.get('scope');
    if (granted && !granted.split(/\s+/).includes(GMAIL_READ_SCOPE) && await hasGmailRead()) await chrome.storage.local.set({ gmailRead: false });
    return access;
}

/**
 * Ask Google (a consent window) to let follow-ups read this person's Gmail: whether each feedback
 * email was sent, and whether the learner replied. @returns true once allowed
 */
export async function allowGmailRead() {
    const { google } = await chrome.storage.local.get('google');
    await chrome.storage.session.remove('googleToken');
    await signIn(true, google && google.email, [...GOOGLE_SCOPES, GMAIL_READ_SCOPE]);
    const { googleToken } = await chrome.storage.session.get('googleToken');
    const info = await fetch(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(googleToken.token)}`).then((r) => r.json()).catch(() => ({}));
    const ok = String(info.scope || '').split(/\s+/).includes(GMAIL_READ_SCOPE);
    await chrome.storage.local.set({ gmailRead: ok });
    if (!ok) throw new NeedsGoogle('Google did not allow reading Gmail. Click Allow follow-ups again and tick every box Google shows.');
    return true;
}

/** Google access for this session, renewed without a window when it has run out. */
export async function getToken({ interactive = false } = {}) {
    const { googleToken } = await chrome.storage.session.get('googleToken');
    if (googleToken && googleToken.expiresAt - 60000 > Date.now()) return googleToken.token;
    const { google } = await chrome.storage.local.get('google');
    if (google && google.email) {
        try { return await signIn(false, google.email); } catch (e) {
            // Reading Gmail taken back in the Google account: carry on without it (follow-ups ask again)
            if (await hasGmailRead()) {
                try {
                    const t = await signIn(false, google.email, GOOGLE_SCOPES);
                    await chrome.storage.local.set({ gmailRead: false });
                    return t;
                } catch (e2) { /* fall through */ }
            }
            if (!interactive) throw e;
        }
    }
    if (!interactive) throw new NeedsGoogle('Connect your Google account first: Overview → Connect Google.');
    return signIn(true, google && google.email);
}

export async function disconnect() {
    await chrome.storage.session.remove('googleToken');
    await chrome.storage.local.remove('google');
}

export async function currentAccount() {
    const { google } = await chrome.storage.local.get('google');
    return google || null;
}
