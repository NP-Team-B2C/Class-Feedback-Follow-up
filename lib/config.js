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

export const METABASE_URL = 'https://metabase.interviewkickstart.com';
export const UPLEVEL_URL = 'https://uplevel.interviewkickstart.com';
export const QUESTION_ID = 600;

export const COL = {
    topic: 'Topic Name',
    className: 'Class Name',
    date: 'submit_date',
    studentUrl: 'student_url',
    cohort: 'cohort',
    overall: 'overall_average',
};

// Rating question column → how it reads in the email ("especially around ...")
export const QUESTIONS = {
    'Did you find the content relevant?': 'how relevant the content was',
    'Please rate the speaker on knowledge': "the instructor's subject knowledge",
    'Please rate the speaker on teaching skills.': 'how the material was taught',
    'Was the session interactive?': 'how interactive the session was',
    'Were all your questions addressed?': 'getting your questions answered',
};
export const LOW_AREAS_FALLBACK = 'a few parts of the session';

export const DEFAULT_SETTINGS = {
    overall_below: 4,
    any_question_at_or_below: 3,
    lookback_days: 7,
    subject: 'Your feedback on {class_name}',
    body: [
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
    // The bundled KYP topic list last applied to this sheet (Topics → Review → Update the sheet).
    // Edits made in the sheet after that aren't offered for undoing until a newer list ships.
    topic_list_version: '',
};

export const PLACEHOLDERS = ['first_name', 'full_name', 'class_name', 'class_date', 'topic', 'low_areas', 'sender_name'];

// Shared sheet layout
export const TAB = {
    decisions: 'Class decisions',
    drafted: 'Drafted',
    unplaced: 'Unplaced topics',
    settings: 'Settings',
    changes: 'Change log',
};
export const SYSTEM_TABS = Object.values(TAB);
export const HEADERS = {
    program: ['Section', 'Topic', 'Sender', 'CC', 'Notes', 'Also matches'],
    [TAB.decisions]: ['Class name', 'Topic', 'Tab', 'Decided by', 'Decided at', 'Candidate tabs', 'Cohorts seen'],
    [TAB.drafted]: ['Key', 'Student ID', 'Class date', 'Class name', 'Topic', 'Tab', 'Sender', 'Status', 'Gmail ID', 'Time'],
    [TAB.unplaced]: ['Topic', 'First seen', 'Example class', 'Cohorts seen', 'Note'],
    [TAB.settings]: ['Key', 'Value'],
    [TAB.changes]: ['Time', 'Who', 'Tab', 'Where', 'Old', 'New', 'Via'],
};
export const ALL_TOPICS = 'All topics';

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
