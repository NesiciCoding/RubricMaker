import React, { useState } from 'react';
import PageTour from '../components/Tour/PageTour';
import { usePageTourState } from '../hooks/usePageTourState';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, XCircle, Award, Languages, ShieldAlert, Clock, BookOpen, Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { TWO_PART_KEYS, twoPartSubQuestion, twoPartSubValue } from '../utils/twoPart';
import Topbar from '../components/Layout/Topbar';
import HelpPopover from '../components/ui/HelpPopover';
import { useStoreActions, useStoreSelector } from '../context/useStore';
import { useToast } from '../hooks/useToast';
import { useOwnOrSharedItem } from '../hooks/useSharedMaterials';
import { useDbStatus } from '../hooks/useDbStatus';
import { useCanGradeStudentWork } from '../hooks/useRosterScope';
import LastEditedNote from '../components/Grading/LastEditedNote';
import { SkeletonRow } from '../components/ui/Skeleton';
import {
    asksConfidence,
    calcTestMaxPoints,
    calcStudentTestRawPoints,
    calcTestPercentage,
    autoScoreResponse,
    confidenceModeOf,
    scoreTestAnswerInTest,
} from '../utils/testCalc';
import { scoreSectionPct } from '../utils/placementRouting';
import { clamp } from '../utils/clamp';
import { scoreStudentTest } from '../utils/studentTestScore';
import { estimatePlacement } from '../utils/placementResult';
import { isNumericNorm, normTierLabel, resolveTestGrade, resolveTestScale, testNorm } from '../utils/testGradingNorm';
import { stripHtmlTags } from '../utils/exportDataPrep';
import { renderClozeSegments, parseHotTextFragments } from '../utils/clozeParse';
import { formatGivenAnswer, matchingRightById } from '../utils/testAnswerText';
import { isAnonymousQuestion } from '../utils/ratingScale';
import { FROM_QUEUE_PARAM, returnPathFromParam } from '../utils/gradingQueue';
import {
    alignDictation,
    answersMatch,
    builderJoin,
    builderTargetText,
    clozeGapsOverLimit,
    gapAccepts,
    parseErrorPassage,
    translationChunkSets,
    usableMarkingPoints,
    matrixRowKey,
    parseMatrixPicks,
    eiPoints,
} from '@shared/testScoring';
import { calcTestTimeOnTask } from '../utils/proctorAggregator';
import { parseAudioResponse } from '../utils/audioResponseCode';
import { parseErrorPicks, parsePlacedWords } from '../utils/answerResponseParsers';
import RubricTaskScorer from '../components/Tests/RubricTaskScorer';
import ParadigmResponseTable from '../components/Tests/ParadigmResponseTable';
import TranslationChunkList from '../components/Tests/TranslationChunkList';
import VocabProfileTable from '../components/Tests/VocabProfileTable';
import ReadAloudMarker from '../components/Tests/ReadAloudMarker';
import DictoglossResult from '../components/Tests/DictoglossResult';
import ImageLabelResult from '../components/Tests/ImageLabelResult';
import NumberLineResult from '../components/Tests/NumberLineResult';
import EiMarker from '../components/Tests/EiMarker';
import RateSampleResult from '../components/Tests/RateSampleResult';
import GjtResult from '../components/Tests/GjtResult';
import MarkingPointsAnswer from '../components/Tests/MarkingPointsAnswer';
import CanDoCalibrationTable from '../components/Tests/CanDoCalibrationTable';
import ConfidenceResultsCard from '../components/Tests/ConfidenceResultsCard';
import OpenAnswerInsightsPanel from '../components/Tests/OpenAnswerInsightsPanel';
import { blankRubricEntries, rubricAnswerPoints } from '../utils/rubricTaskScoring';
import { resultsDraftChanged } from '../utils/resultsDraft';
import { useUnsavedChangesGuard } from '../hooks/useUnsavedChangesGuard';
import { questionTypeLabelKey } from '../utils/questionTypeKey';
import { buildReviewDeck } from '../utils/questionsToDeck';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import CommentBankModal from '../components/Comments/CommentBankModal';
import GrammarStandardsPanel from '../components/Grammar/GrammarStandardsPanel';
import type { TestAnswer, TestQuestion, ProctorEventType, CommentBankItem, Rubric, ScoreEntry } from '../types';

const isClozeType = (type: TestQuestion['type']) =>
    type === 'cloze' || type === 'cloze-dropdown' || type === 'cloze-bank';

/**
 * What the manual points field is about to save when the typed text does not say it.
 *
 * `handleSaveManualScore` clamps a typed mark to 0…max and turns anything unparseable into 0, which
 * used to happen with no explanation (#697). Only the cases that would actually change the mark get a
 * hint, so an untouched empty field stays quiet.
 */
function manualPointsHint(
    question: TestQuestion,
    typed: string,
    savedPoints: number | undefined
): { key: string; params: Record<string, number>; tone: 'muted' | 'warning' } | null {
    const trimmed = typed.trim();
    const saved = savedPoints ?? 0;
    if (trimmed === '') {
        // The field is a number input, so anything unparseable never reaches state as text — the only
        // way to type "nothing" is to clear it, and that records a 0.
        return saved !== 0 ? { key: 'tests.results.manual_points_empty_hint', params: {}, tone: 'muted' } : null;
    }
    const value = Number(trimmed);
    if (!Number.isFinite(value)) return null;
    const clamped = clamp(value, 0, question.points);
    if (clamped === value) return null;
    return {
        key: 'tests.results.manual_points_clamped',
        params: { max: question.points, saved: clamped },
        tone: 'warning',
    };
}

function isAutoScored(question: TestQuestion, answer: TestAnswer | undefined): boolean {
    if (!answer) return false;
    if (answer.pointsEarned !== undefined) return false;
    return (
        question.type === 'multiple-choice' ||
        question.type === 'multiple-response' ||
        question.type === 'true-false' ||
        question.type === 'cloze' ||
        question.type === 'cloze-dropdown' ||
        question.type === 'cloze-bank' ||
        question.type === 'matrix' ||
        question.type === 'paradigm-table' ||
        question.type === 'dictation' ||
        question.type === 'error-correction' ||
        question.type === 'proofread' ||
        question.type === 'sentence-builder' ||
        question.type === 'matching' ||
        question.type === 'ordering' ||
        question.type === 'categorize' ||
        question.type === 'hot-text' ||
        question.type === 'image-label' ||
        question.type === 'number-line' ||
        question.type === 'rate-sample' ||
        question.type === 'grammaticality-judgement' ||
        question.type === 'two-part' ||
        question.type === 'vocab-checklist' ||
        (question.type === 'short-answer' && !!question.expectedAnswer) ||
        (question.type === 'key-word-transformation' &&
            (!!question.expectedAnswers?.length || !!question.expectedAnswer)) ||
        (question.type === 'translation' && translationChunkSets(question).length > 0) ||
        ((question.type === 'marking-points' || question.type === 'dictogloss') &&
            usableMarkingPoints(question).length > 0) ||
        (question.type === 'numeric' && question.expectedNumericValue !== undefined)
    );
}

/** Certainty-based marks to two decimals with a sign, e.g. +2.67 or −6. */
function formatMarks(marks: number): string {
    const rounded = Math.round(marks * 100) / 100;
    return rounded > 0 ? `+${rounded}` : rounded < 0 ? `−${-rounded}` : '0';
}

function autoScore(question: TestQuestion, answer: TestAnswer | undefined): number {
    if (!answer) return 0;
    return autoScoreResponse(question, answer.response);
}

/** Renders a cloze prompt with each `{{...}}` gap shown as a blank placeholder. */
function promptPreview(question: TestQuestion): string {
    if (!isClozeType(question.type)) return stripHtmlTags(question.prompt);
    return renderClozeSegments(stripHtmlTags(question.prompt))
        .map((segment) => (segment.type === 'text' ? segment.text : '_____'))
        .join('');
}

function formatStudentResponse(
    question: TestQuestion,
    answer: TestAnswer | undefined,
    t: (key: string) => string
): React.ReactNode {
    const response = answer?.response;
    if (!response) return t('tests.results.no_response');
    if (isAnonymousQuestion(question)) return t('tests.results.anonymous_answer');
    if (question.type === 'rating-scale') return formatGivenAnswer(question, answer);
    if (question.type === 'vocab-checklist')
        return <VocabProfileTable question={question} response={response} showWords />;
    if (question.type === 'elicited-imitation') {
        return <EiMarker question={question} response={response} marks={answer?.eiMarks ?? {}} />;
    }
    if (question.type === 'read-aloud') {
        return (
            <ReadAloudMarker
                question={question}
                response={response}
                marks={answer?.readingMarks ?? []}
                lastWordIndex={answer?.lastWordIndex}
            />
        );
    }
    if (question.type === 'multiple-choice') {
        return question.options?.find((o) => o.id === response)?.text ?? t('tests.results.no_response');
    }
    if (question.type === 'multiple-response') {
        try {
            const selected = JSON.parse(response) as string[];
            if (selected.length === 0) return t('tests.results.no_response');
            const texts = selected
                .map((id) => question.options?.find((o) => o.id === id)?.text)
                .filter((text): text is string => !!text);
            return texts.length > 0 ? texts.join(', ') : t('tests.results.no_response');
        } catch {
            return t('tests.results.no_response');
        }
    }
    if (question.type === 'true-false') {
        const custom = response === 'true' ? question.trueLabel : question.falseLabel;
        return custom?.trim() || t(`tests.true_false_${response}`);
    }
    if (isClozeType(question.type)) {
        let answers: Record<string, string> = {};
        try {
            answers = JSON.parse(response) as Record<string, string>;
        } catch {
            answers = {};
        }
        const isDropdown = question.type === 'cloze-dropdown';
        const segments = renderClozeSegments(stripHtmlTags(question.prompt));
        if (!segments.some((s) => s.type === 'gap')) return t('tests.results.no_response');
        const overLimit = clozeGapsOverLimit(question, response);
        return (
            <>
                {segments.map((segment, i) => {
                    if (segment.type === 'text') return <span key={i}>{segment.text}</span>;
                    const gap = segment.gap;
                    const studentAnswer = (answers[gap.index] ?? '').trim();
                    const over = overLimit[gap.index] === true;
                    const correct = !over && gapAccepts(gap, studentAnswer, isDropdown, question.answerTolerance);
                    return (
                        <span
                            key={i}
                            style={{
                                fontWeight: 600,
                                textDecoration: 'underline',
                                color: !studentAnswer
                                    ? 'var(--text-muted)'
                                    : correct
                                      ? 'var(--green-text)'
                                      : 'var(--red-text)',
                            }}
                        >
                            {studentAnswer || '___'}
                            {over && (
                                <span style={{ fontWeight: 400, fontSize: '0.8em', marginLeft: 4 }}>
                                    ({t('tests.queue.gap_over_limit')})
                                </span>
                            )}
                        </span>
                    );
                })}
            </>
        );
    }
    if (question.type === 'paradigm-table') return <ParadigmResponseTable question={question} response={response} />;
    if (question.type === 'translation') return <TranslationChunkList question={question} response={response} />;
    if (question.type === 'marking-points') return <MarkingPointsAnswer question={question} response={response} />;
    if (question.type === 'dictogloss') return <DictoglossResult question={question} response={response} />;
    if (question.type === 'image-label') return <ImageLabelResult question={question} response={response} />;
    if (question.type === 'number-line') return <NumberLineResult question={question} response={response} />;
    if (question.type === 'rate-sample') return <RateSampleResult question={question} response={response} />;
    if (question.type === 'grammaticality-judgement') return <GjtResult question={question} response={response} />;
    if (question.type === 'matrix') {
        const rows = question.matrixRows ?? [];
        if (rows.length === 0) return t('tests.results.no_response');
        let answers: Record<string, string> = {};
        try {
            answers = JSON.parse(response) as Record<string, string>;
        } catch {
            answers = {};
        }
        const columnsById = new Map((question.matrixColumns ?? []).map((c) => [c.id, c]));
        if (question.matrixMultiSelect) {
            const picks = parseMatrixPicks(response);
            return (
                <>
                    {rows.map((row, i) => {
                        const key = new Set(matrixRowKey(row));
                        const ticked = (picks[row.id] ?? []).filter((id) => columnsById.has(id));
                        return (
                            <div key={row.id} data-matrix-row={row.id} style={{ marginTop: i === 0 ? 0 : 4 }}>
                                <span>{row.text}</span> →{' '}
                                {ticked.length === 0 ? (
                                    <span style={{ fontWeight: 600, color: 'var(--text-muted)' }}>___</span>
                                ) : (
                                    ticked.map((id, j) => (
                                        <React.Fragment key={id}>
                                            {j > 0 && ', '}
                                            <span
                                                style={{
                                                    fontWeight: 600,
                                                    color: key.has(id) ? 'var(--green-text)' : 'var(--red-text)',
                                                }}
                                            >
                                                {columnsById.get(id)?.text}
                                            </span>
                                        </React.Fragment>
                                    ))
                                )}
                            </div>
                        );
                    })}
                </>
            );
        }
        return (
            <>
                {rows.map((row, i) => {
                    const chosen = columnsById.get(answers[row.id]);
                    const correct = answers[row.id] === row.correctColumnId;
                    return (
                        <div key={row.id} style={{ marginTop: i === 0 ? 0 : 4 }}>
                            <span>{row.text}</span> →{' '}
                            <span
                                style={{
                                    fontWeight: 600,
                                    color: !chosen
                                        ? 'var(--text-muted)'
                                        : correct
                                          ? 'var(--green-text)'
                                          : 'var(--red-text)',
                                }}
                            >
                                {chosen?.text ?? '___'}
                            </span>
                        </div>
                    );
                })}
            </>
        );
    }
    if (question.type === 'matching') {
        const pairs = question.matchingPairs ?? [];
        if (pairs.length === 0) return t('tests.results.no_response');
        let answers: Record<string, string> = {};
        try {
            answers = JSON.parse(response) as Record<string, string>;
        } catch {
            answers = {};
        }
        const rightById = matchingRightById(question);
        return (
            <>
                {pairs.map((pair, i) => {
                    const chosenId = answers[pair.id];
                    const chosen = chosenId ? rightById.get(chosenId) : undefined;
                    const correct = chosenId === pair.id;
                    return (
                        <div key={pair.id} style={{ marginTop: i === 0 ? 0 : 4 }}>
                            <span>{pair.left}</span> →{' '}
                            <span
                                style={{
                                    fontWeight: 600,
                                    color: !chosen
                                        ? 'var(--text-muted)'
                                        : correct
                                          ? 'var(--green-text)'
                                          : 'var(--red-text)',
                                }}
                            >
                                {chosen ?? '___'}
                            </span>
                        </div>
                    );
                })}
            </>
        );
    }
    if (question.type === 'ordering') {
        const items = question.orderItems ?? [];
        if (items.length === 0) return t('tests.results.no_response');
        let order: string[];
        try {
            order = JSON.parse(response) as string[];
        } catch {
            order = [];
        }
        const itemsById = new Map(items.map((item) => [item.id, item]));
        return (
            <>
                {order.map((id, i) => (
                    <div key={id} style={{ marginTop: i === 0 ? 0 : 4 }}>
                        <span
                            style={{
                                fontWeight: 600,
                                color: items[i]?.id === id ? 'var(--green-text)' : 'var(--red-text)',
                            }}
                        >
                            {i + 1}. {itemsById.get(id)?.text}
                        </span>
                    </div>
                ))}
            </>
        );
    }
    if (question.type === 'categorize') {
        const items = question.categorizeItems ?? [];
        if (items.length === 0) return t('tests.results.no_response');
        let answers: Record<string, string> = {};
        try {
            answers = JSON.parse(response) as Record<string, string>;
        } catch {
            answers = {};
        }
        const categoriesById = new Map((question.categories ?? []).map((c) => [c.id, c]));
        return (
            <>
                {items.map((item, i) => {
                    const chosenId = answers[item.id];
                    const chosen = chosenId ? categoriesById.get(chosenId) : undefined;
                    const correct = chosenId === item.categoryId;
                    return (
                        <div key={item.id} style={{ marginTop: i === 0 ? 0 : 4 }}>
                            <span>{item.text}</span> →{' '}
                            <span
                                style={{
                                    fontWeight: 600,
                                    color: !chosen
                                        ? 'var(--text-muted)'
                                        : correct
                                          ? 'var(--green-text)'
                                          : 'var(--red-text)',
                                }}
                            >
                                {chosen?.label ?? '___'}
                            </span>
                        </div>
                    );
                })}
            </>
        );
    }
    if (question.type === 'error-correction') {
        const picks = parseErrorPicks(response);
        const tol = { ...question.answerTolerance, punctuation: true };
        return (
            <>
                {parseErrorPassage(question.errorPassage ?? '').map((segment, i) => {
                    if (segment.type === 'text') return <span key={i}>{segment.text}</span>;
                    const picked = segment.index in picks;
                    const typed = (picks[segment.index] ?? '').trim();
                    const isError = segment.corrections.length > 0;
                    if (!picked && !isError) return <span key={i}>{segment.text}</span>;
                    const fixed = segment.corrections.some((c) => answersMatch(c, typed, tol));
                    const color = isError && picked && fixed ? 'var(--green)' : 'var(--red)';
                    return (
                        <span key={i} style={{ fontWeight: 600, color }}>
                            <span style={{ textDecoration: picked ? 'line-through' : 'underline dotted' }}>
                                {segment.text}
                            </span>
                            {picked && typed ? ` → ${typed}` : ''}
                            {isError && !(picked && fixed) ? ` (${segment.corrections.join(' / ')})` : ''}
                        </span>
                    );
                })}
            </>
        );
    }
    if (question.type === 'sentence-builder') {
        const placed = parsePlacedWords(response);
        return (
            <>
                <div>{builderJoin(question, placed)}</div>
                <div className="text-muted" style={{ marginTop: 4 }}>
                    {(question.sentenceTargets ?? []).map((target) => builderTargetText(question, target)).join(' / ')}
                </div>
            </>
        );
    }
    if (question.type === 'dictation') {
        const { matched, target } = alignDictation(question, response);
        // Keep the teacher's own spelling and punctuation when each original word is one token;
        // otherwise (contractions, hyphens, stray symbols) show the normalised words the scorer compared.
        const original = (question.dictationText ?? '').trim().split(/\s+/).filter(Boolean);
        const words = original.length === matched.length ? original : target;
        return (
            <>
                <div>{response}</div>
                {words.length > 0 && (
                    <div style={{ marginTop: 4 }}>
                        {words.map((word, i) => (
                            <span
                                key={i}
                                style={{
                                    fontWeight: 600,
                                    color: matched[i] ? 'var(--green-text)' : 'var(--red-text)',
                                }}
                            >
                                {word}{' '}
                            </span>
                        ))}
                    </div>
                )}
            </>
        );
    }
    if (question.type === 'hot-text') {
        const segments = parseHotTextFragments(stripHtmlTags(question.hotTextPassage ?? ''));
        if (!segments.some((s) => s.type === 'fragment')) return t('tests.results.no_response');
        let selected: number[];
        try {
            selected = JSON.parse(response) as number[];
        } catch {
            selected = [];
        }
        const correctIndices = new Set(question.hotTextCorrectIndices ?? []);
        const selectedSet = new Set(selected);
        return (
            <>
                {segments.map((segment, i) => {
                    if (segment.type === 'text') return <span key={i}>{segment.text}</span>;
                    const isSelected = selectedSet.has(segment.index);
                    const isCorrect = correctIndices.has(segment.index);
                    const match = isSelected === isCorrect;
                    return (
                        <span
                            key={i}
                            style={{
                                margin: '0 2px',
                                padding: '1px 4px',
                                borderRadius: 4,
                                fontWeight: isSelected ? 600 : 400,
                                background: isSelected
                                    ? 'color-mix(in srgb, var(--accent) 20%, transparent)'
                                    : 'transparent',
                                color: match ? 'var(--green-text)' : 'var(--red-text)',
                                border: isSelected ? '1px solid var(--accent)' : '1px solid transparent',
                            }}
                        >
                            {segment.text}
                        </span>
                    );
                })}
            </>
        );
    }
    if (question.type === 'two-part') {
        return (
            <div style={{ display: 'grid', gap: 6 }}>
                {TWO_PART_KEYS.map((part) => {
                    const sub = twoPartSubQuestion(question, part);
                    const value = twoPartSubValue(question, response, part);
                    return (
                        <div key={part} data-two-part-result={part}>
                            <span className="text-muted text-xs" style={{ fontWeight: 600, marginRight: 6 }}>
                                {t(`tests.taking.two_part_${part}`)}
                            </span>
                            {formatStudentResponse(sub, value ? { questionId: sub.id, response: value } : undefined, t)}
                        </div>
                    );
                })}
            </div>
        );
    }
    if (question.type === 'audio-response') {
        const audio = parseAudioResponse(response);
        if (!audio) return t('tests.results.no_response');
        return <audio controls src={audio.dataUri} style={{ width: '100%', maxWidth: 360 }} />;
    }
    /* v8 ignore next -- provably dead: falsy responses return early above */
    return response || t('tests.results.no_response');
}

const PROCTOR_EVENT_TYPES: ProctorEventType[] = [
    'tab_switch',
    'copy',
    'paste',
    'cut',
    'battery',
    'heartbeat',
    'seb_status',
    'audio_play',
    'dictogloss_write',
];

export default function TestResultsPage() {
    const { t, i18n } = useTranslation();
    const lang = i18n.language.startsWith('nl') ? 'nl' : 'en';
    const tour = usePageTourState('tresults');
    const navigate = useNavigate();
    const { testId, studentTestId } = useParams<{ testId: string; studentTestId: string }>();
    const [searchParams] = useSearchParams();
    const returnTo = returnPathFromParam(searchParams.get(FROM_QUEUE_PARAM));
    const {
        students: allStudents,
        gradeScales,
        rubrics,
        tests,
        studentTests,
        settings,
        classes,
    } = useStoreSelector((s) => ({
        students: s.students,
        classes: s.classes,
        gradeScales: s.gradeScales,
        rubrics: s.rubrics,
        tests: s.tests,
        studentTests: s.studentTests,
        settings: s.settings,
    }));
    // The roster domain hooks filtered soft-deleted rows; archived students must not
    // resolve from a results route.
    const students = React.useMemo(() => allStudents.filter((s) => !s.archivedAt), [allStudents]);
    const { saveStudentTest, recordCommentBankUsage, addCommentBankItem, addFlashcardDeck } = useStoreActions();
    const { showToast } = useToast();
    const dbStatus = useDbStatus();
    const canEditStudentWork = useCanGradeStudentWork();

    const { item: test, loading: sharedLoading } = useOwnOrSharedItem(
        'test',
        testId,
        tests.find((tst) => tst.id === testId)
    );
    const studentTest = studentTests.find((st) => st.id === studentTestId && st.testId === testId);
    const student = students.find((s) => s.id === studentTest?.studentId);
    const testVersion = studentTest?.testVersion;
    // A class shared with me as "Can view": results are readable, but the server refuses changes.
    const readOnly = !canEditStudentWork(student?.classId);
    const isLateSubmission = !!test?.dueDate && !!studentTest?.submittedAt && studentTest.submittedAt > test.dueDate;

    const [drafts, setDrafts] = useState<
        Record<string, { pointsEarned: string; feedback: string; rubricEntries?: ScoreEntry[] }>
    >({});
    const [commentBankFor, setCommentBankFor] = useState<string | null>(null);
    const [savedCommentFor, setSavedCommentFor] = useState<string | null>(null);

    const sectionPath = studentTest?.sectionPath;
    const levelPath = studentTest?.levelPath;
    const score = test && studentTest ? scoreStudentTest(test, studentTest) : null;
    const staged = score?.staged ?? false;
    const isStaircase = score?.isStaircase ?? false;
    const scoredTest = score?.scoredTest ?? test;
    const allQuestions = scoredTest?.questions ?? [];
    const placementEstimate = test && studentTest ? estimatePlacement(test, studentTest) : null;
    const maxPoints = score?.maxPoints ?? (test ? calcTestMaxPoints(test) : 0);
    const pathQuestions = score?.pathQuestions ?? test?.questions ?? [];
    const pathQuestionIds = new Set(pathQuestions.map((q) => q.id));

    const answersById = new Map((studentTest?.answers ?? []).map((a) => [a.questionId, a]));
    const vocabAnswers = allQuestions.flatMap((question) => {
        const response = answersById.get(question.id)?.response;
        return question.type === 'vocab-checklist' && response ? [{ question, response }] : [];
    });
    const effectiveAnswers = pathQuestions.map((question) => ({
        question,
        answer: answersById.get(question.id),
    }));
    const missedEntries = effectiveAnswers.map(({ question, answer }) => ({
        question,
        pointsEarned: answer?.pointsEarned ?? autoScore(question, answer),
    }));

    function createReviewDeck() {
        const deck = buildReviewDeck(
            `${test?.name ?? ''} — ${student?.name ?? studentTest?.studentId ?? ''}`.trim(),
            missedEntries
        );
        if (!deck) {
            showToast(t('tests.review_deck_none'), 'info');
            return;
        }
        addFlashcardDeck(deck);
        showToast(t('tests.review_deck_created'), 'success', {
            action: { label: t('tests.review_deck_open'), onClick: () => navigate(`/flashcards/${deck.id}`) },
        });
    }

    const rawPoints = score?.rawPoints ?? 0;
    const adjustmentPoints = score?.adjustmentPoints ?? 0;
    const totalPoints = score?.totalPoints ?? 0;
    const percentage = score?.percentage ?? 0;

    const scale = test ? resolveTestScale(test, gradeScales, settings.defaultGradeScaleId) : null;
    const gradeResult =
        test && !studentTest?.absent && (scale || isNumericNorm(testNorm(test)))
            ? resolveTestGrade(test, {
                  points: totalPoints,
                  maxPoints,
                  percentage,
                  scale,
                  student,
                  cls: classes.find((c) => c.id === student?.classId),
              })
            : null;
    const gradeLabel = gradeResult?.alternatives
        ? gradeResult.alternatives
              .map((a) => `${a.grade ?? '—'} (${normTierLabel(a.tier, t('tests.norm.tier_all'))})`)
              .join(' · ')
        : (gradeResult?.label ?? null);
    const gradeColor = gradeResult?.color ?? '#6b7280';

    const standardsMap = new Map<
        string,
        { guid: string; description: string; statementNotation?: string; earned: number; max: number }
    >();
    for (const { question, answer } of effectiveAnswers) {
        const earned = answer?.pointsEarned ?? autoScore(question, answer);
        for (const std of question.linkedStandards ?? []) {
            const entry = standardsMap.get(std.guid) ?? {
                guid: std.guid,
                description: std.description,
                statementNotation: std.statementNotation,
                earned: 0,
                max: 0,
            };
            entry.earned += earned;
            entry.max += question.points;
            standardsMap.set(std.guid, entry);
        }
    }
    const standardsRollup = Array.from(standardsMap.values());

    const cefrMap = new Map<
        string,
        { descriptorId: string; level: string; skill: string; description: string; earned: number; max: number }
    >();
    for (const { question, answer } of effectiveAnswers) {
        const earned = answer?.pointsEarned ?? autoScore(question, answer);
        for (const desc of question.linkedCefrDescriptors ?? []) {
            const key = `${desc.descriptorId}-${desc.skill}`;
            const entry = cefrMap.get(key) ?? {
                descriptorId: desc.descriptorId,
                level: desc.level,
                skill: desc.skill,
                description: desc.descriptionEn,
                earned: 0,
                max: 0,
            };
            entry.earned += earned;
            entry.max += question.points;
            cefrMap.set(key, entry);
        }
    }
    const cefrRollup = Array.from(cefrMap.values());

    const eventCounts = new Map<ProctorEventType, number>();
    for (const ev of studentTest?.events ?? []) {
        eventCounts.set(ev.type, (eventCounts.get(ev.type) ?? 0) + 1);
    }

    const timeOnTask = test ? calcTestTimeOnTask(test, studentTests) : null;
    const studentTimeOnTask = timeOnTask?.perStudent.find((row) => row.studentId === studentTest?.studentId) ?? null;

    function getDraft(questionId: string, answer: TestAnswer | undefined) {
        return (
            drafts[questionId] ?? {
                pointsEarned: answer?.pointsEarned !== undefined ? String(answer.pointsEarned) : '',
                feedback: answer?.feedback ?? '',
            }
        );
    }

    /** The rubric that scores this question, when it has one this page can use (single-point rubrics have no levels to pick). */
    function rubricFor(question: TestQuestion, answer: TestAnswer | undefined): Rubric | undefined {
        if (!question.rubricId || (question.type !== 'open' && question.type !== 'audio-response')) return undefined;
        // A scored answer keeps the rubric it was scored with, so later edits to the live rubric can't move it.
        const live = (rubrics ?? []).find((r) => r.id === question.rubricId);
        const rubric = answer?.rubricEntries?.length
            ? (answer.rubricSnapshot ?? live)
            : (live ?? answer?.rubricSnapshot);
        return rubric && rubric.scoringMode !== 'single-point' ? rubric : undefined;
    }

    function updateDraft(
        questionId: string,
        answer: TestAnswer | undefined,
        patch: Partial<{ pointsEarned: string; feedback: string; rubricEntries: ScoreEntry[] }>
    ) {
        setDrafts((prev) => ({ ...prev, [questionId]: { ...getDraft(questionId, answer), ...patch } }));
    }

    function handleSaveAsComment(questionId: string, feedback: string) {
        const text = feedback.trim();
        if (!text) return;
        addCommentBankItem(text, []);
        setSavedCommentFor(questionId);
        setTimeout(() => setSavedCommentFor((cur) => (cur === questionId ? null : cur)), 2500);
    }

    function handleInsertComment(item: CommentBankItem) {
        const questionId = commentBankFor;
        if (!questionId) return;
        const answer = effectiveAnswers.find((ea) => ea.question.id === questionId)?.answer;
        const current = getDraft(questionId, answer).feedback;
        const next = current ? `${current}\n${item.text}` : item.text;
        updateDraft(questionId, answer, { feedback: next });
        recordCommentBankUsage(item.id);
        setCommentBankFor(null);
    }

    function handleSaveManualScore(question: TestQuestion) {
        /* v8 ignore next -- provably dead: the page early-returns when studentTest is missing */
        if (!studentTest) return;
        /* v8 ignore next -- the save button is disabled for a read-only class */
        if (readOnly) return;
        const existingAnswers = studentTest.answers;
        // calcStudentTestRawPoints dedups by keeping the *last* answer per questionId, so the
        // edit must target that same last occurrence — editing the first would silently be
        // ignored by scoring whenever duplicate entries exist for a question.
        let idx = -1;
        for (let i = existingAnswers.length - 1; i >= 0; i--) {
            if (existingAnswers[i].questionId === question.id) {
                idx = i;
                break;
            }
        }
        const draft = getDraft(question.id, idx >= 0 ? existingAnswers[idx] : undefined);
        const rubric = rubricFor(question, idx >= 0 ? existingAnswers[idx] : undefined);
        const rubricFields =
            rubric && draft.rubricEntries ? { rubricEntries: draft.rubricEntries, rubricSnapshot: rubric } : {};
        const eiMarks =
            question.type === 'elicited-imitation'
                ? ((idx >= 0 ? existingAnswers[idx].eiMarks : undefined) ?? {})
                : undefined;
        const pointsEarned =
            rubric && draft.rubricEntries
                ? rubricAnswerPoints(rubric, draft.rubricEntries, question.points)
                : clamp(eiMarks ? eiPoints(question, eiMarks) : Number(draft.pointsEarned) || 0, 0, question.points);
        const updatedAnswer: TestAnswer =
            idx >= 0
                ? { ...existingAnswers[idx], pointsEarned, feedback: draft.feedback, ...rubricFields }
                : { questionId: question.id, response: '', pointsEarned, feedback: draft.feedback, ...rubricFields };
        const nextAnswers =
            idx >= 0
                ? existingAnswers.map((a, i) => (i === idx ? updatedAnswer : a))
                : [...existingAnswers, updatedAnswer];
        const scopedAnswers =
            staged || isStaircase ? nextAnswers.filter((a) => pathQuestionIds.has(a.questionId)) : nextAnswers;
        /* v8 ignore next -- provably dead: scoredTest is always truthy when studentTest exists */
        const nextRaw = scoredTest ? calcStudentTestRawPoints(scoredTest, scopedAnswers) : 0;
        saveStudentTest({
            ...studentTest,
            // The server stamps lastEditedBy too (migration 096); stamping it here keeps the note
            // right before the next hydrate.
            ...(dbStatus.isConnected && dbStatus.userId ? { lastEditedBy: dbStatus.userId } : {}),
            answers: nextAnswers,
            rawTotalPoints: nextRaw,
            status: studentTest.status === 'submitted' ? 'graded' : studentTest.status,
            gradedAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
        });
    }

    const hasUnsavedEdits = effectiveAnswers.some(({ question, answer }) => {
        const draft = drafts[question.id];
        return !!draft && resultsDraftChanged(question, answer, draft, rubricFor(question, answer));
    });
    const { dialogProps: unsavedDialogProps } = useUnsavedChangesGuard(hasUnsavedEdits && !readOnly);

    if (!test && sharedLoading) {
        return (
            <>
                <Topbar title={t('tests.results.title')} />
                <div className="page-content fade-in" aria-busy="true">
                    <SkeletonRow />
                    <SkeletonRow />
                </div>
            </>
        );
    }
    if (!test || !studentTest) {
        return (
            <>
                <Topbar title={t('tests.results.title')} />
                <div className="page-content fade-in">
                    <p className="text-muted">{t('tests.results.not_found')}</p>
                    <button className="btn btn-secondary btn-sm" onClick={() => navigate('/tests')}>
                        <ArrowLeft size={14} /> {t('tests.back_to_list')}
                    </button>
                </div>
            </>
        );
    }

    return (
        <>
            <PageTour {...tour.tourProps} />
            <Topbar
                title={t('tests.results.title')}
                actions={
                    <>
                        <button className="btn btn-ghost btn-sm" onClick={tour.start}>
                            {t('tutorial.page_tour_button')}
                        </button>
                        <button
                            className="btn btn-secondary btn-sm"
                            onClick={createReviewDeck}
                            disabled={missedEntries.every((entry) => entry.pointsEarned >= entry.question.points)}
                        >
                            <BookOpen size={14} /> {t('tests.review_deck_button')}
                        </button>
                        <button
                            className="btn btn-secondary btn-sm"
                            onClick={() => navigate(`/tests/${testId}/grade?view=student`)}
                        >
                            {t('tests.scoreSheet.grade_queue_action')}
                        </button>
                        <button
                            className="btn btn-secondary btn-sm"
                            onClick={() => navigate(`/tests/${testId}/scores`)}
                        >
                            {t('tests.scoreSheet.title')}
                        </button>
                        {student && (
                            <button
                                className="btn btn-secondary btn-sm"
                                onClick={() => navigate(`/students/${student.id}`)}
                            >
                                {student.name}
                            </button>
                        )}
                        <button className="btn btn-secondary btn-sm" onClick={() => navigate(returnTo ?? '/tests')}>
                            <ArrowLeft size={14} /> {returnTo ? t('common.back') : t('tests.back_to_list')}
                        </button>
                    </>
                }
            />
            <div className="page-content fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div data-tour="tr-summary" className="card">
                    <h2 style={{ margin: '0 0 4px' }}>{test.name}</h2>
                    {dbStatus.isConnected && (
                        <LastEditedNote
                            editorId={studentTest.lastEditedBy}
                            currentUserId={dbStatus.userId}
                            at={studentTest.updatedAt ?? studentTest.gradedAt}
                        />
                    )}
                    {readOnly && (
                        <p role="status" className="text-muted text-xs" style={{ margin: '0 0 12px' }}>
                            {t('gradeStudent.view_only_class')}
                        </p>
                    )}
                    <p className="text-muted text-sm" style={{ margin: '0 0 14px' }}>
                        {t('tests.results.student_label')}: {student?.name ?? studentTest.studentId}
                        {testVersion && (
                            <span className="badge" style={{ marginLeft: 8 }}>
                                {t('tests.versioning_badge', { version: testVersion })}
                            </span>
                        )}
                        {isLateSubmission && (
                            <span
                                className="badge badge-red"
                                style={{ marginLeft: 8, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                            >
                                <Clock size={12} /> {t('tests.results.late_submission')}
                            </span>
                        )}
                        {student?.readAloudAccommodation && (
                            <span
                                className="badge"
                                title={t('tests.results.read_aloud_used_hint')}
                                style={{ marginLeft: 8, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                            >
                                <Languages size={12} /> {t('tests.results.read_aloud_used')}
                            </span>
                        )}
                        {student?.timeAccommodation &&
                            pathQuestions.some(
                                (q) => q.type === 'grammaticality-judgement' && (q.gjtSecondsPerItem ?? 0) > 0
                            ) && (
                                <span
                                    className="badge"
                                    title={t('tests.results.time_accommodation_hint')}
                                    style={{ marginLeft: 8, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                                >
                                    <Clock size={12} />{' '}
                                    {t(`tests.results.time_accommodation_${student.timeAccommodation}`)}
                                </span>
                            )}
                    </p>
                    {maxPoints <= 0 && (
                        <p className="text-muted" style={{ margin: 0 }} data-testid="no-score">
                            {t('tests.results.no_score')}
                        </p>
                    )}
                    <div
                        style={{
                            display: maxPoints <= 0 ? 'none' : 'flex',
                            gap: 20,
                            flexWrap: 'wrap',
                            alignItems: 'flex-end',
                        }}
                    >
                        <div>
                            <div className="text-muted text-xs">{t('tests.results.total_points')}</div>
                            <div style={{ fontSize: '1.5rem', fontWeight: 700 }}>
                                {totalPoints.toFixed(2)} / {maxPoints}
                            </div>
                            {adjustmentPoints !== 0 && (
                                <div className="text-muted text-xs">
                                    {t('tests.results.raw_points')}: {rawPoints.toFixed(2)} (
                                    {adjustmentPoints > 0 ? '+' : ''}
                                    {adjustmentPoints.toFixed(2)} {t('tests.results.adjustment_label')})
                                </div>
                            )}
                        </div>
                        <div>
                            <div className="text-muted text-xs">{t('tests.results.percentage')}</div>
                            <div style={{ fontSize: '1.5rem', fontWeight: 700 }}>{percentage.toFixed(1)}%</div>
                        </div>
                        {gradeLabel && (
                            <div>
                                <div className="text-muted text-xs">{t('tests.results.grade')}</div>
                                <div style={{ fontSize: '1.5rem', fontWeight: 700, color: gradeColor }}>
                                    {gradeLabel}
                                </div>
                            </div>
                        )}
                    </div>
                </div>

                {scoredTest && <CanDoCalibrationTable test={scoredTest} studentTest={studentTest} />}
                {scoredTest && <ConfidenceResultsCard test={scoredTest} studentTest={studentTest} />}

                {staged && sectionPath && (
                    <div className="card">
                        <h3 style={{ margin: '0 0 12px' }}>{t('tests.results.placement_path_title')}</h3>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            {sectionPath.map((sectionId, i) => {
                                const section = test.sections?.find((s) => s.id === sectionId);
                                const pct = scoreSectionPct(test, sectionId, studentTest.answers);
                                return (
                                    <div
                                        key={`${sectionId}-${i}`}
                                        style={{
                                            display: 'flex',
                                            justifyContent: 'space-between',
                                            gap: 12,
                                            fontSize: '0.85rem',
                                        }}
                                    >
                                        <span>
                                            {t('tests.results.placement_path_step', { number: i + 1 })}{' '}
                                            {section?.title ?? sectionId}
                                            {section?.cefrLevel ? ` (${section.cefrLevel})` : ''}
                                        </span>
                                        <span style={{ fontWeight: 700 }}>{pct.toFixed(0)}%</span>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}

                {vocabAnswers.length > 0 && (
                    <div className="card" data-vocab-placement>
                        <h3 style={{ margin: '0 0 4px' }}>{t('tests.results.vocab_placement_title')}</h3>
                        <p className="text-muted text-xs" style={{ margin: '0 0 10px' }}>
                            {t('tests.results.vocab_placement_note')}
                        </p>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24 }}>
                            {vocabAnswers.map(({ question, response }) => (
                                <VocabProfileTable key={question.id} question={question} response={response} />
                            ))}
                        </div>
                    </div>
                )}

                {isStaircase && levelPath && (
                    <div className="card">
                        <h3 style={{ margin: '0 0 12px' }}>{t('tests.results.placement_path_title')}</h3>
                        {placementEstimate && (
                            <p style={{ margin: '0 0 12px', fontWeight: 600 }}>
                                {t('tests.results.placement_estimate', { level: placementEstimate.level })}{' '}
                                <span className="badge">{t('cefrOverview.placement_badge')}</span>
                            </p>
                        )}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            {levelPath.map((step, i) => {
                                const q = allQuestions.find((qq) => qq.id === step.questionId);
                                return (
                                    <div
                                        key={`${step.questionId}-${i}`}
                                        style={{
                                            display: 'flex',
                                            justifyContent: 'space-between',
                                            gap: 12,
                                            fontSize: '0.85rem',
                                        }}
                                    >
                                        <span>
                                            {t('tests.results.placement_path_step', { number: i + 1 })} {step.level}
                                            {q ? ` — ${promptPreview(q)}` : ''}
                                            {step.overridden && (
                                                <span
                                                    className="badge"
                                                    style={{ marginLeft: 6 }}
                                                    title={t('tests.results.placement_overridden_tooltip', {
                                                        direction: t(`tests.monitor.nudge_${step.overridden}_button`),
                                                    })}
                                                >
                                                    {step.overridden === 'up' ? '▲' : '▼'}{' '}
                                                    {t('tests.results.placement_overridden_label')}
                                                </span>
                                            )}
                                        </span>
                                        <span style={{ fontWeight: 700 }}>{step.correct ? 100 : 0}%</span>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}

                <div data-tour="tr-integrity" className="card">
                    <h3 style={{ margin: '0 0 12px' }}>
                        <ShieldAlert size={16} style={{ marginRight: 6, verticalAlign: 'middle' }} />
                        {t('tests.results.integrity_title')}
                        <HelpPopover title={t('help.proctoring_title')}>{t('help.proctoring_body')}</HelpPopover>
                    </h3>
                    {studentTimeOnTask && (
                        <p
                            className="text-muted text-sm"
                            style={{ margin: '0 0 12px', display: 'flex', alignItems: 'center', gap: 6 }}
                        >
                            <Clock size={14} />
                            {t('tests.results.time_on_task', {
                                minutes: studentTimeOnTask.durationMinutes.toFixed(0),
                                /* v8 ignore next -- provably dead: calcTestTimeOnTask always sets averageMinutes */
                                average: (timeOnTask?.averageMinutes ?? 0).toFixed(0),
                            })}
                            {studentTimeOnTask.isOutlier && (
                                <span className="badge badge-yellow">{t('tests.results.time_on_task_outlier')}</span>
                            )}
                        </p>
                    )}
                    {(studentTest.events ?? []).length === 0 ? (
                        <p className="text-muted text-sm" style={{ margin: 0 }}>
                            {t('tests.results.integrity_no_events')}
                        </p>
                    ) : (
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            {PROCTOR_EVENT_TYPES.filter((evType) => (eventCounts.get(evType) ?? 0) > 0).map(
                                (evType) => (
                                    <span key={evType} className="badge badge-yellow">
                                        {t(`tests.results.event_type_${evType}`)}: {eventCounts.get(evType)}
                                    </span>
                                )
                            )}
                        </div>
                    )}
                </div>

                <div data-tour="tr-questions" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {effectiveAnswers.map(({ question, answer }, index) => {
                        const autoScored = isAutoScored(question, answer);
                        const earned = answer?.pointsEarned ?? autoScore(question, answer);
                        const isCorrect = autoScored && earned === question.points;
                        const draft = getDraft(question.id, answer);
                        const rubric = rubricFor(question, answer);
                        const allowManual =
                            question.type === 'open' ||
                            question.type === 'short-answer' ||
                            question.type === 'key-word-transformation' ||
                            question.type === 'translation' ||
                            question.type === 'marking-points' ||
                            question.type === 'numeric' ||
                            question.type === 'multiple-choice' ||
                            question.type === 'multiple-response' ||
                            question.type === 'true-false' ||
                            question.type === 'cloze' ||
                            question.type === 'cloze-dropdown' ||
                            question.type === 'cloze-bank' ||
                            question.type === 'matrix' ||
                            question.type === 'paradigm-table' ||
                            question.type === 'dictation' ||
                            question.type === 'error-correction' ||
                            question.type === 'proofread' ||
                            question.type === 'sentence-builder' ||
                            question.type === 'matching' ||
                            question.type === 'ordering' ||
                            question.type === 'categorize' ||
                            question.type === 'hot-text' ||
                            question.type === 'image-label' ||
                            question.type === 'number-line' ||
                            question.type === 'rate-sample' ||
                            question.type === 'grammaticality-judgement' ||
                            question.type === 'two-part' ||
                            question.type === 'vocab-checklist' ||
                            question.type === 'read-aloud' ||
                            question.type === 'elicited-imitation' ||
                            question.type === 'dictogloss' ||
                            question.type === 'audio-response';

                        return (
                            <div className="card" key={question.id}>
                                <div
                                    style={{
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        gap: 12,
                                        marginBottom: 8,
                                    }}
                                >
                                    <div style={{ flex: 1 }}>
                                        <div className="text-muted text-xs">
                                            {t('tests.question_number', { number: index + 1 })} ·{' '}
                                            {t(questionTypeLabelKey(question.type))} ·{' '}
                                            {t('tests.points_total', { count: question.points })}
                                        </div>
                                        <div style={{ fontWeight: 600, marginTop: 4 }}>{promptPreview(question)}</div>
                                    </div>
                                    {autoScored &&
                                        (isCorrect ? (
                                            <CheckCircle2
                                                size={20}
                                                style={{ color: 'var(--green-text)', flexShrink: 0 }}
                                            />
                                        ) : (
                                            <XCircle size={20} style={{ color: 'var(--red-text)', flexShrink: 0 }} />
                                        ))}
                                </div>

                                <div style={{ marginBottom: 8 }}>
                                    <div className="text-muted text-xs">{t('tests.results.student_response')}</div>
                                    <div
                                        style={{
                                            background: 'var(--bg-elevated)',
                                            borderRadius: 6,
                                            padding: '8px 10px',
                                            fontSize: '0.9rem',
                                            whiteSpace: 'pre-wrap',
                                        }}
                                    >
                                        {formatStudentResponse(question, answer, t)}
                                    </div>
                                </div>

                                {question.type === 'open' && answer?.response && (
                                    <OpenAnswerInsightsPanel
                                        text={stripHtmlTags(answer.response)}
                                        targetLevel={
                                            test.cefrTargetLevel ??
                                            test.sections?.find((sec) => sec.id === question.sectionId)?.cefrLevel
                                        }
                                        vocabularyItems={rubric?.vocabularyItems}
                                    />
                                )}

                                {autoScored && (
                                    <div className="text-sm" style={{ marginBottom: 8 }}>
                                        {t('tests.results.auto_scored', { earned, points: question.points })}
                                    </div>
                                )}

                                {answer?.response.trim() && asksConfidence(test, question) && (
                                    <div
                                        className="text-sm"
                                        data-testid="answer-confidence"
                                        style={{ marginBottom: 8 }}
                                    >
                                        {t('tests.results.answer_confidence', {
                                            level: t(`tests.taking.confidence_${answer.confidence ?? 1}`),
                                        })}
                                        {confidenceModeOf(test) === 'cbm' &&
                                            ` · ${t('tests.results.answer_cbm_marks', {
                                                marks: formatMarks(scoreTestAnswerInTest(test, question, answer)),
                                            })}`}
                                    </div>
                                )}

                                {allowManual && (
                                    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                                        {rubric && (
                                            <RubricTaskScorer
                                                rubric={rubric}
                                                questionPoints={question.points}
                                                entries={
                                                    draft.rubricEntries ??
                                                    answer?.rubricEntries ??
                                                    blankRubricEntries(rubric)
                                                }
                                                onChange={(rubricEntries) =>
                                                    updateDraft(question.id, answer, { rubricEntries })
                                                }
                                            />
                                        )}
                                        {!rubric &&
                                            (() => {
                                                const hint = manualPointsHint(
                                                    question,
                                                    draft.pointsEarned,
                                                    answer?.pointsEarned
                                                );
                                                return (
                                                    <div className="form-group" style={{ marginBottom: 0 }}>
                                                        <label htmlFor={`points-${question.id}`}>
                                                            {t('tests.results.manual_points_label')}
                                                        </label>
                                                        <input
                                                            id={`points-${question.id}`}
                                                            type="number"
                                                            min={0}
                                                            max={question.points}
                                                            value={draft.pointsEarned}
                                                            readOnly={question.type === 'elicited-imitation'}
                                                            onChange={(e) =>
                                                                updateDraft(question.id, answer, {
                                                                    pointsEarned: e.target.value,
                                                                })
                                                            }
                                                            aria-describedby={
                                                                hint ? `points-hint-${question.id}` : undefined
                                                            }
                                                            style={{ width: 90 }}
                                                        />
                                                        {hint && (
                                                            <div
                                                                id={`points-hint-${question.id}`}
                                                                role="status"
                                                                className="text-xs"
                                                                style={{
                                                                    color:
                                                                        hint.tone === 'warning'
                                                                            ? 'var(--warning, #b45309)'
                                                                            : 'var(--text-muted)',
                                                                    marginTop: 4,
                                                                    maxWidth: 220,
                                                                }}
                                                            >
                                                                {t(hint.key, hint.params)}
                                                            </div>
                                                        )}
                                                    </div>
                                                );
                                            })()}
                                        <div className="form-group" style={{ marginBottom: 0, flex: '1 1 240px' }}>
                                            <label htmlFor={`feedback-${question.id}`}>
                                                {t('tests.results.feedback_label')}
                                            </label>
                                            <textarea
                                                id={`feedback-${question.id}`}
                                                rows={2}
                                                value={draft.feedback}
                                                onChange={(e) => {
                                                    updateDraft(question.id, answer, { feedback: e.target.value });
                                                    setSavedCommentFor((cur) => (cur === question.id ? null : cur));
                                                }}
                                                placeholder={t('tests.results.feedback_placeholder')}
                                            />
                                            <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                                                <button
                                                    type="button"
                                                    className="btn btn-secondary btn-sm"
                                                    onClick={() => setCommentBankFor(question.id)}
                                                >
                                                    <BookOpen size={13} /> {t('tests.results.insert_comment')}
                                                </button>
                                                <button
                                                    type="button"
                                                    className="btn btn-ghost btn-sm"
                                                    disabled={!draft.feedback.trim()}
                                                    onClick={() => handleSaveAsComment(question.id, draft.feedback)}
                                                >
                                                    {savedCommentFor === question.id ? (
                                                        <>
                                                            <Check size={13} /> {t('tests.results.comment_saved')}
                                                        </>
                                                    ) : (
                                                        t('tests.results.save_as_comment')
                                                    )}
                                                </button>
                                            </div>
                                        </div>
                                        <button
                                            className="btn btn-primary btn-sm"
                                            onClick={() => handleSaveManualScore(question)}
                                            disabled={readOnly}
                                            title={readOnly ? t('gradeStudent.view_only_class') : undefined}
                                        >
                                            {t('tests.results.save_score')}
                                        </button>
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>

                {standardsRollup.length > 0 && (
                    <div className="card">
                        <h3 style={{ margin: '0 0 12px' }}>
                            <Award size={16} style={{ marginRight: 6, verticalAlign: 'middle' }} />
                            {t('tests.results.standards_rollup_title')}
                        </h3>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            {standardsRollup.map((row) => (
                                <div
                                    key={row.guid}
                                    style={{
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        gap: 12,
                                        fontSize: '0.85rem',
                                    }}
                                >
                                    <span>{row.statementNotation ?? row.description}</span>
                                    <span style={{ fontWeight: 700 }}>
                                        {row.earned.toFixed(2)} / {row.max} (
                                        {calcTestPercentage(row.earned, row.max).toFixed(0)}%)
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {cefrRollup.length > 0 && (
                    <div className="card">
                        <h3 style={{ margin: '0 0 12px' }}>
                            <Languages size={16} style={{ marginRight: 6, verticalAlign: 'middle' }} />
                            {t('tests.results.cefr_rollup_title')}
                        </h3>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            {cefrRollup.map((row) => (
                                <div
                                    key={`${row.descriptorId}-${row.skill}`}
                                    style={{
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        gap: 12,
                                        fontSize: '0.85rem',
                                    }}
                                >
                                    <span>
                                        <span className="badge badge-blue" style={{ marginRight: 6 }}>
                                            {row.level}
                                        </span>
                                        {row.description}
                                    </span>
                                    <span style={{ fontWeight: 700 }}>
                                        {row.earned.toFixed(2)} / {row.max} (
                                        {calcTestPercentage(row.earned, row.max).toFixed(0)}%)
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>
                )}
                <GrammarStandardsPanel
                    test={test}
                    studentTests={studentTests}
                    students={students}
                    lang={lang}
                    focusStudentId={studentTest?.studentId}
                    onOpenBuilder={() => navigate(`/tests/${test.id}`)}
                />
            </div>
            {commentBankFor && (
                <CommentBankModal onClose={() => setCommentBankFor(null)} onSelect={handleInsertComment} />
            )}
            <ConfirmDialog {...unsavedDialogProps} />
        </>
    );
}
