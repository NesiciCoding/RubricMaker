import type {
    Rubric,
    Folder,
    Student,
    Class,
    StudentRubric,
    Attachment,
    GradeScale,
    CommentSnippet,
    AppSettings,
    RubricFormat,
    LinkedStandard,
    CommentBankItem,
    ExportTemplate,
    SelfAssessment,
    SpeakingSession,
    DocumentAnalysisResult,
    RubricCriterion,
    UserTemplate,
    Test,
    StudentTest,
    EssayAssignment,
    EssaySubmission,
    EssayTemplate,
    GradingTask,
    Message,
    FlashcardDeck,
    FlashcardAssignment,
    FlashcardReview,
    MasteryTarget,
    NewsFlash,
    NewsFlashRead,
    RubricVersion,
    QuestionBankItem,
    StaircaseStep,
    DocumentComment,
    DocumentMark,
    NotificationDismissal,
    ComparativeMatchup,
    CertaintyLevel,
} from '../types';
import { DEFAULT_SETTINGS, withSettingsDefaults } from '../utils/settingsDefaults';
import { nanoid } from '../utils/nanoid';
import { markLegacySecondMarks } from '../utils/coGradingModerationQueue';
import { resetSnapshotPool } from '../utils/snapshotIntern';
import { mergeRestoredSettings, withoutProtectedSettings } from '../utils/backupSettings';
import { SCHOOL_YEARS } from '../data/schoolYears';
import { putSnapshot, getSnapshot, clearSnapshots, isCloudHydrated } from '../services/snapshotCache';
import { takeWipeCutoff } from '../services/recordClock';
import { BUILDER_DRAFT_KEY_PREFIX, type BuilderDraft } from '../utils/testBuilderDraft';
import type { HydrateTally } from '../services/database/hydrateReport';
import { clearMediaStore } from '../services/mediaStore';

export { DEFAULT_SETTINGS, withSettingsDefaults };

/**
 * `Class.year` used to be free text; classes carrying a pre-Phase-15.1 value that doesn't match
 * the new SchoolYear enum have it cleared so the class just shows as "year not set" (same as
 * today) rather than crashing type-narrowed code that assumes a valid enum member.
 */
export function sanitizeClassYears(classes: Class[]): Class[] {
    let changed = false;
    const sanitized = classes.map((c) => {
        const year = c.year && !SCHOOL_YEARS.includes(c.year) ? undefined : c.year;
        const years = c.years?.filter((y) => SCHOOL_YEARS.includes(y));
        if (year === c.year && years?.length === c.years?.length) return c;
        changed = true;
        return { ...c, year, years: years?.length ? years : undefined };
    });
    return changed ? sanitized : classes;
}

// ─── Default Grade Scales ──────────────────────────────────────────────────────

export const DEFAULT_GRADE_SCALES: GradeScale[] = [
    {
        id: 'letter-10',
        name: 'Letter Grades (10-point)',
        type: 'letter',
        ranges: [
            { min: 90, max: 100, label: 'A', color: '#22c55e' },
            { min: 80, max: 89, label: 'B', color: '#84cc16' },
            { min: 70, max: 79, label: 'C', color: '#eab308' },
            { min: 60, max: 69, label: 'D', color: '#f97316' },
            { min: 0, max: 59, label: 'F', color: '#ef4444' },
        ],
    },
    {
        id: 'pass-fail',
        name: 'Pass / Fail',
        type: 'pass-fail',
        ranges: [
            { min: 55, max: 100, label: 'Pass', color: '#22c55e' },
            { min: 0, max: 54, label: 'Fail', color: '#ef4444' },
        ],
    },
    {
        id: 'dutch-10',
        name: 'Dutch Scale (1–10)',
        type: 'custom',
        ranges: [
            { min: 90, max: 100, label: '10', color: '#16a34a' },
            { min: 80, max: 89, label: '9', color: '#22c55e' },
            { min: 70, max: 79, label: '8', color: '#84cc16' },
            { min: 60, max: 69, label: '7', color: '#eab308' },
            { min: 55, max: 59, label: '6', color: '#f97316' },
            { min: 0, max: 54, label: '<6', color: '#ef4444' },
        ],
    },
];

// ─── Default Comment Bank ──────────────────────────────────────────────────────

const date = new Date().toISOString();

export const DEFAULT_COMMENT_BANK: CommentBankItem[] = [
    {
        id: 'cb-efl-1',
        text: 'Great effort in using new vocabulary in your writing today!',
        tags: ['EFL', 'Vocabulary', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-efl-2',
        text: 'Your pronunciation of tricky sounds is improving steadily.',
        tags: ['EFL', 'Pronunciation', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-efl-3',
        text: 'You communicated your ideas clearly and fluently.',
        tags: ['EFL', 'Fluency', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-efl-4',
        text: 'Excellent use of transition words to connect your thoughts.',
        tags: ['EFL', 'Structure', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-efl-5',
        text: 'Very natural pacing and intonation during your speaking task.',
        tags: ['EFL', 'Fluency', 'Pronunciation'],
        createdAt: date,
    },
    {
        id: 'cb-efl-6',
        text: 'Good job asking questions in English to clarify your understanding.',
        tags: ['EFL', 'Communication', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-efl-7',
        text: 'Remember to double-check subject-verb agreement in your sentences.',
        tags: ['EFL', 'Grammar', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-efl-8',
        text: 'Try to incorporate more complex sentence structures into your writing.',
        tags: ['EFL', 'Grammar', 'Structure'],
        createdAt: date,
    },
    {
        id: 'cb-efl-9',
        text: 'Pay close attention to verb tenses when describing past events.',
        tags: ['EFL', 'Grammar', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-efl-10',
        text: 'Try to use more of the target vocabulary words we learned this week.',
        tags: ['EFL', 'Vocabulary', 'Improvement'],
        createdAt: date,
    },

    {
        id: 'cb-ef-1',
        text: 'Excellent job keeping your materials organized and ready for class.',
        tags: ['Exec Functions', 'Organization', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-ef-2',
        text: 'You managed your time well and completed the task within the time limit.',
        tags: ['Exec Functions', 'Time Management', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-ef-3',
        text: "Great focus and attention during today's independent work time.",
        tags: ['Exec Functions', 'Focus', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-ef-4',
        text: 'You showed great resilience and stayed calm when facing a difficult problem.',
        tags: ['Exec Functions', 'Self-Regulation', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-ef-5',
        text: 'Good job taking initiative and starting your work right away without needing reminders.',
        tags: ['Exec Functions', 'Initiative', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-ef-6',
        text: 'You transitioned very smoothly between different activities today.',
        tags: ['Exec Functions', 'Flexibility', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-ef-7',
        text: 'Try to break down larger projects into smaller, manageable steps so it feels less overwhelming.',
        tags: ['Exec Functions', 'Planning', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-ef-8',
        text: 'Remember to use your planner to keep track of upcoming deadlines and homework.',
        tags: ['Exec Functions', 'Organization', 'Time Management'],
        createdAt: date,
    },
    {
        id: 'cb-ef-9',
        text: 'Try to pause and double-check your work for small mistakes before turning it in.',
        tags: ['Exec Functions', 'Self-Monitoring', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-ef-10',
        text: 'If you feel yourself getting distracted, try using the strategies we discussed to refocus.',
        tags: ['Exec Functions', 'Focus', 'Self-Regulation'],
        createdAt: date,
    },

    // ── CEFR skill/level-tagged (Phase 21.5 convention: tags may include a CefrSkill and/or
    // CefrLevel string, matched against a criterion's cefrSkill/rubric's cefrTargetLevel to
    // drive comment-bank suggestions during grading) ──
    {
        id: 'cb-cefr-reading-1',
        text: "Great job picking out the main idea in a short text — you're reading with real confidence now.",
        tags: ['reading', 'A2', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-reading-2',
        text: 'Try re-reading tricky sentences slowly — it will help you catch details you might miss the first time.',
        tags: ['reading', 'A2', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-reading-3',
        text: 'You handled that longer text well, picking up on tone as well as content.',
        tags: ['reading', 'B1', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-reading-4',
        text: 'Work on skimming for the gist before diving into every detail — it will save you time on longer texts.',
        tags: ['reading', 'B1', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-reading-5',
        text: "Excellent inference skills — you're reading between the lines and picking up on implied meaning.",
        tags: ['reading', 'C1', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-reading-6',
        text: 'Push yourself with more nuanced, opinion-based texts to sharpen your critical reading further.',
        tags: ['reading', 'C1', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-reading-7',
        text: 'You matched simple words to pictures confidently — a great first step in reading.',
        tags: ['reading', 'A1', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-reading-8',
        text: 'Practice sounding out unfamiliar words slowly instead of guessing from the picture alone.',
        tags: ['reading', 'A1', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-reading-9',
        text: "You picked up on the writer's attitude, not just the facts — strong critical reading.",
        tags: ['reading', 'B2', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-reading-10',
        text: 'When a text uses more abstract vocabulary, slow down and reread the sentence before moving on.',
        tags: ['reading', 'B2', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-reading-11',
        text: 'You read with near-native ease, catching subtle humor and cultural references.',
        tags: ['reading', 'C2', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-reading-12',
        text: 'Try texts with dense academic or literary style to keep stretching your reading range.',
        tags: ['reading', 'C2', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-writing-1',
        text: 'Nice, clear sentences — your basic writing is easy to follow.',
        tags: ['writing', 'A2', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-writing-2',
        text: 'Watch your word order in simple sentences — re-read your work out loud to catch mistakes.',
        tags: ['writing', 'A2', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-writing-3',
        text: 'Good paragraph structure — your ideas connect logically from one sentence to the next.',
        tags: ['writing', 'B1', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-writing-4',
        text: 'Try varying your sentence openings — too many sentences start the same way.',
        tags: ['writing', 'B1', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-writing-5',
        text: 'Sophisticated vocabulary choices and a confident, natural writing style.',
        tags: ['writing', 'C1', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-writing-6',
        text: 'Tighten up your argument structure — some points could be more concise.',
        tags: ['writing', 'C1', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-writing-7',
        text: 'You wrote simple, correct sentences about yourself — well done!',
        tags: ['writing', 'A1', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-writing-8',
        text: 'Practice writing full sentences instead of just words or phrases.',
        tags: ['writing', 'A1', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-writing-9',
        text: 'Your essay had a clear argument with well-organized paragraphs.',
        tags: ['writing', 'B2', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-writing-10',
        text: 'Work on linking paragraphs more smoothly with transition phrases.',
        tags: ['writing', 'B2', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-writing-11',
        text: "Precise, idiomatic writing that reads like a native speaker's.",
        tags: ['writing', 'C2', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-writing-12',
        text: 'Push for even more stylistic variety — try switching between formal and informal register deliberately.',
        tags: ['writing', 'C2', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-speaking-prod-1',
        text: 'You spoke clearly and stayed on topic — well done!',
        tags: ['speaking_production', 'A2', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-speaking-prod-2',
        text: 'Try to slow down slightly so your pronunciation stays clear throughout.',
        tags: ['speaking_production', 'A2', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-speaking-prod-3',
        text: 'Good use of linking words to structure your talk.',
        tags: ['speaking_production', 'B1', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-speaking-prod-4',
        text: "Practice reducing filler words like 'um' — short pauses work just as well.",
        tags: ['speaking_production', 'B1', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-speaking-prod-5',
        text: 'Fluent and natural delivery, with a clear point of view throughout.',
        tags: ['speaking_production', 'C1', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-speaking-prod-6',
        text: 'Work on varying your intonation to keep listeners engaged during longer stretches.',
        tags: ['speaking_production', 'C1', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-speaking-prod-7',
        text: 'You introduced yourself clearly using simple, memorized phrases.',
        tags: ['speaking_production', 'A1', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-speaking-prod-8',
        text: "Practice a few more everyday phrases so you're not just relying on memorized lines.",
        tags: ['speaking_production', 'A1', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-speaking-prod-9',
        text: 'You gave a well-structured talk with a clear beginning, middle, and end.',
        tags: ['speaking_production', 'B2', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-speaking-prod-10',
        text: 'Work on speaking in longer stretches without stopping to search for words.',
        tags: ['speaking_production', 'B2', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-speaking-prod-11',
        text: 'Effortless, articulate delivery — you could easily pass as a native speaker.',
        tags: ['speaking_production', 'C2', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-speaking-prod-12',
        text: 'Experiment with more rhetorical techniques (rhetorical questions, emphasis) to elevate an already excellent delivery.',
        tags: ['speaking_production', 'C2', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-speaking-inter-1',
        text: 'You answered questions with confidence and stayed engaged in the conversation.',
        tags: ['speaking_interaction', 'A2', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-speaking-inter-2',
        text: 'Try asking a follow-up question instead of just answering — it keeps the conversation going.',
        tags: ['speaking_interaction', 'A2', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-speaking-inter-3',
        text: 'Great turn-taking — you listened well and responded naturally.',
        tags: ['speaking_interaction', 'B1', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-speaking-inter-4',
        text: "Practice negotiating meaning when you don't understand — asking for clarification is a useful skill.",
        tags: ['speaking_interaction', 'B1', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-speaking-inter-5',
        text: 'You handled disagreement smoothly, defending your view while staying polite.',
        tags: ['speaking_interaction', 'C1', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-speaking-inter-6',
        text: 'Work on picking up on subtler cues from your conversation partner to react more quickly.',
        tags: ['speaking_interaction', 'C1', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-speaking-inter-7',
        text: 'You answered simple questions about yourself with confidence.',
        tags: ['speaking_interaction', 'A1', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-speaking-inter-8',
        text: 'Practice basic greetings and short exchanges until they feel automatic.',
        tags: ['speaking_interaction', 'A1', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-speaking-inter-9',
        text: 'You handled a spontaneous conversation smoothly, adapting to what your partner said.',
        tags: ['speaking_interaction', 'B2', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-speaking-inter-10',
        text: "Try to react a little faster in conversation — a short pause to think is fine, but don't over-plan your answer.",
        tags: ['speaking_interaction', 'B2', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-speaking-inter-11',
        text: 'You navigated a nuanced discussion effortlessly, including humor and idiom.',
        tags: ['speaking_interaction', 'C2', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-speaking-inter-12',
        text: 'Keep seeking out native-speed group conversations to stay sharp at this level.',
        tags: ['speaking_interaction', 'C2', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-listening-1',
        text: 'You picked out the key information from the recording — nice work.',
        tags: ['listening', 'A2', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-listening-2',
        text: 'Listen to the audio a second time before answering — it helps catch details you missed.',
        tags: ['listening', 'A2', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-listening-3',
        text: 'Good job following the speaker even with some unfamiliar vocabulary.',
        tags: ['listening', 'B1', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-listening-4',
        text: 'Practice listening for tone and attitude, not just words — it changes the meaning.',
        tags: ['listening', 'B1', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-listening-5',
        text: 'You followed a fast, natural conversation with ease — impressive listening skills.',
        tags: ['listening', 'C1', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-listening-6',
        text: 'Challenge yourself with unscripted, authentic audio to sharpen listening at native speed.',
        tags: ['listening', 'C1', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-listening-7',
        text: 'You understood simple, slow instructions without help.',
        tags: ['listening', 'A1', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-listening-8',
        text: 'Listen to short clips more than once — repetition really helps at this stage.',
        tags: ['listening', 'A1', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-listening-9',
        text: 'You followed a conversation between two native speakers with only minor gaps.',
        tags: ['listening', 'B2', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-listening-10',
        text: 'Practice with different accents — you understood this one but might struggle with others.',
        tags: ['listening', 'B2', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-listening-11',
        text: 'You caught every nuance in a fast, informal conversation — outstanding listening.',
        tags: ['listening', 'C2', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-cefr-listening-12',
        text: 'Try listening without subtitles to podcasts or films with regional dialects to keep progressing.',
        tags: ['listening', 'C2', 'Improvement'],
        createdAt: date,
    },

    // ── Grammar category comments (mirrors GRAMMAR_CATEGORIES in grammarStandards.ts —
    // one positive/improvement pair per category, tagged with the category label + its
    // typical CEFR level so these are filterable the same way as the CEFR-skill items above) ──
    {
        id: 'cb-grammar-present-simple-1',
        text: 'Solid use of present simple for daily routines and facts.',
        tags: ['Present Simple', 'A1', 'Grammar', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-present-simple-2',
        text: 'Watch the third-person -s (he go → he goes) in present simple.',
        tags: ['Present Simple', 'A1', 'Grammar', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-present-continuous-1',
        text: 'Nice use of the present continuous for things happening right now.',
        tags: ['Present Continuous', 'A1', 'Grammar', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-present-continuous-2',
        text: "Careful not to use present continuous for habits — 'I go to school every day', not 'I am going'.",
        tags: ['Present Continuous', 'A1', 'Grammar', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-past-simple-1',
        text: 'Good, consistent past simple forms throughout your writing.',
        tags: ['Past Simple', 'A1', 'Grammar', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-past-simple-2',
        text: 'A few irregular past forms need review (goed → went, buyed → bought).',
        tags: ['Past Simple', 'A1', 'Grammar', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-past-continuous-1',
        text: 'Nice use of past continuous to set the scene (I was walking when...).',
        tags: ['Past Continuous', 'A2', 'Grammar', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-past-continuous-2',
        text: 'Practice combining past continuous and past simple in one sentence (I was reading when the phone rang).',
        tags: ['Past Continuous', 'A2', 'Grammar', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-present-perfect-1',
        text: 'Correct use of present perfect for experiences and unfinished time periods.',
        tags: ['Present Perfect', 'B1', 'Grammar', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-present-perfect-2',
        text: "Watch the difference between past simple and present perfect — 'I have seen it' vs 'I saw it yesterday'.",
        tags: ['Present Perfect', 'B1', 'Grammar', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-past-perfect-1',
        text: 'Good use of past perfect to show one past event happened before another.',
        tags: ['Past Perfect', 'B1', 'Grammar', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-past-perfect-2',
        text: 'Try using past perfect a bit more in narratives to clarify the order of events.',
        tags: ['Past Perfect', 'B1', 'Grammar', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-future-1',
        text: "Confident use of 'going to' and 'will' for future plans.",
        tags: ['Future Forms', 'A2', 'Grammar', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-future-2',
        text: "Review when to use 'will' (decisions/predictions) vs 'going to' (plans/intentions).",
        tags: ['Future Forms', 'A2', 'Grammar', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-modals-1',
        text: 'Nice range of modals for ability, advice, and obligation.',
        tags: ['Modal Verbs', 'B1', 'Grammar', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-modals-2',
        text: "Double-check modal + deduction forms (must have, can't have) — these are still a bit shaky.",
        tags: ['Modal Verbs', 'B1', 'Grammar', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-conditionals-1',
        text: 'Clear, correctly formed first and second conditional sentences.',
        tags: ['Conditionals', 'B1', 'Grammar', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-conditionals-2',
        text: "Practice the third conditional (if I had known, I would have...) — it's the trickiest one.",
        tags: ['Conditionals', 'B1', 'Grammar', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-passive-1',
        text: "Good use of the passive voice where the doer of the action isn't the focus.",
        tags: ['Passive Voice', 'B1', 'Grammar', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-passive-2',
        text: 'Watch your past participles in passive sentences (the cake was maked → made).',
        tags: ['Passive Voice', 'B1', 'Grammar', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-reported-speech-1',
        text: 'Nice work shifting tenses correctly in reported speech.',
        tags: ['Reported Speech', 'B1', 'Grammar', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-reported-speech-2',
        text: 'Remember to also shift pronouns and time expressions (today → that day) in reported speech.',
        tags: ['Reported Speech', 'B1', 'Grammar', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-relative-clauses-1',
        text: 'Good use of relative pronouns (who, which, that) to combine ideas smoothly.',
        tags: ['Relative Clauses', 'B1', 'Grammar', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-relative-clauses-2',
        text: "Watch when to drop 'that/which' in defining relative clauses — it's often optional.",
        tags: ['Relative Clauses', 'B1', 'Grammar', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-clauses-1',
        text: 'Effective use of linking words to show cause, result, and contrast.',
        tags: ['Linking & Subordinate Clauses', 'B2', 'Grammar', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-clauses-2',
        text: "Try varying your linkers beyond 'because' and 'but' — 'therefore', 'although', 'despite' add sophistication.",
        tags: ['Linking & Subordinate Clauses', 'B2', 'Grammar', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-verb-patterns-1',
        text: "Correct choice between gerund and to-infinitive after verbs like 'enjoy' and 'want'.",
        tags: ['Verb Patterns', 'B1', 'Grammar', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-verb-patterns-2',
        text: 'A few verb + gerund/infinitive patterns need review — not all verbs follow the same rule.',
        tags: ['Verb Patterns', 'B1', 'Grammar', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-comparatives-1',
        text: 'Good use of comparatives and superlatives, including irregular forms.',
        tags: ['Comparatives & Superlatives', 'A2', 'Grammar', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-comparatives-2',
        text: 'Watch the spelling of comparative/superlative forms (bigger, biggest — double the consonant).',
        tags: ['Comparatives & Superlatives', 'A2', 'Grammar', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-articles-1',
        text: "Good instinct for when to use 'a/an' vs 'the'.",
        tags: ['Articles & Determiners', 'A1', 'Grammar', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-articles-2',
        text: 'Articles are tricky — review when no article is needed at all (uncountable/plural general nouns).',
        tags: ['Articles & Determiners', 'A1', 'Grammar', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-nouns-1',
        text: 'Solid, consistent use of regular and irregular plurals.',
        tags: ['Nouns & Plurals', 'A1', 'Grammar', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-nouns-2',
        text: 'A few irregular plurals need review (child → children, not childs).',
        tags: ['Nouns & Plurals', 'A1', 'Grammar', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-pronouns-1',
        text: 'Clear, accurate use of personal and possessive pronouns.',
        tags: ['Pronouns', 'A1', 'Grammar', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-pronouns-2',
        text: 'Watch subject vs object pronouns (me and him went → he and I went).',
        tags: ['Pronouns', 'A1', 'Grammar', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-adjectives-adverbs-1',
        text: 'Nice use of adverbs of manner to add detail to your writing.',
        tags: ['Adjectives & Adverbs', 'A2', 'Grammar', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-adjectives-adverbs-2',
        text: 'Review adjective order (a beautiful old Italian car) — it can feel unnatural otherwise.',
        tags: ['Adjectives & Adverbs', 'A2', 'Grammar', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-prepositions-1',
        text: 'Good, natural use of prepositions of time and place.',
        tags: ['Prepositions', 'A1', 'Grammar', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-prepositions-2',
        text: 'Prepositions of movement (into, onto, through) still need some practice.',
        tags: ['Prepositions', 'A1', 'Grammar', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-questions-negation-1',
        text: 'Clear, correctly formed questions and negatives.',
        tags: ['Questions & Negation', 'A1', 'Grammar', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-grammar-questions-negation-2',
        text: 'Watch auxiliary verb agreement in questions (Does she goes? → Does she go?).',
        tags: ['Questions & Negation', 'A1', 'Grammar', 'Improvement'],
        createdAt: date,
    },

    // ── Additional general-variety comments (broader than the original 20) ──
    {
        id: 'cb-general-1',
        text: 'You worked really well with your partner today, sharing ideas and listening to their input.',
        tags: ['EFL', 'Collaboration', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-general-2',
        text: "Try to include your partner's ideas more when working in pairs — it makes for stronger teamwork.",
        tags: ['EFL', 'Collaboration', 'Improvement'],
        createdAt: date,
    },
    {
        id: 'cb-general-3',
        text: 'Great job asking for help when you got stuck instead of giving up.',
        tags: ['Exec Functions', 'Self-Advocacy', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-general-4',
        text: 'It’s great to see you helping a classmate — that shows real kindness and leadership.',
        tags: ['Exec Functions', 'Leadership', 'Positive'],
        createdAt: date,
    },
    {
        id: 'cb-general-5',
        text: "Try to check in with yourself midway through a task to see if you're on track.",
        tags: ['Exec Functions', 'Self-Monitoring', 'Improvement'],
        createdAt: date,
    },
];

// ─── Storage Keys ──────────────────────────────────────────────────────────────

const KEYS = {
    rubrics: 'rm_rubrics',
    folders: 'rm_folders',
    students: 'rm_students',
    classes: 'rm_classes',
    studentRubrics: 'rm_student_rubrics',
    attachments: 'rm_attachments',
    gradeScales: 'rm_grade_scales',
    commentSnippets: 'rm_comment_snippets',
    settings: 'rm_settings',
    favoriteStandards: 'rm_favorite_standards',
    commentBank: 'rm_comment_bank',
    exportTemplates: 'rm_export_templates',
    peerReviews: 'rm_peer_reviews',
    selfAssessments: 'rm_self_assessments',
    speakingSessions: 'rm_speaking_sessions',
    analysisResults: 'rm_analysis_results',
    userTemplates: 'rm_user_templates',
    tests: 'rm_tests',
    studentTests: 'rm_student_tests',
    essayAssignments: 'rm_essay_assignments',
    essaySubmissions: 'rm_essay_submissions',
    essayTemplates: 'rm_essay_templates',
    gradingTasks: 'rm_grading_tasks',
    messages: 'rm_messages',
    flashcardDecks: 'rm_flashcard_decks',
    flashcardAssignments: 'rm_flashcard_assignments',
    flashcardReviews: 'rm_flashcard_reviews',
    standardMasteryTargets: 'rm_standard_mastery_targets',
    newsFlashes: 'rm_news_flashes',
    newsFlashReads: 'rm_news_flash_reads',
    questionBank: 'rm_question_bank',
    documentComments: 'rm_document_comments',
    documentMarks: 'rm_document_marks',
    notificationDismissals: 'rm_notification_dismissals',
    comparativeMatchups: 'rm_comparative_matchups',
    migrationDone: 'rm_migration_done',
};

// ─── Generic helpers ───────────────────────────────────────────────────────────

function load<T>(key: string, fallback: T): T {
    try {
        const raw = localStorage.getItem(key);
        if (!raw) return fallback;
        return JSON.parse(raw) as T;
    } catch {
        return fallback;
    }
}

function isQuotaExceededError(e: unknown): boolean {
    return e instanceof DOMException && e.name === 'QuotaExceededError';
}

let quotaExceededHandler: (() => void) | null = null;

// Counts writes dropped for quota, so a caller can tell whether the writes it just made all landed.
let writeFailures = 0;
export function storageWriteFailureCount(): number {
    return writeFailures;
}
// Counts cache writes that stored only part of a collection (trimmed to fit, or skipped). Unlike a
// dropped write the old copy may be gone, so anything that vouches for the cache's completeness —
// the incremental-sync watermark — must be withdrawn when this moves.
let partialWrites = 0;
export function storagePartialWriteCount(): number {
    return partialWrites;
}
function notifyQuotaExceeded(): void {
    writeFailures++;
    quotaExceededHandler?.();
}

// Collections a hydrate has already written, by the exact array it wrote. A later hydrate that
// finds the same array again has nothing new to persist; anything else (a failed write, a wipe,
// a different array) falls through to a normal write.
const persistedCollections = new Map<string, unknown>();
// Bumped by every wipe, so a save that was already awaiting when the wipe happened cannot record its
// (now removed) data as persisted afterwards.
let persistGeneration = 0;
export function currentPersistGeneration(): number {
    return persistGeneration;
}
export function isCollectionPersisted(key: string, value: unknown): boolean {
    return typeof value === 'object' && value !== null && persistedCollections.get(key) === value;
}
export function markCollectionPersisted(key: string, value: unknown, generation: number): void {
    if (generation === persistGeneration) persistedCollections.set(key, value);
}
export function forgetPersistedCollection(key: string): void {
    persistedCollections.delete(key);
}
export function resetPersistedCollections(): void {
    persistGeneration++;
    persistedCollections.clear();
}

/** Registers a callback fired whenever a write is dropped due to a full localStorage quota. */
export function onStorageQuotaExceeded(handler: () => void): void {
    quotaExceededHandler = handler;
}

let audioDroppedHandler: ((count: number) => void) | null = null;

/**
 * Registers a callback fired when grades were saved but their voice-feedback recordings had to be
 * left out to fit the localStorage quota; `count` is the number of recordings dropped.
 */
export function onVoiceFeedbackDropped(handler: (count: number) => void): void {
    audioDroppedHandler = handler;
}

let attachmentNotSavedHandler: ((name: string) => void) | null = null;

/** Registers a callback fired when a file added offline was refused because nothing on the device could keep it. */
export function onAttachmentNotSaved(handler: (name: string) => void): void {
    attachmentNotSavedHandler = handler;
}

export function notifyAttachmentNotSaved(name: string): void {
    attachmentNotSavedHandler?.(name);
}

/** Rough localStorage quota in UTF-16 characters; browsers allow about 5M per origin. */
export const LOCAL_STORAGE_QUOTA_CHARS = 5_000_000;

/** Characters currently stored in localStorage (keys + values), the unit the quota is counted in; null when it can't be read. */
export function localStorageUsedChars(): number | null {
    let used = 0;
    try {
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            /* v8 ignore next -- key(i) is non-null for every i below length */
            if (key === null) continue;
            used += key.length + (localStorage.getItem(key)?.length ?? 0);
        }
    } catch {
        return null;
    }
    return used;
}

/**
 * True only when the localStorage `rm_student_rubrics` copy is disposable: the cloud holds
 * every record (post-hydrate) and no unsynced studentRubric edit is waiting in the pending
 * queue. Offline-first sessions (never hydrated) and queued offline edits keep localStorage
 * as their only copy, so the legacy-duplicate eviction must not run for them.
 */
function canSafelyEvictStudentRubricsCopy(): boolean {
    try {
        if (!isCloudHydrated()) return false;
        return !loadPendingQueue().some((op) => op.entity === 'studentRubric');
    } catch {
        return false;
    }
}

function reportQuotaFailure(key: string, value: unknown, cause: unknown): void {
    let valueChars = -1;
    try {
        valueChars = JSON.stringify(value)?.length ?? -1;
    } catch {
        // value isn't serializable — size is unknowable, report -1
    }
    console.error(
        '[storage] write failed (quota exceeded?):',
        key,
        `valueChars=${valueChars} usedChars=${localStorageUsedChars()}`,
        cause
    );
    notifyQuotaExceeded();
}

function save<T>(key: string, value: T): void {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
        if (!isQuotaExceededError(e)) throw e;
        // Quota full: the studentRubrics collection already lives in IndexedDB
        // (saveStudentRubricsCache removes its localStorage copy), but browsers that
        // cached it before that migration still hold the legacy duplicate — the single
        // largest rm_* key. Drop it once and retry before giving up on this write.
        // Never evict while it may hold the only copy of offline edits: only when the
        // cloud is hydrated and no studentRubric op is queued. Stash the raw copy so a
        // failed retry can restore it best-effort instead of losing cached grades.
        if (key === KEYS.studentRubrics || !canSafelyEvictStudentRubricsCopy()) {
            reportQuotaFailure(key, value, e);
            return;
        }
        let stashed: string | null = null;
        try {
            try {
                stashed = localStorage.getItem(KEYS.studentRubrics);
            } catch {
                stashed = null;
            }
            if (stashed === null) {
                reportQuotaFailure(key, value, e);
                return;
            }
            localStorage.removeItem(KEYS.studentRubrics);
            localStorage.setItem(key, JSON.stringify(value));
            console.warn('[storage] write succeeded after dropping legacy rm_student_rubrics copy:', key);
            return;
        } catch (retryError) {
            if (stashed !== null) {
                try {
                    if (localStorage.getItem(KEYS.studentRubrics) === null) {
                        localStorage.setItem(KEYS.studentRubrics, stashed);
                    }
                } catch {
                    // restore is best-effort; the quota failure below still surfaces
                }
            }
            if (!isQuotaExceededError(retryError)) throw retryError;
            reportQuotaFailure(key, value, retryError);
        }
    }
}

// ─── Local-mode / migration flags ──────────────────────────────────────────────
// Raw localStorage (not the JSON load/save helpers): these flags are stored as
// plain string values and are read across app boot, so the helpers keep the
// exact string semantics the original direct accesses used.

export const LOCAL_MODE_KEY = 'rm_local_mode';
export const MIGRATION_DONE_KEY = 'rm_migration_done';

/** Marks the app as running in local (database-less) mode. */
export function setLocalMode(): void {
    localStorage.setItem(LOCAL_MODE_KEY, 'true');
}

/** True while the app is in local mode (set via setLocalMode or the landing page). */
export function isLocalMode(): boolean {
    return localStorage.getItem(LOCAL_MODE_KEY) === 'true';
}

export const MIGRATION_PENDING_KEY = 'rm_migration_pending';
const MIGRATION_SKIPPED_SESSION_KEY = 'rm_migration_skipped';

// Mirrors the stored flag, so this session's sign-out still keeps the data if the write fails.
let migrationPendingInMemory = false;

/** Marks the local data as uploaded, so the migration prompt doesn't reappear on next launch. */
export function markMigrationDone(): void {
    migrationPendingInMemory = false;
    localStorage.setItem(MIGRATION_DONE_KEY, 'true');
    localStorage.removeItem(MIGRATION_PENDING_KEY);
}

/**
 * Records that this browser holds local data that was never uploaded to the account. Those rows
 * are not in the pending queue, so sign-out must not treat the device as cloud-backed while set.
 */
export function markMigrationPending(): void {
    migrationPendingInMemory = true;
    try {
        localStorage.setItem(MIGRATION_PENDING_KEY, 'true');
    } catch {
        // storage full or blocked — the in-memory flag still protects this session's sign-out
    }
}

export function isMigrationPending(): boolean {
    return migrationPendingInMemory || localStorage.getItem(MIGRATION_PENDING_KEY) === 'true';
}

/** "Skip for now" only lasts for this browser tab's session; the prompt returns on the next one. */
export function skipMigrationForSession(): void {
    try {
        sessionStorage.setItem(MIGRATION_SKIPPED_SESSION_KEY, 'true');
    } catch {
        // sessionStorage unavailable — the prompt simply returns on the next load
    }
}

export function isMigrationSkippedForSession(): boolean {
    try {
        return sessionStorage.getItem(MIGRATION_SKIPPED_SESSION_KEY) === 'true';
    } catch {
        return false;
    }
}

// ─── Rubric version history (Phase 18.4) ────────────────────────────────────────
// Kept in their own per-rubric key rather than embedded in `rubrics` (the old
// shape) so version snapshots never ride along in the payload that gets synced
// on every rubric save — that embedding was measured to inflate a save/hydrate
// ~20x. Not part of `StoreData`/`loadStore()`: fetched only when the version
// history UI actually opens (see AppContext's `fetchRubricVersions`).

const MAX_AUTO_VERSIONS = 20;

function rubricVersionsKey(rubricId: string): string {
    return `rm_rubric_versions_${rubricId}`;
}

export function loadRubricVersions(rubricId: string): RubricVersion[] {
    return load<RubricVersion[]>(rubricVersionsKey(rubricId), []);
}

/**
 * Upserts a version into the local cache. Returns the ids of any auto-versions
 * evicted by the cap so the caller can prune the same rows server-side —
 * otherwise remote history grows unbounded while the local cache stays capped.
 */
export function upsertRubricVersion(
    rubricId: string,
    version: RubricVersion
): { versions: RubricVersion[]; evictedIds: string[] } {
    const existing = loadRubricVersions(rubricId).filter((v) => v.id !== version.id);
    const isAuto = version.label?.startsWith('auto:') ?? false;
    const manuals = existing.filter((v) => !v.label?.startsWith('auto:'));
    const autos = existing.filter((v) => v.label?.startsWith('auto:'));
    const combinedAutos = isAuto ? [...autos, version] : autos;
    const evictedIds = combinedAutos.slice(0, Math.max(0, combinedAutos.length - MAX_AUTO_VERSIONS)).map((v) => v.id);
    const nextAutos = combinedAutos.slice(-MAX_AUTO_VERSIONS);
    const next = isAuto ? [...manuals, ...nextAutos] : [...manuals, version, ...autos];
    save(rubricVersionsKey(rubricId), next);
    return { versions: next, evictedIds };
}

export function deleteRubricVersions(rubricId: string): void {
    localStorage.removeItem(rubricVersionsKey(rubricId));
}

/**
 * Rubrics saved before Phase 18.4 still carry an embedded `versions` array.
 * Lifts it into the per-rubric store (deduped by id, so re-running this is a
 * no-op after the first time) and strips it from the rubric going forward.
 */
export function migrateLegacyRubricVersions(rubric: Rubric & { versions?: RubricVersion[] }): Rubric {
    if (!rubric.versions?.length) return rubric;
    const { versions: legacy, ...rest } = rubric;
    legacy.forEach((v, i) => upsertRubricVersion(rubric.id, { ...v, id: v.id ?? `legacy_${rubric.id}_${i}` }));
    return rest;
}

/**
 * Rubrics used to carry a `sharedWithSchool` flag; migration 095 replaced it with `sharing`.
 * Converting the cached copy too keeps a later push of it from dropping the server's conversion.
 */
export function migrateLegacyRubricSharing(rubric: Rubric): Rubric {
    if (!('sharedWithSchool' in rubric)) return rubric;
    const { sharedWithSchool, ...rest } = rubric as Rubric & { sharedWithSchool?: boolean };
    if (sharedWithSchool !== true || rest.sharing) return rest;
    return { ...rest, sharing: { visibility: 'school', access: 'view' } };
}

/**
 * The app used to have two parallel comment-bank features: the single-tag
 * `CommentSnippet` (fed only the old standalone Comment Bank page) and the
 * multi-tag, department-shareable `CommentBankItem` (used everywhere during
 * grading). They've been consolidated onto `CommentBankItem` — this lifts any
 * pre-existing snippets into the bank (deduped by id, so re-running this is a
 * no-op once nothing is left to migrate).
 */
export function mergeLegacyCommentSnippets(snippets: CommentSnippet[], bank: CommentBankItem[]): CommentBankItem[] {
    if (!snippets.length) return bank;
    const existingIds = new Set(bank.map((item) => item.id));
    const lifted: CommentBankItem[] = snippets
        .filter((s) => !existingIds.has(s.id))
        .map((s) => ({
            id: s.id,
            text: s.text,
            tags: [s.tag],
            createdAt: s.updatedAt ?? new Date().toISOString(),
            updatedAt: s.updatedAt,
        }));
    return lifted.length ? [...bank, ...lifted] : bank;
}

// ─── Store ─────────────────────────────────────────────────────────────────────

export interface StoreData {
    folders: Folder[];
    rubrics: Rubric[];
    students: Student[];
    classes: Class[];
    studentRubrics: StudentRubric[];
    attachments: Attachment[];
    gradeScales: GradeScale[];
    settings: AppSettings;
    favoriteStandards: LinkedStandard[];
    commentBank: CommentBankItem[];
    exportTemplates: ExportTemplate[];
    peerReviews: StudentRubric[];
    selfAssessments: SelfAssessment[];
    speakingSessions: SpeakingSession[];
    analysisResults: DocumentAnalysisResult[];
    userTemplates: UserTemplate[];
    tests: Test[];
    studentTests: StudentTest[];
    essayAssignments: EssayAssignment[];
    essaySubmissions: EssaySubmission[];
    essayTemplates: EssayTemplate[];
    gradingTasks: GradingTask[];
    messages: Message[];
    flashcardDecks: FlashcardDeck[];
    flashcardAssignments: FlashcardAssignment[];
    flashcardReviews: FlashcardReview[];
    standardMasteryTargets: MasteryTarget[];
    newsFlashes: NewsFlash[];
    newsFlashReads: NewsFlashRead[];
    questionBank: QuestionBankItem[];
    documentComments: DocumentComment[];
    documentMarks: DocumentMark[];
    notificationDismissals: NotificationDismissal[];
    comparativeMatchups: ComparativeMatchup[];
}

export function loadStore(): StoreData {
    const rawRubrics = load<(Rubric & { versions?: RubricVersion[] })[]>(KEYS.rubrics, []);
    const rubrics = rawRubrics.map(migrateLegacyRubricVersions).map(migrateLegacyRubricSharing);
    if (rubrics.some((r, i) => r !== rawRubrics[i])) save(KEYS.rubrics, rubrics);

    const legacySnippets = load<CommentSnippet[]>(KEYS.commentSnippets, []);
    const rawCommentBank = load<CommentBankItem[]>(KEYS.commentBank, DEFAULT_COMMENT_BANK);
    const commentBank = mergeLegacyCommentSnippets(legacySnippets, rawCommentBank);
    if (commentBank !== rawCommentBank) {
        save(KEYS.commentBank, commentBank);
        localStorage.removeItem(KEYS.commentSnippets);
    }

    // getActiveGradeScale assumes a non-empty collection (falls back to the first scale),
    // so an empty stored array is re-seeded with the defaults rather than left to produce
    // an undefined "active scale" for every caller.
    const gradeScales = load<GradeScale[]>(KEYS.gradeScales, DEFAULT_GRADE_SCALES);
    const seededGradeScales = gradeScales.length > 0 ? gradeScales : DEFAULT_GRADE_SCALES;
    if (seededGradeScales !== gradeScales) save(KEYS.gradeScales, seededGradeScales);

    const students = load<Student[]>(KEYS.students, []);
    const rawPeerReviews = load<StudentRubric[]>(KEYS.peerReviews, []);
    const peerReviews = markLegacySecondMarks(rawPeerReviews, students);
    if (peerReviews !== rawPeerReviews) save(KEYS.peerReviews, peerReviews);

    return {
        rubrics,
        folders: load<Folder[]>(KEYS.folders, []),
        students,
        classes: sanitizeClassYears(load<Class[]>(KEYS.classes, [{ id: 'default', name: 'Default Class' }])),
        studentRubrics: load<StudentRubric[]>(KEYS.studentRubrics, []),
        attachments: load<Attachment[]>(KEYS.attachments, []),
        gradeScales: seededGradeScales,
        settings: withSettingsDefaults(load<Partial<AppSettings>>(KEYS.settings, DEFAULT_SETTINGS)),
        favoriteStandards: load<LinkedStandard[]>(KEYS.favoriteStandards, []),
        commentBank,
        exportTemplates: load<ExportTemplate[]>(KEYS.exportTemplates, []),
        peerReviews,
        selfAssessments: load<SelfAssessment[]>(KEYS.selfAssessments, []),
        speakingSessions: load<SpeakingSession[]>(KEYS.speakingSessions, []),
        analysisResults: load<DocumentAnalysisResult[]>(KEYS.analysisResults, []),
        userTemplates: load<UserTemplate[]>(KEYS.userTemplates, []),
        tests: load<Test[]>(KEYS.tests, []),
        studentTests: load<StudentTest[]>(KEYS.studentTests, []),
        essayAssignments: load<EssayAssignment[]>(KEYS.essayAssignments, []),
        essaySubmissions: load<EssaySubmission[]>(KEYS.essaySubmissions, []),
        essayTemplates: load<EssayTemplate[]>(KEYS.essayTemplates, []),
        gradingTasks: load<GradingTask[]>(KEYS.gradingTasks, []),
        messages: load<Message[]>(KEYS.messages, []),
        flashcardDecks: load<FlashcardDeck[]>(KEYS.flashcardDecks, []),
        flashcardAssignments: load<FlashcardAssignment[]>(KEYS.flashcardAssignments, []),
        flashcardReviews: load<FlashcardReview[]>(KEYS.flashcardReviews, []),
        standardMasteryTargets: load<MasteryTarget[]>(KEYS.standardMasteryTargets, []),
        newsFlashes: load<NewsFlash[]>(KEYS.newsFlashes, []),
        newsFlashReads: load<NewsFlashRead[]>(KEYS.newsFlashReads, []),
        questionBank: load<QuestionBankItem[]>(KEYS.questionBank, []),
        documentComments: load<DocumentComment[]>(KEYS.documentComments, []),
        documentMarks: load<DocumentMark[]>(KEYS.documentMarks, []),
        notificationDismissals: load<NotificationDismissal[]>(KEYS.notificationDismissals, []),
        comparativeMatchups: load<ComparativeMatchup[]>(KEYS.comparativeMatchups, []),
    };
}

export function saveRubrics(rubrics: Rubric[]) {
    save(KEYS.rubrics, rubrics);
}
export function saveFolders(folders: Folder[]) {
    save(KEYS.folders, folders);
}
export function saveStudents(students: Student[]) {
    save(KEYS.students, students);
}
export function saveClasses(classes: Class[]) {
    save(KEYS.classes, classes);
}
/**
 * localStorage use once `saveStudentRubrics(grades)` has run. After a connected session the grades
 * live in the IndexedDB cache rather than here, and the next offline save writes all of them, so
 * the current use alone can be far below what that save needs.
 */
export function localStorageCharsAfterSavingGrades(grades: StudentRubric[]): number | null {
    const used = localStorageUsedChars();
    if (used === null) return null;
    try {
        const stored = localStorage.getItem(KEYS.studentRubrics);
        const current = stored === null ? 0 : KEYS.studentRubrics.length + stored.length;
        return used - current + KEYS.studentRubrics.length + JSON.stringify(grades).length;
    } catch {
        return null;
    }
}

export function saveStudentRubrics(srs: StudentRubric[]) {
    try {
        localStorage.setItem(KEYS.studentRubrics, JSON.stringify(srs));
    } catch (e) {
        if (!isQuotaExceededError(e)) throw e;
        // Embedded voice-feedback audio in older entries is usually what pushes this over —
        // retry without it so grades/comments still persist rather than dropping the whole
        // write. Only the audio itself stays at risk until the next successful sync, same as
        // it already was before this retry (see stripAudioForOfflineCache below).
        try {
            localStorage.setItem(KEYS.studentRubrics, JSON.stringify(stripAudioForOfflineCache(srs)));
            console.warn('[storage] rm_student_rubrics exceeded quota with audio; retried without it');
            const dropped = srs.reduce((n, sr) => n + sr.entries.filter((e) => e.audioDataUrl).length, 0);
            if (dropped > 0) audioDroppedHandler?.(dropped);
        } catch (e2) {
            console.error(
                '[storage] write failed even after stripping audio (quota exceeded?):',
                KEYS.studentRubrics,
                e2
            );
            notifyQuotaExceeded();
        }
    }
}

/**
 * Strips embedded base64 voice-feedback audio before writing the post-hydrate offline-readiness
 * cache to localStorage — those recordings already live safely in Supabase at that point, and
 * a handful of them is enough to blow the ~5-10MB localStorage quota (issue #275). Only used for
 * the connected-session cache write; never for the genuinely-offline save path, where the
 * recording has no other copy yet.
 */
export function stripAudioForOfflineCache(srs: StudentRubric[]): StudentRubric[] {
    return srs.map((sr) =>
        sr.entries.some((e) => e.audioDataUrl)
            ? { ...sr, entries: sr.entries.map((e) => (e.audioDataUrl ? { ...e, audioDataUrl: undefined } : e)) }
            : sr
    );
}
/**
 * Connected-session variant of saveStudentRubrics for the post-hydrate offline-readiness cache.
 * Supabase already holds every record, so the cache may be a lossy subset: it drops soft-deleted
 * grades and audio, and if that still exceeds the quota keeps only the most recently touched
 * records that fit. Never use on the offline save path, where localStorage is the only copy.
 */
function saveStudentRubricsCacheToLocalStorage(srs: StudentRubric[]): void {
    const live = stripAudioForOfflineCache(srs.filter((sr) => !sr.deletedAt));
    const stamp = (sr: StudentRubric) => sr.updatedAt ?? sr.gradedAt ?? sr.submittedAt ?? '';
    const newestFirst = [...live].sort((a, b) => stamp(b).localeCompare(stamp(a)));
    // #1116-3: avoid re-stringifying the full collection on every binary-search
    // probe. Serialize each prefix once and reuse the byte length: the first
    // (failing) full write already tells us the total size, so seed the search
    // with an average-bytes-per-record estimate instead of blind bisection.
    // Memory-bounded: only the full length is kept as a number, failed probe
    // strings are dropped immediately (they can never be a later answer), and
    // each successful prefix is retained only until the search moves past it —
    // the cache never holds more than the current candidate plus one probe.
    const serializedCache = new Map<number, string>();
    const serialize = (count: number): string => {
        let json = serializedCache.get(count);
        if (json === undefined) {
            json = JSON.stringify(newestFirst.slice(0, count));
            serializedCache.set(count, json);
        }
        return json;
    };
    const dropCached = (count: number): void => {
        serializedCache.delete(count);
    };
    const tryWrite = (count: number): boolean => {
        try {
            localStorage.setItem(KEYS.studentRubrics, serialize(count));
            return true;
        } catch (e) {
            if (!isQuotaExceededError(e)) throw e;
            // A failed prefix can never become the answer — release it now.
            dropCached(count);
            return false;
        }
    };
    if (tryWrite(newestFirst.length)) return;
    // Estimate the fitting prefix from the measured full-collection byte size
    // (localStorage quota is ~5MB; use 4.5MB as a safe target) so the binary
    // search starts near the answer instead of at n/2. The full string failed
    // to persist, so release it and keep only its length for sizing.
    const fullBytes = serializedCache.get(newestFirst.length)?.length ?? 0;
    dropCached(newestFirst.length);
    const QUOTA_TARGET = 4_500_000;
    let lo = 0;
    let hi = newestFirst.length - 1;
    let best = -1;
    if (fullBytes > QUOTA_TARGET && newestFirst.length > 0) {
        const avg = fullBytes / newestFirst.length;
        const estimate = Math.max(0, Math.min(hi, Math.floor(QUOTA_TARGET / Math.max(1, avg))));
        // Probe the estimate first to tighten one bound immediately.
        if (tryWrite(estimate)) {
            best = estimate;
            lo = estimate + 1;
        } else hi = estimate - 1;
    }
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (tryWrite(mid)) {
            // The previous best will never be written again — release it so
            // the cache holds at most the current best plus the live probe.
            if (best >= 0) dropCached(best);
            best = mid;
            lo = mid + 1;
        } else {
            hi = mid - 1;
        }
    }
    if (best >= 0) {
        tryWrite(best);
        partialWrites++;
        console.warn(`[storage] rm_student_rubrics cache trimmed to ${best}/${newestFirst.length} records (quota)`);
    } else {
        // Nothing was stored: count it, so the next hydrate retries instead of treating it as saved.
        writeFailures++;
        partialWrites++;
        console.warn('[storage] rm_student_rubrics cache skipped (quota); data remains in Supabase');
    }
}
export const STUDENT_RUBRICS_SNAPSHOT_KEY = 'studentRubrics';

/**
 * Writes the connected-session student rubric cache to IndexedDB (no practical size limit, unlike
 * the ~5MB localStorage quota) and drops the localStorage copy to free that quota. Falls back to
 * the size-trimmed localStorage writer when IndexedDB is unavailable or the write fails.
 */
export async function saveStudentRubricsCache(srs: StudentRubric[]): Promise<void> {
    const live = stripAudioForOfflineCache(srs.filter((sr) => !sr.deletedAt));
    if (await putSnapshot(STUDENT_RUBRICS_SNAPSHOT_KEY, live)) {
        try {
            localStorage.removeItem(KEYS.studentRubrics);
        } catch {
            // storage unavailable — nothing to free
        }
        return;
    }
    saveStudentRubricsCacheToLocalStorage(srs);
}

/** Cached student rubrics from the IndexedDB snapshot; empty once cloud data has been applied. */
export async function loadCachedStudentRubrics(): Promise<StudentRubric[]> {
    if (isCloudHydrated()) return [];
    const cached = await getSnapshot<StudentRubric[]>(STUDENT_RUBRICS_SNAPSHOT_KEY);
    return Array.isArray(cached) ? cached : [];
}
export function saveAttachments(atts: Attachment[]) {
    save(KEYS.attachments, atts);
}
export function saveGradeScales(scales: GradeScale[]) {
    save(KEYS.gradeScales, scales);
}
export function saveSettings(settings: AppSettings) {
    save(KEYS.settings, settings);
}
export function saveFavoriteStandards(favs: LinkedStandard[]) {
    save(KEYS.favoriteStandards, favs);
}
export function saveCommentBank(items: CommentBankItem[]) {
    save(KEYS.commentBank, items);
}
export function saveExportTemplates(templates: ExportTemplate[]) {
    save(KEYS.exportTemplates, templates);
}
export function savePeerReviews(reviews: StudentRubric[]) {
    save(KEYS.peerReviews, reviews);
}
export function saveSelfAssessments(sas: SelfAssessment[]) {
    save(KEYS.selfAssessments, sas);
}
export function saveSpeakingSessions(sessions: SpeakingSession[]) {
    save(KEYS.speakingSessions, sessions);
}
export function saveAnalysisResults(results: DocumentAnalysisResult[]) {
    save(KEYS.analysisResults, results);
}
export function saveTests(tests: Test[]) {
    save(KEYS.tests, tests);
}
export function saveStudentTests(studentTests: StudentTest[]) {
    save(KEYS.studentTests, studentTests);
}
export function saveEssayAssignments(assignments: EssayAssignment[]) {
    save(KEYS.essayAssignments, assignments);
}
export function saveEssaySubmissions(submissions: EssaySubmission[]) {
    save(KEYS.essaySubmissions, submissions);
}
export function saveEssayTemplates(templates: EssayTemplate[]) {
    save(KEYS.essayTemplates, templates);
}
export function saveGradingTasks(tasks: GradingTask[]) {
    save(KEYS.gradingTasks, tasks);
}
export function saveFlashcardDecks(decks: FlashcardDeck[]) {
    save(KEYS.flashcardDecks, decks);
}
export function saveFlashcardAssignments(assignments: FlashcardAssignment[]) {
    save(KEYS.flashcardAssignments, assignments);
}
export function saveFlashcardReviews(reviews: FlashcardReview[]) {
    save(KEYS.flashcardReviews, reviews);
}
export function saveStandardMasteryTargets(targets: MasteryTarget[]) {
    save(KEYS.standardMasteryTargets, targets);
}
export function saveMessages(messages: Message[]) {
    save(KEYS.messages, messages);
}
export function saveNewsFlashes(flashes: NewsFlash[]) {
    save(KEYS.newsFlashes, flashes);
}
export function saveNewsFlashReads(reads: NewsFlashRead[]) {
    save(KEYS.newsFlashReads, reads);
}
export function saveQuestionBank(items: QuestionBankItem[]) {
    save(KEYS.questionBank, items);
}
export function saveDocumentComments(comments: DocumentComment[]) {
    save(KEYS.documentComments, comments);
}
export function saveDocumentMarks(marks: DocumentMark[]) {
    save(KEYS.documentMarks, marks);
}
export function saveNotificationDismissals(dismissals: NotificationDismissal[]) {
    save(KEYS.notificationDismissals, dismissals);
}
export function saveComparativeMatchups(matchups: ComparativeMatchup[]) {
    save(KEYS.comparativeMatchups, matchups);
}

// ─── Local data wipe (user switch / sign-out) ─────────────────────────────────

// Connection settings survive a wipe; everything else under the rm_ prefix
// (entity data, pending queue, migration/tour flags, last-sync marker) goes.
const WIPE_PRESERVED_KEYS = new Set(['rm_supabase_config', 'rm_local_mode']);

let wipes = 0;

/** Changes on every local data wipe, so async work started before one can tell its result belongs to the wiped data. */
export function localDataGeneration(): number {
    return wipes;
}

/**
 * Wipes this account's data from the device. localStorage is cleared at once; the promise settles
 * once the device stores (cached snapshots, attachment bytes) are cleared too.
 */
export function clearLocalData(): Promise<void> {
    wipes++;
    try {
        const doomed: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key && key.startsWith('rm_') && !WIPE_PRESERVED_KEYS.has(key)) doomed.push(key);
        }
        doomed.forEach((key) => localStorage.removeItem(key));
    } catch {
        // storage unavailable — nothing to wipe
    }
    notifyPendingSync();
    resetPersistedCollections();
    resetSnapshotPool();
    return wipeDeviceStores();
}

const DEVICE_WIPE_PENDING_KEY = 'rm_device_wipe_pending';

/**
 * Clears the device stores. The marker holds the time the wipe started; it is written synchronously and
 * removed only once a final sweep has deleted every file written up to then, so a tab closed part-way
 * through, or a delete that failed, leaves it behind for `finishInterruptedDeviceWipe`.
 */
function wipeDeviceStores(): Promise<void> {
    const generation = wipes;
    const startedAt = takeWipeCutoff();
    try {
        localStorage.setItem(DEVICE_WIPE_PENDING_KEY, startedAt);
    } catch {
        // storage unavailable — the wipe still runs, it just can't be resumed
    }
    return Promise.all([
        clearSnapshots(),
        // The whole-store clear is started now so its transaction is created before any write the next
        // session makes (IndexedDB runs readwrite transactions on a store in creation order). The prefixed
        // clears then wait for this session's in-flight attachment and voice-feedback writes and delete them.
        clearMediaStore(),
        import('../services/attachmentStore').then((m) => m.clearAttachmentBlobs()).catch(() => {}),
        import('../services/feedbackAudioStore').then((m) => m.clearFeedbackAudioBlobs()).catch(() => {}),
    ]).then(() => sweepFilesWrittenUpTo(startedAt, generation));
}

async function sweepFilesWrittenUpTo(startedAt: string, generation: number): Promise<void> {
    const swept = await import('../services/mediaStore')
        .then((m) => m.deleteFilesWrittenUpTo(startedAt))
        .catch(() => false);
    if (!swept || wipes !== generation) return;
    try {
        if (localStorage.getItem(DEVICE_WIPE_PENDING_KEY) === startedAt)
            localStorage.removeItem(DEVICE_WIPE_PENDING_KEY);
    } catch {
        // storage unavailable
    }
}

/**
 * Run once at start: finishes a device wipe that a closed tab or a failed delete cut short, so the
 * previous account's files do not stay on a shared device. Only files written up to the moment that wipe
 * started are deleted, so nothing this session saves can be lost to it. It is skipped (and forgotten) once this
 * device holds work that is not in the cloud — local mode or queued edits.
 */
export function finishInterruptedDeviceWipe(): Promise<void> {
    let startedAt: string | null;
    try {
        startedAt = localStorage.getItem(DEVICE_WIPE_PENDING_KEY);
        if (startedAt === null) return Promise.resolve();
        if (isLocalMode() || loadPendingQueue().length > 0) {
            localStorage.removeItem(DEVICE_WIPE_PENDING_KEY);
            return Promise.resolve();
        }
    } catch {
        return Promise.resolve();
    }
    void clearSnapshots();
    return sweepFilesWrittenUpTo(startedAt, wipes);
}

// ─── Incremental-sync watermarks ───────────────────────────────────────────────

const WATERMARKS_KEY = 'rm_sync_watermarks';

/** What a collection's local cache is known to contain, in the server's `updated_at` terms. */
export interface CollectionWatermark {
    /** Every row the server changed up to this instant is in the cache. */
    wm: string;
    /** When the cache was last rebuilt from a full fetch, not just topped up by deltas. */
    fullAt: string;
}

/** Why a collection's watermark was withdrawn: its cache write was refused, or trimmed to fit. */
export type WithdrawnCause = 'write-dropped' | 'write-trimmed';

interface WatermarkFile {
    userId: string;
    collections: Record<string, CollectionWatermark>;
    /** Collections whose watermark was withdrawn, so the next full fetch can say why it had none. */
    withdrawn?: Record<string, WithdrawnCause>;
}

function readWatermarkFile(): WatermarkFile | null {
    try {
        const raw = localStorage.getItem(WATERMARKS_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as WatermarkFile;
        return parsed && typeof parsed.userId === 'string' && parsed.collections ? parsed : null;
    } catch {
        return null;
    }
}

/** The watermarks recorded for this account; none for another account's or a wiped cache. */
export function loadWatermarks(userId: string): Record<string, CollectionWatermark> {
    const file = readWatermarkFile();
    return file && file.userId === userId ? file.collections : {};
}

/** The collections whose watermark this account lost to a refused or trimmed cache write. */
export function loadWithdrawnWatermarks(userId: string): Record<string, WithdrawnCause> {
    const file = readWatermarkFile();
    return file && file.userId === userId ? (file.withdrawn ?? {}) : {};
}

/**
 * Records that `updates`' collections are now fully persisted up to their watermark. Quota-safe: a
 * watermark that cannot be written just means the next hydrate is a full one.
 */
export function commitWatermarks(userId: string, updates: Record<string, CollectionWatermark>): void {
    try {
        const file = readWatermarkFile();
        const own = file && file.userId === userId ? file : null;
        const collections = { ...own?.collections, ...updates };
        const withdrawn = { ...own?.withdrawn };
        for (const key of Object.keys(updates)) delete withdrawn[key];
        const next: WatermarkFile = { userId, collections };
        if (Object.keys(withdrawn).length > 0) next.withdrawn = withdrawn;
        localStorage.setItem(WATERMARKS_KEY, JSON.stringify(next));
    } catch {
        // can't record it — the collection will simply be fetched in full next time
    }
}

/**
 * Withdraws a collection's watermark: its cache can no longer be vouched for. With `why`, the cause is
 * remembered for that account, so the next hydrate reports a full fetch caused by full storage rather
 * than a routine missing watermark (#1563 item 0).
 */
export function invalidateWatermark(collection: string, why?: { userId: string; cause: WithdrawnCause }): void {
    try {
        const file = readWatermarkFile();
        const own = why ? (file && file.userId === why.userId ? file : null) : file;
        if (!why && (!own || !(collection in own.collections))) return;
        const collections = { ...own?.collections };
        delete collections[collection];
        const next: WatermarkFile = { userId: why?.userId ?? own!.userId, collections };
        if (own?.withdrawn && Object.keys(own.withdrawn).length > 0) next.withdrawn = { ...own.withdrawn };
        const hadWatermark = !!own && collection in own.collections;
        if (why) {
            try {
                localStorage.setItem(
                    WATERMARKS_KEY,
                    JSON.stringify({ ...next, withdrawn: { ...next.withdrawn, [collection]: why.cause } })
                );
                return;
            } catch {
                // The cause is best effort: the storage that refused the cache write may refuse this one too.
                // Nothing unsafe is left when there was no watermark, so the other collections' entries stay.
                if (!hadWatermark) return;
            }
        }
        // Without the new cause the file is no larger than before, so this keeps the other collections'
        // watermarks and causes; only if even that is refused does the whole file go.
        localStorage.setItem(WATERMARKS_KEY, JSON.stringify(next));
    } catch {
        try {
            localStorage.removeItem(WATERMARKS_KEY);
        } catch {
            // storage unavailable
        }
    }
}

// ─── Hydrate tally (#1563 item 0) ─────────────────────────────────────────────

const HYDRATE_TALLY_KEY = 'rm_hydrate_tally';

const isCount = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** A hand-edited or corrupt tally must not reach the code that adds to it while a hydrate is running. */
function isHydrateTally(value: unknown): value is HydrateTally {
    if (!isRecord(value) || typeof value.since !== 'string' || !isCount(value.hydrates)) return false;
    if (!isRecord(value.collections)) return false;
    return Object.values(value.collections).every(
        (c) => isRecord(c) && isCount(c.delta) && isRecord(c.full) && Object.values(c.full).every(isCount)
    );
}

const tallyListeners = new Set<() => void>();

/** Calls `listener` after every change to the saved tally, in this tab or another; returns the unsubscribe. */
export function onHydrateTallyChange(listener: () => void): () => void {
    const fromOtherTab = (e: StorageEvent) => {
        if (e.key === HYDRATE_TALLY_KEY || e.key === null) listener();
    };
    tallyListeners.add(listener);
    window.addEventListener('storage', fromOtherTab);
    return () => {
        tallyListeners.delete(listener);
        window.removeEventListener('storage', fromOtherTab);
    };
}

/** This device's running count of hydrate outcomes, or null when none was recorded or it is unreadable. */
export function loadHydrateTally(): HydrateTally | null {
    try {
        const raw = localStorage.getItem(HYDRATE_TALLY_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as HydrateTally;
        return isHydrateTally(parsed) ? parsed : null;
    } catch {
        return null;
    }
}

/** Quota-safe: a tally that cannot be written is only a measurement lost. */
export function saveHydrateTally(tally: HydrateTally | null): void {
    try {
        if (tally) localStorage.setItem(HYDRATE_TALLY_KEY, JSON.stringify(tally));
        else localStorage.removeItem(HYDRATE_TALLY_KEY);
    } catch {
        // storage full or unavailable
    }
    for (const listener of tallyListeners) listener();
}

// ─── Full Backup / Restore ─────────────────────────────────────────────────────

export function exportStore(state: StoreData): StoreData {
    return state;
}

export function exportFullBackup(state?: StoreData): string {
    // Connected sessions keep edits in live state instead of localStorage, so callers
    // that have the live store must pass it; loadStore() is only the local-mode fallback.
    const store = state ?? loadStore();
    return JSON.stringify({ ...store, settings: withoutProtectedSettings(store.settings) }, null, 2);
}

// ─── Backup import validators ──────────────────────────────────────────────────

function isPlainObject(v: unknown): v is Record<string, unknown> {
    return v !== null && typeof v === 'object' && !Array.isArray(v);
}

/**
 * Returns true when `v` is an array (including empty) whose every element is a
 * non-null object with a string `id` property. Empty arrays are intentionally
 * accepted — a backup with zero rubrics is a valid partial backup.
 */
function isObjectArray(v: unknown): boolean {
    return (
        Array.isArray(v) &&
        v.every((item) => isPlainObject(item) && typeof (item as Record<string, unknown>).id === 'string')
    );
}

/**
 * Restores app state from a backup JSON string.
 *
 * Each field is validated independently: invalid fields are skipped with a
 * console warning rather than aborting the whole import. The function returns
 * false only when the JSON itself is unparseable or the top-level value is not
 * a plain object.
 */
// A device key is only meaningful on the device that made it, and a backup's recordings come back as bytes
// (backupArchive): a key left in the file must never be taken as a pointer into this device's store.
function withoutDeviceAudioKeys(grades: StudentRubric[]): StudentRubric[] {
    return grades.map((sr) =>
        Array.isArray(sr.entries) && sr.entries.some((e) => e?.audioBlobKey)
            ? { ...sr, entries: sr.entries.map(({ audioBlobKey: _key, ...e }) => e) }
            : sr
    );
}

export function importFullBackup(json: string, currentSettings?: AppSettings): boolean {
    try {
        const raw = JSON.parse(json) as unknown;
        if (!isPlainObject(raw)) return false;
        const data = raw as Partial<StoreData>;

        if (data.rubrics !== undefined) {
            // Structural validation: each rubric must have an id and a criteria array.
            // Individual RubricCriterion fields are not validated because backup files
            // are produced by exportFullBackup and are assumed to be structurally sound.
            if (
                isObjectArray(data.rubrics) &&
                (data.rubrics as unknown[]).every((r) => Array.isArray((r as Rubric).criteria))
            )
                saveRubrics(data.rubrics as Rubric[]);
            else console.warn('[importFullBackup] rubrics failed validation — skipped');
        }
        if (data.folders !== undefined) {
            // Folder definitions must survive a restore: without them the rubrics and tests
            // that carry a folderId would come back unfiled (and the folders themselves
            // would be gone), since nothing else rebuilds them.
            if (isObjectArray(data.folders)) saveFolders(data.folders as Folder[]);
            else console.warn('[importFullBackup] folders failed validation — skipped');
        }
        if (data.students !== undefined) {
            if (isObjectArray(data.students)) saveStudents(data.students as Student[]);
            else console.warn('[importFullBackup] students failed validation — skipped');
        }
        if (data.classes !== undefined) {
            if (isObjectArray(data.classes)) saveClasses(data.classes as Class[]);
            else console.warn('[importFullBackup] classes failed validation — skipped');
        }
        if (data.studentRubrics !== undefined) {
            if (isObjectArray(data.studentRubrics))
                saveStudentRubrics(withoutDeviceAudioKeys(data.studentRubrics as StudentRubric[]));
            else console.warn('[importFullBackup] studentRubrics failed validation — skipped');
        }
        if (data.attachments !== undefined) {
            if (isObjectArray(data.attachments)) saveAttachments(data.attachments as Attachment[]);
            else console.warn('[importFullBackup] attachments failed validation — skipped');
        }
        if (data.gradeScales !== undefined) {
            // Empty collections are rejected so getActiveGradeScale's first-scale fallback
            // stays valid; loadStore re-seeds defaults if one slips through.
            if (isObjectArray(data.gradeScales) && data.gradeScales.length > 0)
                saveGradeScales(data.gradeScales as GradeScale[]);
            else console.warn('[importFullBackup] gradeScales failed validation — skipped');
        }
        if (data.settings !== undefined) {
            if (isPlainObject(data.settings))
                saveSettings(
                    mergeRestoredSettings(
                        currentSettings ?? load<AppSettings>(KEYS.settings, DEFAULT_SETTINGS),
                        data.settings
                    )
                );
            else console.warn('[importFullBackup] settings failed validation — skipped');
        }
        if (data.favoriteStandards !== undefined) {
            if (
                Array.isArray(data.favoriteStandards) &&
                data.favoriteStandards.every(
                    (s) => isPlainObject(s) && typeof (s as Record<string, unknown>).guid === 'string'
                )
            )
                saveFavoriteStandards(data.favoriteStandards as LinkedStandard[]);
            else console.warn('[importFullBackup] favoriteStandards failed validation — skipped');
        }
        if (data.commentBank !== undefined) {
            if (isObjectArray(data.commentBank)) saveCommentBank(data.commentBank as CommentBankItem[]);
            else console.warn('[importFullBackup] commentBank failed validation — skipped');
        }
        // Legacy backups (pre comment-bank consolidation) may still carry a top-level
        // `commentSnippets` array — no longer part of StoreData, so read it off the raw
        // parsed JSON — lift it into whatever commentBank state this import just left on
        // disk (or the existing one, if this backup had no commentBank key).
        const legacyCommentSnippets = (raw as Record<string, unknown>).commentSnippets;
        if (legacyCommentSnippets !== undefined) {
            if (isObjectArray(legacyCommentSnippets)) {
                const currentBank = load<CommentBankItem[]>(KEYS.commentBank, DEFAULT_COMMENT_BANK);
                saveCommentBank(mergeLegacyCommentSnippets(legacyCommentSnippets as CommentSnippet[], currentBank));
            } else console.warn('[importFullBackup] commentSnippets failed validation — skipped');
        }
        if (data.exportTemplates !== undefined) {
            if (isObjectArray(data.exportTemplates)) saveExportTemplates(data.exportTemplates as ExportTemplate[]);
            else console.warn('[importFullBackup] exportTemplates failed validation — skipped');
        }
        if (data.peerReviews !== undefined) {
            if (isObjectArray(data.peerReviews)) savePeerReviews(data.peerReviews as StudentRubric[]);
            else console.warn('[importFullBackup] peerReviews failed validation — skipped');
        }
        if (data.selfAssessments !== undefined) {
            if (isObjectArray(data.selfAssessments)) saveSelfAssessments(data.selfAssessments as SelfAssessment[]);
            else console.warn('[importFullBackup] selfAssessments failed validation — skipped');
        }
        if (data.speakingSessions !== undefined) {
            if (isObjectArray(data.speakingSessions)) saveSpeakingSessions(data.speakingSessions as SpeakingSession[]);
            else console.warn('[importFullBackup] speakingSessions failed validation — skipped');
        }
        if (data.analysisResults !== undefined) {
            if (isObjectArray(data.analysisResults))
                saveAnalysisResults(data.analysisResults as DocumentAnalysisResult[]);
            else console.warn('[importFullBackup] analysisResults failed validation — skipped');
        }
        if (data.tests !== undefined) {
            if (isObjectArray(data.tests)) saveTests(data.tests as Test[]);
            else console.warn('[importFullBackup] tests failed validation — skipped');
        }
        if (data.studentTests !== undefined) {
            if (isObjectArray(data.studentTests)) saveStudentTests(data.studentTests as StudentTest[]);
            else console.warn('[importFullBackup] studentTests failed validation — skipped');
        }
        if (data.essayAssignments !== undefined) {
            if (
                Array.isArray(data.essayAssignments) &&
                data.essayAssignments.every(
                    (a) =>
                        isPlainObject(a) &&
                        typeof (a as Record<string, unknown>).teacherKey === 'string' &&
                        typeof (a as Record<string, unknown>).studentId === 'string'
                )
            )
                saveEssayAssignments(data.essayAssignments as EssayAssignment[]);
            else console.warn('[importFullBackup] essayAssignments failed validation — skipped');
        }
        if (data.essaySubmissions !== undefined) {
            if (isObjectArray(data.essaySubmissions)) saveEssaySubmissions(data.essaySubmissions as EssaySubmission[]);
            else console.warn('[importFullBackup] essaySubmissions failed validation — skipped');
        }
        if (data.essayTemplates !== undefined) {
            if (isObjectArray(data.essayTemplates)) saveEssayTemplates(data.essayTemplates as EssayTemplate[]);
            else console.warn('[importFullBackup] essayTemplates failed validation — skipped');
        }
        if (data.gradingTasks !== undefined) {
            if (
                Array.isArray(data.gradingTasks) &&
                data.gradingTasks.every(
                    (t) =>
                        isPlainObject(t) &&
                        typeof (t as Record<string, unknown>).id === 'string' &&
                        typeof (t as Record<string, unknown>).rubricId === 'string' &&
                        typeof (t as Record<string, unknown>).studentId === 'string' &&
                        typeof (t as Record<string, unknown>).assignedToTeacher === 'string' &&
                        typeof (t as Record<string, unknown>).assignedAt === 'string'
                )
            )
                saveGradingTasks(data.gradingTasks as GradingTask[]);
            else console.warn('[importFullBackup] gradingTasks failed validation — skipped');
        }
        if (data.messages !== undefined) {
            if (
                Array.isArray(data.messages) &&
                data.messages.every(
                    (m) =>
                        isPlainObject(m) &&
                        typeof (m as Record<string, unknown>).id === 'string' &&
                        typeof (m as Record<string, unknown>).studentId === 'string' &&
                        typeof (m as Record<string, unknown>).contextType === 'string' &&
                        typeof (m as Record<string, unknown>).sender === 'string' &&
                        typeof (m as Record<string, unknown>).body === 'string'
                )
            )
                saveMessages(data.messages as Message[]);
            else console.warn('[importFullBackup] messages failed validation — skipped');
        }
        if (data.userTemplates !== undefined) {
            if (
                Array.isArray(data.userTemplates) &&
                data.userTemplates.every(
                    (t) =>
                        isPlainObject(t) &&
                        typeof (t as Record<string, unknown>).id === 'string' &&
                        Array.isArray((t as UserTemplate).criteria)
                )
            )
                saveUserTemplates(data.userTemplates as UserTemplate[]);
            else console.warn('[importFullBackup] userTemplates failed validation — skipped');
        }
        if (data.flashcardDecks !== undefined) {
            if (
                isObjectArray(data.flashcardDecks) &&
                (data.flashcardDecks as unknown[]).every((d) => Array.isArray((d as FlashcardDeck).cards))
            )
                saveFlashcardDecks(data.flashcardDecks as FlashcardDeck[]);
            else console.warn('[importFullBackup] flashcardDecks failed validation — skipped');
        }
        if (data.flashcardAssignments !== undefined) {
            if (
                Array.isArray(data.flashcardAssignments) &&
                data.flashcardAssignments.every(
                    (a) =>
                        isPlainObject(a) &&
                        typeof (a as Record<string, unknown>).deckId === 'string' &&
                        typeof (a as Record<string, unknown>).studentId === 'string'
                )
            )
                saveFlashcardAssignments(data.flashcardAssignments as FlashcardAssignment[]);
            else console.warn('[importFullBackup] flashcardAssignments failed validation — skipped');
        }
        if (data.flashcardReviews !== undefined) {
            if (
                Array.isArray(data.flashcardReviews) &&
                data.flashcardReviews.every(
                    (r) =>
                        isPlainObject(r) &&
                        typeof (r as Record<string, unknown>).id === 'string' &&
                        isPlainObject((r as Record<string, unknown>).cardStates)
                )
            )
                saveFlashcardReviews(data.flashcardReviews as FlashcardReview[]);
            else console.warn('[importFullBackup] flashcardReviews failed validation — skipped');
        }
        if (data.standardMasteryTargets !== undefined) {
            if (
                Array.isArray(data.standardMasteryTargets) &&
                data.standardMasteryTargets.every((t) => {
                    if (!isPlainObject(t)) return false;
                    const target = t as Record<string, unknown>;
                    if (typeof target.id !== 'string' || typeof target.year !== 'string') return false;
                    // Legacy rows predate scopes and are standards by definition.
                    switch (target.scope) {
                        case undefined:
                        case 'standard':
                            return (
                                typeof target.standardGuid === 'string' && typeof target.targetPercentage === 'number'
                            );
                        case 'grammar':
                            return (
                                typeof target.grammarItemId === 'string' && typeof target.targetPercentage === 'number'
                            );
                        case 'cefr':
                            return typeof target.cefrSkill === 'string' && typeof target.targetLevel === 'string';
                        default:
                            return false;
                    }
                })
            )
                saveStandardMasteryTargets(data.standardMasteryTargets as MasteryTarget[]);
            else console.warn('[importFullBackup] standardMasteryTargets failed validation — skipped');
        }
        if (data.newsFlashes !== undefined) {
            if (
                Array.isArray(data.newsFlashes) &&
                data.newsFlashes.every(
                    (f) =>
                        isPlainObject(f) &&
                        typeof (f as Record<string, unknown>).id === 'string' &&
                        typeof (f as Record<string, unknown>).title === 'string' &&
                        typeof (f as Record<string, unknown>).kind === 'string'
                )
            )
                saveNewsFlashes(data.newsFlashes as NewsFlash[]);
            else console.warn('[importFullBackup] newsFlashes failed validation — skipped');
        }
        if (data.newsFlashReads !== undefined) {
            if (
                Array.isArray(data.newsFlashReads) &&
                data.newsFlashReads.every(
                    (r) =>
                        isPlainObject(r) &&
                        typeof (r as Record<string, unknown>).id === 'string' &&
                        typeof (r as Record<string, unknown>).flashId === 'string' &&
                        typeof (r as Record<string, unknown>).studentId === 'string'
                )
            )
                saveNewsFlashReads(data.newsFlashReads as NewsFlashRead[]);
            else console.warn('[importFullBackup] newsFlashReads failed validation — skipped');
        }
        if (data.questionBank !== undefined) {
            if (
                Array.isArray(data.questionBank) &&
                data.questionBank.every(
                    (q) =>
                        isPlainObject(q) &&
                        typeof (q as Record<string, unknown>).id === 'string' &&
                        isPlainObject((q as Record<string, unknown>).question)
                )
            )
                saveQuestionBank(data.questionBank as QuestionBankItem[]);
            else console.warn('[importFullBackup] questionBank failed validation — skipped');
        }
        if (data.documentComments !== undefined) {
            if (
                Array.isArray(data.documentComments) &&
                data.documentComments.every(
                    (c) =>
                        isPlainObject(c) &&
                        typeof (c as Record<string, unknown>).id === 'string' &&
                        typeof (c as Record<string, unknown>).attachmentId === 'string' &&
                        isPlainObject((c as Record<string, unknown>).anchor)
                )
            )
                saveDocumentComments(data.documentComments as DocumentComment[]);
            else console.warn('[importFullBackup] documentComments failed validation — skipped');
        }
        if (data.documentMarks !== undefined) {
            if (
                Array.isArray(data.documentMarks) &&
                data.documentMarks.every(
                    (m) =>
                        isPlainObject(m) &&
                        typeof (m as Record<string, unknown>).id === 'string' &&
                        typeof (m as Record<string, unknown>).attachmentId === 'string' &&
                        isPlainObject((m as Record<string, unknown>).anchor)
                )
            )
                saveDocumentMarks(data.documentMarks as DocumentMark[]);
            else console.warn('[importFullBackup] documentMarks failed validation — skipped');
        }
        if (data.notificationDismissals !== undefined) {
            if (
                Array.isArray(data.notificationDismissals) &&
                data.notificationDismissals.every(
                    (d) =>
                        isPlainObject(d) &&
                        typeof (d as Record<string, unknown>).id === 'string' &&
                        typeof (d as Record<string, unknown>).type === 'string' &&
                        typeof (d as Record<string, unknown>).entityId === 'string'
                )
            )
                saveNotificationDismissals(data.notificationDismissals as NotificationDismissal[]);
            else console.warn('[importFullBackup] notificationDismissals failed validation — skipped');
        }
        if (data.comparativeMatchups !== undefined) {
            if (
                Array.isArray(data.comparativeMatchups) &&
                data.comparativeMatchups.every(
                    (m) =>
                        isPlainObject(m) &&
                        typeof (m as Record<string, unknown>).id === 'string' &&
                        typeof (m as Record<string, unknown>).rubricId === 'string' &&
                        typeof (m as Record<string, unknown>).studentAId === 'string' &&
                        typeof (m as Record<string, unknown>).studentBId === 'string'
                )
            )
                saveComparativeMatchups(data.comparativeMatchups as ComparativeMatchup[]);
            else console.warn('[importFullBackup] comparativeMatchups failed validation — skipped');
        }
        return true;
    } catch (e) {
        console.error('Import failed', e);
        return false;
    }
}

export function updateDefaultFormat(f: RubricFormat) {
    const s = load<AppSettings>(KEYS.settings, DEFAULT_SETTINGS);
    saveSettings({ ...s, defaultFormat: f });
}

const CLIPBOARD_KEY = 'rubric_criterion_clipboard';

export function saveCriterionClipboard(criterion: RubricCriterion): void {
    save(CLIPBOARD_KEY, criterion);
}

export function loadCriterionClipboard(): RubricCriterion | null {
    return load<RubricCriterion | null>(CLIPBOARD_KEY, null);
}

// ─── Pending Sync Queue ────────────────────────────────────────────────────────

const PENDING_SYNC_KEY = 'rm_pending_sync';

export interface PendingWrite {
    id: string;
    entity: string;
    action: 'upsert' | 'delete';
    payload: unknown;
    entityId?: string;
    queuedAt: string;
}

export interface PendingSyncSummary {
    count: number;
    oldestQueuedAt: string | null;
    lastError: string | null;
}

const PENDING_SYNC_ERROR_KEY = 'rm_pending_sync_error';

const pendingSyncListeners = new Set<() => void>();

export function subscribePendingSync(cb: () => void): () => void {
    pendingSyncListeners.add(cb);
    return () => {
        pendingSyncListeners.delete(cb);
    };
}

function notifyPendingSync(): void {
    pendingSyncListeners.forEach((cb) => cb());
}

export function loadPendingSyncError(): string | null {
    try {
        return localStorage.getItem(PENDING_SYNC_ERROR_KEY);
    } catch {
        return null;
    }
}

function clearPendingSyncError(): void {
    try {
        localStorage.removeItem(PENDING_SYNC_ERROR_KEY);
    } catch {
        // ignore
    }
}

export function savePendingSyncError(message: string): void {
    try {
        localStorage.setItem(PENDING_SYNC_ERROR_KEY, message);
        notifyPendingSync();
    } catch {
        // The queue still records the failed write when storage rejects the error text.
    }
}

export function getPendingSyncSummary(): PendingSyncSummary {
    const queue = loadPendingQueue();
    let oldestQueuedAt: string | null = null;
    for (const op of queue) {
        if (oldestQueuedAt === null || op.queuedAt < oldestQueuedAt) oldestQueuedAt = op.queuedAt;
    }
    return {
        count: queue.length,
        oldestQueuedAt,
        lastError: loadPendingSyncError(),
    };
}

function pendingKey(op: Pick<PendingWrite, 'entity' | 'action' | 'payload' | 'entityId'>): string {
    // entityId is authoritative when present (every call site passes it, including upserts —
    // required for entities like essayBatchAssignment whose payload has no id/guid field to
    // fall back to). The payload.id fallback only serves callers that predate that change.
    const eid = op.entityId ?? (op.payload as Record<string, unknown> | null)?.id;
    return `${op.entity}:${eid ?? 'singleton'}`;
}

// Parsing the whole queue on every call is the cost that made a long outage quadratic: each failed
// push re-read and re-parsed up to 500 payloads. Entries are never mutated in place, so the parse
// can be reused for as long as the stored string is unchanged.
let pendingCache: { raw: string; parsed: PendingWrite[] } | null = null;

export function loadPendingQueue(): PendingWrite[] {
    try {
        const raw = localStorage.getItem(PENDING_SYNC_KEY);
        if (!raw) return [];
        if (pendingCache?.raw !== raw) pendingCache = { raw, parsed: JSON.parse(raw) as PendingWrite[] };
        return pendingCache.parsed.slice();
    } catch {
        return [];
    }
}

function savePendingQueue(queue: PendingWrite[]): void {
    const raw = JSON.stringify(queue);
    localStorage.setItem(PENDING_SYNC_KEY, raw);
    pendingCache = { raw, parsed: queue.slice() };
    if (queue.length === 0) clearPendingSyncError();
    notifyPendingSync();
}

// One entry per entity:id (upserts are deduped), so the cap is only reached after
// ~500 distinct records are touched while pushes keep failing. Drop-oldest at the
// cap; consider a per-entity eviction policy if teachers ever hit it.
const MAX_PENDING_OPS = 500;

/** Queues a write for retry; returns the queue entry's id, or undefined when it could not be queued. */
export function addToPendingQueue(op: Omit<PendingWrite, 'id' | 'queuedAt'>): string | undefined {
    try {
        const queue = loadPendingQueue();
        const key = pendingKey(op);
        const idx = queue.findIndex((q) => pendingKey(q) === key);
        const entry: PendingWrite = {
            ...op,
            id: nanoid(),
            queuedAt: new Date().toISOString(),
        };
        if (idx >= 0) {
            queue[idx] = entry;
        } else {
            if (queue.length >= MAX_PENDING_OPS) {
                console.warn('[storage] pending-sync queue full — dropping oldest entry', queue[0]);
                queue.shift();
                // Same handler as a quota error — the dropped entry is unsynced data loss
                // just like a failed write, and the user has no other way to know.
                quotaExceededHandler?.();
            }
            queue.push(entry);
        }
        savePendingQueue(queue);
        return entry.id;
    } catch (e) {
        // The queued edit now exists only in memory — surface it instead of losing it silently.
        console.error('[storage] pending-sync queue write failed:', e);
        if (isQuotaExceededError(e)) quotaExceededHandler?.();
        return undefined;
    }
}

export function removePendingWrites(ids: string[]): void {
    try {
        const idSet = new Set(ids);
        const queue = loadPendingQueue().filter((q) => !idSet.has(q.id));
        savePendingQueue(queue);
    } catch {
        // ignore
    }
}

/**
 * Swaps the payload of queued writes, keyed by their queue id. A write that has since been sent or
 * replaced by a newer one for the same row is left alone.
 */
export function replacePendingPayloads(payloads: ReadonlyMap<string, unknown>): void {
    try {
        let changed = false;
        const queue = loadPendingQueue().map((q) => {
            if (!payloads.has(q.id)) return q;
            changed = true;
            return { ...q, payload: payloads.get(q.id) };
        });
        if (changed) savePendingQueue(queue);
    } catch (e) {
        // The original, larger entry is still queued, so nothing is lost.
        console.warn('[storage] pending-sync queue rewrite failed:', e);
    }
}

function pendingOpId(op: Pick<PendingWrite, 'payload' | 'entityId'>): string | undefined {
    return op.entityId ?? (op.payload as { id?: string } | null)?.id;
}

/**
 * Ids of `entity` rows whose queued operation is an upsert — the cloud has never acknowledged that
 * row, so its id is one a local save minted rather than one the cloud already hands out.
 */
export function unconfirmedWriteIds(entity: string): Set<string> {
    const ids = new Set<string>();
    for (const op of loadPendingQueue()) {
        if (op.entity !== entity || op.action !== 'upsert') continue;
        const id = pendingOpId(op);
        if (id) ids.add(id);
    }
    return ids;
}

/**
 * Turn a queued upsert for `entity:id` into the delete a reconcile intends, so replaying the queue
 * cannot resurrect the row that reconcile folded away. No-op when nothing is queued for the id.
 */
export function retargetPendingUpsertToDelete(entity: string, id: string): void {
    const queued = loadPendingQueue().some(
        (op) => op.entity === entity && op.action === 'upsert' && pendingOpId(op) === id
    );
    if (!queued) return;
    addToPendingQueue({ entity, action: 'delete', payload: null, entityId: id });
}

// ─── User templates ────────────────────────────────────────────────────────────

export function loadUserTemplates(): UserTemplate[] {
    return load<UserTemplate[]>(KEYS.userTemplates, []);
}

export function saveUserTemplates(templates: UserTemplate[]): void {
    save(KEYS.userTemplates, templates);
}

// ─── Student test attempt drafts (per-device, not synced) ─────────────────────

export interface TestDraft {
    answers: Record<string, string>;
    /** Certainty ratings so far, on a test with a confidence mode. */
    confidence?: Record<string, CertaintyLevel>;
    savedAt: string;
    /** Sections visited so far, in order — only set while taking a staged (placement) test, so a reload resumes at the right stage */
    sectionPath?: string[];
    /** The adaptive question trace so far — only set while taking a staircase (placement) test, so a reload resumes at the right level */
    levelPath?: StaircaseStep[];
}

export function loadTestDraft(draftKey: string): TestDraft | null {
    return load<TestDraft | null>(draftKey, null);
}

export function saveTestDraft(draftKey: string, data: TestDraft): void {
    save(draftKey, data);
}

export function clearTestDraft(draftKey: string): void {
    try {
        localStorage.removeItem(draftKey);
    } catch {
        // ignore
    }
}

// ─── Test builder drafts (per-device, not synced) ─────────────────────────────

/** The builder's own autosave: the unsaved form of a test, kept so a closed tab cannot lose it. */
export function loadBuilderDraft(draftKey: string): BuilderDraft | null {
    return load<BuilderDraft | null>(draftKey, null);
}

/** Returns false when the device refused the write (full or blocked storage), so a caller never has to guess. */
export function saveBuilderDraft(draftKey: string, draft: BuilderDraft): boolean {
    try {
        // Written directly rather than through `save()`: a builder draft must never evict the
        // studentRubrics offline copy to make room, and the caller needs to know it failed.
        localStorage.setItem(draftKey, JSON.stringify(draft));
        return true;
    } catch {
        return false;
    }
}

/**
 * Drops drafts of abandoned new-test sessions and old drafts of tests that no longer exist: nothing
 * can offer them again, and they would otherwise take the space the builder's own autosave needs.
 */
export function pruneBuilderDrafts(keepKey: string, maxAgeMs: number): void {
    try {
        const cutoff = Date.now() - maxAgeMs;
        const stale: string[] = [];
        for (let index = 0; index < localStorage.length; index += 1) {
            const key = localStorage.key(index);
            if (!key || key === keepKey || !key.startsWith(BUILDER_DRAFT_KEY_PREFIX)) continue;
            let savedAt: string | undefined;
            try {
                savedAt = (JSON.parse(localStorage.getItem(key) ?? 'null') as { savedAt?: string } | null)?.savedAt;
            } catch {
                savedAt = undefined;
            }
            const savedTime = savedAt ? Date.parse(savedAt) : Number.NaN;
            if (!Number.isFinite(savedTime) || savedTime < cutoff) stale.push(key);
        }
        for (const key of stale) localStorage.removeItem(key);
    } catch {
        // Blocked storage must not stop the builder from opening.
    }
}

export function clearBuilderDraft(draftKey: string): void {
    try {
        localStorage.removeItem(draftKey);
    } catch {
        // ignore
    }
}

export function loadTestTimer(timerKey: string): number | null {
    try {
        const raw = sessionStorage.getItem(timerKey);
        if (!raw) return null;
        const parsed = Number.parseInt(raw, 10);
        if (!Number.isFinite(parsed)) return null;
        return Math.max(0, parsed);
    } catch {
        return null;
    }
}

export function saveTestTimer(timerKey: string, seconds: number): void {
    try {
        sessionStorage.setItem(timerKey, String(seconds));
    } catch {
        // ignore
    }
}

export function clearTestTimer(timerKey: string): void {
    try {
        sessionStorage.removeItem(timerKey);
        localStorage.removeItem(timerKey + TIMER_DEADLINE_SUFFIX);
    } catch {
        // ignore
    }
}

const TIMER_DEADLINE_SUFFIX = '_endsAt';

/**
 * Absolute deadline (epoch ms) of a timed test/essay. Kept in localStorage — unlike the legacy
 * remaining-seconds value in sessionStorage — so closing and reopening the link keeps the deadline.
 */
export function loadTimerDeadline(timerKey: string): number | null {
    try {
        const raw = localStorage.getItem(timerKey + TIMER_DEADLINE_SUFFIX);
        if (!raw) return null;
        const parsed = Number(raw);
        return Number.isFinite(parsed) ? parsed : null;
    } catch {
        return null;
    }
}

export function saveTimerDeadline(timerKey: string, endsAt: number): void {
    try {
        localStorage.setItem(timerKey + TIMER_DEADLINE_SUFFIX, String(endsAt));
    } catch {
        // ignore — the countdown still runs from memory for this session
    }
}

const TIMER_RECEIPT_SUFFIX = '_handedIn';

/** Marks a timed attempt as handed in: its deadline is dropped and the receipt kept, so a reload neither restarts nor re-submits it. */
export function completeTimedAttempt(timerKey: string, receipt: string): void {
    clearTestTimer(timerKey);
    try {
        localStorage.setItem(timerKey + TIMER_RECEIPT_SUFFIX, receipt);
    } catch {
        // ignore — without the marker a reload starts the attempt over, as before
    }
}

export function loadTimedAttemptReceipt(timerKey: string): string | null {
    try {
        return localStorage.getItem(timerKey + TIMER_RECEIPT_SUFFIX);
    } catch {
        return null;
    }
}
