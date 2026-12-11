// Fixed settings for the whole team. Team-adjustable values (limits, lookback, template)
// live in the shared sheet's Settings tab; these are the defaults used to create it.

// Paste the OAuth client ID from Google Cloud here before sharing the extension
// (see docs/SETUP.md). Until then, each person can paste it on the Setup page.
export const GOOGLE_CLIENT_ID = '378148636548-k1ldd5i6g5ude96jqmcvugfur7md3se5.apps.googleusercontent.com';

export const GOOGLE_SCOPES = [
    'openid',
    'https://www.googleapis.com/auth/userinfo.email',
    'https://www.googleapis.com/auth/userinfo.profile',
    'https://www.googleapis.com/auth/gmail.compose',
    'https://www.googleapis.com/auth/spreadsheets',
];
// Asked only when a person first uses follow-ups: to see whether a feedback email was sent and
// whether the learner replied. Runs work without it.
export const GMAIL_READ_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';

// The team's shared sheet: who follows up on which topic, plus the extension's own tabs. Everyone
// uses this one; it isn't chosen or created in the extension. Only people at interviewkickstart.com
// can open it, and the extension needs Editor access to it.
export const TEAM_SHEET_ID = '1tJmHnXgshDQFBrQ-hwOI2rR6WZ9c9SCLd9OBnwGi8tk';
export const TEAM_SHEET_URL = `https://docs.google.com/spreadsheets/d/${TEAM_SHEET_ID}/edit`;

// Where new versions come from (lib/updater.js): the public repository's main branch. Whoever can
// push there decides what everyone is offered when they click Update.
export const GITHUB_REPO = 'NP-Team-B2C/Class-Feedback-Follow-up';
export const GITHUB_BRANCH = 'main';
/** How often the extension looks for a newer version on GitHub */
export const UPDATE_CHECK_MINUTES = 180;

export const METABASE_URL = 'https://metabase.interviewkickstart.com';
export const UPLEVEL_URL = 'https://uplevel.interviewkickstart.com';
// The ratings question: the team's own (every cohort of each learner and of each class; see
// docs/SETUP.md part D), or 600 ("Zoom Poll Answers - Live Classes", one cohort per learner).
// The sheet's Settings tab (metabase_question) can point to either.
export const TEAM_QUESTION_ID = 2680;
export const QUESTION_ID = 600;

// Uplevel stores people's names and emails encrypted, so the questions' instructor column is
// unreadable: the instructor comes from the class name ("… with Priya") and the learner from Uplevel.
export const COL = {
    topic: 'Topic Name',
    className: 'Class Name',
    date: 'submit_date',
    studentUrl: 'student_url',
    cohort: 'cohort',
    overall: 'overall_average',
    // Only in the team's question
    learnerCohorts: 'learner_cohorts',
    classCohorts: 'class_cohorts',
};
/** How cohort lists are separated in learner_cohorts and class_cohorts */
export const COHORT_SEP = '|';

// Rating question column → how it reads in the email ("especially around ...")
export const QUESTIONS = {
    'Did you find the content relevant?': 'how relevant the content was',
    'Please rate the speaker on knowledge': "the instructor's subject knowledge",
    'Please rate the speaker on teaching skills.': 'how the material was taught',
    'Was the session interactive?': 'how interactive the session was',
    'Were all your questions addressed?': 'getting your questions answered',
};
export const LOW_AREAS_FALLBACK = 'a few parts of the session';

// {low_area_questions}: one bullet for each question the learner rated low, in this order.
// The first three are the team's own wording; the other two follow the same style.
export const QUESTION_BULLETS = {
    'Please rate the speaker on teaching skills.': 'Teaching Skills: Were the explanations difficult to follow, or did you feel the pace, structure, or overall delivery could have been better?',
    'Please rate the speaker on knowledge': 'Speaker’s Knowledge: Were there any specific topics where you felt more depth, technical clarity, or practical examples were needed?',
    'Was the session interactive?': 'Interactivity: Did you feel the session needed more engagement, discussions, or opportunities to ask questions?',
    'Did you find the content relevant?': 'Content Relevance: Did the content feel relevant to what you wanted to learn, or were there any particular concepts or sections that did not meet your expectations?',
    'Were all your questions addressed?': 'Questions Answered: Were there any questions you asked, or wanted to ask, that did not get a clear answer during the session?',
};

// The team's feedback email (2026-12). Each person can switch to their own version on the Email page.
const BODY = [
    'Hello {first_name},',
    '',
    'I hope you’re doing well.',
    '',
    'I’m {sender_name}, from the Curriculum Development Team at Interview Kickstart. I oversee the quality and learner experience of our live sessions.',
    '',
    'Thank you for attending the “{topic}” live class with {instructor} on {class_date}, and for taking the time to share your feedback.',
    '',
    'I reviewed your response and noticed that the session fell short of your expectations. While we strive to deliver high-quality, impactful learning experiences, your ratings indicate that there may have been certain areas where the session could have been more effective.',
    '',
    'To help us better understand your experience and identify specific areas for improvement, could you please share a little more detail on the following?',
    '',
    '{low_area_questions}',
    '',
    'Any specific examples or suggestions you could share would be extremely helpful.',
    '',
    'Your honest feedback is very valuable to us. It will help us understand the gaps in the learning experience and work on the necessary improvements for future sessions.',
    '',
    'Thank you again for your time and for helping us improve the learning experience at Interview Kickstart.',
    '',
    'Warm regards,',
    '{sender_name}',
].join('\n');

// Earlier default emails. A team sheet still holding one of these, unedited, gets the current one.
export const OLD_DEFAULT_BODIES = [
    // 2026-12-01: the team's email with four fixed questions
    [
        'Hello {first_name},',
        '',
        'I hope you’re doing well.',
        '',
        'I’m {sender_name}, from the Curriculum Development Team at Interview Kickstart. I oversee the quality and learner experience of our live sessions.',
        '',
        'Thank you for attending the “{topic}” live class with {instructor} on {class_date}, and for taking the time to share your feedback.',
        '',
        'I reviewed your response and noticed that the session fell short of your expectations. While we strive to deliver high-quality, impactful learning experiences, your ratings indicate that there may have been certain areas where the session could have been more effective.',
        '',
        'To help us better understand your experience and identify specific areas for improvement, could you please share a little more detail on the following?',
        '',
        '• Teaching Skills: Were the explanations difficult to follow, or did you feel the pace, structure, or overall delivery could have been better?',
        '• Speaker’s Knowledge: Were there any specific topics where you felt more depth, technical clarity, or practical examples were needed?',
        '• Interactivity: Did you feel the session needed more engagement, discussions, or opportunities to ask questions?',
        '• Overall Understanding: Were there any particular concepts or sections that you found difficult to understand or that did not meet your expectations?',
        '',
        'Any specific examples or suggestions you could share would be extremely helpful.',
        '',
        'Your honest feedback is very valuable to us. It will help us understand the gaps in the learning experience and work on the necessary improvements for future sessions.',
        '',
        'Thank you again for your time and for helping us improve the learning experience at Interview Kickstart.',
        '',
        'Warm regards,',
        '{sender_name}',
    ].join('\n'),
    // Before 2026-12-01
    [
        'Hi {first_name},',
        '',
        'Thank you for attending {class_name} on {class_date}, and for taking the time to rate it.',
        '',
        "We noticed the session didn't fully meet your expectations, especially around {low_areas}. We'd really like to understand what went wrong from your side.",
        '',
        'Could you reply with a few lines on:',
        "- what didn't work for you in this session, and",
        '- what would have made it more useful?',
        '',
        'Your feedback goes straight to the program team and helps us improve future classes.',
        '',
        'Thanks,',
        '{sender_name}',
    ].join('\n'),
];

/** Earlier default subjects. A sheet or a personal version still holding one, unedited, gets the current one */
export const OLD_DEFAULT_SUBJECTS = ['Your feedback on {class_name}'];

// Follow-ups: replies in the learner's thread when they haven't answered. One text per follow-up.
const FOLLOW_UP_BODIES = [
    [
        'Hi {first_name},',
        '',
        'I wanted to follow up on my earlier email about the “{topic}” live class with {instructor} on {class_date}.',
        '',
        'Your feedback really matters to us, and even a few lines on what didn’t work for you would help us improve future sessions.',
        '',
        'Thank you,',
        '{sender_name}',
    ],
    [
        'Hi {first_name},',
        '',
        'Just a gentle reminder about the “{topic}” class on {class_date}. If you have a moment, a short reply on what could have been better would mean a lot to us.',
        '',
        'Warm regards,',
        '{sender_name}',
    ],
    [
        'Hi {first_name},',
        '',
        'One last note about the “{topic}” class on {class_date}. If you’d like to share anything about your experience, just reply to this email.',
        '',
        'Thank you for learning with Interview Kickstart.',
        '',
        'Warm regards,',
        '{sender_name}',
    ],
].map((lines) => lines.join('\n'));
export const MAX_FOLLOW_UPS = 3;
/** Learners whose class was longer ago than this aren't checked for follow-ups */
export const FOLLOW_UP_WINDOW_DAYS = 30;
/** Each person's own follow-up choices before they change anything */
export const FOLLOW_UP_DEFAULTS = { auto: false, count: 1, days: 3, topics: 'all' };

export const DEFAULT_SETTINGS = {
    overall_below: 4,
    any_question_at_or_below: 3,
    lookback_days: 7,
    // The Metabase question the ratings come from (see TEAM_QUESTION_ID above)
    metabase_question: TEAM_QUESTION_ID,
    subject: 'Interview Kickstart | Your feedback on {class_name}',
    body: BODY,
    // The bundled KYP topic list last applied to this sheet (Topics → Review → Update the sheet).
    // Edits made in the sheet after that aren't offered for undoing until a newer list ships.
    topic_list_version: '',
    // The oldest extension version allowed to run (e.g. 0.9.0). Older copies show "Update" and don't
    // run or follow up until updated. Empty: any version runs.
    min_version: '',
    // The team's follow-up texts (subject: always "Re: " + the first email's subject)
    followup_1_body: FOLLOW_UP_BODIES[0],
    followup_2_body: FOLLOW_UP_BODIES[1],
    followup_3_body: FOLLOW_UP_BODIES[2],
};

export const PLACEHOLDERS = ['first_name', 'full_name', 'class_name', 'class_date', 'topic', 'instructor', 'low_areas', 'low_area_questions', 'sender_name'];
/** Follow-ups know the learner and the class, but not the ratings (the sheet doesn't keep them) */
export const FOLLOW_UP_PLACEHOLDERS = PLACEHOLDERS.filter((k) => k !== 'low_areas' && k !== 'low_area_questions');
/** Used for {instructor} when the ratings don't name one */
export const INSTRUCTOR_FALLBACK = 'our instructor';

// Shared sheet layout
export const TAB = {
    decisions: 'Class decisions',
    drafted: 'Drafted',
    unplaced: 'Unplaced topics',
    settings: 'Settings',
    changes: 'Change log',
    cohorts: 'Cohorts',
    followUps: 'Follow-ups',
};
export const SYSTEM_TABS = Object.values(TAB);
export const HEADERS = {
    program: ['Section', 'Topic', 'Sender', 'CC', 'Notes', 'Also matches'],
    // A row with a Class date applies to that session only; without one, to every session of the class
    [TAB.decisions]: ['Class name', 'Topic', 'Tab', 'Decided by', 'Decided at', 'Candidate tabs', 'Cohorts seen', 'Class date'],
    [TAB.cohorts]: ['Cohort name contains', 'Program', 'Note'],
    [TAB.drafted]: ['Key', 'Student ID', 'Class date', 'Class name', 'Topic', 'Tab', 'Sender', 'Status', 'Gmail ID', 'Time', 'Thread ID'],
    // Low ratings on: class dates with low ratings while the topic was in no program ("none"; empty on
    // rows from before dates were recorded). Status: blank (new), Placed or No emails. By, On: who, when
    [TAB.unplaced]: ['Topic', 'First seen', 'Example class', 'Cohorts seen', 'Note', 'Low ratings on', 'Status', 'By', 'On'],
    [TAB.settings]: ['Key', 'Value'],
    [TAB.changes]: ['Time', 'Who', 'Tab', 'Where', 'Old', 'New', 'Via'],
    // One row per follow-up created. Key is the Drafted key (student|class date|class name)
    [TAB.followUps]: ['Key', 'Follow-up', 'Sender', 'Status', 'Gmail ID', 'Thread ID', 'Time'],
};
export const ALL_TOPICS = 'All topics';
/** The Status column of Unplaced topics */
export const UNPLACED_STATUS = { placed: 'Placed', noEmails: 'No emails' };
/** Once a new topic is placed, its low ratings are drafted for classes up to this many days old */
export const CATCH_UP_DAYS = 30;

// Which program a cohort belongs to, from its Uplevel name. Used only when a topic is in programs with
// different Senders: for the cohorts the learner attended the class through, the cohorts the class was
// held for, and all the learner's cohorts (routing.js). Program: one tab, or several separated by ";",
// or "Tab › Section". The longest matching text wins. Written to the Cohorts tab once (keeping only
// tabs the sheet has); after that the team edits it in the sheet.
// Countries are from Uplevel's cohort list (checked 2026-12-01). India tracks confirmed 2026-12-01:
// For SWEs = Pro-code, For EMs = Low-code, For PM/TPM = No-code.
const US_AGENTIC = 'Agentic - Pro-code; Agentic - Low-code; Agentic - No-code; Agentic Interview Prep';
const INDIA = 'India - Transformative GenAI; Agentic Interview Prep';
export const DEFAULT_COHORTS = [
    ['Forward Deployed Engineering', 'FDE', 'US FDE cohorts'],
    ['FDE Program', 'FDE', 'India FDE cohorts'],
    ['FDE + Interview Prep', 'FDE', ''],
    ['Applied Agentic AI', US_AGENTIC, 'US agentic cohorts (SWEs, EMs, Tech Professionals)'],
    ['Applied Agentic AI for SWE', 'Agentic - Pro-code; Agentic Interview Prep', 'US SWE track (Pro-code), like India'],
    ['Applied Agentic AI for EM', 'Agentic - Low-code; Agentic Interview Prep', 'US EM track (Low-code), like India'],
    ['EdgeUp LevelUp', US_AGENTIC, 'US EdgeUp membership; members are also in their own program cohort'],
    ['EdgeUp StepUp', US_AGENTIC, 'US membership'],
    ['EdgeUp BoostUp', US_AGENTIC, 'US membership'],
    ['AgentUp', US_AGENTIC, 'US membership'],
    ['Transformative GenAI', INDIA, 'India cohorts; + Interview Lab is the India EdgeUp membership'],
    ['Transformative GenAI For SWEs', 'India - Transformative GenAI › Pro-code; Agentic Interview Prep', 'India SWE track'],
    ['Transformative GenAI For EM', 'India - Transformative GenAI › Low-code; Agentic Interview Prep', 'India EM track (Low-code)'],
    ['Transformative GenAI For PM', 'India - Transformative GenAI › No-code; Agentic Interview Prep', 'India PM/TPM track (No-code)'],
    ['Transformative GenAI For Tech Professionals', 'India - Transformative GenAI › No-code; Agentic Interview Prep', 'India Tech Professionals track (No-code)'],
    ['EdgeUp Cohort - IND', INDIA, 'India membership'],
    ['Agentic AI Bootcamp', INDIA, 'India cohorts'],
    ['- IND', INDIA, 'Any other India cohort (masterclasses, India programs)'],
    ['DEFAULT COHORT (IND)', INDIA, 'Catch-all India enrolment'],
    ['DEFAULT COHORT (USA)', US_AGENTIC, 'Catch-all US enrolment'],
    ['Machine Learning Interview Prep', 'IP Domain - ML', 'US ML interview prep'],
    ['Machine Learning SwitchUp', 'SwitchUp', ''],
    ['AI Data Science SwitchUp', 'SwitchUp', ''],
    ['Machine Learning Program', 'SwitchUp', 'Flagship ML'],
    ['Advanced Machine Learning Program', 'SwitchUp', ''],
    ['Machine Learning Flagship', 'SwitchUp', ''],
];

// A claim that never became a draft is treated as abandoned after this long
export const STALE_CLAIM_MS = 2 * 60 * 60 * 1000;

// Monday 10:00 and Friday 12:00, India time (UTC+5:30, no daylight saving)
export const DEFAULT_SLOTS = [
    { day: 1, hour: 10, minute: 0 },
    { day: 5, hour: 12, minute: 0 },
];
export const IST_OFFSET_MS = 330 * 60 * 1000;

// Pause between Uplevel lookups, to be gentle with the site
export const LOOKUP_DELAY_MS = 150;
