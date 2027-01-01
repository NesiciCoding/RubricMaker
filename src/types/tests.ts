import type { CefrLevel, CefrSkill, LinkedCefrDescriptor, LinkedFrameworkDescriptor, QuestionBankSkill } from './cefr';

import type { MaterialSharing, SchoolYear, TimeAccommodation, VoTrack } from './roster';
import type { LinkedStandard, Rubric, ScoreEntry } from './rubric';
import type {
    AnswerTolerance,
    CertaintyLevel,
    ConfidenceMode,
    EiSentence,
    GapWordLimit,
    GjtItem,
    ImageLabelMode,
    ImageLabelZoneSpec as ImageLabelZone,
    IpaTolerance,
    NumberLineBand,
    NumberLineScale,
    NumberLineTargetSpec as NumberLineTarget,
    RateSampleSpec,
    ReadingMark,
} from '@shared/testScoring.ts';

export type ClozeLayout = 'prose' | 'notes' | 'table';

export type TestQuestionType =
    | 'multiple-choice'
    | 'multiple-response'
    | 'true-false'
    | 'short-answer'
    | 'open'
    | 'cloze'
    | 'cloze-dropdown'
    | 'cloze-bank'
    | 'matrix'
    | 'paradigm-table'
    | 'dictation'
    | 'key-word-transformation'
    | 'translation'
    | 'marking-points'
    | 'error-correction'
    | 'proofread'
    | 'sentence-builder'
    | 'matching'
    | 'ordering'
    | 'categorize'
    | 'hot-text'
    | 'numeric'
    | 'audio-response'
    | 'can-do-rating'
    | 'rating-scale'
    | 'two-part'
    | 'vocab-checklist'
    | 'read-aloud'
    | 'dictogloss'
    | 'grammaticality-judgement'
    | 'image-label'
    | 'number-line'
    | 'rate-sample'
    | 'elicited-imitation';

/** One statement of a rating-scale questionnaire; a reverse-keyed one is flipped in summaries (5 on a 5-point scale reads as 1). */
export interface RatingScaleStatement {
    id: string;
    text: string;
    reverse?: boolean;
}

export type RatingScalePoints = 3 | 4 | 5 | 7;

/** A Likert-style questionnaire: every statement rated on one scale, never scored. */
export interface RatingScaleSpec {
    statements: RatingScaleStatement[];
    points: RatingScalePoints;
    /** Words at the ends of the scale, and optionally at its middle (odd scales only). */
    anchors: { low: string; high: string; mid?: string };
    /** A comment box under each statement. */
    allowComment?: boolean;
    /** Results only as class totals of at least five respondents; cannot be switched off once a student has answered. */
    anonymous?: boolean;
}

/** One word of a yes/no vocabulary checklist. `pseudo` and `band` never reach the student. */
export interface VocabChecklistItem {
    id: string;
    word: string;
    /** The CEFR band of a real word, for the per-band estimate. */
    band?: CefrLevel;
    /** A made-up word that follows the language's spelling: "yes" on it is a false alarm. */
    pseudo?: boolean;
}

/** Part A is a choice; part B a choice of reason (two-tier) or a pick of evidence in a passage (EBSR). */
export interface TwoPartQuestion {
    a: { prompt: string; options: TestOption[]; multi?: boolean };
    b: {
        prompt: string;
        mode: 'reason' | 'evidence';
        options?: TestOption[];
        multi?: boolean;
        /** Evidence mode: the passage, with each pickable sentence wrapped in [[…]]. */
        hotTextPassage?: string;
        hotTextCorrectIndices?: number[];
    };
    /** 'dependent' (default): B earns credit only when A is right. */
    scoring?: 'dependent' | 'independent' | 'all-or-nothing';
    /** Share of the points for part A; default 0.5. */
    partAWeight?: number;
}

export interface TestOption {
    id: string;
    text: string;
    isCorrect: boolean;
    /** Image shown alongside the option text — either a public URL or a data URI */
    imageUrl?: string;
    /** Audio file played for this option (minimal pairs / "which sound") — either a public URL or a data URI */
    audioUrl?: string;
    /** Option text read aloud by the browser voice when no audioUrl is set */
    spokenText?: string;
    /** Why this option is right or wrong; shown to a student who picked it, only in practice mode */
    feedback?: string;
}

/** A left/right pair for matching questions; correct match is left.id === right pair's id */
export interface MatchingPair {
    id: string;
    left: string;
    right: string;
    /** Picture shown with the left-hand item (the right-hand side lives in a dropdown, which cannot show one) */
    leftImageUrl?: string;
}

/** A shared answer column of a matrix question (e.g. True / False / Doesn't say, or A / B / C) */
export interface MatrixColumn {
    id: string;
    text: string;
}

/** One statement of a matrix question and the column that answers it */
export interface MatrixRow {
    id: string;
    text: string;
    correctColumnId: string;
    /** Multi-select grids: every column that applies (may be empty: "none of these"). */
    correctColumnIds?: string[];
}

/** A form column of a paradigm table (e.g. infinitive, past simple, past participle, meaning) */
export interface ParadigmColumn {
    id: string;
    label: string;
    /** Grammar item this column tests (one of the question's grammar links); its gaps count as evidence for it. */
    grammarItemId?: string;
}

/** One cell of a paradigm table: shown to the student when `given` is set, otherwise a gap scored against `accept` */
export interface ParadigmCell {
    given?: string;
    /** Accepted answers for a gap; matched like a typed cloze gap (answerTolerance applies) */
    accept?: string[];
}

/** One lexeme of a paradigm table, with a cell per column id (a missing cell is an unscored gap with no answer) */
export interface ParadigmRow {
    id: string;
    cells: Record<string, ParadigmCell>;
}

/** An item for ordering questions; array order in TestQuestion.orderItems defines the correct order */
export interface OrderItem {
    id: string;
    text: string;
    imageUrl?: string;
}

/** A bucket for categorize questions */
export interface TestCategory {
    id: string;
    label: string;
}

/** An item for categorize questions; categoryId is the correct bucket */
export interface CategorizeItem {
    id: string;
    text: string;
    categoryId: string;
    imageUrl?: string;
}

/** One idea a marking-points answer must contain; `accept` holds the phrasings that count as it. */
export interface MarkingPointSpec {
    id: string;
    accept: string[];
    /** Short teacher-facing name shown in the queue and item analysis; the first phrasing when absent. */
    label?: string;
    /** Grammar item this point tests (one of the question's grammar links). */
    grammarItemId?: string;
}

export interface TestSection {
    id: string;
    title: string;
    /** Reading passage / stimulus shown above the section's questions — rich-text HTML */
    content?: string;
    /** Shared listening clip for the whole section, played once above its questions (vs. per-question TestQuestion.audioUrl) */
    audioUrl?: string;
    /** Play limit for the section clip (e.g. 2 as in Cambridge exams); unlimited when absent */
    maxPlays?: number;
    /** Stimulus read aloud by the browser voice instead of an uploaded clip — voices differ per device, so upload a clip for graded tests */
    spokenText?: string;
    /** Listening transcript, revealed after submission in practice mode */
    transcript?: string;
    /** Target CEFR level this section is written at, for placement-test routing and result estimation */
    cefrLevel?: CefrLevel;
    /** BCP-47 base code of the language this section's content is written in — overrides the test default for read-aloud voices and `lang` attributes (#956). Unset inherits. */
    contentLanguage?: string;
    /** Deterministic branching rule for placement tests (roadmap Phase 25.1): scoring at/above the threshold on this section routes to passSectionId, otherwise failSectionId */
    routing?: {
        thresholdPct: number;
        passSectionId: string;
        failSectionId: string;
    };
}

/** One turn of a dialogue; the gap turn is the one the student fills. */
export interface DialogueTurn {
    id: string;
    speaker: string;
    text?: string;
    isGap?: boolean;
}

export interface DialogueSpec {
    situation: string;
    turns: DialogueTurn[];
}

export interface TestQuestion {
    id: string;
    prompt: string;
    type: TestQuestionType;
    points: number;
    /** Answer options — for multiple-choice (single correct) and multiple-response (one or more correct) questions */
    options?: TestOption[];
    /** Model answer used for exact-match auto-scoring of short-answer questions */
    expectedAnswer?: string;
    /** Accepted alternative answers for exact-match auto-scoring of short-answer questions; supersedes expectedAnswer when set */
    expectedAnswers?: string[];
    /** Answers a teacher graded below full marks from the grading queue, each with the points it earned; checked after expectedAnswers */
    partialAnswers?: { answer: string; points: number }[];
    /** Cloze types: wrong gap answers a teacher graded in the queue, each earning `credit` (0–1) of that gap's worth */
    gapPartials?: { gap: number; answer: string; credit: number }[];
    /** Correct value for numeric questions; response is scored correct within ± numericTolerance */
    expectedNumericValue?: number;
    /** Accepted margin of error around expectedNumericValue (default 0 = exact match) */
    numericTolerance?: number;
    /** Accepted margin as a percentage of expectedNumericValue; the wider of this and numericTolerance applies */
    numericTolerancePercent?: number;
    /** Unit shown next to the numeric answer box (display only, never scored) */
    numericUnit?: string;
    /** Custom wording for the two true-false buttons (e.g. Yes / No); blank falls back to True / False */
    trueLabel?: string;
    falseLabel?: string;
    /** Show multiple-choice / multiple-response options in a per-student shuffled order (default: authored order) */
    shuffleOptions?: boolean;
    /** With shuffleOptions: keep the last option last (e.g. "None of the above") */
    pinLastOption?: boolean;
    /** Extra right-hand choices with no left-hand partner, for matching questions */
    matchingDistractors?: string[];
    /** Correct answer for true-false questions */
    correctBoolean?: boolean;
    /** Statements for matrix questions, each answered by picking one of matrixColumns */
    matrixRows?: MatrixRow[];
    /** Shared answer columns for matrix questions */
    matrixColumns?: MatrixColumn[];
    /** Matrix: students tick every column that applies per row; the response is Record<rowId, columnId[]> */
    matrixMultiSelect?: boolean;
    /** Multi-select matrix: 'per-cell' (default) credits each cell like a multiple-response option, 'per-row' only exactly right rows */
    matrixScoring?: 'per-cell' | 'per-row';
    /** For 'paradigm-table': the form columns, left to right */
    paradigmColumns?: ParadigmColumn[];
    /** For 'paradigm-table': one row per lexeme; given cells are shown, every other cell is a gap */
    paradigmRows?: ParadigmRow[];
    /** For 'translation': per chunk (by position, as in the first accepted answer), the grammar item it tests; '' for none */
    translationChunkGrammarIds?: string[];
    /** For 'paradigm-table': 'per-cell' (default) credits each right gap, 'per-row' credits a row only when every gap in it is right */
    paradigmScoring?: 'per-cell' | 'per-row';
    /** Cloze types: rich-text (HTML) instructions or context shown above the gap text */
    clozeIntro?: string;
    /** Cloze: relative worth of each gap in order (default 1 each). Ignored when its length no longer matches the gap count. */
    gapWeights?: number[];
    /** Extra tiles with no gap, for cloze-bank questions */
    bankDistractors?: string[];
    /** cloze-bank: every tile can fill at most one gap (default true) */
    bankUniqueUse?: boolean;
    /** Pairs for matching questions */
    matchingPairs?: MatchingPair[];
    /** Items in correct order for ordering questions */
    orderItems?: OrderItem[];
    /** Buckets for categorize questions */
    categories?: TestCategory[];
    /** Items to sort into categories for categorize questions */
    categorizeItems?: CategorizeItem[];
    /** Raw passage text with [[...]] marking selectable fragments, for hot-text questions */
    hotTextPassage?: string;
    /** Indices (into the parsed fragment list) of fragments that are correct to select, for hot-text questions */
    hotTextCorrectIndices?: number[];
    /**
     * Whether multi-part question types award proportional credit for
     * partially-correct answers (true, default) or only full points when
     * every part is correct (false).
     */
    partialCredit?: boolean;
    /** Opt-in leniencies for typed answers on short-answer and cloze (see AnswerTolerance in testScoring.ts) */
    answerTolerance?: AnswerTolerance;
    /** Short answer typed in IPA through a symbol palette; both sides are normalised before matching. */
    ipaInput?: boolean;
    ipaTolerance?: IpaTolerance;
    /** Set on an auto-generated easier copy of another question (e.g. a cloze variant), so the builder can trace it back */
    variantOfQuestionId?: string;
    linkedStandards?: LinkedStandard[];
    /** CEFR Can-Do statements linked to this question */
    linkedCefrDescriptors?: LinkedCefrDescriptor[];
    /** IB Learner Profile, Bloom's Taxonomy, or grammar descriptors linked to this question (see CefrPickerModal) */
    frameworkDescriptors?: LinkedFrameworkDescriptor[];
    /** Section this question belongs to */
    sectionId?: string;
    /** BCP-47 base code of the language this question is written in — overrides the section and test defaults for read-aloud voices and `lang` attributes (#956). Unset inherits. */
    contentLanguage?: string;
    /** Image shown above the answer area — either a public URL or a data URI */
    imageUrl?: string;
    /** Audio shown above the answer area — either a public URL or a data URI; for listening practice/tests */
    audioUrl?: string;
    /** Optional hint shown on student request */
    hint?: string;
    /** References GrammarItem.id (src/data/grammarStandards.ts) — tags which grammar point this question drills, for the grammar recommendation engine. */
    linkedGrammarItemId?: string;
    /** Multiple grammar tags for questions drilling several points at once (e.g. punctuation + capitals). When present, takes precedence over linkedGrammarItemId; linkedGrammarItemId mirrors ids[0] for back-compat. */
    linkedGrammarItemIds?: string[];
    /** Shown to the student after submission, only when the test's mode is 'practice' — keeps assessment-mode answer secrecy intact */
    explanation?: string;
    /** For 'audio-response' questions: recording cap in seconds (default 60 in the UI). */
    maxRecordingSeconds?: number;
    /** For 'open' and 'audio-response' questions: the rubric the teacher scores this answer with; the rubric total maps to the question's points */
    rubricId?: string;
    /** For 'audio-response' questions: preparation countdown before recording starts automatically */
    prepSeconds?: number;
    /** For 'audio-response' questions: cue-card bullet prompts shown during prep and recording */
    cueBullets?: string[];
    /** Play limit for this question's audio clip; unlimited when absent */
    maxPlays?: number;
    /** Stimulus read aloud by the browser voice instead of an uploaded clip */
    spokenText?: string;
    /** Listening transcript, revealed after submission in practice mode */
    transcript?: string;
    /** For 'error-correction': passage where each selectable fragment is `[[text]]` (not an error) or `[[wrong|right|other right…]]` (an error and its accepted corrections) */
    errorPassage?: string;
    /** For 'error-correction' and 'proofread': each fragment picked or mark placed that is not on an error costs one mark (off by default) */
    penaliseFalsePicks?: boolean;
    /** For 'proofread': a passage where each error is `[[printed|correction|other correction]]{sp,del}` — the symbols that mark it. Students receive plain text. */
    proofPassage?: string;
    /** For 'sentence-builder': accepted sentences; the first is split into word tiles */
    sentenceTargets?: string[];
    /** For 'sentence-builder': the shuffled tiles shown to the student — set by the server in place of sentenceTargets so the answer isn't shipped */
    sentenceTiles?: string[];
    /** For 'sentence-builder': 'longest-run' (default) gives credit for the longest correctly ordered run of tiles, 'all-or-nothing' only for the full sentence */
    builderScoring?: 'longest-run' | 'all-or-nothing';
    /** For 'sentence-builder': what the tiles are — words (default), the letters of one word, or its syllables (marked with hyphens: "pho-to-graph"). Letters and syllables are scored letter by letter. */
    builderUnit?: 'word' | 'letter' | 'syllable';
    /** For 'key-word-transformation': the word the student must use unchanged */
    keyWord?: string;
    /** For 'key-word-transformation': sentence combining — the two or three sentences the student joins into one with the key word (a linker), shown in place of the first sentence. Present (even empty) means the mode is on; there is then no word limit unless `answerWordLimit` is set. */
    combineSources?: string[];
    /** For 'key-word-transformation': the second sentence, with a run of 3+ underscores where the answer goes */
    gappedSentence?: string;
    /** For 'key-word-transformation': allowed answer length in words, key word included (default 2–5, none for sentence combining); anything outside scores 0 */
    answerWordLimit?: { min: number; max: number };
    /** For 'cloze' (open): the exam rule "no more than N words (and/or a number)" for every gap; an answer over it scores 0 for that gap. */
    gapWordLimit?: GapWordLimit;
    /** For 'cloze': how the passage is shown — running text (default), notes (one line per point) or a table (lines split into cells at `|`). Display only. */
    clozeLayout?: ClozeLayout;
    /** For 'translation': the sentence to translate, shown to the student (rich text allowed). The accepted translations are `expectedAnswers`, chunked with `//`, with `[[a|b]]` alternatives inside a chunk. */
    translationSource?: string;
    /** For 'translation': BCP-47 language of the source sentence, for its `lang` and read-aloud voice; the answer is in the question's content language. Same language for a rewrite. */
    translationSourceLanguage?: string;
    /** For 'translation': false lets the chunks appear in any order (meaning-focused L2→L1 items); default true. */
    chunksOrdered?: boolean;
    /** For 'marking-points': the ideas a written answer earns marks for, each in any of its accepted phrasings, found in any order. */
    markingPoints?: MarkingPointSpec[];
    /** For 'marking-points': "any N of these" — the most points that count; unset means every point. */
    markingMax?: number;
    /** For 'can-do-rating': the Can-Do statements the student rates on the four-point confidence scale; the response is a JSON Record<descriptorId, ConfidenceLevel>. Never scored. */
    canDoDescriptors?: LinkedCefrDescriptor[];
    /** For 'rating-scale': the statements and the scale; the response is JSON { ratings: Record<statementId, 1..points>, comments?: Record<statementId, string> }. Never scored. */
    ratingScale?: RatingScaleSpec;
    /** For 'two-part': part A's choice and part B's reason or evidence; the response is JSON { a, b } (see TwoPartResponse). */
    twoPart?: TwoPartQuestion;
    /** For 'vocab-checklist': the words, real and made-up, in the order shown; the response is a JSON Record<itemId, boolean> ("I know this word"). */
    vocabChecklistItems?: VocabChecklistItem[];
    /** For 'read-aloud': the passage the student reads aloud, plain text; the teacher marks miscues on its words. */
    readAloudPassage?: string;
    /** For 'read-aloud': seconds of reading the rate is measured over and the recording is capped at; 60 is the CBM standard. */
    readAloudTimeLimit?: number;
    /**
     * For 'dictogloss': seconds for the listening-and-notes phase, after which the notes are hidden and the
     * student writes the text; unset lets the student move on when ready. The text is the question's audio
     * (audioUrl, or spokenText read by the browser), and its content ideas are `markingPoints`.
     */
    dictoglossNotesSeconds?: number;
    /**
     * For 'dictogloss': 'text' turns it into a mediation task: the source stays visible (the section passage,
     * which can be in another language) and there is no notes phase. Absent means 'audio'.
     */
    dictoglossSource?: 'audio' | 'text';
    /** For a mediation dictogloss: the communicative situation and what must be passed on. */
    mediationTask?: string;
    /**
     * For 'image-label': the zones on the question image (`imageUrl`), in the order they are numbered. The
     * response is a JSON Record<zoneId, label> in labels mode, a JSON array of zone ids in hotspot mode.
     */
    imageLabelZones?: ImageLabelZone[];
    /** For 'image-label' in labels mode: labels offered that belong on no zone. */
    imageLabelDistractors?: string[];
    /** For 'image-label': 'labels' (default) or 'hotspot'. */
    imageLabelMode?: ImageLabelMode;
    /** For 'image-label', student copy only: the labels to choose from, sent in place of each zone's key. */
    imageLabelLabels?: string[];
    /** For 'number-line': the scale's ends, marker step and labels (a timeline is a scale with labels). */
    numberLine?: NumberLineScale;
    /** For 'number-line': the markers to place; the response is a JSON Record<targetId, number>. */
    numberLineTargets?: NumberLineTarget[];
    /** For 'number-line': credit per percent-absolute-error band; unset gives full credit within 5%. */
    numberLineBands?: NumberLineBand[];
    /** For 'elicited-imitation': the sentences students hear once and repeat, easiest first. */
    eiSentences?: EiSentence[];
    /** Discourse completion (multiple-choice and open): a situation and a dialogue with one turn missing. Layout only; the base type scores. */
    dialogue?: DialogueSpec;
    /** For 'rate-sample': the sample, the rubric it is scored with (frozen when set) and the teacher's reference scores. */
    rateSample?: RateSampleSpec;
    /** For 'grammaticality-judgement': the sentences, each with its verdict and (optionally) accepted rewrites. */
    gjtItems?: GjtItem[];
    /** For 'grammaticality-judgement': seconds allowed per sentence; unset means untimed. */
    gjtSecondsPerItem?: number;
    /** For 'grammaticality-judgement': after the judgements, the student rewrites the sentences judged incorrect (untimed). */
    gjtCorrect?: boolean;
    /** For 'vocab-checklist': the highest share of "yes" on pseudowords whose corrected score is trusted; default 0.25. */
    vocabFalseAlarmLimit?: number;
    /** For cloze questions: gaps are followed by a stem word, e.g. {{happiness}}(HAPPY) — enables the derived-form authoring aid (FCE/CAE Part 3) */
    wordFormation?: boolean;
    /** For 'dictation' questions: the sentence the student must write down; spoken by the browser voice when there's no audioUrl */
    dictationText?: string;
    /** Elo-style item rating for staircase placement tests, self-calibrated from response history (roadmap Phase 25.4). Defaults to `DEFAULT_ELO_RATING` when absent. */
    eloRating?: number;
}

export interface Test {
    id: string;
    name: string;
    description?: string;
    questions: TestQuestion[];
    sections?: TestSection[];
    /** Time limit for students taking the test */
    durationMinutes?: number;
    /** When true the test can only be taken inside Safe Exam Browser */
    requireSEB: boolean;
    shuffleQuestions: boolean;
    gradeScaleId?: string;
    createdAt: string;
    /** ISO-8601 deadline shown to teachers and defaulted into new assignment share links; not enforced on its own. */
    dueDate?: string;
    /** Rich-text (HTML) letterhead printed above the title on the exam booklet and A4 preview, e.g. school name and logo line */
    printHeader?: string;
    /** Rich-text (HTML) instructions printed under the name box, before the first question */
    printIntro?: string;
    /** Rich-text (HTML) footer printed after the last question */
    printFooter?: string;
    /** ISO timestamp of the last local edit; used for last-write-wins sync conflict resolution */
    updatedAt?: string;
    /** Manual sort position in list views (TestListPage, Activity Dashboard); undefined sorts last by createdAt */
    displayOrder?: number;
    /** Folder this test is filed under in TestListPage; undefined means it sits in the full list */
    folderId?: string;
    /** ISO timestamp set when the test was archived; presence hides it from lists and portals while results are kept. */
    archivedAt?: string;
    /** Own sharing setting; undefined inherits from the folder chain and the owner's default */
    sharing?: MaterialSharing;
    /** 'assessment' (default when unset, for back-compat with existing tests) is graded/due-dated as today; 'practice' is ungraded, retakeable, and feeds a separate practice-progress view instead of the graded CEFR chart; 'placement' presents sections sequentially via routing rules and produces a provisional CEFR estimate instead of a graded score (roadmap Phase 25) */
    mode?: 'practice' | 'assessment' | 'placement';
    /** Only meaningful for mode: 'placement'. 'mst' (default when unset) is the branching-sections engine (routing rules, roadmap 25.1); 'staircase' is the per-question adaptive ladder (roadmap 25.3) — sections become CEFR-level question pools instead of routing stages; 'generator' pulls questions live from the question bank at runtime instead of a pre-authored pool, server-authoritative (roadmap 27.1). */
    placementEngine?: 'mst' | 'staircase' | 'generator';
    /** Config for a live-generated placement run (roadmap 27.1). Only meaningful when placementEngine === 'generator'. sections/questions stay empty for this engine — every question is pulled from the bank at runtime via the next-placement-question edge function. */
    generatorConfig?: GeneratorConfig;
    /** When true, students may submit more than one StudentTest attempt (only meaningful for mode: 'practice') */
    allowMultipleAttempts?: boolean;
    /** Target CEFR level for this test/practice set (e.g. 'B1' for a listening comprehension set) */
    cefrTargetLevel?: CefrLevel;
    /** Which language skill this test primarily assesses; question-level linkedCefrDescriptors refine this, same precedence as RubricCriterion.cefrSkill overriding Rubric.cefrSkill */
    cefrSkill?: CefrSkill;
    /** Which Phase 16 practice category a practice-mode test belongs to — grammar isn't itself a CefrSkill, so this is separate from cefrSkill above. */
    contentArea?: 'listening' | 'reading' | 'grammar';
    /** BCP-47 base code ('en', 'fr', …) of the language the test content is written in — drives read-aloud voice selection. Defaults to English; must NOT fall back to the student's UI language (which is Dutch for most, and would read English passages with a Dutch voice). */
    contentLanguage?: string;
    /** How points turn into a grade; absent means `{ type: 'scale' }` (the grade scale from gradeScaleId). */
    gradingNorm?: TestGradingNorm;
    /** Decimals shown for numeric (1–10) norms; defaults to 1. */
    gradeDecimals?: 0 | 1 | 2;
    /** Lowest passing grade for numeric norms; defaults to 5.5. */
    passGrade?: number;
    /** Created from the score sheet for a paper test: questions are only labels + max points, and the test can't be assigned or taken online. */
    scoreOnly?: boolean;
    /** Treat confident auto-scores (option questions, numeric and short answers with an answer model) as final, so only the rest reaches the grading queue. Absent means on. */
    autoConfirmScores?: boolean;
    /**
     * Number of parallel paper versions (1–4; unset/1 = a single version). Each student is assigned
     * one deterministically from their id, and choice options are shown in that version's seeded
     * order in the runner, the printed paper and the scan. Content and points are identical, so
     * results stay comparable across versions.
     */
    versionCount?: number;
    /**
     * Certainty rating on closed questions: 'report' only records how sure each student was;
     * 'cbm' also applies certainty-based marking (a sure wrong answer costs points). Unset is off,
     * and placement tests never ask.
     */
    confidenceMode?: ConfidenceMode;
}

/** One row of a points → grade norm table: the grade per tier column for scores of at least `minPoints`. */
export interface TestNormTableRow {
    minPoints: number;
    /** Keyed by TestNormTier.id; a number is a 1–10 grade, a string a label such as IO, B or E. */
    grades: Record<string, number | string>;
}

export type TestGradingNorm =
    | { type: 'scale' }
    /** Dutch CvTE N-term: grade = 9·S/L + N, with the CvTE boundary corrections. */
    | { type: 'nterm'; n: number }
    /** Points needed for the pass grade; linear from 1 at 0 points through the pass grade to 10 at full marks. */
    | { type: 'caesura'; passPoints: number }
    /** Lookup table with one grade column per school year / VO track; a tier with no year applies to everyone. */
    | { type: 'table'; tiers: TestNormTier[]; rows: TestNormTableRow[] };

/** A norm-table column: like RubricTier, but the year is optional so one column can apply to everyone. */
export interface TestNormTier {
    id: string;
    year?: SchoolYear;
    track?: VoTrack;
    label?: string;
    /** For label columns: the lowest label that counts as sufficient (e.g. 'B'); unset means no pass mark. */
    passFrom?: string;
}

/** Config for the live/adaptive placement generator (roadmap 27.1) — teacher-set bounds the engine picks questions within, rather than a pre-authored section/pool structure. */
export interface GeneratorConfig {
    minCefrLevel: CefrLevel;
    maxCefrLevel: CefrLevel;
    /** Empty/undefined = no skill filter, pulls from all skills present in the bank. Includes 'grammar' (see QuestionBankSkill), which is a bank category rather than a CEFR proficiency skill. */
    skills?: QuestionBankSkill[];
    /**
     * Empty/undefined = no tag filter. When set, an item must carry at least one of these tags
     * (case-insensitive ANY match) in addition to satisfying the skill filter above. Lets a teacher
     * scope a run to a topic/theme (e.g. 'business', 'travel') rather than only a CEFR skill.
     */
    tags?: string[];
    minQuestions: number;
    maxQuestions: number;
    /** QuestionBankItem id (question or section) the run starts from, instead of the configured range's midpoint level. */
    starterBankItemId?: string;
}

/** A reusable test question saved outside any one test, for cross-test reuse (roadmap 24.1). */
export interface QuestionBankItem {
    id: string;
    /** Absent/'question' = a single reusable question (original 24.1 shape); 'section' = a reading/listening passage bundled with its questions (roadmap 25.3 follow-on). */
    kind?: 'question' | 'section';
    /** Structured CEFR level facet on every bank item, for reliable generator/browsing filters (in addition to the free-text tags below). */
    cefrLevel?: CefrLevel;
    /** Structured skill facet — lets the live placement generator filter the bank by skill (roadmap 27.1). Set on both a standalone question and a 'section' bundle (a reading passage's skill is 'reading', a listening clip's is 'listening'); a bundle's skill applies to the passage as a whole rather than being tracked per nested question. Accepts 'grammar' (see QuestionBankSkill) in addition to the five CEFR skills; the field name is kept for back-compat with stored data. */
    cefrSkill?: QuestionBankSkill;
    /** The question verbatim, minus its test-local sectionId (bank items aren't tied to a section). Present when kind is absent/'question'. */
    question?: Omit<TestQuestion, 'sectionId'>;
    /** A passage/stimulus bundled with its questions as one reusable unit. Present when kind === 'section'. */
    section?: {
        title: string;
        content?: string;
        audioUrl?: string;
        maxPlays?: number;
        spokenText?: string;
        transcript?: string;
        questions: Omit<TestQuestion, 'sectionId'>[];
    };
    tags: string[];
    createdAt: string;
    /** ISO timestamp of the last local edit; used for last-write-wins sync conflict resolution */
    updatedAt?: string;
}

export type ProctorEventType =
    | 'tab_switch'
    | 'copy'
    | 'paste'
    | 'cut'
    | 'battery'
    | 'heartbeat'
    | 'seb_status'
    | 'audio_play'
    // A dictogloss student closed the notes phase and started writing (value: the question id).
    | 'dictogloss_write'
    // A teacher's nudge, logged on both ends so student and teacher share one history.
    | 'nudge';

export interface ProctorEvent {
    type: ProctorEventType;
    /** ISO timestamp of when the event occurred */
    at: string;
    value?: string | number | boolean;
}

export interface TestAnswer {
    questionId: string;
    /** Selected option id (multiple-choice) or free text (short-answer / open) */
    response: string;
    /** Manually awarded points; overrides auto-scoring when present */
    pointsEarned?: number;
    /** Answered on a paper sheet but not entered during scan review: queued for a teacher instead of scoring an empty answer 0. Only meaningful while `response` is empty. */
    notTranscribed?: true;
    /** 1-based parts of a scanned bubble grid the scanner could not read (two marks, or every bubble dark) that nobody resolved in scan review: queued for a teacher instead of auto-confirmed. */
    scanUnreadParts?: number[];
    feedback?: string;
    /** Per-criterion scores when the question is graded with a rubric (TestQuestion.rubricId); pointsEarned is derived from them */
    rubricEntries?: ScoreEntry[];
    /** The rubric as it was when scored, so later edits to the rubric don't move a graded answer */
    rubricSnapshot?: Rubric;
    /** How sure the student said they were (1 unsure, 2 fairly sure, 3 sure), on a test with a confidenceMode. */
    confidence?: CertaintyLevel;
    /** 'read-aloud': the teacher's miscue marks on the passage's words. */
    readingMarks?: ReadingMark[];
    /** 'read-aloud': the index of the last word the student read in the time; unset means the whole passage. */
    lastWordIndex?: number;
    /** 'elicited-imitation': the teacher's 0–4 mark per sentence id; pointsEarned is derived from them. */
    eiMarks?: Record<string, number>;
}

/** One question asked during a staircase (roadmap 25.3) or generator (roadmap 27.1) placement run, in order taken. */
export interface StaircaseStep {
    /** The level-pool section this question was drawn from (staircase engine), or the CEFR level string itself (generator engine, which has no TestSection). */
    sectionId: string;
    level: CefrLevel;
    questionId: string;
    correct: boolean;
    /** Set when a teacher's live level nudge (roadmap 27.2) shifted the level before this step's question was picked. Display-only — computeStaircaseState's replay treats `level` normally; this only marks the step as teacher-adjusted for reporting. */
    overridden?: 'up' | 'down';
}

export interface StudentTest {
    id: string;
    testId: string;
    studentId: string;
    /** Account that last changed this result; set by the server (migration 096), never by the client */
    lastEditedBy?: string;
    answers: TestAnswer[];
    status: 'in_progress' | 'submitted' | 'graded';
    startedAt: string;
    submittedAt?: string;
    gradedAt?: string;
    /** Total points before any class-wide adjustment */
    rawTotalPoints?: number;
    /** Uniform class-wide point adjustment applied on top of rawTotalPoints */
    adjustmentPoints?: number;
    /** Audit record of the class-average adjustment applied to this submission; clearing it reverts to raw points */
    adjustment?: {
        points: number;
        appliedAt: string;
        note?: string;
    };
    /**
     * Set when the teacher reverts a class-average adjustment. Removing the two fields above reads as
     * "never adjusted" to a merge, which would let an older copy restore them; this records the clear.
     */
    adjustmentRevertedAt?: string;
    /** Proctoring events captured while the student took the test */
    events?: ProctorEvent[];
    /** ISO timestamp of the last local edit; used for last-write-wins sync conflict resolution */
    updatedAt?: string;
    /** 1-based attempt count, for practice tests with allowMultipleAttempts; omitted/1 for single-attempt tests */
    attemptNumber?: number;
    /** Ids of sections actually presented, in order taken — only set for staged (routed) tests; drives path-aware scoring and the placement estimate */
    sectionPath?: string[];
    /** The full adaptive question trace — set for staircase-engine (25.3) or generator-engine (27.1) placement tests; drives path-aware scoring and the placement estimate */
    levelPath?: StaircaseStep[];
    /** Full snapshots of every question asked during a generator-engine (27.1) placement run, in `levelPath` order. Generator questions are pulled live from the question bank rather than pre-authored into `Test.questions`, so — unlike the staircase engine, whose asked questions are always found in `test.questions` — review/grading UI (TestResultsPage) needs this per-submission copy to look them up. Written once at submission time from the server-authoritative placement_sessions record. */
    askedQuestionSnapshots?: TestQuestion[];
    /** The level a generator-engine (27.1) run actually started from — the configured range's midpoint, or a teacher-preselected starter bank item's own level, clamped into range. Persisted from `placement_sessions.start_level` so `estimatePlacement()`'s client-side replay matches the server-authoritative run exactly, instead of approximating with `cefrMidpoint()` (which can disagree when a starter item started outside the midpoint). */
    placementStartLevel?: CefrLevel;
    /** Where the answers came from; 'manual' means points typed into the score sheet. Absent on older records. */
    source?: 'online' | 'import' | 'manual';
    /** Marked absent in the score sheet: kept for the record, but left out of totals, grades and analysis. */
    absent?: boolean;
    /** Parallel paper version ('A'–'D') the student actually received. Absent means not recorded — never derive it from the current `versionCount`. */
    testVersion?: string;
    /** Family members (easier-cloze variants) this attempt was given, saved at delivery so later edits to a family never change what it was scored on. Absent on older attempts, which fall back to the hash. */
    deliveredVariantIds?: string[];
    /**
     * Question ids whose score-sheet cell is flagged for a later check ("I am not sure about this
     * one yet"). It lives on the submission as a list of question ids rather than on a `TestAnswer`
     * because a manually typed cell may have no answer object to hang it on, and re-typing the
     * points must not drop the flag. `student_tests` stores the whole record in one jsonb `data`
     * column, so the list syncs and backs up with the submission and needs no migration.
     *
     * An empty array is a deliberate clear (the teacher looked and dismissed it), which is why
     * clearing writes `[]` rather than removing the field: merges treat a known value as the
     * teacher's latest word, so a stale copy cannot restore a dismissed flag. `undefined` means the
     * record predates flagging, or was written by a path that never authored this field.
     */
    reviewFlags?: string[];
}

export type TestStrengthBucket = 'strong' | 'developing' | 'weak';

/** Accuracy breakdown for a single test question, aggregated across one or more StudentTest submissions */
export interface TestQuestionBreakdown {
    questionId: string;
    /** Fraction of relevant answers that were fully correct, 0-100 */
    accuracyPct: number;
    bucket: TestStrengthBucket;
    /** Number of StudentTest answers included in the accuracy calculation */
    sampleSize: number;
}

/** Accuracy breakdown for a group of questions sharing a linked standard or CEFR descriptor */
export interface TestSkillBreakdown {
    /** Linked standard guid, CEFR descriptorId, or 'ungrouped' for questions with no link */
    groupId: string;
    /** Human-readable label — standard notation/description or CEFR descriptor text */
    label: string;
    questionIds: string[];
    accuracyPct: number;
    bucket: TestStrengthBucket;
    sampleSize: number;
}

/** Strong/weak-point summary for a test, either for a single student or aggregated across the cohort */
export interface TestStrongWeakSummary {
    studentId: string | null;
    questions: TestQuestionBreakdown[];
    skills: TestSkillBreakdown[];
}

/** Configuration for a teacher-created test assignment, encoded into the student's share code */
export interface TestAssignmentPayload {
    testId: string;
    studentId: string;
    /** Opaque teacher identifier written into submissions so the teacher can filter their own rows */
    teacherKey: string;
    requireSEB: boolean;
    durationMinutes?: number;
    createdAt: string;
    /** ISO-8601 datetime after which students can no longer submit */
    expiresAt?: string;
    /** ISO-8601 datetime before which students cannot open the assignment; unset means open at once */
    opensAt?: string;
    // ── Supabase integration (optional) ────────────────────────────────────────
    /** Teacher's Supabase project URL — when present the student page uses DB submission */
    supabaseUrl?: string;
    /** Teacher's Supabase anon key — embedded so the student's browser can connect */
    supabaseAnonKey?: string;
    /** Full test content embedded for offline use (no Supabase) — without this, an offline link cannot load its questions */
    test?: Test;
    /** Snapshot of the student's Student.readAloudAccommodation at share-link generation time (roadmap Phase 44, §6.2) — offline links have no live student record to re-check. */
    readAloudAccommodation?: boolean;
    /** Snapshot of the student's Student.timeAccommodation at share-link generation time, for the same reason as readAloudAccommodation. */
    timeAccommodation?: TimeAccommodation;
    /** Snapshot of the student's Student.extraTimePercent at share-link generation time. */
    extraTimePercent?: number;
}

/** Assignment content resolved from the get-test-assignment edge function for a short-code (DB mode) share link */
export interface TestAssignmentContent {
    testId: string;
    studentId: string;
    requireSEB: boolean;
    durationMinutes: number | null;
    expiresAt: string | null;
    /** Start of the availability window; null when the assignment opens at once. */
    opensAt?: string | null;
    test: Test;
    /** The assigned student's current Student.readAloudAccommodation, resolved server-side (roadmap Phase 44, §6.2). */
    readAloudAccommodation?: boolean;
    /** The assigned student's current Student.timeAccommodation, resolved server-side. */
    timeAccommodation?: TimeAccommodation;
    /** The assigned student's current Student.extraTimePercent, resolved server-side. */
    extraTimePercent?: number;
}

/** A teacher-created test assignment persisted to `test_assignments` so the student portal can list it, mirrors EssayAssignment */
export interface TestAssignment {
    testId: string;
    studentId: string;
    /** Opaque teacher identifier written into submissions so the teacher can filter their own rows; also the row id */
    teacherKey: string;
    /** Denormalized from Test.name so the portal never needs read access to the `tests` table */
    testName: string;
    requireSEB: boolean;
    durationMinutes?: number;
    createdAt: string;
    /** ISO-8601 datetime after which students can no longer submit */
    expiresAt?: string;
    /** ISO-8601 datetime before which students cannot open the assignment; unset means open at once */
    opensAt?: string;
    /** Denormalized from Test.mode so the portal to-do list can badge practice vs. assessment without reading `tests` */
    testMode?: Test['mode'];
    /**
     * The test's owner, when a co-teacher assigns a colleague's test. The row must belong to the
     * test owner (students can only open tests whose assignment owner matches); undefined = me.
     */
    ownerId?: string;
}

/**
 * A test or essay assignment that has not opened yet, as the portal's "Upcoming" list shows it
 * (`get_my_upcoming_assignments()`, migration 122). Carries no content: the prompt and questions
 * stay out of reach until `opensAt`.
 */
export interface StudentUpcomingAssignment {
    kind: 'test' | 'essay';
    teacherKey: string;
    studentId: string;
    title: string;
    opensAt: string;
    expiresAt: string | null;
    /** The test's duration or the essay's time limit, in minutes. */
    limitMinutes: number | null;
    /** The test a test assignment is for; null for an essay. */
    testId: string | null;
}

/** The availability window saved on one student's test assignment row. */
export interface TestAssignmentWindow {
    opensAt: string | null;
    expiresAt: string | null;
}

/** A test assignment as seen by the student portal, including their own submission status */
export interface StudentTestAssignmentSummary {
    teacherKey: string;
    testId: string;
    studentId: string;
    testName: string;
    requireSEB: boolean;
    durationMinutes: number | null;
    createdAt: string;
    expiresAt: string | null;
    submission: { status: StudentTest['status']; submittedAt: string | null } | null;
    testMode?: Test['mode'];
}

/** A student's completed test, encoded into a submission code for the teacher to import */
export interface TestSubmissionPayload {
    testId: string;
    studentId: string;
    teacherKey: string;
    answers: TestAnswer[];
    startedAt: string;
    submittedAt: string;
    events?: ProctorEvent[];
    /** Ids of sections actually presented, in order — only set for staged (placement) tests */
    sectionPath?: string[];
    /** The full adaptive question trace — only set for staircase-engine placement tests */
    levelPath?: StaircaseStep[];
    /** Parallel paper version ('A'–'D') the student was shown; absent when the test has no versions */
    testVersion?: string;
    /** Family members the student was given; see `StudentTest.deliveredVariantIds` */
    deliveredVariantIds?: string[];
}
