// Google for the person using this Chrome: signing in (google-auth.js), the team sheet (google-sheets.js)
// and their Gmail (gmail.js). The rest of the extension imports from here.
import { getToken } from './google-auth.js';
import { googleCall } from './google-request.js';

export { NeedsGoogle, hasGmailRead, getClientId, allowGmailRead, getToken, disconnect, currentAccount } from './google-auth.js';
export { sheetsApi } from './google-sheets.js';
export { gmail } from './gmail.js';

/** Sign in (with a Google window) and remember who it is. */
export async function connect() {
    await chrome.storage.session.remove('googleToken');
    await getToken({ interactive: true });
    const info = await googleCall('https://www.googleapis.com/oauth2/v3/userinfo');
    const google = { email: String(info.email || '').toLowerCase(), name: info.name || info.given_name || '' };
    await chrome.storage.local.set({ google });
    return google;
}
