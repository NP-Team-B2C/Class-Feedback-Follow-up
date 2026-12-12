import { kypDate } from '../lib/topic-sync.js';
import { versionRows } from './update.js';
import { GOOGLE_CLIENT_ID, METABASE_URL, UPLEVEL_URL, TEAM_QUESTION_ID, DEFAULT_SLOTS, TEAM_SHEET_URL } from '../lib/config.js';
import { slotsOf, describeSlots, DAY_CHOICES, parseDay, timeText, onDay, isDefaultSlots } from '../lib/schedule.js';
import { followUpPrefs } from '../lib/followups.js';
import { myRoles } from '../lib/roles.js';
import { PLACE_SEP } from '../lib/routing.js';
import { html, icon, avatar, nameOf, toast, whenLong, relative, plural, segmented, toggle, getTheme, setTheme, helpLink, GUIDE_URL } from './kit.js';

/** The tabs and topics this person is Sender for, to choose from for follow-ups */
function senderTopics(ctx) {
    const byTab = new Map();
    for (const r of Object.values(myRoles(ctx.state.model.tabs, ctx.me()))) {
        if (r.role !== 'Sender') continue;
        if (!byTab.has(r.tab)) byTab.set(r.tab, []);
        if (!byTab.get(r.tab).includes(r.topic)) byTab.get(r.tab).push(r.topic);
    }
    return [...byTab.entries()].map(([tab, topics]) => ({ tab, topics }));
}

function followUpGroup(ctx) {
    const s = ctx.state;
    const p = followUpPrefs(s.personal);
    const chosen = p.topics === 'all' ? null : new Set(p.topics);
    const mine = s.model ? senderTopics(ctx) : [];
    return html`
        <div class="group-title" id="followups">Follow-ups</div>
        <div class="group">
            <div class="row">
                <div class="row-icon hue-indigo">${icon('reply', 'sm')}</div>
                <div class="row-main"><div class="row-title">Follow up automatically</div>
                    <div class="row-sub">${p.auto
                        ? `Each run ${s.personal.mode === 'send' ? 'sends' : 'drafts'} up to ${plural(p.count, 'follow-up')}, ${p.days} days after each email, while there's no reply`
                        : 'Off: follow up by hand on the Follow-ups page'}</div></div>
                ${toggle('fu-auto', p.auto, 'Follow up automatically')}
            </div>
            <div class="row">
                <div class="row-main"><div class="row-title">Number of follow-ups</div>
                    <div class="row-sub">Each one goes only if the learner hasn't replied to the one before</div></div>
                ${segmented('fu-count', [1, 2, 3].map((n) => ({ value: String(n), label: String(n) })), String(p.count))}
            </div>
            <div class="row">
                <div class="row-main"><div class="row-title">Days to wait</div>
                    <div class="row-sub">After the email, or the last follow-up, was sent</div></div>
                <input class="input" type="number" min="1" max="60" value="${p.days}" data-change="fu-days" style="width:80px" aria-label="Days to wait">
            </div>
            <div class="row">
                <div class="row-main"><div class="row-title">Topics</div>
                    <div class="row-sub">${chosen ? plural(chosen.size, 'program or topic', 'programs and topics') + ' chosen' : 'Every topic you are Sender for'}</div></div>
                ${segmented('fu-topics', [{ value: 'all', label: 'All my topics' }, { value: 'chosen', label: 'Choose' }], chosen ? 'chosen' : 'all')}
            </div>
            ${chosen ? html`<div class="topic-pick">${mine.length ? mine.map((t) => html`
                <label><input type="checkbox" data-change="fu-topic" data-value="${t.tab}" ${chosen.has(t.tab) ? 'checked' : ''}><b>${t.tab}</b><span class="faint small">whole program</span></label>
                <div class="sub">${t.topics.map((topic) => {
                    const v = `${t.tab}${PLACE_SEP}${topic}`;
                    return html`<label><input type="checkbox" data-change="fu-topic" data-value="${v}" ${chosen.has(v) || chosen.has(t.tab) ? 'checked' : ''} ${chosen.has(t.tab) ? 'disabled' : ''}>${topic}</label>`;
                })}</div>`) : html`<div class="small muted">You aren't Sender for any topic yet.</div>`}</div>` : ''}
            ${!s.gmailRead ? html`<div class="row">
                <div class="row-icon warn">${icon('lock', 'sm')}</div>
                <div class="row-main"><div class="row-title">Follow-ups need to see your Gmail</div>
                    <div class="row-sub">To check whether each learner replied. Asked once; runs work without it.</div></div>
                <button class="btn sm primary" data-action="fu-allow">Allow follow-ups</button>
            </div>` : ''}
        </div>
        <div class="group-foot">Your own choice: it doesn't change anyone else's. Follow-ups are replies in the learner's thread, and go out the same way as your emails (${s.personal.mode === 'send' ? 'sent straight away' : 'as drafts for you to send'}). The texts are on the Email page. You can always follow up by hand on the Follow-ups page.</div>`;
}

function siteRow(name, glyph, hue, status, url, at = 0) {
    const when = at ? ` · checked ${relative(at)}` : '';
    const text = status === 'ok' ? `Signed in${when}` : status === 'no' ? `Not signed in${when}` : 'Not checked yet: click Check now';
    const dot = status === 'ok' ? 'good' : status === 'no' ? 'bad' : '';
    return html`<div class="row">
        <div class="row-icon ${hue}">${icon(glyph, 'sm')}</div>
        <div class="row-main"><div class="row-title">${name}</div><div class="row-sub row-flex" style="gap:6px"><span class="dot ${dot}"></span>${text}</div></div>
        ${status === 'no' ? html`<a class="btn sm" href="${url}" target="_blank">${icon('external', 'xs')} Sign in</a>` : ''}
    </div>`;
}

function modeCard(mode, on, glyph, title, text, tag) {
    return html`<button class="mode-card ${on ? 'on' : ''}" data-action="set-mode" data-mode="${mode}" role="radio" aria-checked="${on}">
        <div class="mode-top"><div class="row-icon ${mode === 'send' ? 'warn' : ''}">${icon(glyph, 'sm')}</div><span class="radio"></span></div>
        <div class="mode-title">${title}</div>
        <div class="small muted">${text}</div>
        ${tag ? html`<span class="pill good" style="align-self:flex-start">${tag}</span>` : ''}
    </button>`;
}

function topicListRow(ctx) {
    const u = ctx.d.updates;
    const v = kypDate(ctx.state.seed.version);
    if (!u.tabs.length) {
        return html`<div class="row">
            <div class="row-icon good">${icon('check', 'sm')}</div>
            <div class="row-main"><div class="row-title">Topic lists are up to date</div><div class="row-sub">Matches the KYPs${v ? ` as of ${v}` : ''}</div></div>
        </div>`;
    }
    return html`<div class="row">
        <div class="row-icon hue-violet">${icon('sparkle', 'sm')}</div>
        <div class="row-main"><div class="row-title">New topics from the latest KYPs</div>
            <div class="row-sub">${[u.fresh ? plural(u.fresh, 'new topic') : '', u.renamed ? `${u.renamed} renamed` : '', u.moved ? `${u.moved} moved to their own section` : '', u.linked ? `${plural(u.linked, 'topic')} linked to more Uplevel names` : '', u.retired ? `${u.retired} to move to Older curriculum` : ''].filter(Boolean).join(', ')} in ${plural(u.tabs.length, 'program')}${v ? ` · KYPs as of ${v}` : ''}</div></div>
        <button class="btn sm primary" data-action="review-update">Review</button>
    </div>`;
}

const problemRow = (p) => html`<div class="row">
    <div class="row-icon warn">${icon('alert', 'sm')}</div>
    <div class="row-main"><div class="row-title">${p.message}</div><div class="row-sub">In the team sheet: ${p.tab}${p.row ? `, row ${p.row}` : ''}</div></div>
</div>`;

/** Where cohorts come from: every cohort of each learner and class, or question 600's one per learner. */
function cohortSourceRow(m, last) {
    const q = Number(m.settings.metabase_question) || TEAM_QUESTION_ID;
    const ran = last && last.question === q && typeof last.fullCohorts === 'boolean';
    if (ran && last.fullCohorts) {
        return html`<div class="row"><div class="row-icon good">${icon('check', 'sm')}</div>
            <div class="row-main"><div class="row-title">Every cohort of each learner and each class</div>
                <div class="row-sub">From Metabase question ${q}</div></div></div>`;
    }
    if (ran) {
        return html`<div class="row"><div class="row-icon warn">${icon('alert', 'sm')}</div>
            <div class="row-main"><div class="row-title">Only one cohort per learner</div>
                <div class="row-sub">The ratings come from an older Metabase question that shows only one cohort per learner, so more sessions wait for a pick on Decisions. Ask whoever looks after the team sheet to switch it to the team's ratings question (${TEAM_QUESTION_ID}).</div></div></div>`;
    }
    return html`<div class="row"><div class="row-icon hue-teal">${icon('users', 'sm')}</div>
        <div class="row-main"><div class="row-title">Ratings come from Metabase (question ${q})</div>
            <div class="row-sub">After the next run, this shows whether each learner's cohorts are all known.</div></div></div>`;
}

export function render(ctx) {
    const s = ctx.state;
    const me = s.me;
    const m = s.model;
    const send = s.personal.mode === 'send';
    const next = s.status.nextRun;
    const slots = slotsOf(s.personal);
    const redirect = `https://${chrome.runtime.id}.chromiumapp.org/`;
    const theme = getTheme();
    return html`<div class="page" style="max-width:780px">
        <header class="page-head"><div>
            <h1 class="title">Settings${helpLink('docs/SETUP.md#c-install-and-connect-everyone', 'Setting up the extension')}</h1>
            <p class="subtitle">Your account, the team sheet, and how your emails go out.</p>
        </div></header>

        <div class="group-title">Google account</div>
        <div class="group">
            ${me ? html`<div class="row">
                    ${avatar(me.email, 40)}
                    <div class="row-main"><div class="row-title">${me.name || nameOf(me.email)}</div><div class="row-sub">${me.email}</div></div>
                    <button class="btn sm" data-action="connect">Switch account</button>
                    <button class="btn sm quiet" data-action="disconnect">${icon('logout', 'xs')} Disconnect</button>
                </div>`
            : html`<div class="row">
                    <div class="row-icon">${icon('google', 'sm')}</div>
                    <div class="row-main"><div class="row-title">Not connected</div><div class="row-sub">Connect the Google account whose Gmail should hold your emails.</div></div>
                    <button class="btn primary" data-action="connect">Connect Google</button>
                </div>`}
        </div>
        ${!GOOGLE_CLIENT_ID ? html`<div class="group-foot text-bad">Google sign-in isn't set up in this copy of the extension yet. Ask whoever shared it with you.</div>` : ''}

        <div class="group-title">Team sheet</div>
        <div class="group">
            <div class="row">
                <div class="row-icon ${m ? 'good' : s.loadError ? 'bad' : 'gray'}">${icon('table', 'sm')}</div>
                <div class="row-main"><div class="row-title">${m ? m.title : 'Team sheet'}</div>
                    <div class="row-sub">${m ? `The team's shared sheet · ${plural(m.programTabs.length, 'program')}` : !me ? 'Opens once you connect Google' : s.loadError ? `${s.loadError} If it keeps happening, ask the sheet's owner to share it with you as an Editor.` : 'Loading…'}</div></div>
                ${s.loadError ? html`<button class="btn sm primary" data-action="sheet-retry">${icon('refresh', 'xs')} Retry</button>` : ''}
                <a class="btn sm" href="${TEAM_SHEET_URL}" target="_blank">${icon('external', 'xs')} Open</a>
            </div>
            ${m && s.seed ? topicListRow(ctx) : ''}
        </div>
        <div class="group-foot">Everyone uses this one sheet. It's built into the extension, so there's nothing to set.</div>

        <div class="group-title">Metabase and Uplevel</div>
        <div class="group">
            ${siteRow('Metabase', 'database', 'hue-indigo', s.sites.metabase, METABASE_URL, s.sites.at)}
            ${siteRow('Uplevel', 'graduation', 'hue-teal', s.sites.uplevel, UPLEVEL_URL, s.sites.at)}
        </div>
        <div class="group-foot row-flex">The extension uses your logins in this Chrome. Checking opens each site briefly in the background. <button class="btn plain sm" data-action="check-sites">${icon('refresh', 'xs')} Check now</button></div>

        <div class="group-title">How emails go out</div>
        <div class="group"><div class="mode-cards" role="radiogroup">
            ${modeCard('draft', !send, 'inbox', 'Save as drafts', 'Drafts wait in your Gmail. You review and send them yourself.', 'Recommended to start')}
            ${modeCard('send', send, 'send', 'Send automatically', 'Emails go to learners straight from your Gmail, with no review step.')}
        </div></div>
        <div class="group-foot">Only affects topics where you're the Sender. Every email is recorded in the sheet either way, and no learner gets the same email twice.</div>

        ${followUpGroup(ctx)}

        <div class="group-title" id="schedule">Schedule</div>
        <div class="group"><div class="row">
            <div class="row-icon hue-orange">${icon('calendar', 'sm')}</div>
            <div class="row-main"><div class="row-title">Run automatically</div>
                <div class="row-sub">${s.autoRun ? `${describeSlots(slots)}, India time${next ? ` · next ${whenLong(next)} (${relative(next)})` : ''}` : 'Off: runs happen only when you click Run now'}</div></div>
            <label class="switch"><input type="checkbox" data-change="auto-run" ${s.autoRun ? 'checked' : ''} aria-label="Run automatically"><span></span></label>
        </div>
        ${s.autoRun ? html`${slots.map((slot, i) => html`<div class="row slot-row">
            <div class="row-icon hue-orange">${icon('clock', 'sm')}</div>
            <select class="input slot-day" data-change="slot-day" data-i="${i}" aria-label="Day">
                ${DAY_CHOICES.map((c) => html`<option value="${c.value}" ${c.value === slot.day ? 'selected' : ''}>${c.label}</option>`)}
            </select>
            <input class="input slot-time" type="time" value="${timeText(slot)}" data-change="slot-time" data-i="${i}" aria-label="Time, India time">
            <button class="btn sm quiet" data-action="slot-remove" data-i="${i}" title="${slots.length === 1 ? 'Keep at least one time' : 'Remove this time'}" ${slots.length === 1 ? 'disabled' : ''} aria-label="Remove this time">${icon('x', 'xs')}</button>
        </div>`)}
        <div class="row">
            <button class="btn sm" data-action="slot-add">${icon('plus', 'xs')} Add a time</button>
            ${isDefaultSlots(slots) ? '' : html`<button class="btn sm quiet" data-action="slot-reset">Back to Mondays 10:00 and Fridays 12:00</button>`}
        </div>` : ''}
        </div>
        <div class="group-foot">Your own times: they don't change anyone else's. India time. Chrome needs to be open; if it was closed at that time, the run happens when Chrome next opens. Each run looks at the last ${m ? m.settings.lookback_days : 7} days of classes and today, and running more often never emails anyone twice.</div>

        <div class="group-title">Appearance</div>
        <div class="group"><div class="row">
            <div class="row-icon hue-blue">${icon(theme === 'dark' ? 'moon' : theme === 'light' ? 'sun' : 'monitor', 'sm')}</div>
            <div class="row-main"><div class="row-title">Theme</div><div class="row-sub">System follows your computer's light or dark setting</div></div>
            ${segmented('theme', [{ value: 'system', label: 'System', icon: 'monitor' }, { value: 'light', label: 'Light', icon: 'sun' }, { value: 'dark', label: 'Dark', icon: 'moon' }], theme)}
        </div></div>

        ${m ? html`
        <div class="group-title" id="cohorts">Learner programs</div>
        <div class="group">${cohortSourceRow(m, s.status.lastRun)}</div>
        <div class="group">${m.cohorts.rules.length ? m.cohorts.rules.map((r) => html`<div class="row">
            <div class="row-icon hue-teal">${icon('users', 'sm')}</div>
            <div class="row-main"><div class="row-title">Cohort name contains “${r.text}”</div>
                <div class="row-sub">${r.places.join(' · ')}${r.note ? ` — ${r.note}` : ''}</div></div>
        </div>`) : html`<div class="row"><div class="row-main"><div class="row-title">No cohorts listed</div><div class="row-sub">Every shared class session waits for a pick on the Decisions page.</div></div></div>`}</div>
        <div class="group-foot">When a topic is in programs with different Senders, each learner goes to the program their cohort matches. These rules are in the team sheet (Cohorts tab); new programs made in the extension add one.</div>

        <div class="group-title" id="sheet-health">Team sheet health</div>
        <div class="group">
            ${m.problems.length ? html`${m.problems.slice(0, 3).map((p) => problemRow(p))}
                ${m.problems.length > 3 ? html`<details class="more-problems"><summary class="row small muted">Show ${plural(m.problems.length - 3, 'more problem')}</summary>${m.problems.slice(3, 50).map((p) => problemRow(p))}</details>` : ''}` : html`<div class="row"><div class="row-icon good">${icon('check', 'sm')}</div><div class="row-main"><div class="row-title">No problems found</div><div class="row-sub">Emails, Senders and decisions all check out.</div></div></div>`}
        </div>
        ` : ''}

        <div class="group-title">About</div>
        <div class="group">
            ${versionRows(ctx, ctx.state.updateFolderChosen)}
            <div class="row"><div class="row-icon hue-blue">${icon('info', 'sm')}</div>
                <div class="row-main"><div class="row-title">Help</div><div class="row-sub">The guide explains how topics, runs, follow-ups and updates work. For anything else, ask whoever shared the extension with you.</div></div>
                <a class="btn sm" href="${GUIDE_URL}" target="_blank" rel="noopener">${icon('external', 'xs')} Open the guide</a></div>
            <details class="tech"><summary class="row small muted">For setup and support (technical details)</summary>
                <div class="row"><div class="row-main"><div class="row-title">Extension ID</div><div class="row-sub"><code>${chrome.runtime.id}</code></div></div></div>
                <div class="row"><div class="row-main"><div class="row-title">Google redirect URI</div><div class="row-sub"><code>${redirect}</code></div></div>
                    <button class="btn sm quiet" data-action="copy" data-text="${redirect}">${icon('copy', 'xs')} Copy</button></div>
            </details>
        </div>
    </div>`;
}

export function actions(ctx) {
    return {
        connect: (el) => ctx.ops.connect(el),
        disconnect: () => ctx.ops.disconnect(),
        'check-sites': (el) => ctx.ops.checkSites(el),
        'sheet-retry': (el) => ctx.ops.reload(el),
        'set-mode': (el) => ctx.ops.setMode(el.dataset.mode),
        'change:auto-run': (el) => ctx.ops.setAutoRun(el.checked),
        'change:slot-day': (el) => {
            const slots = slotsOf(ctx.state.personal).map((x) => ({ ...x }));
            slots[Number(el.dataset.i)].day = parseDay(el.value);
            return ctx.ops.setSlots(slots);
        },
        'change:slot-time': (el) => {
            const [hour, minute] = String(el.value).split(':').map(Number);
            if (!Number.isInteger(hour) || !Number.isInteger(minute)) { ctx.render(); toast('A run time needs a time. The saved one is kept.', 'bad'); return null; }
            const slots = slotsOf(ctx.state.personal).map((x) => ({ ...x }));
            Object.assign(slots[Number(el.dataset.i)], { hour, minute });
            return ctx.ops.setSlots(slots);
        },
        'slot-add': () => {
            const slots = slotsOf(ctx.state.personal);
            // The first day without a run, at 10:00
            const free = DAY_CHOICES.find((c) => typeof c.value === 'number' && !slots.some((x) => onDay(x, c.value)));
            return ctx.ops.setSlots([...slots, { day: free ? free.value : 1, hour: free ? 10 : 15, minute: 0 }]);
        },
        'slot-remove': (el) => ctx.ops.setSlots(slotsOf(ctx.state.personal).filter((_, i) => i !== Number(el.dataset.i))),
        'slot-reset': () => ctx.ops.setSlots(DEFAULT_SLOTS),
        'seg:theme': (value) => { setTheme(value); ctx.render(); },
        'change:fu-auto': (el) => ctx.ops.saveFollowUpPrefs({ auto: el.checked }, el.checked ? 'Automatic follow-ups are on' : 'Automatic follow-ups are off'),
        'seg:fu-count': (value) => ctx.ops.saveFollowUpPrefs({ count: Number(value) }, `Up to ${plural(Number(value), 'follow-up')} per learner`),
        'change:fu-days': (el) => {
            const n = Number(el.value);
            if (!Number.isInteger(n) || n < 1 || n > 60) { ctx.render(); throw new Error('Pick from 1 to 60 days.'); }
            return ctx.ops.saveFollowUpPrefs({ days: n }, `Follow-ups wait ${plural(n, 'day')}`);
        },
        'seg:fu-topics': (value) => {
            if (value === 'all') return ctx.ops.saveFollowUpPrefs({ topics: 'all' }, 'Follow-ups for all your topics');
            // Start from every tab ticked, so nothing changes until the person unticks something
            const tabs = senderTopics(ctx).map((t) => t.tab);
            return ctx.ops.saveFollowUpPrefs({ topics: tabs.length ? tabs : 'all' }, 'Untick what you don’t want follow-ups for');
        },
        'change:fu-topic': (el) => {
            const p = followUpPrefs(ctx.state.personal);
            const set = new Set(p.topics === 'all' ? [] : p.topics);
            const v = el.dataset.value;
            if (el.checked) set.add(v); else set.delete(v);
            // A whole tab covers its topics: drop single topics of a tab once the tab is ticked
            if (el.checked && !v.includes(PLACE_SEP)) [...set].filter((x) => x.startsWith(`${v}${PLACE_SEP}`)).forEach((x) => set.delete(x));
            if (!set.size) { ctx.render(); throw new Error('Keep at least one, or pick All my topics.'); }
            return ctx.ops.saveFollowUpPrefs({ topics: [...set] });
        },
        'fu-allow': (el) => ctx.ops.allowGmailRead(el),
        copy: async (el) => { await navigator.clipboard.writeText(el.dataset.text); toast('Copied'); },
    };
}
