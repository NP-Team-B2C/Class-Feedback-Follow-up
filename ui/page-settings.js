import { kypDate } from '../lib/topic-sync.js';
import { GOOGLE_CLIENT_ID, METABASE_URL, UPLEVEL_URL, TEAM_QUESTION_ID, DEFAULT_SLOTS } from '../lib/config.js';
import { slotsOf, describeSlots, DAY_CHOICES, parseDay, timeText, onDay, isDefaultSlots } from '../lib/schedule.js';
import { html, icon, avatar, nameOf, toast, whenLong, relative, plural, segmented, getTheme, setTheme } from './kit.js';

function siteRow(name, glyph, hue, status, url) {
    const text = status === 'ok' ? 'Signed in' : status === 'no' ? 'Not signed in' : 'Not checked yet';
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
            <div class="row-sub">${[u.fresh ? plural(u.fresh, 'new topic') : '', u.renamed ? `${u.renamed} renamed` : '', u.moved ? `${u.moved} moved to their own section` : '', u.linked ? `${plural(u.linked, 'topic')} linked to more Uplevel names` : '', u.retired ? `${u.retired} to move to Older curriculum` : ''].filter(Boolean).join(', ')} in ${plural(u.tabs.length, 'tab')}${v ? ` · KYPs as of ${v}` : ''}</div></div>
        <button class="btn sm primary" data-action="review-update">Review</button>
    </div>`;
}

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
                <div class="row-sub">Metabase question ${q} shows one of each learner's cohorts and not the class's, so more sessions wait for a pick. To fix it, set metabase_question in the sheet's Settings tab to ${TEAM_QUESTION_ID}, the team's ratings question.</div></div></div>`;
    }
    return html`<div class="row"><div class="row-icon hue-teal">${icon('users', 'sm')}</div>
        <div class="row-main"><div class="row-title">Ratings come from Metabase question ${q}</div>
            <div class="row-sub">After the next run this shows whether it lists every cohort of each learner and class.</div></div></div>`;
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
            <h1 class="title">Settings</h1>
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
        ${!GOOGLE_CLIENT_ID ? html`<div class="group-foot text-bad">The Google client ID isn't set in lib/config.js, so sign-in can't work yet. See docs/SETUP.md, part A.</div>` : ''}

        <div class="group-title">Team sheet</div>
        <div class="group">
            ${s.sheetId ? html`<div class="row">
                <div class="row-icon ${m ? 'good' : s.loadError ? 'bad' : 'gray'}">${icon('table', 'sm')}</div>
                <div class="row-main"><div class="row-title">${m ? m.title : 'Team sheet'}</div>
                    <div class="row-sub">${m ? `${m.programTabs.length} program tabs` : s.loadError || 'Loading…'}</div></div>
                <a class="btn sm" href="https://docs.google.com/spreadsheets/d/${s.sheetId}/edit" target="_blank">${icon('external', 'xs')} Open</a>
            </div>` : ''}
            <div class="row"><div class="row-main field">
                <label class="label" for="sheet-link">${s.sheetId ? 'Switch to another sheet' : 'Paste the team sheet link'}</label>
                <div class="row-flex">
                    <input class="input" id="sheet-link" placeholder="https://docs.google.com/spreadsheets/d/…" style="flex:1;min-width:240px" data-enter="save-sheet">
                    <button class="btn ${s.sheetId ? '' : 'primary'}" data-action="save-sheet">Save</button>
                </div>
            </div></div>
            ${m && s.seed ? topicListRow(ctx) : ''}
            <div class="row">
                <div class="row-icon hue-violet">${icon('sparkle', 'sm')}</div>
                <div class="row-main"><div class="row-title">Setting up for the team?</div>
                    <div class="row-sub">Create the sheet with every program tab and topic filled in. Only one person does this, once.</div></div>
                <button class="btn sm" data-action="create-sheet" ${me ? '' : 'disabled'}>Create team sheet</button>
            </div>
        </div>

        <div class="group-title">Metabase and Uplevel</div>
        <div class="group">
            ${siteRow('Metabase', 'database', 'hue-indigo', s.sites.metabase, METABASE_URL)}
            ${siteRow('Uplevel', 'graduation', 'hue-teal', s.sites.uplevel, UPLEVEL_URL)}
        </div>
        <div class="group-foot row-flex">The extension uses your logins in this Chrome. <button class="btn plain sm" data-action="check-sites">${icon('refresh', 'xs')} Check now</button></div>

        <div class="group-title">How emails go out</div>
        <div class="group"><div class="mode-cards" role="radiogroup">
            ${modeCard('draft', !send, 'inbox', 'Save as drafts', 'Drafts wait in your Gmail. You review and send them yourself.', 'Recommended to start')}
            ${modeCard('send', send, 'send', 'Send automatically', 'Emails go to learners straight from your Gmail, with no review step.')}
        </div></div>
        <div class="group-foot">Only affects topics where you're the Sender. Every email is recorded in the sheet either way, and no learner gets the same email twice.</div>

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
        <div class="group-foot">Your own times: they don't change anyone else's. India time. Chrome needs to be open; if it was closed at that time, the run happens when Chrome next opens. Each run looks at the last ${m ? m.settings.lookback_days : 7} days of classes, so running more often doesn't email anyone twice.</div>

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
        <div class="group-foot">When a topic is in programs with different Senders, each learner goes to the program their cohort matches. Change this in the team sheet's Cohorts tab.</div>

        <div class="group-title" id="sheet-health">Team sheet health</div>
        <div class="group">
            ${m.problems.length ? m.problems.slice(0, 25).map((p) => html`<div class="row">
                <div class="row-icon warn">${icon('alert', 'sm')}</div>
                <div class="row-main"><div class="row-title">${p.message}</div><div class="row-sub">${p.tab}${p.row ? `, row ${p.row}` : ''}</div></div>
            </div>`) : html`<div class="row"><div class="row-icon good">${icon('check', 'sm')}</div><div class="row-main"><div class="row-title">No problems found</div><div class="row-sub">Emails, Senders and decisions all check out.</div></div></div>`}
        </div>
        ${ctx.d.unplaced.length ? html`
            <div class="group-title" id="unplaced">Topics not in any tab</div>
            <div class="group">${ctx.d.unplaced.map((u) => html`<div class="row">
                <div class="row-icon ${u.low ? 'warn' : 'hue-indigo'}">${icon('layers', 'sm')}</div>
                <div class="row-main"><div class="row-title">${u.topic}</div>
                    <div class="row-sub">${[u.firstSeen && u.firstSeen !== 'setup' ? `First seen ${u.firstSeen}` : '', u.exampleClass, u.cohorts, u.note].filter(Boolean).join(' · ') || 'Seen in a recent class'}</div></div>
                ${u.low ? html`<span class="pill warn" title="Low ratings in the last run. Nobody was emailed.">${plural(u.low, 'low rating')}</span>` : ''}
            </div>`)}</div>
            <div class="group-foot">Every rated topic that isn't in a tab shows up here, with or without low ratings. Add it to the right tab in the sheet, or to Also matches of a topic with the right Sender (copy the name exactly). It then leaves this list, and you can delete its row from the Unplaced topics tab.</div>` : ''}` : ''}

        <div class="group-title">About</div>
        <div class="group">
            <div class="row"><div class="row-main"><div class="row-title">Extension ID</div><div class="row-sub"><code>${chrome.runtime.id}</code></div></div></div>
            <div class="row"><div class="row-main"><div class="row-title">Google redirect URI</div><div class="row-sub"><code>${redirect}</code></div></div>
                <button class="btn sm quiet" data-action="copy" data-text="${redirect}">${icon('copy', 'xs')} Copy</button></div>
        </div>
    </div>`;
}

export function actions(ctx) {
    return {
        connect: (el) => ctx.ops.connect(el),
        disconnect: () => ctx.ops.disconnect(),
        'save-sheet': (el) => ctx.ops.saveSheet(document.getElementById('sheet-link').value, el.tagName === 'BUTTON' ? el : null),
        'create-sheet': (el) => ctx.ops.createSheet(el),
        'check-sites': (el) => ctx.ops.checkSites(el),
        'set-mode': (el) => ctx.ops.setMode(el.dataset.mode),
        'change:auto-run': (el) => ctx.ops.setAutoRun(el.checked),
        'change:slot-day': (el) => {
            const slots = slotsOf(ctx.state.personal).map((x) => ({ ...x }));
            slots[Number(el.dataset.i)].day = parseDay(el.value);
            return ctx.ops.setSlots(slots);
        },
        'change:slot-time': (el) => {
            const [hour, minute] = String(el.value).split(':').map(Number);
            if (!Number.isInteger(hour) || !Number.isInteger(minute)) return null; // cleared: keep the saved time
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
        copy: async (el) => { await navigator.clipboard.writeText(el.dataset.text); toast('Copied'); },
    };
}
