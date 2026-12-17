// Single source of truth for test auto-scoring and the cloze/hot-text markup it depends on.
//
// Imported by the client (src/utils/testCalc.ts, src/utils/clozeParse.ts) and by the
// submit-test and next-placement-question edge functions, so the score a student sees and
// the score the server validates can never drift apart. It must stay dependency-free and
// runnable in both Deno and the browser: no imports beyond sibling ./*.ts files, no DOM, no Deno APIs.

import { seededShuffle } from './seededShuffle.ts';

export interface ScorableOption {
    id: string;
    isCorrect: boolean;
    feedback?: string;
}

export interface ScorableQuestion {
    type: string;
    points: number;
    prompt: string;
    options?: ScorableOption[];
    matrixRows?: { id: string; correctColumnId: string; correctColumnIds?: string[] }[];
    matrixColumns?: { id: string }[];
    /** Students tick every column that applies in a row; the key is each row's `correctColumnIds`. */
    matrixMultiSelect?: boolean;
    /** Multi-select only: credit per cell (default) or per row that is exactly right. */
    matrixScoring?: 'per-cell' | 'per-row';
    matchingPairs?: { id: string }[];
    orderItems?: { id: string }[];
    categorizeItems?: { id: string; categoryId: string }[];
    hotTextPassage?: string;
    hotTextCorrectIndices?: number[];
    expectedAnswer?: string;
    expectedAnswers?: string[];
    partialAnswers?: { answer: string; points: number }[];
    gapPartials?: { gap: number; answer: string; credit: number }[];
    expectedNumericValue?: number;
    numericTolerance?: number;
    numericTolerancePercent?: number;
    partialCredit?: boolean;
    gapWeights?: number[];
    correctBoolean?: boolean;
    answerTolerance?: AnswerTolerance;
    ipaInput?: boolean;
    ipaTolerance?: IpaTolerance;
    dictationText?: string;
    answerWordLimit?: { min: number; max: number };
    gapWordLimit?: GapWordLimit;
    keyWord?: string;
    /** Key word transformation as sentence combining: the sentences the student joins with the key word. */
    combineSources?: string[];
    errorPassage?: string;
    proofPassage?: string;
    penaliseFalsePicks?: boolean;
    sentenceTargets?: string[];
    sentenceTiles?: string[];
    builderScoring?: 'longest-run' | 'all-or-nothing';
    builderUnit?: BuilderUnit;
    paradigmColumns?: { id: string }[];
    paradigmRows?: { id: string; cells: Record<string, ParadigmCellKey> }[];
    paradigmScoring?: 'per-cell' | 'per-row';
    chunksOrdered?: boolean;
    markingPoints?: { id: string; accept: string[]; label?: string }[];
    markingMax?: number;
    /** BCP-47 language of the question's content; picks the negator list for marking points. */
    contentLanguage?: string;
    twoPart?: TwoPartSpec;
    vocabChecklistItems?: VocabChecklistItemSpec[];
    /** Highest false-alarm rate (yes on pseudowords) still trusted; default VOCAB_FALSE_ALARM_LIMIT. */
    vocabFalseAlarmLimit?: number;
    imageLabelZones?: ImageLabelZoneSpec[];
    imageLabelDistractors?: string[];
    imageLabelMode?: ImageLabelMode;
    /** The student copy's label list, sent in place of each zone's `correctLabel`. */
    imageLabelLabels?: string[];
    numberLine?: NumberLineScale;
    numberLineTargets?: NumberLineTargetSpec[];
    numberLineBands?: NumberLineBand[];
    eiSentences?: EiSentence[];
    rateSample?: RateSampleSpec;
    gjtItems?: GjtItem[];
    gjtSecondsPerItem?: number;
    gjtCorrect?: boolean;
}

/** One sentence of an elicited-imitation question: heard once, then repeated. With an uploaded clip the text is never sent to a student. */
export interface EiSentence {
    id: string;
    text: string;
    audioUrl?: string;
    syllables?: number;
}

/** One criterion of the rubric a student scores a sample with; levels run from weakest to strongest. */
export interface RateCriterion {
    id: string;
    title: string;
    levels: { id: string; label: string; description?: string }[];
}

/** A rate-the-sample question: the rubric as frozen when authored and the teacher's scores (`reference`, never sent to a student). */
export interface RateSampleSpec {
    rubricId?: string;
    criteria: RateCriterion[];
    reference?: { criterionId: string; levelId: string }[];
    /** Levels away from the reference that still earn full credit; one further earns half. Default 0. */
    tolerance?: number;
    /** A criterion the student also explains in writing; that part is marked by a teacher. */
    explainCriterionId?: string;
    sampleHtml?: string;
}

/** One sentence of a grammaticality-judgement test; the key (`grammatical`, `corrections`) never reaches the student. */
export interface GjtItem {
    id: string;
    sentence: string;
    grammatical?: boolean;
    /** Accepted rewrites of an ungrammatical sentence, for the optional correction step. */
    corrections?: string[];
    grammarItemId?: string;
}

/** A number line or timeline: its ends, the step a marker moves by, and labels at points along it. */
export interface NumberLineScale {
    min: number;
    max: number;
    step?: number;
    labels?: { at: number; text: string }[];
}

/** One marker the student places; `value` is the key and never reaches the student. */
export interface NumberLineTargetSpec {
    id: string;
    label?: string;
    value?: number;
}

/** Credit for a marker within `withinPct` percent of the scale's length from its target (percent absolute error). */
export interface NumberLineBand {
    withinPct: number;
    credit: number;
}

/** 'labels': a label is chosen for every zone. 'hotspot': the student picks the zones that answer the prompt. */
export type ImageLabelMode = 'labels' | 'hotspot';

/** A rectangle on the question image, in percent of the image's width and height. */
export interface ImageLabelRect {
    x: number;
    y: number;
    w: number;
    h: number;
}

/** One zone of an image-labelling item. `correctLabel` and `isTarget` are the key and never reach the student. */
export interface ImageLabelZoneSpec {
    id: string;
    rect: ImageLabelRect;
    /** Labels mode: the label that belongs on this zone. */
    correctLabel?: string;
    /** Hotspot mode: picking this zone is right. */
    isTarget?: boolean;
    /** What the zone shows, for students who cannot see the image; the dropdown fallback names zones by it. */
    altText?: string;
}

/** One word of a yes/no vocabulary checklist: a real word, optionally of a CEFR band, or a pseudoword. */
export interface VocabChecklistItemSpec {
    id: string;
    word: string;
    band?: string;
    pseudo?: boolean;
}

/** A two-part item: part A is a choice, part B a choice of reason or a pick of evidence in a passage. */
export interface TwoPartSpec {
    a: { prompt: string; options: ScorableOption[]; multi?: boolean };
    b: {
        prompt: string;
        mode: 'reason' | 'evidence';
        options?: ScorableOption[];
        multi?: boolean;
        hotTextPassage?: string;
        hotTextCorrectIndices?: number[];
    };
    /** 'dependent' (default, as PARCC): B counts only when A is right. */
    scoring?: 'dependent' | 'independent' | 'all-or-nothing';
    /** Share of the points for part A in 'dependent' and 'independent' scoring; default 0.5. */
    partAWeight?: number;
}

/** A paradigm-table cell as the scorer reads it: shown when `given` is set, otherwise a gap. */
export interface ParadigmCellKey {
    given?: string;
    accept?: string[];
}

/** Opt-in leniencies for typed answers (short-answer, open cloze). Absent/false = exact match after trim + lowercase. */
export interface AnswerTolerance {
    /** Curly quotes → straight, punctuation dropped, whitespace collapsed */
    punctuation?: boolean;
    /** `don't` ≡ `do not` */
    contractions?: boolean;
    /** `colour` ≡ `color` (static list) */
    spelling?: boolean;
    /** Edit distance ≤ 1 per word, for words of 5+ letters */
    slips?: boolean;
}

/** Opt-in equivalences for an IPA short answer: stress marks, length marks, and ɹ ≡ r. */
export interface IpaTolerance {
    ignoreStress?: boolean;
    ignoreLength?: boolean;
    rhoticEquivalent?: boolean;
}

/** Brings an IPA string to one comparable form: NFC, ASCII g to ɡ, wrapping slashes or brackets removed. */
export function normalizeIpa(text: string, tol?: IpaTolerance): string {
    let t = text.normalize('NFC').trim();
    t = t.replace(/^[/[]\s*([\s\S]*?)\s*[/\]]$/, '$1');
    t = t.replace(/g/g, '\u0261').replace(/\u0027/g, '\u02c8');
    if (tol?.ignoreStress) t = t.replace(/[\u02c8\u02cc]/g, '');
    if (tol?.ignoreLength) t = t.replace(/[\u02d0\u02d1]/g, '');
    if (tol?.rhoticEquivalent) t = t.replace(/\u0279/g, 'r');
    return t.replace(/\s+/g, ' ').trim();
}

function ipaPrepared(question: Pick<ScorableQuestion, 'ipaInput' | 'ipaTolerance'>, text: string): string {
    return question.ipaInput ? normalizeIpa(text, question.ipaTolerance) : text;
}

// Prose tolerances would strip diacritics and join words, so an IPA answer is compared on its normalized form only.
function typedAnswerMatches(question: ScorableQuestion, expected: string, response: string): boolean {
    if (question.ipaInput) return answersMatch(ipaPrepared(question, expected), ipaPrepared(question, response));
    return answersMatch(expected, response, question.answerTolerance);
}

// ── Cloze / hot-text markup ─────────────────────────────────────────────────

export type ClozeOptionRole = 'correct' | 'wrong';

export interface ClozeGap {
    index: number;
    /** Every option in authored order, with any `=`/`~` role marker stripped. */
    alternatives: string[];
    /**
     * Role per alternative, parallel to `alternatives`. Absent when the gap uses no markers, where the
     * question type decides: typed gaps accept every alternative, a dropdown only the first.
     */
    roles?: (ClozeOptionRole | null)[];
}

export interface HotTextTextSegment {
    type: 'text';
    text: string;
}

export interface HotTextFragmentSegment {
    type: 'fragment';
    index: number;
    text: string;
}

export type HotTextSegment = HotTextTextSegment | HotTextFragmentSegment;

export const CLOZE_GAP_PATTERN = /\{\{(.*?)\}\}/g;
const HOT_TEXT_FRAGMENT_PATTERN = /\[\[(.*?)\]\]/g;

export function splitClozeAlternatives(raw: string): string[] {
    return raw
        .split('|')
        .map((alt) => alt.trim())
        .filter((alt) => alt.length > 0);
}

/**
 * Splits a gap's pipe-separated options and reads the optional role markers: `=` marks a correct
 * answer, `~` a wrong option (a dropdown distractor). Unmarked entries keep `null`, so a prompt
 * written before markers existed is unchanged.
 */
export function splitClozeOptions(raw: string): { alternatives: string[]; roles: (ClozeOptionRole | null)[] } {
    const alternatives: string[] = [];
    const roles: (ClozeOptionRole | null)[] = [];
    for (const entry of raw.split('|')) {
        const trimmed = entry.trim();
        if (!trimmed) continue;
        const marker = trimmed[0] === '=' || trimmed[0] === '~' ? trimmed[0] : null;
        const text = marker ? trimmed.slice(1).trim() : trimmed;
        if (!text) continue;
        alternatives.push(text);
        roles.push(marker === '=' ? 'correct' : marker === '~' ? 'wrong' : null);
    }
    return { alternatives, roles };
}

/**
 * A cloze prompt that was formatted in the editor is stored as HTML with the `{{…}}` gaps left in the text, so a gap's
 * own text is entity-escaped there (`a&amp;b`). A plain prompt never contains tags, which is how the two are told apart.
 */
const HTML_PROMPT_PATTERN = /<\/?(?:p|br|strong|em|b|i|u|s|ul|ol|li|sub|sup|span|div|a)\b[^>]*>/i;

export function isRichClozePrompt(prompt: string): boolean {
    return HTML_PROMPT_PATTERN.test(prompt);
}

const HTML_ENTITIES: Record<string, string> = {
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&#39;': "'",
    '&#x27;': "'",
    '&nbsp;': '\u00a0',
};

function decodeEntities(text: string): string {
    return text.replace(/&(?:amp|lt|gt|quot|nbsp|#39|#x27);/g, (entity) => HTML_ENTITIES[entity]);
}

/** A gap's text inside rich HTML without its markup; a raw `<` left over is not text either. */
function stripGapTags(html: string): string {
    let text = html;
    let previous: string;
    do {
        previous = text;
        text = text.replace(/<[^>]*>/g, '');
    } while (text !== previous);
    return text.replace(/</g, '');
}

function gapFromSyntax(index: number, inner: string): ClozeGap {
    const { alternatives, roles } = splitClozeOptions(inner);
    return { index, alternatives, ...(roles.some(Boolean) ? { roles } : {}) };
}

export interface ClozeGapMatch {
    gap: ClozeGap;
    start: number;
    end: number;
}

/** Every `{{…}}` gap with its prompt offsets, for callers that rebuild the text around it. */
export function matchClozeGaps(prompt: string): ClozeGapMatch[] {
    const matches: ClozeGapMatch[] = [];
    const pattern = new RegExp(CLOZE_GAP_PATTERN.source, 'g');
    const rich = isRichClozePrompt(prompt);
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(prompt)) !== null) {
        matches.push({
            gap: gapFromSyntax(matches.length, rich ? decodeEntities(stripGapTags(match[1])) : match[1]),
            start: match.index,
            end: match.index + match[0].length,
        });
    }
    return matches;
}

export function parseClozeGaps(prompt: string): ClozeGap[] {
    return matchClozeGaps(prompt).map((match) => match.gap);
}

/**
 * Every answer a gap accepts. An explicit marker decides (`=` accepted, `~` not); without markers the
 * legacy rule applies — typed gaps accept any alternative, a dropdown only its first.
 */
export function gapCorrectAnswers(gap: ClozeGap, legacyFirstOnly: boolean): string[] {
    if (gap.roles?.some((role) => role !== null)) {
        return gap.alternatives.filter((_, i) => gap.roles?.[i] !== 'wrong');
    }
    return legacyFirstOnly ? gap.alternatives.slice(0, 1) : gap.alternatives;
}

/** Whether a student's answer earns the gap's mark. */
export function gapAccepts(
    gap: ClozeGap,
    answer: string,
    legacyFirstOnly: boolean,
    tolerance?: AnswerTolerance
): boolean {
    const given = answer.trim();
    if (!given) return false;
    // A dropdown is clicked, not typed: typo leniency there could let an explicit distractor win.
    const leniency = legacyFirstOnly ? undefined : tolerance;
    return gapCorrectAnswers(gap, legacyFirstOnly).some((correct) => answersMatch(correct, given, leniency));
}

/** Serialises a gap back to `{{…}}`, writing `=`/`~` markers only for a gap that carries roles. */
export function clozeGapToSyntax(gap: ClozeGap): string {
    const marked = gap.roles?.some((role) => role !== null);
    const inner = gap.alternatives
        .map((alternative, i) => {
            if (!marked) return alternative;
            return `${gap.roles?.[i] === 'wrong' ? '~' : '='}${alternative}`;
        })
        .join('|');
    return `{{${inner}}}`;
}

export function parseHotTextFragments(passage: string): HotTextSegment[] {
    const segments: HotTextSegment[] = [];
    const pattern = new RegExp(HOT_TEXT_FRAGMENT_PATTERN.source, 'g');
    let lastIndex = 0;
    let fragmentIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(passage)) !== null) {
        if (match.index > lastIndex) {
            segments.push({ type: 'text', text: passage.slice(lastIndex, match.index) });
        }
        segments.push({ type: 'fragment', index: fragmentIndex, text: match[1] });
        fragmentIndex += 1;
        lastIndex = match.index + match[0].length;
    }
    if (lastIndex < passage.length) {
        segments.push({ type: 'text', text: passage.slice(lastIndex) });
    }
    return segments;
}

// ── Auto-scoring ────────────────────────────────────────────────────────────

// Responses are student-controlled, so valid JSON of the wrong shape ("5", "null", {"0": 5})
// must score as unanswered rather than throw inside a scorer.
function parseJsonArray(response: string): unknown[] {
    if (!response) return [];
    try {
        const value: unknown = JSON.parse(response);
        return Array.isArray(value) ? value : [];
    } catch {
        return [];
    }
}

function parseJsonRecord(response: string): Record<string, unknown> {
    if (!response) return {};
    try {
        const value: unknown = JSON.parse(response);
        return value !== null && typeof value === 'object' && !Array.isArray(value)
            ? (value as Record<string, unknown>)
            : {};
    } catch {
        return {};
    }
}

// ── Tolerant answer matching ────────────────────────────────────────────────

const CONTRACTIONS: Record<string, string> = {
    "don't": 'do not',
    "doesn't": 'does not',
    "didn't": 'did not',
    "isn't": 'is not',
    "aren't": 'are not',
    "wasn't": 'was not',
    "weren't": 'were not',
    "haven't": 'have not',
    "hasn't": 'has not',
    "hadn't": 'had not',
    "won't": 'will not',
    "wouldn't": 'would not',
    "can't": 'cannot',
    "couldn't": 'could not',
    "shouldn't": 'should not',
    "mustn't": 'must not',
    "i'm": 'i am',
    "you're": 'you are',
    "we're": 'we are',
    "they're": 'they are',
    "i've": 'i have',
    "you've": 'you have',
    "we've": 'we have',
    "they've": 'they have',
    "i'll": 'i will',
    "you'll": 'you will',
    "he'll": 'he will',
    "she'll": 'she will',
    "we'll": 'we will',
    "they'll": 'they will',
    "i'd": 'i would',
    "you'd": 'you would',
    "he'd": 'he would',
    "she'd": 'she would',
    "we'd": 'we would',
    "they'd": 'they would',
    "it's": 'it is',
    "that's": 'that is',
    "there's": 'there is',
    "let's": 'let us',
};

// British → American; both sides are mapped to the American form before comparing.
const BRITISH_TO_AMERICAN: Record<string, string> = {
    colour: 'color',
    favourite: 'favorite',
    neighbour: 'neighbor',
    behaviour: 'behavior',
    honour: 'honor',
    humour: 'humor',
    labour: 'labor',
    flavour: 'flavor',
    centre: 'center',
    theatre: 'theater',
    metre: 'meter',
    litre: 'liter',
    fibre: 'fiber',
    organise: 'organize',
    realise: 'realize',
    recognise: 'recognize',
    apologise: 'apologize',
    analyse: 'analyze',
    travelled: 'traveled',
    travelling: 'traveling',
    traveller: 'traveler',
    cancelled: 'canceled',
    cancelling: 'canceling',
    grey: 'gray',
    tyre: 'tire',
    programme: 'program',
    cheque: 'check',
    defence: 'defense',
    licence: 'license',
    offence: 'offense',
    practise: 'practice',
    catalogue: 'catalog',
    dialogue: 'dialog',
    jewellery: 'jewelry',
    pyjamas: 'pajamas',
    mum: 'mom',
    plough: 'plow',
    aluminium: 'aluminum',
    maths: 'math',
    learnt: 'learned',
    spelt: 'spelled',
    burnt: 'burned',
    dreamt: 'dreamed',
};

function editDistanceWithin1(a: string, b: string): boolean {
    if (a === b) return true;
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i++;
    if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
    const [long, short] = a.length > b.length ? [a, b] : [b, a];
    return long.slice(i + 1) === short.slice(i);
}

function tokensMatch(expected: string, given: string, tol: AnswerTolerance): boolean {
    return expected === given || (!!tol.slips && expected.length >= 5 && editDistanceWithin1(expected, given));
}

function answerTokens(text: string, tol: AnswerTolerance): string[] {
    let t = text.trim().toLowerCase();
    if (tol.punctuation || tol.contractions)
        t = t.replace(/[\u2018\u2019\u02bc`]/g, "'").replace(/[\u201c\u201d]/g, '"');
    if (tol.contractions) t = t.replace(/[\p{L}]+'[\p{L}]+/gu, (w) => CONTRACTIONS[w] ?? w);
    if (tol.punctuation) {
        // Punctuation inside a word (don't, co-operate) is dropped, so dont and cooperate match.
        t = t
            .replace(/([\p{L}\p{N}])[^\p{L}\p{N}\s]+(?=[\p{L}\p{N}])/gu, '$1')
            .replace(/[^\p{L}\p{N}']+/gu, ' ')
            .replace(/(^|\s)'+|'+(?=\s|$)/g, '$1');
    }
    let tokens = t.split(/\s+/).filter(Boolean);
    if (tol.contractions) tokens = tokens.flatMap((w) => (CONTRACTIONS[w] ?? w).split(' '));
    if (tol.spelling) tokens = tokens.map((w) => BRITISH_TO_AMERICAN[w] ?? w);
    return tokens;
}

/** True when a typed response matches an accepted answer under the question's opt-in tolerances. */
export function answersMatch(expected: string, response: string, tol?: AnswerTolerance): boolean {
    if (!tol || !(tol.punctuation || tol.contractions || tol.spelling || tol.slips)) {
        const normalize = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase();
        return normalize(expected) === normalize(response);
    }
    const a = answerTokens(expected, tol);
    const b = answerTokens(response, tol);
    if (a.length === 0 || a.length !== b.length) return false;
    return a.every((word, i) => tokensMatch(word, b[i], tol));
}

function partialOrAll(question: ScorableQuestion, correctCount: number, total: number): number {
    if (question.partialCredit === false) {
        return correctCount === total ? question.points : 0;
    }
    return question.points * (correctCount / total);
}

/**
 * Exact-match auto-score for a short-answer question: full points when the
 * trimmed, whitespace-collapsed, case-insensitive response matches any of expectedAnswers (or the
 * legacy single expectedAnswer); 0 otherwise. Returns null when the question
 * has no expected answer to match against.
 */
export function scoreShortAnswerExact(question: ScorableQuestion, response: string): number | null {
    const answers = question.expectedAnswers?.length
        ? question.expectedAnswers
        : question.expectedAnswer
          ? [question.expectedAnswer]
          : [];
    if (question.type !== 'short-answer') return null;
    if (answers.some((a) => typedAnswerMatches(question, a, response))) return question.points;
    const recorded = partialAnswerPoints(question, response);
    if (recorded !== null) return recorded;
    return answers.length === 0 ? null : 0;
}

/** Points a teacher recorded for this exact answer while grading (less than full marks), or null when none. */
export function partialAnswerPoints(question: ScorableQuestion, response: string): number | null {
    const hit = question.partialAnswers?.find((p) => typedAnswerMatches(question, p.answer, response));
    return hit ? Math.min(Math.max(hit.points, 0), question.points) : null;
}

/** Auto-score for a numeric question: full points when the response is within ± numericTolerance of expectedNumericValue. */
export function scoreNumeric(question: ScorableQuestion, response: string): number | null {
    if (question.type !== 'numeric' || question.expectedNumericValue === undefined) return null;
    const trimmed = response.trim();
    // Number('') is 0, not NaN — an unanswered question must not auto-match expectedNumericValue: 0
    if (trimmed === '') return 0;
    const value = Number(trimmed);
    if (Number.isNaN(value)) return 0;
    const tolerance = Math.max(
        question.numericTolerance ?? 0,
        (Math.abs(question.expectedNumericValue) * (question.numericTolerancePercent ?? 0)) / 100
    );
    // Epsilon guards against float imprecision (e.g. 3.14 - 3.13 !== 0.01 exactly in IEEE 754)
    return Math.abs(value - question.expectedNumericValue) <= tolerance + 1e-9 ? question.points : 0;
}

/** Auto-score for a multiple-response (checkbox) question, supporting partial credit. */
export function scoreMultipleResponse(question: ScorableQuestion, response: string): number {
    const options = question.options ?? [];
    const selectedSet = new Set(parseJsonArray(response));
    const correctSet = new Set(options.filter((o) => o.isCorrect).map((o) => o.id));

    if (question.partialCredit === false) {
        const exact =
            selectedSet.size === correctSet.size && [...selectedSet].every((id) => correctSet.has(id as string));
        return exact ? question.points : 0;
    }

    if (options.length === 0 || selectedSet.size === 0) return 0;
    const matches = options.filter((o) => selectedSet.has(o.id) === correctSet.has(o.id)).length;
    return question.points * (matches / options.length);
}

/**
 * Auto-score a cloze (fill-the-gap) or cloze-dropdown question. Each gap's answer is matched
 * independently against the gap's accepted answers — typed gaps accept every alternative, a dropdown
 * accepts its first alternative unless the author marked several with `=`. Supports partial credit.
 */
export function scoreCloze(question: ScorableQuestion, response: string): number {
    const correct = clozeGapCorrectness(question, response);
    if (correct.length === 0) return 0;
    const weights = effectiveGapWeights(question, correct.length);
    if (question.partialCredit === false) {
        return correct.every((ok, i) => ok || weights[i] === 0) ? question.points : 0;
    }
    const credits = clozeGapCredits(question, response);
    // Scaled by the largest weight so huge authored values cannot overflow the sum to Infinity.
    const peak = Math.max(...weights);
    const scaled = weights.map((weight) => weight / peak);
    const earned = scaled.reduce((sum, weight, i) => sum + weight * credits[i], 0);
    return partialOrAll(
        question,
        earned,
        scaled.reduce((sum, weight) => sum + weight, 0)
    );
}

/** The grade a teacher recorded for this exact (wrong) answer in this gap, if any. */
export function recordedGapPartial(
    question: ScorableQuestion,
    gapIndex: number,
    given: string
): { gap: number; answer: string; credit: number } | undefined {
    if (!given.trim()) return undefined;
    const tolerance = question.type === 'cloze-dropdown' ? undefined : question.answerTolerance;
    return question.gapPartials?.find((p) => p.gap === gapIndex && answersMatch(p.answer, given, tolerance));
}

/** Per-gap credit in gap order: 1 for an accepted answer, a teacher-recorded fraction for a known partial one, else 0. */
export function clozeGapCredits(question: ScorableQuestion, response: string): number[] {
    const answers = parseJsonRecord(response);
    const correct = clozeGapCorrectness(question, response);
    const over = clozeGapsOverLimit(question, response);
    return parseClozeGaps(question.prompt).map((gap, i) => {
        if (correct[i]) return 1;
        if (over[i]) return 0;
        const raw = answers[gap.index];
        const hit = recordedGapPartial(question, gap.index, typeof raw === 'string' ? raw : '');
        return hit ? Math.min(Math.max(hit.credit, 0), 1) : 0;
    });
}

/** Each gap's relative worth: the authored weights when there is one per gap and all are usable, otherwise 1 each. */
export function effectiveGapWeights(question: Pick<ScorableQuestion, 'gapWeights'>, gapCount: number): number[] {
    const weights = question.gapWeights;
    if (
        !weights ||
        weights.length !== gapCount ||
        !weights.every((w) => Number.isFinite(w) && w >= 0) ||
        weights.every((w) => w === 0)
    ) {
        return Array.from({ length: gapCount }, () => 1);
    }
    return weights;
}

/** Per-gap correctness of a cloze response, in gap order — also feeds per-gap item analysis. */
export function clozeGapCorrectness(question: ScorableQuestion, response: string): boolean[] {
    const answers = parseJsonRecord(response);
    const legacyFirstOnly = question.type === 'cloze-dropdown';
    const over = clozeGapsOverLimit(question, response);
    return parseClozeGaps(question.prompt).map((gap, i) => {
        if (over[i]) return false;
        const raw = answers[gap.index];
        return gapAccepts(gap, typeof raw === 'string' ? raw : '', legacyFirstOnly, question.answerTolerance);
    });
}

// ── Gap word limit ("NO MORE THAN TWO WORDS AND/OR A NUMBER") ───────────────

/** An exam-style limit on every gap of an open cloze: at most `maxWords` words, plus one number when `allowNumber`. */
export interface GapWordLimit {
    maxWords: number;
    allowNumber?: boolean;
}

/** The limit when it is usable: a whole number of words of at least one, on an open (typed) cloze. */
export function activeGapWordLimit(question: Pick<ScorableQuestion, 'type' | 'gapWordLimit'>): GapWordLimit | null {
    const limit = question.gapWordLimit;
    if (question.type !== 'cloze' || !limit || !Number.isInteger(limit.maxWords) || limit.maxWords < 1) return null;
    return limit;
}

/**
 * Words and numbers in a gap answer, counted the way answerWordCount counts words: a hyphenated or
 * apostrophised word is one word, punctuation alone is nothing. A token of digits only (1969, 10:30,
 * £20, 3.5) is a number; a word with digits in it (20th, 4pm) is a word.
 */
export function gapAnswerCounts(text: string): { words: number; numbers: number } {
    const tokens = answerTokens(text, { punctuation: true });
    const numbers = tokens.filter((token) => /^\p{N}+$/u.test(token)).length;
    return { words: tokens.length - numbers, numbers };
}

/** Whether a gap answer breaks the limit: too many words, or more than the one number the rule allows. */
export function gapAnswerOverLimit(limit: GapWordLimit, text: string): boolean {
    const { words, numbers } = gapAnswerCounts(text);
    if (!limit.allowNumber) return words + numbers > limit.maxWords;
    // "Two words and/or a number": the number is extra, but a second one has to fit the word allowance.
    return words + Math.max(0, numbers - 1) > limit.maxWords;
}

/** Per gap, in gap order: true when the answer breaks the word limit and so scores 0 whatever it says. */
export function clozeGapsOverLimit(question: ScorableQuestion, response: string): boolean[] {
    const gaps = parseClozeGaps(question.prompt);
    const limit = activeGapWordLimit(question);
    if (!limit) return gaps.map(() => false);
    const answers = parseJsonRecord(response);
    return gaps.map((gap) => {
        const raw = answers[gap.index];
        return typeof raw === 'string' && gapAnswerOverLimit(limit, raw);
    });
}

/**
 * Auto-score a matrix question. Single-select: each row is correct when the student picked its
 * correctColumnId. Multi-select: each cell is scored like a multiple-response option (ticked when it
 * should be, blank when it should not), per cell or per row; a row with no correct column is valid.
 * Supports partial credit.
 */
export function scoreMatrix(question: ScorableQuestion, response: string): number {
    const correct = matrixRowCorrectness(question, response);
    if (correct.length === 0) return 0;
    if (!question.matrixMultiSelect || question.partialCredit === false || question.matrixScoring === 'per-row') {
        return partialOrAll(question, correct.filter(Boolean).length, correct.length);
    }
    const cells = matrixCellCorrectness(question, response);
    const total = cells.reduce((sum, row) => sum + row.length, 0);
    if (total === 0) return 0;
    const right = cells.reduce((sum, row) => sum + row.filter(Boolean).length, 0);
    return question.points * (right / total);
}

/** The columns a multi-select row keys as right; a single-select key carried over when the list is unset. */
export function matrixRowKey(row: { correctColumnId: string; correctColumnIds?: string[] }): string[] {
    if (Array.isArray(row.correctColumnIds)) return row.correctColumnIds;
    return row.correctColumnId ? [row.correctColumnId] : [];
}

/**
 * The ticked columns per row of a multi-select response. A string value (an answer given before the
 * grid became multi-select) counts as one tick; anything else is ignored.
 */
export function parseMatrixPicks(response: string): Record<string, string[]> {
    const picks: Record<string, string[]> = {};
    for (const [rowId, value] of Object.entries(parseJsonRecord(response))) {
        if (typeof value === 'string') picks[rowId] = value ? [value] : [];
        else if (Array.isArray(value)) picks[rowId] = value.filter((id): id is string => typeof id === 'string');
    }
    return picks;
}

/** Multi-select: per row, per column, whether the cell was ticked exactly when it should be. All false without a tick. */
export function matrixCellCorrectness(question: ScorableQuestion, response: string): boolean[][] {
    const rows = question.matrixRows ?? [];
    const columns = question.matrixColumns ?? [];
    const picks = parseMatrixPicks(response);
    const anyTick = rows.some((row) => (picks[row.id] ?? []).length > 0);
    return rows.map((row) => {
        const key = new Set(matrixRowKey(row));
        const ticked = new Set(picks[row.id] ?? []);
        return columns.map((col) => anyTick && ticked.has(col.id) === key.has(col.id));
    });
}

/** Per-row correctness of a matrix response, in row order; a multi-select row is right only when exactly its key is ticked. */
export function matrixRowCorrectness(question: ScorableQuestion, response: string): boolean[] {
    if (question.matrixMultiSelect) {
        const picks = parseMatrixPicks(response);
        const anyTick = (question.matrixRows ?? []).some((row) => (picks[row.id] ?? []).length > 0);
        return (question.matrixRows ?? []).map((row) => {
            if (!anyTick) return false;
            const key = new Set(matrixRowKey(row));
            const ticked = new Set(picks[row.id] ?? []);
            return ticked.size === key.size && [...ticked].every((id) => key.has(id));
        });
    }
    const answers = parseJsonRecord(response);
    return (question.matrixRows ?? []).map((row) => answers[row.id] === row.correctColumnId);
}

/**
 * Word-level alignment of a dictation response against the target sentence (Levenshtein over
 * tokens, no speech recognition). Returns, per target word, whether it was matched in the best
 * alignment, plus the edit distance. Case and punctuation never count; contractions, spelling
 * variants and minor slips follow the question's opt-in answerTolerance.
 */
export function alignDictation(
    question: ScorableQuestion,
    response: string
): { matched: boolean[]; distance: number; target: string[] } {
    const tol: AnswerTolerance = { ...question.answerTolerance, punctuation: true };
    const target = answerTokens(question.dictationText ?? '', tol);
    const given = answerTokens(response, tol);
    const n = target.length;
    const m = given.length;
    const d: number[][] = Array.from({ length: n + 1 }, (_, i) => [i, ...new Array<number>(m).fill(0)]);
    for (let j = 1; j <= m; j++) d[0][j] = j;
    for (let i = 1; i <= n; i++) {
        for (let j = 1; j <= m; j++) {
            const sub = d[i - 1][j - 1] + (tokensMatch(target[i - 1], given[j - 1], tol) ? 0 : 1);
            d[i][j] = Math.min(sub, d[i - 1][j] + 1, d[i][j - 1] + 1);
        }
    }
    const matched = new Array<boolean>(n).fill(false);
    let i = n;
    let j = m;
    while (i > 0 && j > 0) {
        const isMatch = tokensMatch(target[i - 1], given[j - 1], tol);
        if (isMatch && d[i][j] === d[i - 1][j - 1]) {
            matched[i - 1] = true;
            i--;
            j--;
        } else if (d[i][j] === d[i - 1][j - 1] + 1) {
            i--;
            j--;
        } else if (d[i][j] === d[i - 1][j] + 1) {
            i--;
        } else {
            j--;
        }
    }
    return { matched, distance: d[n][m], target };
}

/** Auto-score a dictation question: 1 − (word edit distance ÷ target words), floored at 0; all-or-nothing when partialCredit is false. */
export function scoreDictation(question: ScorableQuestion, response: string): number {
    const { matched, distance } = alignDictation(question, response);
    if (matched.length === 0) return 0;
    if (question.partialCredit === false) return distance === 0 ? question.points : 0;
    return question.points * Math.max(0, 1 - distance / matched.length);
}

export const KEY_WORD_DEFAULT_LIMIT = { min: 2, max: 5 };

/** Words in a typed answer, counted the way the scorer tokenizes it: punctuation-only tokens don't count and a contraction is one word. */
export function answerWordCount(text: string): number {
    return answerTokens(text, { punctuation: true }).length;
}

/** A key word transformation in sentence-combining mode: the key word is a linker joining `combineSources`. */
export function isSentenceCombining(question: Pick<ScorableQuestion, 'type' | 'combineSources'>): boolean {
    return question.type === 'key-word-transformation' && Array.isArray(question.combineSources);
}

/** The answer length a key word transformation allows; sentence combining has none unless the teacher sets one. */
export function keyWordLimit(
    question: Pick<ScorableQuestion, 'type' | 'combineSources' | 'answerWordLimit'>
): { min: number; max: number } | undefined {
    return question.answerWordLimit ?? (isSentenceCombining(question) ? undefined : KEY_WORD_DEFAULT_LIMIT);
}

/** Whether the response uses the key word unchanged, read with the question's tolerance and punctuation ignored. */
export function keyWordPresent(
    question: Pick<ScorableQuestion, 'keyWord' | 'answerTolerance'>,
    response: string
): boolean {
    const tol: AnswerTolerance = { ...question.answerTolerance, punctuation: true };
    const keyTokens = answerTokens(question.keyWord ?? '', tol);
    return keyTokens.length === 0 || indexOfTokens(answerTokens(response, tol), keyTokens, 0, tol) >= 0;
}

/** Splits an accepted key-word-transformation answer into its marked chunks: "has been // for years" → 2 chunks. */
export function keyWordChunks(answer: string): string[] {
    return answer
        .split('//')
        .map((c) => c.trim())
        .filter(Boolean);
}

function indexOfTokens(haystack: string[], needle: string[], from: number, tol: AnswerTolerance): number {
    for (let i = from; i + needle.length <= haystack.length; i++) {
        if (needle.every((word, k) => tokensMatch(word, haystack[i + k], tol))) return i;
    }
    return -1;
}

// ── Marking points ──────────────────────────────────────────────────────────

/** One thing an answer must contain to earn a mark, in any of its accepted phrasings. */
export interface MarkingPoint {
    id: string;
    accept: string[];
}

export interface MarkingOptions {
    /** Point n must be found after point n-1 (key word transformation); otherwise anywhere, each word used once. */
    ordered: boolean;
    /** "Any 2 of 4": the most marks the points can earn together. */
    max?: number;
    /** A word that must appear unchanged, or nothing is earned. */
    keyWord?: string;
    /** Allowed answer length in words; outside it nothing is earned. */
    wordLimit?: { min: number; max: number };
    /** Mark a match preceded (within three words) by a negator of the answer's language. */
    negationGuard?: boolean;
    /** BCP-47 base code choosing the negator list; English when absent or unknown. */
    language?: string;
    tolerance?: AnswerTolerance;
}

export interface PointMatch {
    pointId: string;
    found: boolean;
    /** Token index of the match in the response. */
    at?: number;
    /** How many response tokens the match covers. */
    length?: number;
    /** Found only thanks to the slips or spelling tolerance, so a teacher may want to look. */
    viaTolerance: boolean;
    /** A negator comes just before the match ("does not agree" for the point "agree"). */
    negated: boolean;
}

const NEGATORS: Record<string, string[]> = {
    en: ['not', 'no', 'never', 'nobody', 'nothing', 'none', 'neither', 'nor'],
    nl: ['niet', 'geen', 'nooit', 'niets', 'niemand', 'nergens'],
    fr: ['ne', 'pas', 'jamais', 'rien', 'personne', 'aucun', 'aucune'],
    de: ['nicht', 'kein', 'keine', 'keinen', 'keinem', 'keiner', 'keines', 'nie', 'niemals', 'nichts', 'niemand'],
    es: ['no', 'nunca', 'jamás', 'nadie', 'nada', 'ni', 'tampoco'],
};

/** Language code for "the answer's language is not known": every listed language's negators apply. */
export const ANY_NEGATOR_LANGUAGE = 'mul';

function negatorsFor(language: string | undefined): Set<string> {
    const base = (language ?? 'en').toLowerCase().split('-')[0];
    if (base === ANY_NEGATOR_LANGUAGE) return new Set(Object.values(NEGATORS).flat());
    return new Set(NEGATORS[base] ?? NEGATORS.en);
}

/**
 * Spells out elided negators so they survive tokenising, on the response and the accepted phrases
 * alike: English "doesn't" becomes "does not" and French "n'aime" becomes "ne aime".
 */
function expandNegators(text: string, language: string | undefined): string {
    const base = (language ?? 'en').toLowerCase().split('-')[0];
    if (base === ANY_NEGATOR_LANGUAGE) return expandNegators(expandNegators(text, 'en'), 'fr');
    if (base === 'fr') return text.replace(/(^|[^\p{L}])n['\u2019](?=\p{L})/giu, '$1ne ');
    if (base === 'en') return text.replace(/n['\u2019]t(?![\p{L}])/giu, ' not');
    return text;
}

function matchAt(
    haystack: string[],
    needle: string[],
    from: number,
    tol: AnswerTolerance,
    claimed: boolean[] | null
): number {
    for (let i = from; i + needle.length <= haystack.length; i++) {
        if (claimed && needle.some((_, k) => claimed[i + k])) continue;
        if (needle.every((word, k) => tokensMatch(word, haystack[i + k], tol))) return i;
    }
    return -1;
}

/** How marking points read text: elided negators spelled out when guarded, punctuation always ignored. */
function markingReading(opts: MarkingOptions): { prepare: (text: string) => string; tol: AnswerTolerance } {
    return {
        prepare: (text) => (opts.negationGuard ? expandNegators(text, opts.language) : text),
        tol: { ...opts.tolerance, punctuation: true },
    };
}

/**
 * The character range in `response` of each token markingPointMarks reads, so a match's `at`/`length`
 * can be shown in the student's own text. A token from a word that splits in two ("doesn't", "a,b")
 * covers the whole word. Null when the words do not add up to the same tokens as the whole answer.
 */
export function markingTokenRanges(response: string, opts: MarkingOptions): [number, number][] | null {
    const { prepare, tol } = markingReading(opts);
    const ranges: [number, number][] = [];
    for (const word of response.matchAll(/\S+/g)) {
        const start = word.index ?? 0;
        const count = answerTokens(prepare(word[0]), tol).length;
        for (let k = 0; k < count; k++) ranges.push([start, start + word[0].length]);
    }
    return ranges.length === answerTokens(prepare(response), tol).length ? ranges : null;
}

/**
 * Finds marking points in a typed answer and counts the marks they earn. In order (`ordered`), each
 * point is searched from where the previous one ended; otherwise anywhere, longest phrases first,
 * and a word can count for one point only. Each point's accepted phrasings are alternatives.
 */
export function markingPointMarks(
    points: MarkingPoint[],
    response: string,
    opts: MarkingOptions
): { earned: number; total: number; matches: PointMatch[] } {
    const total = opts.max !== undefined ? Math.max(0, Math.min(opts.max, points.length)) : points.length;
    const none = (): PointMatch[] =>
        points.map((p) => ({ pointId: p.id, found: false, viaTolerance: false, negated: false }));
    if (total === 0 || response.trim() === '') return { earned: 0, total, matches: none() };
    if (opts.wordLimit) {
        const count = answerWordCount(response);
        if (count < opts.wordLimit.min || count > opts.wordLimit.max) return { earned: 0, total, matches: none() };
    }

    const { prepare, tol } = markingReading(opts);
    // The same answer read without the slips/spelling leniency: a match that only exists in the lenient
    // reading is marked viaTolerance. Spelling maps word to word, so both readings line up token for token.
    const strict: AnswerTolerance = { ...tol, slips: false, spelling: false };
    const givenTol = answerTokens(prepare(response), tol);
    const givenStrict = answerTokens(prepare(response), strict);

    if (opts.keyWord !== undefined) {
        const keyTokens = answerTokens(opts.keyWord, tol);
        if (keyTokens.length > 0 && matchAt(givenTol, keyTokens, 0, tol, null) < 0) {
            return { earned: 0, total, matches: none() };
        }
    }

    const negators = opts.negationGuard ? negatorsFor(opts.language) : null;
    const isNegated = (at: number) =>
        !!negators && givenTol.slice(Math.max(0, at - 3), at).some((token) => negators.has(token));

    const phrases = (point: MarkingPoint) =>
        point.accept
            .map((text) => ({
                tol: answerTokens(prepare(text), tol),
                strict: answerTokens(prepare(text), strict),
            }))
            .filter((phrase) => phrase.tol.length > 0);

    /** The match of any phrasing that ends first; an exact match beats a lenient one ending at the same word. */
    const find = (point: MarkingPoint, from: number, claimed: boolean[] | null) => {
        let best: { at: number; length: number; viaTolerance: boolean } | null = null;
        for (const phrase of phrases(point)) {
            for (const viaTolerance of [false, true]) {
                const at = viaTolerance
                    ? matchAt(givenTol, phrase.tol, from, tol, claimed)
                    : matchAt(givenStrict, phrase.strict, from, strict, claimed);
                if (at < 0) continue;
                const length = phrase.tol.length;
                const end = at + length;
                const bestEnd = best ? best.at + best.length : Infinity;
                const better =
                    end < bestEnd ||
                    (end === bestEnd &&
                        best !== null &&
                        ((best.viaTolerance && !viaTolerance) ||
                            (best.viaTolerance === viaTolerance && length > best.length)));
                if (better) best = { at, length, viaTolerance };
            }
        }
        return best;
    };

    const matches = new Map<string, PointMatch>();
    if (opts.ordered) {
        let from = 0;
        for (const point of points) {
            const hit = find(point, from, null);
            if (!hit) continue;
            matches.set(point.id, {
                pointId: point.id,
                found: true,
                at: hit.at,
                length: hit.length,
                viaTolerance: hit.viaTolerance,
                negated: isNegated(hit.at),
            });
            from = hit.at + hit.length;
        }
    } else {
        const claimed = givenTol.map(() => false);
        const longestFirst = [...points].sort(
            (a, b) =>
                Math.max(0, ...phrases(b).map((p) => p.tol.length)) -
                Math.max(0, ...phrases(a).map((p) => p.tol.length))
        );
        for (const point of longestFirst) {
            const hit = find(point, 0, claimed);
            if (!hit) continue;
            for (let k = 0; k < hit.length; k++) claimed[hit.at + k] = true;
            matches.set(point.id, {
                pointId: point.id,
                found: true,
                at: hit.at,
                length: hit.length,
                viaTolerance: hit.viaTolerance,
                negated: isNegated(hit.at),
            });
        }
    }

    const all = points.map(
        (p) => matches.get(p.id) ?? { pointId: p.id, found: false, viaTolerance: false, negated: false }
    );
    return { earned: Math.min(total, all.filter((m) => m.found).length), total, matches: all };
}

/**
 * Marks earned (and available) for a key word transformation response against its best accepted
 * answer. Each `//`-separated chunk of an accepted answer is one mark, found as a contiguous word
 * run in the response; chunk 2 must come after chunk 1. A response outside the word limit
 * (key word included) earns nothing.
 */
export function keyWordMarks(question: ScorableQuestion, response: string): { earned: number; total: number } {
    const answers = question.expectedAnswers?.length
        ? question.expectedAnswers
        : question.expectedAnswer
          ? [question.expectedAnswer]
          : [];
    const chunkSets = answers.map(keyWordChunks).filter((c) => c.length > 0);
    const total = Math.max(0, ...chunkSets.map((c) => c.length));
    if (total === 0) return { earned: 0, total };
    let best = 0;
    for (const chunks of chunkSets) {
        const marks = markingPointMarks(
            chunks.map((chunk, i) => ({ id: String(i), accept: [chunk] })),
            response,
            {
                ordered: true,
                keyWord: question.keyWord ?? '',
                wordLimit: keyWordLimit(question),
                tolerance: question.answerTolerance,
            }
        );
        best = Math.max(best, marks.earned / chunks.length);
    }
    return { earned: best * total, total };
}

/** Auto-score a key word transformation: share of marked chunks found, all-or-nothing when partialCredit is false. */
export function scoreKeyWordTransformation(question: ScorableQuestion, response: string): number {
    const { earned, total } = keyWordMarks(question, response);
    if (total === 0) return 0;
    return partialOrAll(question, earned, total);
}

// ── Translation ─────────────────────────────────────────────────────────────

const CHUNK_ALTERNATIVE_PATTERN = /\[\[(.*?)\]\]/;
/** A chunk with more alternatives than this is cut off, so a run of [[a|b]] can never blow up. */
const MAX_CHUNK_WORDINGS = 64;

/**
 * Every wording one chunk accepts: each `[[a|b]]` inside it is a choice, so
 * "das Buch [[gelesen|durchgelesen]]" accepts "das Buch gelesen" and "das Buch durchgelesen".
 */
export function chunkWordings(chunk: string): string[] {
    let wordings = [''];
    let rest = chunk;
    for (;;) {
        const match = CHUNK_ALTERNATIVE_PATTERN.exec(rest);
        const head = match ? rest.slice(0, match.index) : rest;
        const parsed = match ? splitClozeAlternatives(match[1]) : [];
        const options = parsed.length ? parsed : [''];
        wordings = wordings
            .flatMap((wording) => options.map((option) => wording + head + option))
            .slice(0, MAX_CHUNK_WORDINGS);
        if (!match) break;
        rest = rest.slice(match.index + match[0].length);
    }
    const normalised = wordings.map((wording) => wording.replace(/\s+/g, ' ').trim()).filter(Boolean);
    return [...new Set(normalised)];
}

/** Per accepted answer, its `//`-separated chunks, each with the wordings it accepts. */
export function translationChunkSets(
    question: Pick<ScorableQuestion, 'expectedAnswers' | 'expectedAnswer'>
): string[][][] {
    return translationAnswerSets(question).map((set) => set.chunks);
}

/** The usable accepted answers with their index among the question's accepted answers. */
function translationAnswerSets(
    question: Pick<ScorableQuestion, 'expectedAnswers' | 'expectedAnswer'>
): { answerIndex: number; chunks: string[][] }[] {
    return acceptedAnswers(question)
        .map((answer, answerIndex) => ({ answerIndex, chunks: keyWordChunks(answer).map(chunkWordings) }))
        .filter(({ chunks }) => chunks.length > 0 && chunks.every((wordings) => wordings.length > 0));
}

export interface TranslationMarks {
    earned: number;
    total: number;
    /** Index into translationChunkSets of the accepted answer the response came closest to; -1 when none. */
    setIndex: number;
    /** Per chunk of that answer, whether and where it was found. */
    matches: PointMatch[];
}

/**
 * Marks for a translation against its best accepted answer: one per chunk found, in order unless
 * `chunksOrdered` is false (then anywhere, each word used once). `total` is the most chunks any
 * accepted answer has, so a shorter answer cannot earn more than its share.
 */
export function translationMarks(question: ScorableQuestion, response: string): TranslationMarks {
    const sets = translationChunkSets(question);
    const total = Math.max(0, ...sets.map((chunks) => chunks.length));
    let best: TranslationMarks = { earned: 0, total, setIndex: -1, matches: [] };
    let bestRatio = -1;
    sets.forEach((chunks, setIndex) => {
        const marks = markingPointMarks(
            chunks.map((accept, i) => ({ id: String(i), accept })),
            response,
            { ordered: question.chunksOrdered !== false, tolerance: question.answerTolerance }
        );
        const ratio = marks.earned / chunks.length;
        if (ratio > bestRatio) {
            bestRatio = ratio;
            best = { earned: ratio * total, total, setIndex, matches: marks.matches };
        }
    });
    return best;
}

export interface TranslationChunkSpan {
    /** Index of the accepted answer among the question's accepted answers. */
    answerIndex: number;
    chunkIndex: number;
    found: boolean;
    viaTolerance: boolean;
    /** The chunk's wordings in the key. */
    wordings: string[];
    /**
     * The response's words for this chunk, normalised: the match when found; when missing from an
     * ordered answer, the words between its found neighbours, or '' when another missing chunk
     * shares them and they cannot be told apart.
     */
    given: string;
}

/** Per chunk of the accepted answer the response came closest to: found or not, and the words standing for it. */
export function translationChunkSpans(question: ScorableQuestion, response: string): TranslationChunkSpan[] {
    const marks = translationMarks(question, response);
    const set = translationAnswerSets(question)[marks.setIndex];
    if (!set) return [];
    const tokens = answerTokens(response, {
        ...question.answerTolerance,
        punctuation: true,
        slips: false,
        spelling: false,
    });
    const matches = set.chunks.map((_, i) => marks.matches.find((m) => m.pointId === String(i)));
    const ordered = question.chunksOrdered !== false;
    const words = (from: number, to: number) => tokens.slice(from, to).join(' ');
    return set.chunks.map((wordings, i) => {
        const match = matches[i];
        const base = { answerIndex: set.answerIndex, chunkIndex: i, wordings };
        if (match?.found && match.at !== undefined) {
            return {
                ...base,
                found: true,
                viaTolerance: match.viaTolerance,
                given: words(match.at, match.at + (match.length ?? 0)),
            };
        }
        if (!ordered) return { ...base, found: false, viaTolerance: false, given: '' };
        let prev = i - 1;
        while (prev >= 0 && !matches[prev]?.found) prev--;
        let next = i + 1;
        while (next < matches.length && !matches[next]?.found) next++;
        const shared = prev !== i - 1 || next !== i + 1;
        const prevMatch = prev >= 0 ? matches[prev] : undefined;
        const from = prevMatch ? (prevMatch.at ?? 0) + (prevMatch.length ?? 0) : 0;
        const to = next < matches.length ? (matches[next]?.at ?? tokens.length) : tokens.length;
        return { ...base, found: false, viaTolerance: false, given: shared ? '' : words(from, to) };
    });
}

/** Auto-score a translation: share of chunks found, all-or-nothing when partialCredit is false. */
export function scoreTranslation(question: ScorableQuestion, response: string): number {
    const { earned, total } = translationMarks(question, response);
    if (total === 0) return 0;
    return partialOrAll(question, earned, total);
}

// ── Marking points ──────────────────────────────────────────────────────────

/** The marking points that can be found: each with at least one non-blank phrasing. */
export function usableMarkingPoints(question: Pick<ScorableQuestion, 'markingPoints'>): MarkingPoint[] {
    return (question.markingPoints ?? [])
        .map((point) => ({ id: point.id, accept: point.accept.map((a) => a.trim()).filter(Boolean) }))
        .filter((point) => point.accept.length > 0);
}

/** "Any N of these": the cap on marks, between 1 and the number of points; all points when unset. */
export function markingPointsCap(question: Pick<ScorableQuestion, 'markingPoints' | 'markingMax'>): number {
    const count = usableMarkingPoints(question).length;
    if (count === 0) return 0;
    const max = question.markingMax;
    return typeof max === 'number' && Number.isFinite(max) ? Math.min(Math.max(1, Math.floor(max)), count) : count;
}

function markingPointsOptions(question: ScorableQuestion, tolerance = question.answerTolerance): MarkingOptions {
    return {
        ordered: false,
        max: markingPointsCap(question),
        negationGuard: true,
        language: question.contentLanguage || ANY_NEGATOR_LANGUAGE,
        tolerance,
    };
}

/** Marking points found in a written answer, unordered, each word counting for one point, capped at the max. */
export function markingPointsMarks(
    question: ScorableQuestion,
    response: string
): { earned: number; total: number; matches: PointMatch[] } {
    return markingPointMarks(usableMarkingPoints(question), response, markingPointsOptions(question));
}

/** Auto-score marking points: min(found, max) / max of the points, all-or-nothing when partialCredit is false. */
export function scoreMarkingPoints(question: ScorableQuestion, response: string): number {
    const { earned, total } = markingPointsMarks(question, response);
    if (total === 0) return 0;
    return partialOrAll(question, earned, total);
}

export interface MarkingPointSpan {
    pointId: string;
    /** Character range of the matched phrase in the response. */
    start: number;
    end: number;
    negated: boolean;
    viaTolerance: boolean;
}

/** Where each found marking point sits in the student's text, in reading order. */
export function markingPointSpans(question: ScorableQuestion, response: string): MarkingPointSpan[] {
    const ranges = markingTokenRanges(response, markingPointsOptions(question));
    if (!ranges) return [];
    return markingPointsMarks(question, response)
        .matches.flatMap((match): MarkingPointSpan[] => {
            if (!match.found || match.at === undefined) return [];
            const first = ranges[match.at];
            const last = ranges[match.at + (match.length ?? 1) - 1];
            if (!first || !last) return [];
            let start = first[0];
            let end = last[1];
            // Highlight the words, not the comma or full stop glued to them.
            while (start < end && !/[\p{L}\p{N}]/u.test(response[start])) start++;
            while (end > start && !/[\p{L}\p{N}]/u.test(response[end - 1])) end--;
            return [
                {
                    pointId: match.pointId,
                    start,
                    end,
                    negated: match.negated,
                    viaTolerance: match.viaTolerance,
                },
            ];
        })
        .sort((a, b) => a.start - b.start);
}

/** Sentences in an answer: runs of text between ., !, ?, ; or a line break. */
export function answerSentenceCount(response: string): number {
    return response.split(/[.!?;\n]+/).filter((part) => /[\p{L}\p{N}]/u.test(part)).length;
}

/** Below this many words per idea found, a retold text reads as a list of keywords (the notes copied out). */
const DICTOGLOSS_WORDS_PER_IDEA = 2;

/**
 * Why a marking-points answer needs a teacher, or null when its score settles itself: a match after a
 * negator, a match that leans on a spelling leniency, a list of keywords rather than prose, fewer points
 * than the cap while something was written, or nothing found but something close. A short explanation
 * is a keyword list when it finds more points than it has sentences; a retold text (`retold`, the
 * dictogloss) packs several ideas into a sentence, so there it is too few words per idea instead.
 */
export function markingPointsDoubt(
    question: ScorableQuestion,
    response: string,
    retold = false
): AutoGradeReason | null {
    if (response.trim() === '') return null;
    const { earned, total, matches } = markingPointsMarks(question, response);
    const found = matches.filter((m) => m.found);
    if (found.some((m) => m.negated)) return 'negation';
    if (found.some((m) => m.viaTolerance)) return 'near-miss';
    const keywordList = retold
        ? answerWordCount(response) < found.length * DICTOGLOSS_WORDS_PER_IDEA
        : found.length > answerSentenceCount(response);
    if (found.length > 1 && keywordList) return 'unreliable';
    if (earned > 0 && earned < total) return 'near-miss';
    if (earned === 0) {
        const lenient = markingPointMarks(
            usableMarkingPoints(question),
            response,
            markingPointsOptions(question, { ...question.answerTolerance, slips: true, spelling: true })
        );
        if (lenient.earned > 0) return 'near-miss';
    }
    return null;
}

// ── Dictogloss ──────────────────────────────────────────────────────────────

/** A dictogloss answer: the notes taken while listening (kept, never scored) and the reconstructed text. */
export interface DictoglossResponse {
    notes: string;
    text: string;
    /** The student has moved on to writing; the notes phase cannot be reopened. */
    writing: boolean;
}

/** Reads a stored dictogloss answer; plain text (a transcribed paper answer) is the reconstruction. */
export function parseDictoglossResponse(response: string): DictoglossResponse {
    try {
        const parsed: unknown = JSON.parse(response);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            const record = parsed as Record<string, unknown>;
            const notes = typeof record.notes === 'string' ? record.notes : '';
            const text = typeof record.text === 'string' ? record.text : '';
            return { notes, text, writing: record.writing === true || text.trim() !== '' };
        }
    } catch {
        /* not JSON: a plain reconstruction */
    }
    return { notes: '', text: response, writing: response.trim() !== '' };
}

/** The reconstructed text of a dictogloss answer, which is all that is scored. */
export function dictoglossText(response: string): string {
    return parseDictoglossResponse(response).text;
}

// ── Error correction ────────────────────────────────────────────────────────

export interface ErrorFragment {
    index: number;
    /** What the student sees and can select */
    text: string;
    /** Accepted corrections; empty means the fragment is already correct */
    corrections: string[];
}

export type ErrorPassageSegment = { type: 'text'; text: string } | ({ type: 'fragment' } & ErrorFragment);

/** Splits an error passage into text and selectable fragments; `[[wrong|right]]` marks an error, `[[fine]]` a decoy. */
export function parseErrorPassage(passage: string): ErrorPassageSegment[] {
    return parseHotTextFragments(passage).map((segment) => {
        if (segment.type === 'text') return segment;
        const [text, ...corrections] = splitClozeAlternatives(segment.text);
        return { type: 'fragment', index: segment.index, text: text ?? '', corrections };
    });
}

/** The same passage with every correction removed — what students receive, so the key never leaves the server. */
export function stripErrorKey(passage: string): string {
    return passage.replace(/\[\[(.*?)\]\]/g, (_, inner: string) => `[[${inner.split('|')[0].trim()}]]`);
}

/** Auto-score an error-correction question: per error one mark for selecting it and one for a correct correction. */
export function scoreErrorCorrection(question: ScorableQuestion, response: string): number {
    const fragments = parseErrorPassage(question.errorPassage ?? '').filter(
        (s): s is Extract<ErrorPassageSegment, { type: 'fragment' }> => s.type === 'fragment'
    );
    const errors = fragments.filter((f) => f.corrections.length > 0);
    if (errors.length === 0) return 0;
    const picks = parseJsonRecord(response);
    const tol: AnswerTolerance = { ...question.answerTolerance, punctuation: true };
    let marks = 0;
    for (const error of errors) {
        if (!(error.index in picks)) continue;
        marks++;
        const typed = picks[error.index];
        if (typeof typed === 'string' && error.corrections.some((c) => answersMatch(c, typed, tol))) marks++;
    }
    if (question.penaliseFalsePicks) {
        const falsePicks = fragments.filter((f) => f.corrections.length === 0 && f.index in picks).length;
        marks = Math.max(0, marks - falsePicks);
    }
    return partialOrAll(question, marks, errors.length * 2);
}

// ── Proofreading marks ──────────────────────────────────────────────────────

/** One error in a proofreading passage: where it sits in the text the student sees, and what the key accepts. */
export interface ProofError {
    index: number;
    from: number;
    to: number;
    fragment: string;
    /** Accepted corrections; empty when the symbol alone says what to do (a deletion). */
    corrections: string[];
    /** Accepted mark symbols; empty accepts any, so only the place is checked. */
    symbols: string[];
}

export interface ProofMarkPlaced {
    from: number;
    to: number;
    symbolId: string;
    text?: string;
}

/**
 * Symbols whose mark carries the author's replacement or insertion. The registry (src/data/proofMarks.ts)
 * derives the same set from `derive`; a test pins the two together because this file cannot import it.
 */
export const PROOF_TEXT_SYMBOLS: readonly string[] = ['sp', 'ins'];

const PROOF_ERROR_PATTERN = /\[\[([\s\S]*?)\]\](?:\{([^{}]*)\})?/g;

/**
 * Reads a proofreading passage: `[[their|there]]{sp}` is the fragment as printed, its accepted corrections
 * and the symbols that mark it. `text` is what the student sees (the key removed), and each error carries
 * its character range in that text, which is what a student's mark is anchored to.
 */
export function parseProofPassage(passage: string): { text: string; errors: ProofError[] } {
    let text = '';
    let last = 0;
    const errors: ProofError[] = [];
    for (const match of passage.matchAll(PROOF_ERROR_PATTERN)) {
        text += passage.slice(last, match.index);
        const [fragment = '', ...corrections] = splitClozeAlternatives(match[1]).map((part) => part.trim());
        const symbols = (match[2] ?? '')
            .split(',')
            .map((symbol) => symbol.trim())
            .filter(Boolean);
        errors.push({
            index: errors.length,
            from: text.length,
            to: text.length + fragment.length,
            fragment,
            corrections: corrections.filter(Boolean),
            symbols,
        });
        text += fragment;
        last = (match.index ?? 0) + match[0].length;
    }
    text += passage.slice(last);
    return { text, errors: errors.filter((error) => error.to > error.from) };
}

/** The passage as students receive it: plain text, so neither the errors nor the key leave the server. */
export function stripProofKey(passage: string): string {
    return parseProofPassage(passage).text;
}

/** The passage text the student answered against, kept with their marks because the marks are character offsets into it. */
export function proofResponseText(response: string): string | undefined {
    const text = parseJsonRecord(response).text;
    return typeof text === 'string' ? text : undefined;
}

/** True when the key's passage text has changed since the answer was given, so its offsets no longer line up. */
export function proofResponseStale(question: ScorableQuestion, response: string): boolean {
    const answered = proofResponseText(response);
    return answered !== undefined && answered !== parseProofPassage(question.proofPassage ?? '').text;
}

export function parseProofResponse(response: string): ProofMarkPlaced[] {
    const raw = parseJsonRecord(response).marks;
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((entry: unknown): ProofMarkPlaced[] => {
        if (!entry || typeof entry !== 'object') return [];
        const { from, to, symbolId, text } = entry as Record<string, unknown>;
        if (
            !Number.isInteger(from) ||
            !Number.isInteger(to) ||
            (from as number) < 0 ||
            (to as number) <= (from as number)
        )
            return [];
        if (typeof symbolId !== 'string' || symbolId === '' || symbolId.length > 40) return [];
        return [
            {
                from: from as number,
                to: to as number,
                symbolId,
                ...(typeof text === 'string' && text.trim() ? { text: text.slice(0, 200) } : {}),
            },
        ];
    });
}

/** Share of the error's characters the mark covers, 0 to 1. */
function proofOverlap(error: ProofError, mark: ProofMarkPlaced): number {
    const shared = Math.min(error.to, mark.to) - Math.max(error.from, mark.from);
    return shared > 0 ? shared / (error.to - error.from) : 0;
}

/** At least this share of the error must lie under the mark for the place to count. */
export const PROOF_LOCATION_THRESHOLD = 0.5;

function proofTextNeeded(error: ProofError, symbolId: string): boolean {
    return error.corrections.length > 0 && PROOF_TEXT_SYMBOLS.includes(symbolId);
}

function proofTextMatches(question: ScorableQuestion, error: ProofError, mark: ProofMarkPlaced): boolean {
    if (!proofTextNeeded(error, mark.symbolId)) return true;
    // Only the edges are forgiven (There. = there): an apostrophe or hyphen inside the word is part of the answer.
    const edge = (text: string) =>
        text
            .trim()
            .replace(/[\u2018\u2019\u02bc`]/g, "'")
            .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    return (
        !!mark.text &&
        error.corrections.some((c) => answersMatch(edge(c), edge(mark.text ?? ''), question.answerTolerance))
    );
}

function proofSymbolAccepted(error: ProofError, symbolId: string): boolean {
    return error.symbols.length === 0 || error.symbols.includes(symbolId);
}

export interface ProofErrorOutcome {
    error: ProofError;
    /** 0 not found, 1 the place is right, 2 the place and the mark are both right. */
    credit: 0 | 1 | 2;
    /** A mark covers part of the error, but less than the threshold. */
    partlyCovered: boolean;
    /** The correction typed with the best mark is wrong but close to an accepted one. */
    nearCorrection: boolean;
    mark?: ProofMarkPlaced;
}

/** How each error in the key fared, plus the marks that sit on no error at all. */
export function proofOutcomes(
    question: ScorableQuestion,
    response: string
): { outcomes: ProofErrorOutcome[]; falsePicks: ProofMarkPlaced[] } {
    const { errors } = parseProofPassage(question.proofPassage ?? '');
    const marks = parseProofResponse(response);
    const outcomes = errors.map((error): ProofErrorOutcome => {
        let best: ProofErrorOutcome = { error, credit: 0, partlyCovered: false, nearCorrection: false };
        for (const mark of marks) {
            const overlap = proofOverlap(error, mark);
            if (overlap === 0) continue;
            if (overlap < PROOF_LOCATION_THRESHOLD) {
                best = { ...best, partlyCovered: true };
                continue;
            }
            const symbolOk = proofSymbolAccepted(error, mark.symbolId);
            const textOk = proofTextMatches(question, error, mark);
            const credit = symbolOk && textOk ? 2 : 1;
            const nearCorrection =
                symbolOk &&
                !textOk &&
                !!mark.text &&
                isNearMiss(error.corrections, mark.text.trim()) &&
                best.credit < 2;
            if (credit > best.credit) best = { ...best, credit, nearCorrection, mark };
            else if (credit === best.credit) {
                best = { ...best, mark: best.mark ?? mark, nearCorrection: best.nearCorrection || nearCorrection };
            }
        }
        return best;
    });
    const falsePicks = marks.filter((mark) => errors.every((error) => proofOverlap(error, mark) === 0));
    return { outcomes, falsePicks };
}

/** Auto-score a proofreading task: per error one mark for the place and one for the symbol (and correction when it needs one). */
export function scoreProofread(question: ScorableQuestion, response: string): number {
    if (proofResponseStale(question, response)) return 0;
    const { outcomes, falsePicks } = proofOutcomes(question, response);
    if (outcomes.length === 0) return 0;
    let marks = outcomes.reduce((sum, outcome) => sum + outcome.credit, 0);
    if (question.penaliseFalsePicks) marks = Math.max(0, marks - falsePicks.length);
    return partialOrAll(question, marks, outcomes.length * 2);
}

/** True when a mark nearly found an error, or a typed correction nearly matches: the teacher decides. */
export function proofreadNeedsReview(question: ScorableQuestion, response: string): boolean {
    if (proofResponseStale(question, response) && parseProofResponse(response).length > 0) return true;
    return proofOutcomes(question, response).outcomes.some(
        (outcome) => outcome.credit < 2 && (outcome.partlyCovered || outcome.nearCorrection)
    );
}

/**
 * The passage with a response's marks folded into the key: for each error the student located, their
 * symbol joins the accepted symbols and their correction the accepted corrections.
 */
export function adoptProofMarks(question: ScorableQuestion, response: string): string {
    const passage = question.proofPassage ?? '';
    const { outcomes } = proofOutcomes(question, response);
    // Outcomes skip markers with an empty fragment, so they are matched by the marker's own position.
    const byMarker = new Map(outcomes.map((outcome) => [outcome.error.index, outcome]));
    let at = 0;
    return passage.replace(PROOF_ERROR_PATTERN, (whole, inner: string, symbols: string | undefined) => {
        const outcome = byMarker.get(at++);
        const mark = outcome?.mark;
        if (!outcome || !mark || outcome.credit === 2) return whole;
        const parts = splitClozeAlternatives(inner).map((part) => part.trim());
        const listed = (symbols ?? '')
            .split(',')
            .map((symbol) => symbol.trim())
            .filter(Boolean);
        const nextSymbols = listed.length === 0 || listed.includes(mark.symbolId) ? listed : [...listed, mark.symbolId];
        const correction = mark.text?.trim();
        // A correction holding passage syntax would rewrite the key, so only the symbol is learnt then.
        if (
            correction &&
            !/[[\]|{}]/.test(correction) &&
            PROOF_TEXT_SYMBOLS.includes(mark.symbolId) &&
            !parts.slice(1).includes(correction)
        ) {
            parts.push(correction);
        }
        return `[[${parts.join('|')}]]${nextSymbols.length > 0 ? `{${nextSymbols.join(',')}}` : ''}`;
    });
}

// ── Sentence builder ────────────────────────────────────────────────────────

const SENTENCE_CHUNK_PATTERN = /([^\s[\]]*)\[([^\]]*)\]([^\s[\]]*)|[^\s[\]]+/g;

/**
 * Splits a target sentence into its tiles: one per word, except that square brackets keep a word group
 * on one tile — "She [has been] waiting." → She · has been · waiting. Punctuation touching the brackets
 * stays on the group's tile.
 */
export function sentenceBuilderChunks(sentence: string): string[] {
    const chunks: string[] = [];
    for (const match of sentence.matchAll(SENTENCE_CHUNK_PATTERN)) {
        if (match[2] === undefined) {
            chunks.push(match[0]);
            continue;
        }
        const group = `${match[1]}${match[2].trim().split(/\s+/).join(' ')}${match[3]}`.trim();
        if (group) chunks.push(group);
    }
    return chunks;
}

/** The sentence as students read it once built: the group brackets removed. */
export function sentenceBuilderText(sentence: string): string {
    return sentenceBuilderChunks(sentence).join(' ');
}

/** What a sentence builder's tiles are: words (the default), the letters of one word, or its syllables. */
export type BuilderUnit = 'word' | 'letter' | 'syllable';

export function builderUnitOf(question: Pick<ScorableQuestion, 'builderUnit'>): BuilderUnit {
    return question.builderUnit ?? 'word';
}

/** User-perceived characters, so é, ß or ĳ stay one tile even when written with combining marks. */
export function graphemes(text: string): string[] {
    if (typeof Intl.Segmenter === 'function') {
        return [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map((s) => s.segment);
    }
    return Array.from(text);
}

/** The tiles one target is split into: words (with bracketed groups), letters, or the syllables the author marked with hyphens ("pho-to-graph"). */
export function builderTargetTiles(question: Pick<ScorableQuestion, 'builderUnit'>, target: string): string[] {
    switch (builderUnitOf(question)) {
        case 'letter':
            return graphemes(target.replace(/-/g, '')).filter((g) => g.trim() !== '');
        case 'syllable':
            return target.split(/[\s-]+/).filter(Boolean);
        default:
            return sentenceBuilderChunks(target);
    }
}

/** Placed tiles as text: words are spaced, letters and syllables run together into one word. */
export function builderJoin(question: Pick<ScorableQuestion, 'builderUnit'>, tiles: string[]): string {
    return builderUnitOf(question) === 'word' ? tiles.join(' ') : tiles.join('');
}

/** An accepted target as the student reads it once built. */
export function builderTargetText(question: Pick<ScorableQuestion, 'builderUnit'>, target: string): string {
    return builderJoin(question, builderTargetTiles(question, target));
}

function sentenceWordsOf(texts: string[]): string[] {
    return texts
        .flatMap((text) => text.trim().split(/\s+/))
        .map(normaliseWord)
        .filter(Boolean);
}

/**
 * The words a sentence-builder answer placed, in order. Online the response is the JSON array of
 * tiles; on paper (scan, scan review, typed in) it is the sentence as written, which scores the same way.
 */
export function placedSentenceWords(response: string): string[] {
    let value: unknown = null;
    try {
        value = JSON.parse(response);
    } catch {
        // Not JSON: a sentence written on paper.
    }
    const texts = Array.isArray(value) ? value.filter((w): w is string => typeof w === 'string') : [response];
    return sentenceWordsOf(texts);
}

/**
 * The units an answer is scored in. Words for a sentence; for letter and syllable tiles the letters
 * of the word, so a word written on paper scores exactly like the same word built from tiles.
 */
function builderUnits(question: ScorableQuestion, texts: string[]): string[] {
    if (builderUnitOf(question) === 'word') return sentenceWordsOf(texts);
    return graphemes(texts.join('')).map(normaliseWord).filter(Boolean);
}

function placedBuilderUnits(question: ScorableQuestion, response: string): string[] {
    if (builderUnitOf(question) === 'word') return placedSentenceWords(response);
    let value: unknown = null;
    try {
        value = JSON.parse(response);
    } catch {
        // Not JSON: the word as written on paper.
    }
    const texts = Array.isArray(value) ? value.filter((w): w is string => typeof w === 'string') : [response];
    return builderUnits(question, texts);
}

/** True when the placed tiles reproduce one accepted target unit for unit, in order. */
export function isExactSentenceOrder(question: ScorableQuestion, response: string): boolean {
    const placed = placedBuilderUnits(question, response);
    if (placed.length === 0) return false;
    return (question.sentenceTargets ?? []).some((target) => {
        const accepted = builderUnits(question, builderTargetTiles(question, target));
        return accepted.length === placed.length && accepted.every((unit, i) => unit === placed[i]);
    });
}

function sentenceWords(sentence: string): string[] {
    return sentenceBuilderChunks(sentence).flatMap((chunk) => chunk.split(' '));
}

/** The shuffled tiles for a sentence-builder question, never in the target order (for 2+ different tiles). */
export function sentenceBuilderTiles(question: ScorableQuestion): string[] {
    if (question.sentenceTiles?.length) return question.sentenceTiles;
    const words = builderTargetTiles(question, question.sentenceTargets?.[0] ?? '');
    const shuffled = seededShuffle(words, question.prompt + words.join(' '));
    return shuffled.length > 1 && shuffled.every((w, i) => w === words[i])
        ? [...shuffled.slice(1), shuffled[0]]
        : shuffled;
}

function normaliseWord(word: string): string {
    // NFC first, so a letter typed with a combining accent matches the precomposed one.
    return word
        .normalize('NFC')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}']/gu, '');
}

function longestCommonRun(a: string[], b: string[]): number {
    let best = 0;
    let prev = new Array<number>(b.length + 1).fill(0);
    for (let i = 1; i <= a.length; i++) {
        const row = new Array<number>(b.length + 1).fill(0);
        for (let j = 1; j <= b.length; j++) {
            if (a[i - 1] === b[j - 1]) {
                row[j] = prev[j - 1] + 1;
                best = Math.max(best, row[j]);
            }
        }
        prev = row;
    }
    return best;
}

/** Auto-score a sentence builder: the response is the JSON array of tile texts in the order placed, or the sentence as written on paper. */
export function scoreSentenceBuilder(question: ScorableQuestion, response: string): number {
    const targets = (question.sentenceTargets ?? [])
        .map((t) =>
            builderUnitOf(question) === 'word'
                ? sentenceWords(t).map(normaliseWord).filter(Boolean)
                : builderUnits(question, builderTargetTiles(question, t))
        )
        .filter((t) => t.length > 0);
    if (targets.length === 0) return 0;
    // Scored per word, so a group tile counts for each of its words and alternatives may re-order freely.
    const placed = placedBuilderUnits(question, response);
    if (placed.length === 0) return 0;
    const fraction = Math.max(
        ...targets.map((target) => {
            const run = longestCommonRun(placed, target);
            if (question.builderScoring === 'all-or-nothing') {
                return placed.length === target.length && run === target.length ? 1 : 0;
            }
            return run / target.length;
        })
    );
    return question.points * fraction;
}

/** Auto-score a matching question: each pair is correct when the student paired it with itself. Supports partial credit. */
export function scoreMatching(question: ScorableQuestion, response: string): number {
    const pairs = question.matchingPairs ?? [];
    if (pairs.length === 0) return 0;
    const answers = parseJsonRecord(response);
    const correctCount = pairs.filter((pair) => answers[pair.id] === pair.id).length;
    return partialOrAll(question, correctCount, pairs.length);
}

/** Auto-score an ordering question: each position is correct when it matches orderItems' defined order. Supports partial credit. */
export function scoreOrdering(question: ScorableQuestion, response: string): number {
    const items = question.orderItems ?? [];
    if (items.length === 0) return 0;
    const order = parseJsonArray(response);
    const correctCount = items.filter((item, i) => order[i] === item.id).length;
    return partialOrAll(question, correctCount, items.length);
}

/** Auto-score a categorize question: each item is correct when assigned to its defined categoryId. Supports partial credit. */
export function scoreCategorize(question: ScorableQuestion, response: string): number {
    const items = question.categorizeItems ?? [];
    if (items.length === 0) return 0;
    const answers = parseJsonRecord(response);
    const correctCount = items.filter((item) => answers[item.id] === item.categoryId).length;
    return partialOrAll(question, correctCount, items.length);
}

/** Auto-score a hot-text question: each fragment is correct when its selection state matches hotTextCorrectIndices. Supports partial credit. */
export function scoreHotText(question: ScorableQuestion, response: string): number {
    const fragments = parseHotTextFragments(question.hotTextPassage ?? '').filter((s) => s.type === 'fragment');
    if (fragments.length === 0) return 0;

    const selectedSet = new Set(parseJsonArray(response));
    const correctSet = new Set(question.hotTextCorrectIndices ?? []);

    if (question.partialCredit === false) {
        const exact =
            selectedSet.size === correctSet.size && [...selectedSet].every((i) => correctSet.has(i as number));
        return exact ? question.points : 0;
    }

    if (selectedSet.size === 0) return 0;
    const matches = fragments.filter((f) => selectedSet.has(f.index) === correctSet.has(f.index)).length;
    return question.points * (matches / fragments.length);
}

// ── Image labelling / hotspot ────────────────────────────────────────────────

function labelKey(label: string): string {
    return label.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * The labels a student chooses from: every zone's label and the distractors, once each, in alphabetical
 * order so the list says nothing about which zone a label belongs to. The student copy carries the list
 * itself (`imageLabelLabels`) because its zones have no labels.
 */
export function imageLabelChoices(question: ScorableQuestion): string[] {
    const authored = [
        ...(question.imageLabelZones ?? []).map((zone) => zone.correctLabel ?? ''),
        ...(question.imageLabelDistractors ?? []),
    ];
    const source = authored.some((label) => label.trim()) ? authored : (question.imageLabelLabels ?? []);
    const seen = new Set<string>();
    const labels: string[] = [];
    for (const raw of source) {
        const label = raw.trim();
        const key = labelKey(label);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        labels.push(label);
    }
    return labels.sort((a, b) => a.localeCompare(b));
}

/** Labels mode: the label chosen per zone id. Hotspot mode: the picked zone ids. */
export function parseImageLabelResponse(response: string): { labels: Record<string, string>; picks: string[] } {
    const record = parseJsonRecord(response);
    const labels: Record<string, string> = {};
    for (const [zoneId, label] of Object.entries(record)) if (typeof label === 'string') labels[zoneId] = label;
    const picks = parseJsonArray(response).filter((id): id is string => typeof id === 'string');
    return { labels, picks };
}

/** Whether one zone of the response is right: the matching label, or picked exactly when it is a target. */
export function imageLabelZoneCorrect(question: ScorableQuestion, zone: ImageLabelZoneSpec, response: string): boolean {
    const { labels, picks } = parseImageLabelResponse(response);
    if (question.imageLabelMode === 'hotspot') return picks.includes(zone.id) === !!zone.isTarget;
    const chosen = labels[zone.id];
    return chosen !== undefined && labelKey(chosen) !== '' && labelKey(chosen) === labelKey(zone.correctLabel ?? '');
}

/**
 * Auto-score an image-labelling item. Labels mode credits each zone whose label is right, as matching does;
 * hotspot mode credits each zone whose picked state is right, as hot-text does, and an empty answer earns
 * nothing. Supports partial credit.
 */
export function scoreImageLabel(question: ScorableQuestion, response: string): number {
    const zones = question.imageLabelZones ?? [];
    if (zones.length === 0) return 0;
    if (question.imageLabelMode === 'hotspot' && parseImageLabelResponse(response).picks.length === 0) return 0;
    const correctCount = zones.filter((zone) => imageLabelZoneCorrect(question, zone, response)).length;
    return partialOrAll(question, correctCount, zones.length);
}

// ── Number line / timeline ──────────────────────────────────────────────────

/** Full credit within 5% of the scale's length: Siegler & Booth's (2004) threshold for an accurate estimate. */
export const NUMBER_LINE_DEFAULT_BANDS: NumberLineBand[] = [{ withinPct: 5, credit: 1 }];

/** A marker this close outside a band (in percent of the scale) is a teacher's call, not a clear miss. */
export const NUMBER_LINE_NEAR_MISS_PCT = 1;

function numberLineLength(question: ScorableQuestion): number {
    const scale = question.numberLine;
    return scale && Number.isFinite(scale.min) && Number.isFinite(scale.max) ? scale.max - scale.min : 0;
}

/** The credit bands from widest credit to least, each a share between 0 and 1; the default when none are set. */
export function numberLineBands(question: ScorableQuestion): NumberLineBand[] {
    const bands = (question.numberLineBands ?? []).filter(
        (band) =>
            Number.isFinite(band.withinPct) && band.withinPct >= 0 && Number.isFinite(band.credit) && band.credit > 0
    );
    return (bands.length > 0 ? bands : NUMBER_LINE_DEFAULT_BANDS)
        .map((band) => ({ withinPct: band.withinPct, credit: Math.min(1, band.credit) }))
        .sort((a, b) => a.withinPct - b.withinPct);
}

/** The placed value per target id; anything that is not a finite number is no placement. */
export function parseNumberLineResponse(response: string): Record<string, number> {
    const placed: Record<string, number> = {};
    for (const [id, value] of Object.entries(parseJsonRecord(response))) {
        if (typeof value === 'number' && Number.isFinite(value)) placed[id] = value;
    }
    return placed;
}

/** Targets that can be scored: an id and a value. */
export function scorableNumberLineTargets(question: ScorableQuestion): (NumberLineTargetSpec & { value: number })[] {
    return (question.numberLineTargets ?? []).filter(
        (target): target is NumberLineTargetSpec & { value: number } =>
            typeof target.value === 'number' && Number.isFinite(target.value)
    );
}

export interface NumberLineMark {
    targetId: string;
    placed: number | null;
    /** Percent absolute error: distance from the target in percent of the scale's length; null when not placed. */
    errorPct: number | null;
    credit: number;
    /** Just outside a band that would give more credit, by no more than the near-miss margin. */
    nearMiss: boolean;
}

/** How each marker is judged: its percent absolute error, the band credit it earns, and whether it sits on a band's edge. */
export function numberLineMarks(question: ScorableQuestion, response: string): NumberLineMark[] {
    const length = numberLineLength(question);
    const placed = parseNumberLineResponse(response);
    const bands = numberLineBands(question);
    return scorableNumberLineTargets(question).map((target) => {
        const at = placed[target.id];
        if (at === undefined || length <= 0) {
            return { targetId: target.id, placed: at ?? null, errorPct: null, credit: 0, nearMiss: false };
        }
        // Rounded so a marker on a band's edge is not lost to floating-point noise.
        const errorPct = Math.round((Math.abs(at - target.value) / length) * 100 * 1e6) / 1e6;
        const credit = bands.reduce(
            (best, band) => (errorPct <= band.withinPct ? Math.max(best, band.credit) : best),
            0
        );
        const nearMiss = bands.some(
            (band) =>
                band.credit > credit &&
                errorPct > band.withinPct &&
                errorPct <= band.withinPct + NUMBER_LINE_NEAR_MISS_PCT
        );
        return { targetId: target.id, placed: at, errorPct, credit, nearMiss };
    });
}

/**
 * Auto-score a number line: each marker earns the credit of the tightest band its percent absolute error
 * falls in, and the points are shared over the markers. Without partial credit every marker must earn full credit.
 */
export function scoreNumberLine(question: ScorableQuestion, response: string): number {
    const marks = numberLineMarks(question, response);
    if (marks.length === 0) return 0;
    if (question.partialCredit === false) return marks.every((mark) => mark.credit >= 1) ? question.points : 0;
    return question.points * (marks.reduce((sum, mark) => sum + mark.credit, 0) / marks.length);
}

/** A number line as a student receives it: the targets' labels without their values, and no bands. */
export function stripNumberLineKey(targets: unknown): { id: string; label?: string }[] {
    if (!Array.isArray(targets)) return [];
    return targets.flatMap((target) => {
        if (!target || typeof target !== 'object') return [];
        const { id, label } = target as { id?: unknown; label?: unknown };
        if (typeof id !== 'string') return [];
        return [{ id, ...(typeof label === 'string' ? { label } : {}) }];
    });
}

// ── Elicited imitation (listen once, repeat) ────────────────────────────────

/** The top of Ortega's 0–4 scale, which a teacher gives each repeated sentence. */
export const EI_MAX_MARK = 4;

export interface EiRecording {
    dataUri: string;
    mimeType: string;
    durationSec: number;
}

/** The stored answer: one recording per sentence id; anything that is not a recording is left out. */
export function parseEiRecordings(response: string): Record<string, EiRecording> {
    const record = parseJsonRecord(response);
    const out: Record<string, EiRecording> = Object.create(null);
    for (const [id, value] of Object.entries(record)) {
        if (!value || typeof value !== 'object') continue;
        const { dataUri, mimeType, durationSec } = value as Partial<EiRecording>;
        if (typeof dataUri !== 'string' || !/^data:audio\//i.test(dataUri)) continue;
        out[id] = {
            dataUri,
            mimeType: typeof mimeType === 'string' ? mimeType : 'audio/webm',
            durationSec: typeof durationSec === 'number' ? durationSec : 0,
        };
    }
    return out;
}

/** Sentences that can be marked: those with text. */
export function scorableEiSentences(question: ScorableQuestion): EiSentence[] {
    return (question.eiSentences ?? []).filter((sentence) => sentence.text.trim() !== '');
}

function eiMark(value: unknown): number {
    return typeof value === 'number' && Number.isFinite(value)
        ? Math.max(0, Math.min(EI_MAX_MARK, Math.round(value)))
        : 0;
}

/** The points the teacher's 0–4 marks give: the share of the top mark over all sentences; an unmarked sentence counts 0. */
export function eiPoints(question: ScorableQuestion, marks: Record<string, number> | undefined): number {
    const sentences = scorableEiSentences(question);
    if (sentences.length === 0) return 0;
    const earned = sentences.reduce((sum, sentence) => sum + eiMark(marks?.[sentence.id]), 0);
    return Math.round(((question.points * earned) / (EI_MAX_MARK * sentences.length)) * 100) / 100;
}

/** Sentences as a student receives them: the text only when there is no clip to play (it is then spoken aloud), never both. */
export function stripEiKey(sentences: unknown): { id: string; audioUrl?: string; text?: string; syllables?: number }[] {
    if (!Array.isArray(sentences)) return [];
    return sentences.flatMap((entry) => {
        if (!entry || typeof entry !== 'object') return [];
        const { id, text, audioUrl, syllables } = entry as Partial<EiSentence>;
        if (typeof id !== 'string') return [];
        const clip = typeof audioUrl === 'string' && audioUrl !== '' ? audioUrl : undefined;
        return [
            {
                id,
                ...(clip ? { audioUrl: clip } : typeof text === 'string' ? { text } : {}),
                ...(typeof syllables === 'number' ? { syllables } : {}),
            },
        ];
    });
}

// ── Rate the sample (calibrated rubric scoring) ─────────────────────────────

export interface RateSampleResponse {
    ratings: Record<string, string>;
    explanation: string;
}

export function parseRateSampleResponse(response: string): RateSampleResponse {
    const record = parseJsonRecord(response);
    // No prototype: a criterion id such as `__proto__` is an ordinary key.
    const ratings: Record<string, string> = Object.create(null);
    const raw = record.ratings;
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        for (const [id, value] of Object.entries(raw)) if (typeof value === 'string') ratings[id] = value;
    }
    return { ratings, explanation: typeof record.explanation === 'string' ? record.explanation : '' };
}

export interface RateSampleMark {
    criterionId: string;
    /** 1 within tolerance, 0.5 one level beyond it, 0 otherwise or when not rated. */
    credit: number;
    /** Levels above (+) or below (-) the reference; null when the criterion was not rated. */
    offset: number | null;
}

function rateTolerance(spec: RateSampleSpec): number {
    const value = spec.tolerance;
    return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

/** Credit per criterion that has a reference level on its own scale. Distance counts levels, so rubrics with unequal level counts compare fairly. */
export function rateSampleMarks(question: ScorableQuestion, response: string): RateSampleMark[] {
    const spec = question.rateSample;
    if (!spec) return [];
    const given = parseRateSampleResponse(response).ratings;
    const tolerance = rateTolerance(spec);
    return (spec.criteria ?? []).flatMap((criterion): RateSampleMark[] => {
        const wanted = spec.reference?.find((ref) => ref.criterionId === criterion.id)?.levelId;
        const target = criterion.levels.findIndex((level) => level.id === wanted);
        if (target < 0) return [];
        const chosen = criterion.levels.findIndex((level) => level.id === given[criterion.id]);
        if (chosen < 0) return [{ criterionId: criterion.id, credit: 0, offset: null }];
        const distance = Math.abs(chosen - target);
        const credit = distance <= tolerance ? 1 : distance === tolerance + 1 ? 0.5 : 0;
        return [{ criterionId: criterion.id, credit, offset: chosen - target }];
    });
}

export function scoreRateSample(question: ScorableQuestion, response: string): number {
    const marks = rateSampleMarks(question, response);
    if (marks.length === 0) return 0;
    const earned = marks.reduce((sum, mark) => sum + mark.credit, 0);
    if (question.partialCredit === false) return earned === marks.length ? question.points : 0;
    return question.points * (earned / marks.length);
}

/** A rate-the-sample spec as a student receives it: the rubric and the sample, with no reference scores. */
export function stripRateSampleKey(spec: unknown): Omit<RateSampleSpec, 'reference'> | undefined {
    if (!spec || typeof spec !== 'object') return undefined;
    const { reference: _reference, ...rest } = spec as RateSampleSpec;
    return rest;
}

// ── Timed grammaticality judgement ──────────────────────────────────────────

export interface GjtResponse {
    /** true = judged correct, false = judged incorrect, null = the time ran out; absent = not reached yet. */
    judgements: Record<string, boolean | null>;
    corrections: Record<string, string>;
}

/** Reads a stored judgement answer; anything that is not that shape is an empty answer. */
export function parseGjtResponse(response: string): GjtResponse {
    const record = parseJsonRecord(response);
    // No prototype: an imported sentence id such as `constructor` or `__proto__` is an ordinary key.
    const judgements: Record<string, boolean | null> = Object.create(null);
    const rawJudgements = record.judgements;
    if (rawJudgements && typeof rawJudgements === 'object' && !Array.isArray(rawJudgements)) {
        for (const [id, value] of Object.entries(rawJudgements)) {
            if (typeof value === 'boolean' || value === null) judgements[id] = value;
        }
    }
    const corrections: Record<string, string> = Object.create(null);
    const rawCorrections = record.corrections;
    if (rawCorrections && typeof rawCorrections === 'object' && !Array.isArray(rawCorrections)) {
        for (const [id, value] of Object.entries(rawCorrections)) {
            if (typeof value === 'string') corrections[id] = value;
        }
    }
    return { judgements, corrections };
}

/** Items that can be scored: a sentence and a known verdict. */
export function scorableGjtItems(question: ScorableQuestion): (GjtItem & { grammatical: boolean })[] {
    return (question.gjtItems ?? []).filter(
        (item): item is GjtItem & { grammatical: boolean } =>
            typeof item.grammatical === 'boolean' && item.sentence.trim() !== ''
    );
}

/** The accepted rewrites that count for an item, empty for a sentence that needs none. */
function gjtCorrectionsFor(question: ScorableQuestion, item: GjtItem & { grammatical: boolean }): string[] {
    if (!question.gjtCorrect || item.grammatical) return [];
    return (item.corrections ?? []).filter((c) => c.trim() !== '');
}

export interface GjtItemMark {
    itemId: string;
    /** The judgement was right; a timeout or a skipped item is wrong, the usual timed-GJT convention. */
    judged: boolean;
    timedOut: boolean;
    /** null when the item has no correction step; otherwise whether the rewrite matched. */
    corrected: boolean | null;
    /** The rewrite failed the exact match but is close to one of the accepted rewrites. */
    nearMiss: boolean;
}

/** Judgement and correction per item. A rewrite only counts when the item was also judged incorrect. */
export function gjtItemMarks(question: ScorableQuestion, response: string): GjtItemMark[] {
    const { judgements, corrections } = parseGjtResponse(response);
    return scorableGjtItems(question).map((item) => {
        const given = judgements[item.id];
        const accepted = gjtCorrectionsFor(question, item);
        const text = (corrections[item.id] ?? '').trim();
        const wanted = accepted.length > 0;
        const corrected = wanted
            ? given === false && accepted.some((a) => answersMatch(a, text, question.answerTolerance))
            : null;
        return {
            itemId: item.id,
            judged: given === item.grammatical,
            timedOut: given === null,
            corrected,
            nearMiss: wanted && given === false && text !== '' && !corrected && isNearMiss(accepted, text),
        };
    });
}

/** Each item earns one share for the judgement and, with a correction step, one more for rewriting an ungrammatical sentence. */
export function scoreGjt(question: ScorableQuestion, response: string): number {
    const marks = gjtItemMarks(question, response);
    if (marks.length === 0) return 0;
    const total = marks.reduce((sum, mark) => sum + 1 + (mark.corrected === null ? 0 : 1), 0);
    const earned = marks.reduce((sum, mark) => sum + (mark.judged ? 1 : 0) + (mark.corrected ? 1 : 0), 0);
    if (question.partialCredit === false) return earned === total ? question.points : 0;
    return question.points * (earned / total);
}

/** A judgement test as a student receives it: the sentences alone, with no verdicts, rewrites or tags. */
export function stripGjtKey(items: unknown): { id: string; sentence: string }[] {
    if (!Array.isArray(items)) return [];
    return items.flatMap((item) => {
        if (!item || typeof item !== 'object') return [];
        const { id, sentence } = item as { id?: unknown; sentence?: unknown };
        return typeof id === 'string' && typeof sentence === 'string' ? [{ id, sentence }] : [];
    });
}

// ── Two-part (evidence-based selected response, two-tier) ────────────────────

/** The keys of a composite answer, in order: one JSON object with these fixed keys, never nested. */
export const TWO_PART_KEYS = ['a', 'b'] as const;
export type TwoPartKey = (typeof TWO_PART_KEYS)[number];

export interface TwoPartResponse {
    /** Option ids picked in part A. */
    a: string[];
    /** Option ids picked in part B (reason mode) or fragment indices (evidence mode). */
    b: (string | number)[];
}

function picks(value: unknown, kind: 'string' | 'number'): (string | number)[] {
    const list = Array.isArray(value) ? value : value === undefined || value === null || value === '' ? [] : [value];
    return list.filter((v) => typeof v === kind);
}

/** Bad JSON, a wrong shape or a missing part all read as nothing picked; never a throw. */
export function parseTwoPartResponse(question: Pick<ScorableQuestion, 'twoPart'>, response: string): TwoPartResponse {
    const record = parseJsonRecord(response);
    const evidence = question.twoPart?.b.mode === 'evidence';
    return {
        a: picks(record.a, 'string') as string[],
        b: picks(record.b, evidence ? 'number' : 'string'),
    };
}

function exactPick(picked: (string | number)[], correct: (string | number)[]): number {
    const chosen = new Set(picked);
    const key = new Set(correct);
    return chosen.size > 0 && chosen.size === key.size && [...chosen].every((v) => key.has(v)) ? 1 : 0;
}

function correctOptionIds(options: ScorableOption[] | undefined): string[] {
    return (options ?? []).filter((o) => o.isCorrect).map((o) => o.id);
}

/**
 * Credit per named part of a composite answer, 0..1: a part is right only when exactly the keyed
 * picks were made, as Evidence-Based Selected Response parts are marked.
 */
export function compositePartCorrectness(question: ScorableQuestion, response: string): Record<TwoPartKey, number> {
    const spec = question.twoPart;
    if (!spec) return { a: 0, b: 0 };
    const answer = parseTwoPartResponse(question, response);
    const bKey = spec.b.mode === 'evidence' ? (spec.b.hotTextCorrectIndices ?? []) : correctOptionIds(spec.b.options);
    return { a: exactPick(answer.a, correctOptionIds(spec.a.options)), b: exactPick(answer.b, bKey) };
}

export function twoPartWeight(spec: Pick<TwoPartSpec, 'partAWeight'>): number {
    const w = spec.partAWeight;
    return typeof w === 'number' && Number.isFinite(w) ? Math.min(1, Math.max(0, w)) : 0.5;
}

export function scoreTwoPart(question: ScorableQuestion, response: string): number {
    const spec = question.twoPart;
    if (!spec) return 0;
    const { a, b } = compositePartCorrectness(question, response);
    const w = twoPartWeight(spec);
    const share =
        spec.scoring === 'all-or-nothing'
            ? a * b
            : spec.scoring === 'independent'
              ? w * a + (1 - w) * b
              : a === 1
                ? w + (1 - w) * b
                : 0;
    return question.points * share;
}

function twoPartHasKey(spec: TwoPartSpec | undefined): boolean {
    if (!spec || correctOptionIds(spec.a.options).length === 0) return false;
    if (spec.b.mode === 'evidence') {
        const fragments = parseHotTextFragments(spec.b.hotTextPassage ?? '').filter((f) => f.type === 'fragment');
        return fragments.length > 0 && (spec.b.hotTextCorrectIndices ?? []).length > 0;
    }
    return correctOptionIds(spec.b.options).length > 0;
}

// ── Paradigm table ──────────────────────────────────────────────────────────

export interface ParadigmGap {
    rowId: string;
    columnId: string;
    /** The cell's key in the response record */
    key: string;
    accept: string[];
}

export function paradigmCellKey(rowId: string, columnId: string): string {
    return `${rowId}:${columnId}`;
}

/** Every cell the student fills in, row by row and left to right: each cell without a `given` value. */
export function paradigmGaps(question: Pick<ScorableQuestion, 'paradigmColumns' | 'paradigmRows'>): ParadigmGap[] {
    const columns = question.paradigmColumns ?? [];
    return (question.paradigmRows ?? []).flatMap((row) =>
        columns.flatMap((column) => {
            const cell = row.cells?.[column.id];
            if (cell?.given !== undefined) return [];
            const accept = (cell?.accept ?? []).map((a) => a.trim()).filter(Boolean);
            return [{ rowId: row.id, columnId: column.id, key: paradigmCellKey(row.id, column.id), accept }];
        })
    );
}

/**
 * A two-part item as a student receives it: no option says whether it is right and part B carries no
 * evidence key. Option feedback stays only when `keepFeedback` (practice mode, shown after hand-in).
 */
export function stripTwoPartKey(spec: unknown, keepFeedback = false): unknown {
    if (!spec || typeof spec !== 'object') return undefined;
    const safeOptions = (options: unknown) =>
        Array.isArray(options)
            ? options.map((option) => {
                  if (!option || typeof option !== 'object') return option;
                  const { isCorrect: _ic, feedback, ...rest } = option as Record<string, unknown>;
                  return keepFeedback && feedback !== undefined ? { ...rest, feedback } : rest;
              })
            : options;
    const { a, b, ...rest } = spec as { a?: Record<string, unknown>; b?: Record<string, unknown> };
    const { hotTextCorrectIndices: _hci, ...bRest } = b ?? {};
    return {
        ...rest,
        ...(a ? { a: { ...a, options: safeOptions(a.options) } } : {}),
        ...(b
            ? { b: { ...bRest, ...(bRest.options !== undefined ? { options: safeOptions(bRest.options) } : {}) } }
            : {}),
    };
}

/** A matrix's rows as a student may see them: id and text only, without either answer key. */
export function stripMatrixKey(rows: unknown): { id: string; text: string }[] {
    if (!Array.isArray(rows)) return [];
    return rows.flatMap((row) => {
        if (!row || typeof row !== 'object') return [];
        const { id, text } = row as { id?: unknown; text?: unknown };
        if (typeof id !== 'string') return [];
        return [{ id, text: typeof text === 'string' ? text : '' }];
    });
}
/**
 * The rows a student receives: given cells keep their text, every gap is an empty cell, so the
 * accepted answers never leave the server. Anything that is not a well-formed row is dropped.
 */
export function stripParadigmKey(rows: unknown): { id: string; cells: Record<string, { given?: string }> }[] {
    if (!Array.isArray(rows)) return [];
    return rows.flatMap((row) => {
        if (!row || typeof row !== 'object' || typeof (row as { id?: unknown }).id !== 'string') return [];
        const cells = (row as { cells?: unknown }).cells;
        const safe: Record<string, { given?: string }> = {};
        if (cells && typeof cells === 'object') {
            for (const [columnId, cell] of Object.entries(cells as Record<string, unknown>)) {
                const given = cell && typeof cell === 'object' ? (cell as { given?: unknown }).given : undefined;
                safe[columnId] = typeof given === 'string' ? { given } : {};
            }
        }
        return [{ id: (row as { id: string }).id, cells: safe }];
    });
}

function paradigmAnswer(answers: Record<string, unknown>, gap: ParadigmGap): string {
    const raw = answers[gap.key];
    return typeof raw === 'string' ? raw.trim() : '';
}

/** Per-gap correctness of a paradigm-table response, in `paradigmGaps` order. */
export function paradigmCellCorrectness(question: ScorableQuestion, response: string): boolean[] {
    const answers = parseJsonRecord(response);
    return paradigmGaps(question).map((gap) => {
        const given = paradigmAnswer(answers, gap);
        return !!given && gap.accept.some((a) => answersMatch(a, given, question.answerTolerance));
    });
}

/**
 * Auto-score a paradigm table. Per cell (default) each right gap earns its share; per row a row earns
 * its share only when every gap in it is right ("a verb only counts if all its forms are right").
 */
export function scoreParadigmTable(question: ScorableQuestion, response: string): number {
    const gaps = paradigmGaps(question);
    if (gaps.length === 0) return 0;
    const correct = paradigmCellCorrectness(question, response);
    if (question.paradigmScoring !== 'per-row') {
        return partialOrAll(question, correct.filter(Boolean).length, gaps.length);
    }
    const rows = new Map<string, boolean>();
    gaps.forEach((gap, i) => rows.set(gap.rowId, (rows.get(gap.rowId) ?? true) && correct[i]));
    const rowsRight = [...rows.values()].filter(Boolean).length;
    return partialOrAll(question, rowsRight, rows.size);
}

/** How each gap of a paradigm table was answered, in `paradigmGaps` order; a near miss is what sends it to the queue. */
export type ParadigmGapState = 'right' | 'wrong' | 'near-miss' | 'empty';

export function paradigmGapStates(question: ScorableQuestion, response: string): ParadigmGapState[] {
    const answers = parseJsonRecord(response);
    const correct = paradigmCellCorrectness(question, response);
    return paradigmGaps(question).map((gap, i) => {
        const given = paradigmAnswer(answers, gap);
        if (!given) return 'empty';
        if (correct[i]) return 'right';
        return isNearMiss(gap.accept, given) ? 'near-miss' : 'wrong';
    });
}

// ── Yes/No vocabulary checklist ─────────────────────────────────────────────

/** Above this share of "yes" on pseudowords the corrected score is not trusted (Meara's guidance). */
export const VOCAB_FALSE_ALARM_LIMIT = 0.25;

const BAND_ORDER = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

/** The student's yes/no per word id; accepts booleans and "yes"/"no". Anything else is unanswered. */
export function parseVocabPicks(response: string): Map<string, boolean> {
    const out = new Map<string, boolean>();
    for (const [id, raw] of Object.entries(parseJsonRecord(response))) {
        if (raw === true || raw === 'yes') out.set(id, true);
        else if (raw === false || raw === 'no') out.set(id, false);
    }
    return out;
}

export interface VocabBandResult {
    /** The CEFR band, or '' for real words without one. */
    band: string;
    realWords: number;
    hits: number;
    /** H: share of the band's real words answered "yes". */
    hitRate: number;
    /** max(0, H − F): the hit rate corrected for guessing. */
    score: number;
}

export type VocabDoubt = 'false-alarms' | 'all-yes' | 'all-no';

export interface VocabChecklistResult {
    bands: VocabBandResult[];
    pseudowords: number;
    falseAlarms: number;
    /** F: share of pseudowords answered "yes"; 0 when the list has none. */
    falseAlarmRate: number;
    answered: number;
    /** Mean of the band scores, 0–1. */
    score: number;
    /** Why the corrected score should not be trusted, if it should not. */
    doubt?: VocabDoubt;
}

/**
 * The Yes/No test (Meara & Buxton 1987): per band, the hit rate on real words minus the false-alarm
 * rate on pseudowords, floored at zero; the question scores the mean over bands. Unanswered words
 * count as "no".
 */
export function vocabChecklistResult(
    question: Pick<ScorableQuestion, 'vocabChecklistItems' | 'vocabFalseAlarmLimit'>,
    response: string
): VocabChecklistResult {
    const items = (question.vocabChecklistItems ?? []).filter((item) => item.word.trim() !== '');
    const picks = parseVocabPicks(response);
    const pseudo = items.filter((item) => item.pseudo);
    const falseAlarms = pseudo.filter((item) => picks.get(item.id) === true).length;
    const falseAlarmRate = pseudo.length > 0 ? falseAlarms / pseudo.length : 0;
    const byBand = new Map<string, { realWords: number; hits: number }>();
    for (const item of items) {
        if (item.pseudo) continue;
        const band = item.band ?? '';
        const entry = byBand.get(band) ?? { realWords: 0, hits: 0 };
        entry.realWords += 1;
        if (picks.get(item.id) === true) entry.hits += 1;
        byBand.set(band, entry);
    }
    const rank = (band: string) => (band === '' ? BAND_ORDER.length : BAND_ORDER.indexOf(band));
    const bands = [...byBand.entries()]
        .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
        .map(([band, { realWords, hits }]) => {
            const hitRate = hits / realWords;
            return { band, realWords, hits, hitRate, score: Math.max(0, hitRate - falseAlarmRate) };
        });
    const score = bands.length > 0 ? bands.reduce((sum, b) => sum + b.score, 0) / bands.length : 0;
    const answeredPicks = items.flatMap((item) => (picks.has(item.id) ? [picks.get(item.id)] : []));
    const limit = question.vocabFalseAlarmLimit ?? VOCAB_FALSE_ALARM_LIMIT;
    let doubt: VocabDoubt | undefined;
    if (pseudo.length > 0 && falseAlarmRate > limit) doubt = 'false-alarms';
    else if (answeredPicks.length >= 2 && answeredPicks.every((p) => p === true)) doubt = 'all-yes';
    else if (answeredPicks.length >= 2 && answeredPicks.every((p) => p === false)) doubt = 'all-no';
    return {
        bands,
        pseudowords: pseudo.length,
        falseAlarms,
        falseAlarmRate,
        answered: answeredPicks.length,
        score,
        ...(doubt ? { doubt } : {}),
    };
}

export function scoreVocabChecklist(question: ScorableQuestion, response: string): number {
    return question.points * vocabChecklistResult(question, response).score;
}

/** The words a student receives, in order: which ones are pseudowords, and their bands, stay on the server. */
export function stripVocabChecklistKey(items: unknown): { id: string; word: string }[] {
    if (!Array.isArray(items)) return [];
    return items.flatMap((item) => {
        if (!item || typeof item !== 'object') return [];
        const { id, word } = item as { id?: unknown; word?: unknown };
        if (typeof id !== 'string' || typeof word !== 'string') return [];
        return [{ id, word }];
    });
}

/**
 * An image-labelling item as a student receives it: each zone's place and description, without the label
 * that belongs on it or whether it is a target, and the labels to choose from as one alphabetical list.
 */
export function stripImageLabelKey(
    zones: unknown,
    distractors: unknown
): { imageLabelZones: Omit<ImageLabelZoneSpec, 'correctLabel' | 'isTarget'>[]; imageLabelLabels: string[] } {
    const valid = (Array.isArray(zones) ? zones : []).flatMap((zone): ImageLabelZoneSpec[] => {
        if (!zone || typeof zone !== 'object') return [];
        const { id, rect, correctLabel, altText } = zone as Partial<Record<keyof ImageLabelZoneSpec, unknown>>;
        if (typeof id !== 'string' || !rect || typeof rect !== 'object') return [];
        const { x, y, w, h } = rect as Partial<Record<keyof ImageLabelRect, unknown>>;
        if (![x, y, w, h].every((n) => typeof n === 'number' && Number.isFinite(n))) return [];
        return [
            {
                id,
                rect: { x: x as number, y: y as number, w: w as number, h: h as number },
                ...(typeof correctLabel === 'string' ? { correctLabel } : {}),
                ...(typeof altText === 'string' ? { altText } : {}),
            },
        ];
    });
    const extra = Array.isArray(distractors) ? distractors.filter((d): d is string => typeof d === 'string') : [];
    return {
        imageLabelZones: valid.map(({ id, rect, altText }) => ({
            id,
            rect,
            ...(altText !== undefined ? { altText } : {}),
        })),
        imageLabelLabels: imageLabelChoices({
            type: 'image-label',
            points: 0,
            prompt: '',
            imageLabelZones: valid,
            imageLabelDistractors: extra,
        }),
    };
}

// ── Read-aloud (oral reading fluency) ───────────────────────────────────────

export type MiscueCode = 'sub' | 'omit' | 'insert' | 'self-correct';

/** A teacher's mark on a read-aloud passage: on a word, or (insert) in the gap after it; -1 is before the first word. */
export interface ReadingMark {
    wordIndex: number;
    code: MiscueCode;
}

/** The CBM standard: one minute of reading. */
export const READ_ALOUD_DEFAULT_SECONDS = 60;

/** The passage's words as the student reads them and the teacher marks them, split on white space. */
export function readAloudWords(passage: string): string[] {
    return passage.split(/\s+/).filter(Boolean);
}

export type ReadingLevel = 'independent' | 'instructional' | 'frustration';

export interface ReadAloudMeasures {
    /** Words up to and including where the student stopped. */
    attempted: number;
    /** Substitutions, omissions and insertions within the attempted words; self-corrections are not errors. */
    errors: number;
    selfCorrections: number;
    correct: number;
    /** (attempted − errors) / attempted, 0–1. */
    accuracy: number;
    /** Words correct per minute; null without a reading time. */
    wcpm: number | null;
    /** The reading time the rate is over: the recording, capped at the time limit. */
    seconds: number;
    level: ReadingLevel;
}

/** Running-record bands (Clay): 95 % and up independent, 90–94 % instructional, below 90 % frustration. */
export function readingLevel(accuracy: number): ReadingLevel {
    if (accuracy >= 0.95) return 'independent';
    if (accuracy >= 0.9) return 'instructional';
    return 'frustration';
}

/**
 * Accuracy and words correct per minute from the teacher's miscue marks (CBM oral reading fluency).
 * `lastWordIndex` is where the student stopped (a timed reading); without it the whole passage counts.
 */
export function readAloudMeasures(
    passage: string,
    marks: readonly ReadingMark[],
    options: { lastWordIndex?: number; durationSec?: number; timeLimitSec?: number } = {}
): ReadAloudMeasures {
    const total = readAloudWords(passage).length;
    const last = Math.min(total - 1, options.lastWordIndex ?? total - 1);
    const attempted = Math.max(0, last + 1);
    const onWord = new Map<number, MiscueCode>();
    const inserts = new Set<number>();
    for (const mark of marks) {
        if (mark.code === 'insert') {
            if (mark.wordIndex >= -1 && mark.wordIndex < last) inserts.add(mark.wordIndex);
        } else if (mark.wordIndex >= 0 && mark.wordIndex <= last) {
            onWord.set(mark.wordIndex, mark.code);
        }
    }
    const codes = [...onWord.values()];
    const errors = codes.filter((code) => code === 'sub' || code === 'omit').length + inserts.size;
    const selfCorrections = codes.filter((code) => code === 'self-correct').length;
    const correct = Math.max(0, attempted - errors);
    const accuracy = attempted > 0 ? correct / attempted : 0;
    const limit = options.timeLimitSec ?? READ_ALOUD_DEFAULT_SECONDS;
    const duration = options.durationSec ?? 0;
    const seconds = duration > 0 ? Math.min(duration, limit > 0 ? limit : duration) : 0;
    return {
        attempted,
        errors,
        selfCorrections,
        correct,
        accuracy,
        wcpm: seconds > 0 ? (correct * 60) / seconds : null,
        seconds,
        level: readingLevel(accuracy),
    };
}

/** The accuracy share of the points: all for independent reading, half for instructional, none below. */
export function readAloudPoints(points: number, measures: ReadAloudMeasures): number {
    if (measures.attempted === 0) return 0;
    const share = { independent: 1, instructional: 0.5, frustration: 0 }[measures.level];
    return points * share;
}

// ── Auto-confirm verdict ────────────────────────────────────────────────────

export type AutoGradeReason =
    /** Type has no deterministic scorer (open, audio-response) or is only loosely matchable */
    | 'manual-type'
    /** The question carries no answer model to score against */
    | 'no-answer-model'
    /** Typed answer failed the exact match but is close to an accepted one — a human should look */
    | 'near-miss'
    /** Numeric response that is not a plain number (e.g. "3,5") */
    | 'unparseable'
    /** A required idea was matched right after a negating word ("not", "kein", "ne … pas"), so it may say the opposite */
    | 'negation'
    /** The answer was checked by a method too rough to settle it alone (e.g. a recording's automatic transcript) */
    | 'unreliable';

export interface AutoGradeVerdict {
    score: number;
    /** true = safe to treat the auto-score as the final mark without a teacher looking at it */
    confident: boolean;
    reason?: AutoGradeReason;
}

const LENIENT: AnswerTolerance = { punctuation: true, contractions: true, spelling: true, slips: true };

function levenshtein(a: string, b: string): number {
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        const row = [i];
        for (let j = 1; j <= b.length; j++) {
            row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        }
        prev = row;
    }
    return prev[b.length];
}

/** True when a response that failed exact matching still looks like it was meant to be one of the accepted answers. */
function isNearMiss(accepted: string[], response: string): boolean {
    const given = answerTokens(response, { punctuation: true });
    if (given.length === 0) return false;
    const givenText = given.join(' ');
    return accepted.some((answer) => {
        if (answersMatch(answer, response, LENIENT)) return true;
        const target = answerTokens(answer, { punctuation: true });
        if (target.length === 0) return false;
        const targetText = target.join(' ');
        if (Math.min(givenText.length, targetText.length) >= 4 && levenshtein(givenText, targetText) <= 2) return true;
        // "the cat" for "cat", or a whole sentence that contains the accepted answer
        const contains = (hay: string[], needle: string[]) => indexOfTokens(hay, needle, 0, {}) >= 0;
        return contains(given, target) || contains(target, given);
    });
}

/** A transcription is short, so one symbol off is the near miss; the prose length floors would let /kæt/ for /kɛt/ through. */
function isIpaNearMiss(accepted: string[], response: string): boolean {
    const given = response.replace(/\s+/g, '');
    if (given.length === 0) return false;
    return accepted.some((answer) => {
        const target = answer.replace(/\s+/g, '');
        return target.length > 0 && levenshtein(given, target) <= 1;
    });
}

const OPTION_TYPES = new Set([
    'vocab-checklist',
    'two-part',
    'multiple-choice',
    'multiple-response',
    'true-false',
    'matrix',
    'matching',
    'ordering',
    'categorize',
    'hot-text',
    'image-label',
    'cloze-dropdown',
    'cloze-bank',
]);

function acceptedAnswers(question: Pick<ScorableQuestion, 'expectedAnswers' | 'expectedAnswer'>): string[] {
    if (question.expectedAnswers?.length) return question.expectedAnswers;
    return question.expectedAnswer ? [question.expectedAnswer] : [];
}

function hasAnswerModel(question: ScorableQuestion): boolean {
    switch (question.type) {
        case 'multiple-choice':
        case 'multiple-response':
            return !!question.options?.some((o) => o.isCorrect);
        case 'true-false':
            return question.correctBoolean !== undefined;
        case 'matrix':
            return !!question.matrixRows?.length;
        case 'matching':
            return !!question.matchingPairs?.length;
        case 'ordering':
            return !!question.orderItems?.length;
        case 'categorize':
            return !!question.categorizeItems?.length;
        case 'hot-text':
            return question.hotTextCorrectIndices !== undefined && !!question.hotTextPassage;
        case 'rate-sample':
            return rateSampleMarks(question, '').length > 0;
        case 'grammaticality-judgement':
            return scorableGjtItems(question).length > 0;
        case 'number-line':
            return numberLineLength(question) > 0 && scorableNumberLineTargets(question).length > 0;
        case 'image-label': {
            const zones = question.imageLabelZones ?? [];
            if (zones.length === 0) return false;
            return question.imageLabelMode === 'hotspot'
                ? zones.some((zone) => zone.isTarget)
                : zones.every((zone) => !!zone.correctLabel?.trim());
        }
        case 'cloze-dropdown':
        case 'cloze-bank':
            return parseClozeGaps(question.prompt).length > 0;
        case 'numeric':
            return question.expectedNumericValue !== undefined;
        case 'short-answer':
            return !!(question.expectedAnswers?.length || question.expectedAnswer);
        case 'cloze': {
            const gaps = parseClozeGaps(question.prompt);
            return gaps.length > 0 && gaps.every((g) => g.alternatives.length > 0);
        }
        case 'key-word-transformation':
            return acceptedAnswers(question).some((a) => keyWordChunks(a).length > 0);
        case 'translation':
            return translationChunkSets(question).length > 0;
        case 'marking-points':
        case 'dictogloss':
            return usableMarkingPoints(question).length > 0;
        case 'two-part':
            return twoPartHasKey(question.twoPart);
        case 'vocab-checklist':
            return !!question.vocabChecklistItems?.some((item) => !item.pseudo && item.word.trim() !== '');
        case 'sentence-builder':
            return !!question.sentenceTargets?.length;
        case 'proofread':
            return parseProofPassage(question.proofPassage ?? '').errors.length > 0;
        case 'paradigm-table': {
            const gaps = paradigmGaps(question);
            return gaps.length > 0 && gaps.every((g) => g.accept.length > 0);
        }
        default:
            return false;
    }
}

/**
 * Whether an auto-score can stand as the final mark. Confident for option-style questions and numeric
 * answers that have an answer model, for short answers that match it or are clearly wrong, and for a
 * sentence builder in exactly the target order; not confident when there is no model, the type needs
 * human judgement, a typed answer is a near miss, or a sentence is only partly ordered.
 */
export function autoGradeVerdict(question: ScorableQuestion, response: string): AutoGradeVerdict {
    if (!isScoredType(question)) return { score: 0, confident: true };
    const score = autoScoreResponse(question, response);
    if (question.type === 'rate-sample') {
        if (!hasAnswerModel(question)) return { score, confident: false, reason: 'no-answer-model' };
        // The distance part is already scored; a written explanation is for a teacher to read.
        return question.rateSample?.explainCriterionId && parseRateSampleResponse(response).explanation.trim()
            ? { score, confident: false, reason: 'manual-type' }
            : { score, confident: true };
    }
    const isOption = OPTION_TYPES.has(question.type);
    const typed = [
        'short-answer',
        'numeric',
        'cloze',
        'key-word-transformation',
        'translation',
        'paradigm-table',
        'marking-points',
        'dictogloss',
        'number-line',
        'proofread',
        'grammaticality-judgement',
    ].includes(question.type);
    // Tile order is a deterministic check like an option pick, but a partial order is still a wrong sentence.
    const isTileOrder = question.type === 'sentence-builder';
    if (!isOption && !typed && !isTileOrder) {
        return { score, confident: false, reason: 'manual-type' };
    }
    const recorded = ['short-answer', 'key-word-transformation', 'translation', 'marking-points'].includes(
        question.type
    )
        ? partialAnswerPoints(question, response)
        : null;
    if (recorded !== null && score < question.points) return { score, confident: true };
    if (!hasAnswerModel(question)) return { score, confident: false, reason: 'no-answer-model' };

    if (question.type === 'short-answer' && score < question.points) {
        const nearMiss = question.ipaInput
            ? isIpaNearMiss(
                  acceptedAnswers(question).map((a) => ipaPrepared(question, a)),
                  ipaPrepared(question, response)
              )
            : isNearMiss(acceptedAnswers(question), response);
        if (nearMiss) return { score, confident: false, reason: 'near-miss' };
    }
    if (question.type === 'cloze') {
        const answers = parseJsonRecord(response);
        const correct = clozeGapCorrectness(question, response);
        // Over the limit is wrong by the rule, however close the words are: no teacher call needed.
        const over = clozeGapsOverLimit(question, response);
        const unsure = parseClozeGaps(question.prompt).some((gap) => {
            const raw = answers[gap.index];
            const given = typeof raw === 'string' ? raw.trim() : '';
            return (
                !!given &&
                !correct[gap.index] &&
                !over[gap.index] &&
                !recordedGapPartial(question, gap.index, given) &&
                isNearMiss(gap.alternatives, given)
            );
        });
        if (unsure) return { score, confident: false, reason: 'near-miss' };
    }
    if (question.type === 'proofread' && score < question.points && proofreadNeedsReview(question, response)) {
        return { score, confident: false, reason: 'near-miss' };
    }
    if (question.type === 'paradigm-table' && paradigmGapStates(question, response).includes('near-miss')) {
        return { score, confident: false, reason: 'near-miss' };
    }
    if (question.type === 'key-word-transformation' && score < question.points) {
        // Joining the sentences without the required linker is wrong by the rule, however close the rest is.
        if (isSentenceCombining(question) && !keyWordPresent(question, response)) return { score, confident: true };
        // Chunk-based partial credit is exactly the case a teacher wants to eyeball.
        const partial = score > 0;
        const accepted = acceptedAnswers(question).map((a) => keyWordChunks(a).join(' '));
        if (partial || isNearMiss(accepted, response)) return { score, confident: false, reason: 'near-miss' };
    }
    if (question.type === 'translation' && score < question.points) {
        // Some chunks found is a translation worded in a way the key may lack: a teacher decides.
        const accepted = translationChunkSets(question).map((chunks) => chunks.map((w) => w[0]).join(' '));
        if (score > 0 || isNearMiss(accepted, response)) return { score, confident: false, reason: 'near-miss' };
    }
    if (question.type === 'marking-points' || question.type === 'dictogloss') {
        const retold = question.type === 'dictogloss';
        const reason = markingPointsDoubt(question, retold ? dictoglossText(response) : response, retold);
        if (reason) return { score, confident: false, reason };
    }
    if (
        question.type === 'grammaticality-judgement' &&
        gjtItemMarks(question, response).some((mark) => mark.nearMiss)
    ) {
        return { score, confident: false, reason: 'near-miss' };
    }
    if (question.type === 'number-line' && numberLineMarks(question, response).some((mark) => mark.nearMiss)) {
        return { score, confident: false, reason: 'near-miss' };
    }
    if (question.type === 'vocab-checklist' && vocabChecklistResult(question, response).doubt) {
        return { score, confident: false, reason: 'unreliable' };
    }
    if (question.type === 'numeric' && response.trim() !== '' && Number.isNaN(Number(response.trim()))) {
        return { score, confident: false, reason: 'unparseable' };
    }
    if (isTileOrder && score > 0 && !isExactSentenceOrder(question, response)) {
        // Only an exactly ordered sentence settles itself; partial ordering credit — and full marks
        // assembled from a shorter accepted target — are a teacher's call.
        return { score, confident: false, reason: 'near-miss' };
    }
    return { score, confident: true };
}

/** Types that never carry points (a self-rating, a questionnaire item): always 0, never queued, never in statistics. */
export const UNSCORED_TYPES: ReadonlySet<string> = new Set(['can-do-rating', 'rating-scale']);

/** Types a teacher may leave at 0 points to ask something without marking it, like a reflection question. */
export const UNSCORED_CAPABLE_TYPES: ReadonlySet<string> = new Set(['open', 'audio-response']);

/**
 * Whether a question counts towards a score: false for an unscored type, and for an unscored-capable
 * type left at 0 points. Totals, item statistics, placement engines and the grading queue skip the rest.
 */
export function isScoredType(question: { type: string; points?: number }): boolean {
    if (UNSCORED_TYPES.has(question.type)) return false;
    return !(UNSCORED_CAPABLE_TYPES.has(question.type) && question.points === 0);
}

/** Open and unscored questions need no or manual points, so routing/staircase/generator logic must skip them. */
export function isAutoScorable<Q extends { type: string; points?: number }>(question: Q): boolean {
    return question.type !== 'open' && isScoredType(question);
}

/** How sure a student said they were of an answer: 1 unsure, 2 fairly sure, 3 sure. */
export type CertaintyLevel = 1 | 2 | 3;

export type ConfidenceMode = 'off' | 'report' | 'cbm';

/** Gardner-Medwin's certainty-based marks per level, on a scale where a sure correct answer is 3. */
export const CBM_MARKS: Readonly<Record<CertaintyLevel, { correct: number; wrong: number }>> = {
    1: { correct: 1, wrong: 0 },
    2: { correct: 2, wrong: -2 },
    3: { correct: 3, wrong: -6 },
};

/** Closed types with one deterministic verdict, the only ones a student rates their certainty on. */
export function supportsConfidence(question: { type: string; points?: number }): boolean {
    return (
        (OPTION_TYPES.has(question.type) || ['numeric', 'short-answer'].includes(question.type)) &&
        isScoredType(question)
    );
}

export function isCertaintyLevel(value: unknown): value is CertaintyLevel {
    return value === 1 || value === 2 || value === 3;
}

/**
 * The certainty-based mark for one final score: credit c = score / points moves linearly from the
 * level's wrong mark to its correct mark, and the result is put back on the question's own points
 * (a sure correct answer keeps full points). A blank answer stays 0, and an answer without a rating
 * counts as level 1, so leaving the picker alone never beats an honest rating.
 */
export function cbmScore(points: number, score: number, response: string, confidence?: number): number {
    if (points <= 0 || response.trim() === '') return 0;
    const marks = CBM_MARKS[isCertaintyLevel(confidence) ? confidence : 1];
    const credit = Math.min(1, Math.max(0, score / points));
    return (points * (marks.wrong + credit * (marks.correct - marks.wrong))) / 3;
}

/** Auto-score a raw response string against the question's correct-answer data, ignoring manual overrides. */
export function autoScoreResponse(question: ScorableQuestion, response: string): number {
    if (UNSCORED_TYPES.has(question.type)) return 0;
    switch (question.type) {
        case 'multiple-choice': {
            const selected = question.options?.find((o) => o.id === response);
            return selected?.isCorrect ? question.points : 0;
        }
        case 'multiple-response':
            return scoreMultipleResponse(question, response);
        case 'true-false':
            return response === String(question.correctBoolean ?? true) ? question.points : 0;
        case 'short-answer':
            return scoreShortAnswerExact(question, response) ?? 0;
        case 'numeric':
            return scoreNumeric(question, response) ?? 0;
        case 'cloze':
        case 'cloze-dropdown':
        case 'cloze-bank':
            return scoreCloze(question, response);
        case 'matrix':
            return scoreMatrix(question, response);
        case 'two-part':
            return scoreTwoPart(question, response);
        case 'vocab-checklist':
            return scoreVocabChecklist(question, response);
        case 'paradigm-table':
            return scoreParadigmTable(question, response);
        case 'error-correction':
            return scoreErrorCorrection(question, response);
        case 'proofread':
            return scoreProofread(question, response);
        case 'sentence-builder':
            return scoreSentenceBuilder(question, response);
        case 'key-word-transformation': {
            const chunked = scoreKeyWordTransformation(question, response);
            return chunked >= question.points ? chunked : (partialAnswerPoints(question, response) ?? chunked);
        }
        case 'translation': {
            const chunked = scoreTranslation(question, response);
            return chunked >= question.points ? chunked : (partialAnswerPoints(question, response) ?? chunked);
        }
        case 'marking-points': {
            const marked = scoreMarkingPoints(question, response);
            return marked >= question.points ? marked : (partialAnswerPoints(question, response) ?? marked);
        }
        case 'dictogloss':
            return scoreMarkingPoints(question, dictoglossText(response));
        case 'dictation':
            return scoreDictation(question, response);
        case 'matching':
            return scoreMatching(question, response);
        case 'ordering':
            return scoreOrdering(question, response);
        case 'categorize':
            return scoreCategorize(question, response);
        case 'hot-text':
            return scoreHotText(question, response);
        case 'image-label':
            return scoreImageLabel(question, response);
        case 'number-line':
            return scoreNumberLine(question, response);
        case 'rate-sample':
            return scoreRateSample(question, response);
        case 'grammaticality-judgement':
            return scoreGjt(question, response);
        default:
            return 0;
    }
}
