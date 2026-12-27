import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { Link, useParams, useNavigate, useSearchParams } from 'react-router-dom';
import {
    ArrowLeft,
    Save,
    Eye,
    MessageSquare,
    Paperclip,
    Info,
    BookOpen,
    FileDown,
    Mic,
    MicOff,
    ChevronRight,
    Users,
    X,
    XCircle,
    ScanSearch,
    ScanLine,
    PenLine,
    Upload,
    Printer,
    HelpCircle,
    UserCheck,
    Trash2,
    LayoutGrid,
    Rows3,
    SlidersHorizontal,
    History,
    Keyboard,
} from 'lucide-react';
import PageTour from '../components/Tour/PageTour';
import Topbar from '../components/Layout/Topbar';
import CommentBankModal from '../components/Comments/CommentBankModal';
import RubricGrammarPanel from '../components/Grammar/RubricGrammarPanel';
import RubricSelfAssessmentSummary from '../components/Students/RubricSelfAssessmentSummary';
import AccommodationBadges from '../components/Students/AccommodationBadges';
import { rubricSelfAssessment } from '../utils/rubricSelfAssessment';
import { formatDate } from '../utils/dateFormat';
import AttachmentViewer from '../components/Attachments/AttachmentViewer';
import DocumentAnalysisPanel from '../components/Essay/DocumentAnalysisPanel';
import ScanCaptureModal from '../components/Grading/ScanCaptureModal';
import EssayAssignmentModal from '../components/Essay/EssayAssignmentModal';
import EssayImportModal from '../components/Essay/EssayImportModal';
import EssaySlipSheet from '../components/Essay/EssaySlipSheet';
import HelpPopover from '../components/Tests/HelpPopover';
import Modal from '../components/ui/Modal';
import CharacterShortcutsToggle from '../components/ui/CharacterShortcutsToggle';
import { blockedCharacterShortcut, characterKeyShortcutsEnabled } from '../utils/characterKeyShortcuts';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import RubricVersionDiffModal from '../components/Modals/RubricVersionDiffModal';
import { diffRubricSettings, diffRubricVersions } from '../utils/rubricVersionDiff';
import { remapEntriesToRubric, sameGradeScale } from '../utils/gradeSnapshot';
import SegmentedToggle from '../components/ui/SegmentedToggle';
import GradingActionsMenu, { type GradingAction } from '../components/Grading/GradingActionsMenu';
import GradingGrid from '../components/Grading/GradingGrid';
import ContextMenu from '../components/ui/ContextMenu';
import { useContextMenu } from '../hooks/useContextMenu';
import MenuButton from '../components/ui/MenuButton';
import { criterionMenuItems } from '../components/Grading/criterionMenuItems';
import { FeedbackAudioPlayer } from '../components/Grading/FeedbackAudioPlayer';
import TouchStepper from '../components/Grading/TouchStepper';
import { usePlatform } from '../context/AppContext';
import { useStoreActions, useStoreSelector } from '../context/useStore';
import { useTranslation } from 'react-i18next';
import { useVoiceGrading } from '../hooks/useVoiceGrading';
import { useMediaRecorder } from '../hooks/useMediaRecorder';
import { useDbStatus } from '../hooks/useDbStatus';
import { useOwnOrSharedItem } from '../hooks/useSharedMaterials';
import LastEditedNote from '../components/Grading/LastEditedNote';
import { useCanGradeStudentWork } from '../hooks/useRosterScope';
import { SkeletonRow } from '../components/ui/Skeleton';
import { useToast } from '../hooks/useToast';
import { isOffline } from '../context/storeCore';
import { askToKeepDeviceData } from '../services/persistentStorage';
import {
    LOCAL_STORAGE_QUOTA_CHARS,
    localDataGeneration,
    localStorageCharsAfterSavingGrades,
    localStorageUsedChars,
} from '../store/storage';
import {
    LOW_STORAGE_RECORDING_SECONDS,
    MIN_RECORDING_SECONDS,
    unsavedAudioChars,
    voiceRecordingBudgetSeconds,
} from '../utils/voiceFeedbackBudget';
import { useConfirm } from '../hooks/useConfirm';
import { isLeftSwipe, isSwipeSafeTarget } from '../utils/swipeGesture';
import { clearNotHandedIn, clearNotHandedInIfScored, hasAnyScore, markNotHandedIn } from '../utils/notHandedIn';
import { gradeLinkSearch, useGradingQueueView } from '../hooks/useGradingQueueView';
import {
    FROM_QUEUE_PARAM,
    SECOND_MARKER_PARAM,
    pickNextStudent,
    returnPathFromParam,
    secondMarkingPath,
} from '../utils/gradingQueue';
import { isSecondMarkerEntry } from '../utils/coGradingModerationQueue';
import { queueStatus } from '../components/Rubric/gradingQueueStatus';
import { useUnsavedChangesGuard } from '../hooks/useUnsavedChangesGuard';
import TiptapEditor, { type TiptapEditorHandle } from '../components/Editor/TiptapEditor';
import type { ScoreEntry, Modifier, EssayAssignment, CommentBankItem } from '../types';
import type { DbUser } from '../services/database';
import { calcGradeSummary, orderedLevels as sharedOrderedLevels, patchScoreEntry } from '../utils/gradeCalc';
import { scoresSubItems, subItemMode, toggleTick } from '../utils/subItems';
import { criteriaForTier, gradeTier, resolveTier } from '../utils/tieredRubric';
import SubItemChecklist, { BestFitHint } from '../components/Grading/SubItemChecklist';
import TieredGradingBar, { type TieredGradePatch } from '../components/Grading/TieredGradingBar';
import { mergeEditsOntoSavedGrade } from '../utils/hydratedGradeMerge';
import { escapeHtml, stripCommentHtml } from '../utils/exportDataPrep';
import type { PriorCommentSource, RankedPriorComment } from '../utils/commentRecall';
import { useCopyFeedback } from '../hooks/useCopyFeedback';
import { getCriterionInterventionFlags } from '../utils/learningPathAggregator';
import { exportSinglePdf } from '../utils/pdfExport';
import { logAuditEvent } from '../services/database/AuditLogger';
import { storageSync } from '../services/database';
import { getGradingTourSteps } from '../data/TutorialSteps';
import { fileToDataUrl } from '../utils/fileToDataUrl';
import { saveAs } from 'file-saver';
import {
    NO_FEEDBACK_AUDIO,
    checkFeedbackAudioStore,
    deleteFeedbackAudio,
    feedbackAudioNeedsInline,
    storeFeedbackAudio,
} from '../services/feedbackAudioStore';
import { useHoldFeedbackAudio } from '../hooks/useFeedbackAudioDeviceStore';
import { resolveScanOcrSettings } from '../utils/scanSettings';
import { useHerePath } from '../hooks/useHerePath';
import { libraryPath } from '../utils/libraryTabs';

const formatPoints = (n: number) => String(Math.round(n * 100) / 100);

export default function GradeStudent() {
    const { rubricId } = useParams();
    const ownRubric = useStoreSelector((s) => s.rubrics.find((r) => r.id === rubricId));
    // The draft grade is built from the rubric's criteria when the page mounts, so a colleague's
    // rubric (shared with us, or used in a class we co-teach) has to have arrived first.
    const { loading } = useOwnOrSharedItem('rubric', rubricId, ownRubric);
    if (loading)
        return (
            <div className="page-content" aria-busy="true">
                <SkeletonRow />
                <SkeletonRow />
            </div>
        );
    return <GradeStudentEditor />;
}

const SECOND_MARKING_HIDDEN_ACTIONS = new Set([
    'essay-assign',
    'essay-import',
    'not-handed-in',
    'co-grade',
    'delete-grade',
]);

function withSecondMarker(search: string, marker: string | undefined): string {
    if (!marker) return search;
    const params = new URLSearchParams(search);
    params.set(SECOND_MARKER_PARAM, marker);
    return `?${params.toString()}`;
}

function GradeStudentEditor() {
    const { t, i18n } = useTranslation();
    const lang = i18n.language.startsWith('nl') ? 'nl' : 'en';
    const { rubricId, studentId } = useParams();
    const navigate = useNavigate();
    const herePath = useHerePath();
    const [searchParams] = useSearchParams();
    const secondMarker = searchParams.get(SECOND_MARKER_PARAM) || undefined;
    const {
        students: allStudents,
        peerReviews,
        studentRubrics: allStudentRubrics,
        classes,
        attachments,
        rubrics,
        gradeScales,
        commentBank,
        analysisResults,
        essayAssignments,
        essayTemplates,
        settings,
    } = useStoreSelector((s) => ({
        students: s.students,
        studentRubrics: s.studentRubrics,
        classes: s.classes,
        attachments: s.attachments,
        rubrics: s.rubrics,
        gradeScales: s.gradeScales,
        commentBank: s.commentBank,
        analysisResults: s.analysisResults,
        essayAssignments: s.essayAssignments,
        essayTemplates: s.essayTemplates,
        settings: s.settings,
        peerReviews: s.peerReviews,
    }));
    // The roster domain exposes active (non-archived) students and non-deleted student
    // rubrics; the store exposes the raw collections, so apply the same filters here.
    const students = useMemo(() => allStudents.filter((s) => !s.archivedAt), [allStudents]);
    const studentRubrics = useMemo(() => allStudentRubrics.filter((sr) => !sr.deletedAt), [allStudentRubrics]);
    const {
        saveStudentRubric,
        savePeerReview,
        addAttachment,
        deleteStudentRubric,
        addCommentBankItem,
        recordCommentBankUsage,
        saveAnalysisResult,
        saveEssayAssignment,
        addEssayAssignments,
        saveEssayTemplate,
        fetchEssaySubmissionsForStudent,
        deleteEssaySubmission,
        getEssaySignedUrl,
        updateSettings,
    } = useStoreActions();
    const { fetchSchoolMembers } = usePlatform();

    const dbStatus = useDbStatus();
    // The server stamps lastEditedBy on every changed grade (migration 096); stamping it locally
    // too keeps the "last changed by" note right before the next hydrate.
    const saveGrade = useCallback(
        (record: Parameters<typeof saveStudentRubric>[0]) => {
            const stamped =
                dbStatus.isConnected && dbStatus.userId ? { ...record, lastEditedBy: dbStatus.userId } : record;
            if (secondMarker) savePeerReview(stamped);
            else saveStudentRubric(stamped);
        },
        [saveStudentRubric, savePeerReview, secondMarker, dbStatus.isConnected, dbStatus.userId]
    );

    // In second-marking mode the record on screen is the colleague's second mark, never the grade.
    const markRecordFor = useCallback(
        (id: string | undefined) =>
            secondMarker
                ? peerReviews.find(
                      (pr) =>
                          !pr.deletedAt &&
                          isSecondMarkerEntry(pr) &&
                          pr.gradedBy === secondMarker &&
                          pr.rubricId === rubricId &&
                          pr.studentId === id
                  )
                : studentRubrics.find((sr) => sr.rubricId === rubricId && sr.studentId === id && !sr.isPeerReview),
        [secondMarker, peerReviews, studentRubrics, rubricId]
    );
    const existingSR = markRecordFor(studentId);
    // A colleague's rubric (shared with us, or used in a class we co-teach) grades just like our own.
    const { item: liveRubric } = useOwnOrSharedItem(
        'rubric',
        rubricId,
        rubrics.find((r) => r.id === rubricId)
    );
    const snapshotRubric = existingSR?.rubricSnapshot;
    // A graded record stays on the rubric version it was graded with until the teacher opts in to
    // regrading it on the current version.
    const [regradeOnLatest, setRegradeOnLatest] = useState(false);
    const rubric = regradeOnLatest ? (liveRubric ?? snapshotRubric) : snapshotRubric || liveRubric;
    const resolveScale = (r: typeof rubric) => {
        const id = r?.gradeScaleId ?? settings.defaultGradeScaleId;
        return id === 'none' ? null : (gradeScales.find((g) => g.id === id) ?? gradeScales[0]);
    };
    const liveScale = resolveScale(liveRubric ?? rubric);
    const scale = regradeOnLatest ? liveScale : (existingSR?.gradeScaleSnapshot ?? resolveScale(rubric));
    const scaleChanged = !!existingSR?.gradeScaleSnapshot && !sameGradeScale(existingSR.gradeScaleSnapshot, liveScale);
    const student = students.find((s) => s.id === studentId);
    // A class shared with me as "Can view": I may read its grades but the server refuses changes
    // (migration 096), so nothing here may pretend to save.
    const canEditStudentWork = useCanGradeStudentWork();
    const readOnly = !canEditStudentWork(student?.classId);
    const classStudents = useMemo(
        () => students.filter((s) => s.classId === student?.classId).map((s) => ({ id: s.id, name: s.name })),
        [students, student?.classId]
    );
    // Tesseract's user-words dictionary only accepts single tokens, so split rubric
    // vocabulary phrases and student names on whitespace.
    const scanUserWords = useMemo(
        () => [
            ...(rubric?.vocabularyItems ?? []).flatMap((v) => v.phrase.split(/\s+/)),
            ...classStudents.flatMap((s) => s.name.split(/\s+/)),
        ],
        [rubric?.vocabularyItems, classStudents]
    );

    // The essay assignment to pre-fill the "Assign Essay" modal from, and to link a
    // newly-created individual assignment back to. Prefer this student's own row for
    // the rubric; otherwise only fall back to another row when there's exactly one
    // distinct essay (teacherKey group) using this rubric — a rubric can be reused
    // across unrelated essays, so guessing among several would risk the wrong prompt.
    const matchedEssayAssignmentForRubric = useMemo(() => {
        if (!rubricId) return undefined;
        const ownRow = essayAssignments.find((a) => a.rubricId === rubricId && a.studentId === studentId);
        if (ownRow) return ownRow;
        const candidates = essayAssignments.filter((a) => a.rubricId === rubricId);
        const distinctGroups = new Set(candidates.map((a) => a.teacherKey));
        return distinctGroups.size === 1 ? candidates[0] : undefined;
    }, [essayAssignments, rubricId, studentId]);

    // Saves the individually-assigned essay to the DB (for the student's share link)
    // and also registers it in local state so it syncs and shows up on the Essay
    // Builder page's roster — without this it only ever exists in essay_assignments
    // (the direct student-link table), invisible to the teacher's own assignment list.
    const handleSaveEssayAssignment = useCallback(
        async (assignment: EssayAssignment) => {
            const result = await saveEssayAssignment(assignment);
            if (result.success) {
                addEssayAssignments([{ ...assignment, sourceTeacherKey: matchedEssayAssignmentForRubric?.teacherKey }]);
            }
            return result;
        },
        [saveEssayAssignment, addEssayAssignments, matchedEssayAssignmentForRubric]
    );

    const rubricChanges = useMemo(
        () => (snapshotRubric && liveRubric ? diffRubricVersions(snapshotRubric, liveRubric) : []),
        [snapshotRubric, liveRubric]
    );
    const rubricSettingChanges = useMemo(
        () => (snapshotRubric && liveRubric ? diffRubricSettings(snapshotRubric, liveRubric) : []),
        [snapshotRubric, liveRubric]
    );
    const hasNewerVersion =
        !regradeOnLatest &&
        !!liveRubric &&
        (rubricChanges.length > 0 || rubricSettingChanges.length > 0 || scaleChanged);
    const [showVersionDiff, setShowVersionDiff] = useState(false);

    const [sr, setSr] = useState(() => {
        if (existingSR) return existingSR;
        if (!rubricId || !studentId) return null;
        const entries: ScoreEntry[] = (rubric?.criteria ?? []).map((c) => ({
            criterionId: c.id,
            levelId: null,
            comment: '',
            checkedSubItems: [],
            selectedPoints: undefined,
        }));
        return {
            id: `${rubricId}_${studentId}_${Date.now()}`,
            rubricId: rubricId!,
            studentId: studentId!,
            entries,
            overallComment: '',
            isPeerReview: !!secondMarker,
            ...(secondMarker && { gradedBy: secondMarker, markerRole: 'second' as const, round: 1 }),
        };
    });

    const [showFooterOptions, setShowFooterOptions] = useState(false);
    const [feedbackOnly, setFeedbackOnly] = useState<boolean>(existingSR?.feedbackOnly ?? false);
    const [isAnchor, setIsAnchor] = useState<boolean>(existingSR?.isAnchor ?? false);
    const [showAnchorPanel, setShowAnchorPanel] = useState(false);
    const audioRecorder = useMediaRecorder();
    const { showToast } = useToast();
    const [activeCommentCrit, setActiveCommentCrit] = useState<string | null>(null);
    const [showCommentBankFor, setShowCommentBankFor] = useState<string | null>(null);
    const [scanForCrit, setScanForCrit] = useState<string | null>(null);
    const commentEditorRef = useRef<TiptapEditorHandle>(null);
    const [showAttachPanel, setShowAttachPanel] = useState(false);
    const [showAnalysisPanel, setShowAnalysisPanel] = useState(false);
    const [showEssayAssignment, setShowEssayAssignment] = useState(false);
    const [showEssayImport, setShowEssayImport] = useState(false);
    const [showCoGradeModal, setShowCoGradeModal] = useState(false);
    const [showDeleteGrade, setShowDeleteGrade] = useState(false);
    const [deleteGradeScope, setDeleteGradeScope] = useState<'student' | 'group'>('student');
    const { confirm: confirmNhi, dialogProps: nhiConfirmProps } = useConfirm();
    const [coGraderName, setCoGraderName] = useState('');
    const [colleagues, setColleagues] = useState<DbUser[]>([]);
    const [selectedColleagueId, setSelectedColleagueId] = useState('');
    const [slipSheetData, setSlipSheetData] = useState<{
        assignment: EssayAssignment;
        students: { id: string; name: string }[];
    } | null>(null);
    const [saved, setSaved] = useState(false);
    // Cleared on unmount so navigating away within 2 s doesn't set state on a dead page.
    React.useEffect(() => {
        if (!saved) return;
        const id = setTimeout(() => setSaved(false), 2000);
        return () => clearTimeout(id);
    }, [saved]);
    const [isDirty, setIsDirty] = useState(false);
    const { dialogProps: unsavedDialogProps, allowNavigation } = useUnsavedChangesGuard(isDirty && !readOnly);
    const [showStdDesc, setShowStdDesc] = useState(false);
    const [focusedCriterionIdx, setFocusedCriterionIdx] = useState<number | null>(null);
    const [gradingView, setGradingView] = useState<'cards' | 'grid'>('cards');
    const [showShortcuts, setShowShortcuts] = useState(false);
    const characterShortcuts = characterKeyShortcutsEnabled(settings);
    const [tourRun, setTourRun] = useState(false);
    const gradingTourSteps = useMemo(() => getGradingTourSteps(t), [t]);
    const criterionCardsRef = useRef<(HTMLDivElement | null)[]>([]);
    // Only a keyboard move scrolls: a clicked card is already in view, and the smooth scroll a click
    // would start closes a context menu opened on the same press (menus close on scroll).
    const scrollToFocusedRef = useRef(false);
    const touchStartRef = useRef<{ id: number; x: number; y: number } | null>(null);
    const { confirm: confirmSwipe, dialogProps: swipeConfirmProps } = useConfirm();

    // A deep link can mount before hydration merges this student's saved grade into state —
    // adopt that record when it arrives. The same path also brings in a co-teacher's live edit
    // to this same grade (migration 096 + the realtime fix in StorageSync.ts): `existingSR` gets
    // a new object identity whenever the underlying record actually changes, not on every
    // render, so gate on that identity rather than on `sr.id` (which never changes after the
    // first adopt and would otherwise make this a one-shot effect). Either way, if the teacher
    // already started editing, lay their edits over the incoming record so a save neither adds a
    // blank duplicate nor wipes untouched saved scores — and never clobbers a concurrent one.
    const seedSrRef = useRef(sr);
    const adoptedExistingSRRef = useRef(existingSR);
    React.useEffect(() => {
        if (!existingSR || !sr || existingSR === adoptedExistingSRRef.current) return;
        adoptedExistingSRRef.current = existingSR;
        if (isDirty && seedSrRef.current) {
            setSr(mergeEditsOntoSavedGrade(seedSrRef.current, sr, existingSR));
            setFeedbackOnly((f) => f || (existingSR.feedbackOnly ?? false));
            setIsAnchor((a) => a || (existingSR.isAnchor ?? false));
            return;
        }
        setSr(existingSR);
        setFeedbackOnly(existingSR.feedbackOnly ?? false);
        setIsAnchor(existingSR.isAnchor ?? false);
    }, [existingSR, sr, isDirty]);

    // Ensure that if we loaded this student, the global active class defaults to their class
    // This perfectly handles the user going back and expecting to see this student's class
    const studentClassId = student?.classId;
    React.useEffect(() => {
        if (studentClassId && studentClassId !== settings.activeClassId) {
            updateSettings({ activeClassId: studentClassId });
        }
    }, [studentClassId, settings.activeClassId, updateSettings]);

    // Stable identity (functional setState guards on prev, so no `sr` dep needed) — a changing
    // updateEntry identity would defeat React.memo on any extracted criterion card and forces the
    // comment editor / grid rows to reconcile on every keystroke.
    // Changes only when the rubric does (save, version switch), never per keystroke.
    const checklistCriteria = useMemo(
        () => new Set((rubric?.criteria ?? []).filter((c) => subItemMode(c) === 'checklist').map((c) => c.id)),
        [rubric]
    );
    const updateEntry = useCallback(
        (criterionId: string, patch: Partial<ScoreEntry>) => {
            const mode = checklistCriteria.has(criterionId) ? 'checklist' : 'points';
            setSr((prev) => {
                // sr is never null here: the early return above gates every render path
                /* v8 ignore next -- sr is non-null whenever this callback can run */
                if (!prev) return prev;
                const entries = prev.entries.map((e) =>
                    e.criterionId === criterionId ? patchScoreEntry(e, patch, mode) : e
                );
                return { ...prev, entries };
            });
            setIsDirty(true);
        },
        [checklistCriteria]
    );

    useHoldFeedbackAudio(sr?.entries);

    const summary = useMemo(() => {
        if (!sr || !rubric) return null;
        return calcGradeSummary(sr, rubric.criteria, scale, rubric);
    }, [sr, rubric, scale]);

    // A tiered grade shows only its tier's statements: the tier saved on the grade, else the
    // student's class tier. Saving pins the tier so a later class change can't regrade it.
    const studentClass = classes.find((c) => c.id === student?.classId);
    const classTierId = rubric?.tiered ? resolveTier(rubric.tiered, student, studentClass)?.id : undefined;
    const tierId = rubric?.tiered && sr ? gradeTier(rubric.tiered, sr, student, studentClass)?.id : undefined;
    const criteria = useMemo(() => criteriaForTier(rubric?.criteria ?? [], tierId), [rubric, tierId]);
    const updateTiered = useCallback((patch: TieredGradePatch) => {
        setSr((prev) => (prev ? { ...prev, ...patch } : prev));
        setIsDirty(true);
    }, []);

    // A letter is only shown once every criterion is scored: a half-graded record used to show a
    // red "F" straight away, which reads as a final mark rather than work in progress (#681).
    const gradingComplete = !!summary && summary.totalCriteria > 0 && summary.gradedCount === summary.totalCriteria;
    // Weighted-percentage and single-point scoring put the points and the percentage on different
    // scales, so the footer calls the tally raw there instead of implying they reconcile (#681).
    const pointsAreWeighted = rubric?.scoringMode !== 'total-points';

    // Criteria with a low-score streak for this student — drives the comment-bank
    // "Suggested" group so it only appears when there's an actual signal, not on every save.
    const interventionFlags = useMemo(() => {
        if (!studentId) return [];
        return getCriterionInterventionFlags(studentId, studentRubrics, rubrics);
    }, [studentId, studentRubrics, rubrics]);

    const { confirm, dialogProps: confirmDialogProps } = useConfirm();
    const nothingScored =
        !!sr &&
        !!summary &&
        summary.gradedCount === 0 &&
        !sr.globalModifier &&
        !sr.verdictOverride &&
        !Object.keys(sr.requirementsMet ?? {}).length &&
        !sr.tierId &&
        !stripCommentHtml(sr.overallComment ?? '').trim() &&
        !sr.entries.some(
            (e) => stripCommentHtml(e.comment ?? '').trim() || e.audioDataUrl || e.audioStoragePath || e.audioBlobKey
        );

    // Saving with nothing chosen records a graded 0% that counts in class stats and the portal.
    const confirmSaveNothingScored = useCallback(
        () =>
            confirm({
                title: t('gradeStudent.confirm_nothing_scored_title'),
                message: t('gradeStudent.confirm_nothing_scored_message'),
                confirmLabel: t('gradeStudent.confirm_nothing_scored_save'),
                cancelLabel: t('common.cancel'),
                danger: false,
            }),
        [confirm, t]
    );

    const cannedNhiComment = t('gradeStudent.not_handed_in_comment');

    // Find next student; scope is configurable: stay in current class or span all rubric-linked classes
    const navScope = settings.gradeNavigationScope ?? 'rubric-classes';
    const queueCtx = useGradingQueueView(rubricId);
    const { nextStudent, hasOtherUngraded, nextReason } = useMemo(() => {
        if (!student) return { nextStudent: null, hasOtherUngraded: false, nextReason: null };
        const statusOf = (id: string) => queueStatus(markRecordFor(id), queueCtx.totalCriteria);
        let ordered: typeof students;
        if (queueCtx.fromQueue) {
            // Opened from the queue: walk the queue's own visible list, in the order it shows.
            ordered = queueCtx.view.visible;
        } else if (navScope === 'current-class') {
            ordered = students.filter((s) => s.classId === student.classId);
        } else {
            /* v8 ignore next -- this page only renders with a rubricId from the route */
            const linkedClassIds = classes.filter((c) => c.rubricIds?.includes(rubricId ?? '')).map((c) => c.id);
            ordered =
                linkedClassIds.length > 0
                    ? students.filter((s) => linkedClassIds.includes(s.classId))
                    : students.filter((s) => s.classId === student.classId);
        }
        if (!queueCtx.fromQueue) ordered = [...ordered].sort((a, b) => a.name.localeCompare(b.name));
        // Wrapping round to graded students is for a review pass; the last ungraded student ends the loop.
        const next = pickNextStudent(ordered, studentId, statusOf, {
            allowReview: statusOf(studentId ?? '') === 'graded',
        });
        return {
            nextStudent: next?.student ?? null,
            hasOtherUngraded: next?.reason === 'work',
            nextReason: next?.reason ?? null,
        };
    }, [student, students, classes, studentId, rubricId, navScope, queueCtx, markRecordFor]);
    const origin = queueCtx.fromQueue ? undefined : returnPathFromParam(searchParams.get(FROM_QUEUE_PARAM));
    // Save & Next keeps whichever origin grading was opened from, so the last exit still returns there,
    // and stays in second-marking mode for the same colleague.
    const queueSearch = withSecondMarker(
        queueCtx.fromQueue
            ? gradeLinkSearch(queueCtx.filterQuery())
            : origin
              ? `?${FROM_QUEUE_PARAM}=${encodeURIComponent(origin)}`
              : '',
        secondMarker
    );
    const queueBackPath =
        origin ?? `/rubrics/${rubricId}/grade${queueCtx.fromQueue ? `?${queueCtx.filterQuery()}` : ''}`;

    const handleSave = useCallback(async () => {
        /* v8 ignore next -- the not-found render above gates on sr/rubric */
        if (!sr || !rubric) return;
        if (readOnly) {
            showToast(t('gradeStudent.view_only_class'), 'info');
            return;
        }
        if (nothingScored && !(await confirmSaveNothingScored())) return;
        const toSave = clearNotHandedInIfScored(sr, cannedNhiComment, existingSR);
        if (toSave !== sr) setSr(toSave);
        saveGrade({
            ...toSave,
            ...(tierId && { tierId }),
            feedbackOnly,
            isAnchor,
            rubricSnapshot: structuredClone(rubric),
            gradeScaleSnapshot: scale ? structuredClone(scale) : undefined,
            gradedAt: new Date().toISOString(),
        });
        setSaved(true);
        setIsDirty(false);
        if (secondMarker) return;
        if (!existingSR && !hasOtherUngraded) showToast(t('gradeStudent.all_students_graded'), 'success');

        if (settings.notifyStudentsOnGrade && student && studentId) {
            void storageSync.notifyStudentGraded(studentId, rubric.name).catch(() => undefined);
        }
    }, [
        readOnly,
        sr,
        tierId,
        rubric,
        scale,
        nothingScored,
        confirmSaveNothingScored,
        saveGrade,
        feedbackOnly,
        isAnchor,
        settings.notifyStudentsOnGrade,
        student,
        studentId,
        cannedNhiComment,
        existingSR,
        hasOtherUngraded,
        showToast,
        t,
        secondMarker,
    ]);

    const handleSaveAndNext = useCallback(async () => {
        /* v8 ignore next -- the not-found render above gates on sr/rubric */
        if (!sr || !rubric || !nextStudent) return;
        if (readOnly) {
            showToast(t('gradeStudent.view_only_class'), 'info');
            return;
        }
        if (nothingScored) {
            // Save & Next on an untouched, ungraded student is a skip: there is nothing to record.
            if (!existingSR) {
                showToast(t('gradeStudent.skipped_nothing_scored', { name: student?.name ?? '' }), 'info');
                allowNavigation();
                navigate(`/rubrics/${rubricId}/grade/${nextStudent.id}${queueSearch}`, { replace: true });
                return;
            }
            if (!(await confirmSaveNothingScored())) return;
        }
        saveGrade({
            ...clearNotHandedInIfScored(sr, cannedNhiComment, existingSR),
            ...(tierId && { tierId }),
            feedbackOnly,
            isAnchor,
            rubricSnapshot: structuredClone(rubric),
            gradeScaleSnapshot: scale ? structuredClone(scale) : undefined,
            gradedAt: new Date().toISOString(),
        });
        setIsDirty(false);
        allowNavigation();
        // Replace rather than push history so the topbar Back returns to where grading started.
        navigate(`/rubrics/${rubricId}/grade/${nextStudent.id}${queueSearch}`, { replace: true });
    }, [
        readOnly,
        queueSearch,
        sr,
        tierId,
        rubric,
        scale,
        saveGrade,
        nextStudent,
        navigate,
        rubricId,
        feedbackOnly,
        isAnchor,
        nothingScored,
        existingSR,
        showToast,
        t,
        student?.name,
        confirmSaveNothingScored,
        cannedNhiComment,
        allowNavigation,
    ]);

    const handleNotHandedIn = useCallback(async () => {
        /* v8 ignore next -- the not-found render above gates on sr/rubric */
        if (!sr || !rubric) return;
        if (readOnly) {
            showToast(t('gradeStudent.view_only_class'), 'info');
            return;
        }
        const hasGrade = (!!existingSR?.gradedAt && !existingSR.notHandedIn) || hasAnyScore(sr);
        if (
            hasGrade &&
            !(await confirmNhi({
                title: t('gradeStudent.nhi_confirm_title'),
                message: t('gradeStudent.nhi_confirm_message', { name: student?.name ?? '' }),
                confirmLabel: t('gradeStudent.nhi_confirm_action'),
                cancelLabel: t('common.cancel'),
                danger: true,
            }))
        )
            return;
        const nhiSR = {
            ...markNotHandedIn(sr, cannedNhiComment),
            ...(tierId && { tierId }),
            feedbackOnly,
            isAnchor,
            rubricSnapshot: structuredClone(rubric),
            gradeScaleSnapshot: scale ? structuredClone(scale) : undefined,
            gradedAt: new Date().toISOString(),
        };
        saveGrade(nhiSR);
        setIsDirty(false);
        allowNavigation();
        if (nextStudent) {
            navigate(`/rubrics/${rubricId}/grade/${nextStudent.id}${queueSearch}`, { replace: true });
        } else {
            navigate(queueBackPath);
        }
    }, [
        readOnly,
        queueSearch,
        queueBackPath,
        showToast,
        sr,
        tierId,
        rubric,
        scale,
        saveGrade,
        nextStudent,
        navigate,
        rubricId,
        t,
        feedbackOnly,
        isAnchor,
        existingSR,
        student,
        confirmNhi,
        cannedNhiComment,
        allowNavigation,
    ]);

    const handleRegradeOnLatest = useCallback(async () => {
        /* v8 ignore next -- the banner only renders with a saved record and a live rubric */
        if (!sr || !liveRubric) return;
        if (readOnly) {
            showToast(t('gradeStudent.view_only_class'), 'info');
            return;
        }
        const ok = await confirm({
            title: t('gradeStudent.regrade_latest_title'),
            message: t('gradeStudent.regrade_latest_message'),
            confirmLabel: t('gradeStudent.regrade_latest_action'),
            cancelLabel: t('common.cancel'),
        });
        if (!ok) return;
        const { entries, clearedCount, removedCount } = remapEntriesToRubric(sr.entries, liveRubric);
        setSr({ ...sr, entries, gradeScaleSnapshot: liveScale ?? undefined });
        setRegradeOnLatest(true);
        setShowVersionDiff(false);
        setIsDirty(true);
        // Cleared levels need the teacher's attention first; otherwise note that feedback for
        // criteria the new version dropped was kept rather than discarded.
        showToast(
            clearedCount > 0
                ? t('gradeStudent.regrade_latest_done_cleared', { count: clearedCount })
                : removedCount > 0
                  ? t('gradeStudent.regrade_latest_done_removed', { count: removedCount })
                  : t('gradeStudent.regrade_latest_done'),
            clearedCount > 0 ? 'warning' : removedCount > 0 ? 'info' : 'success'
        );
    }, [sr, liveRubric, liveScale, confirm, t, showToast, setRegradeOnLatest, setShowVersionDiff, readOnly]);

    const handleUndoNotHandedIn = useCallback(() => {
        /* v8 ignore next -- the banner only renders for a loaded not-handed-in record */
        if (!sr) return;
        if (readOnly) {
            showToast(t('gradeStudent.view_only_class'), 'info');
            return;
        }
        const cleared = clearNotHandedIn(sr, cannedNhiComment);
        setSr(cleared);
        saveGrade(cleared);
    }, [sr, saveGrade, cannedNhiComment, readOnly, showToast, t]);

    React.useEffect(() => {
        if (focusedCriterionIdx !== null && scrollToFocusedRef.current) {
            scrollToFocusedRef.current = false;
            criterionCardsRef.current[focusedCriterionIdx]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
    }, [focusedCriterionIdx]);

    // Colleague picker for co-grading needs Supabase + a school; without either it
    // falls back to the free-text input (see CLAUDE.md storage rule).
    React.useEffect(() => {
        if ((!showCoGradeModal && !secondMarker) || !dbStatus.isConnected || !settings.schoolId) {
            setColleagues([]);
            return;
        }
        let cancelled = false;
        fetchSchoolMembers(settings.schoolId).then((members) => {
            if (cancelled) return;
            setColleagues(members.filter((m) => m.id !== dbStatus.userId));
        });
        return () => {
            cancelled = true;
        };
    }, [showCoGradeModal, secondMarker, dbStatus.isConnected, dbStatus.userId, settings.schoolId, fetchSchoolMembers]);
    const secondMarkerColleague = colleagues.find((c) => c.id === secondMarker);
    const secondMarkerName = secondMarkerColleague?.displayName || secondMarkerColleague?.email || secondMarker;

    // Keyboard shortcuts
    React.useEffect(() => {
        if (!rubric || !sr) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (blockedCharacterShortcut(e, settings)) return;
            const target = e.target as HTMLElement;
            const inInput = ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable;

            if ((e.ctrlKey || e.metaKey) && e.key === 's') {
                e.preventDefault();
                handleSave();
                return;
            }

            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                if (nextStudent) handleSaveAndNext();
                else handleSave();
                return;
            }

            if (inInput) return;

            if (e.key === '?') {
                setShowShortcuts(true);
                return;
            }

            if (e.key === 'Escape') {
                setShowShortcuts(false);
                setFocusedCriterionIdx(null);
                return;
            }

            const criteriaCount = rubric.criteria.length;

            // Tab stays native so keyboard users can reach every control (#671). Once a criterion is
            // addressed (letter key, click or focus), the arrow keys move between criteria — but only
            // while focus is on the page or inside a criterion card, so they still scroll from e.g. Save.
            const active = document.activeElement;
            const arrowsNavigate =
                !active || active === document.body || criterionCardsRef.current.some((card) => card?.contains(active));
            if (focusedCriterionIdx !== null && arrowsNavigate && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
                e.preventDefault();
                const step = e.key === 'ArrowDown' ? 1 : -1;
                scrollToFocusedRef.current = true;
                setFocusedCriterionIdx((focusedCriterionIdx + step + criteriaCount) % criteriaCount);
                return;
            }

            // Criterion-letter → focus that criterion. Combined with the number keys below this
            // gives the A+1 / B+2 chord: press the letter to address a criterion, then the digit
            // to pick its level. Single-key level select on the already-focused row still works.
            if (!e.ctrlKey && !e.metaKey && !e.altKey && /^[a-z]$/i.test(e.key)) {
                const idx = e.key.toLowerCase().charCodeAt(0) - 97;
                if (idx >= 0 && idx < criteriaCount) {
                    scrollToFocusedRef.current = true;
                    setFocusedCriterionIdx(idx);
                    return;
                }
            }

            if (focusedCriterionIdx !== null && /^[1-5]$/.test(e.key)) {
                const criterion = rubric.criteria[focusedCriterionIdx];
                if (!criterion || rubric.scoringMode === 'single-point') return;
                const levels = sharedOrderedLevels(criterion, rubric.format);
                const level = levels[parseInt(e.key) - 1];
                if (!level) return;
                const currentEntry = sr.entries.find((en) => en.criterionId === criterion.id);
                updateEntry(criterion.id, {
                    /* v8 ignore next -- entries always exist for every criterion */
                    levelId: currentEntry?.levelId === level.id ? null : level.id,
                    overridePoints: undefined,
                });
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [handleSave, handleSaveAndNext, nextStudent, rubric, sr, focusedCriterionIdx, updateEntry, settings]);

    const handleTouchStart = useCallback((e: React.TouchEvent) => {
        // A second finger cancels the gesture: start and end could otherwise come from different touches.
        const touch = e.touches.length === 1 ? e.touches[0] : null;
        touchStartRef.current =
            touch && isSwipeSafeTarget(e.target, e.currentTarget)
                ? { id: touch.identifier, x: touch.clientX, y: touch.clientY }
                : null;
    }, []);

    const handleTouchEnd = useCallback(
        async (e: React.TouchEvent) => {
            const start = touchStartRef.current;
            touchStartRef.current = null;
            if (!start || !nextStudent) return;
            const touch = Array.from(e.changedTouches).find((ct) => ct.identifier === start.id);
            if (!touch || !isLeftSwipe(start, { x: touch.clientX, y: touch.clientY })) return;
            const go = await confirmSwipe({
                title: t('gradeStudent.swipe_confirm_title'),
                message: t('gradeStudent.swipe_confirm_message', { name: nextStudent.name }),
                confirmLabel: t('gradeStudent.swipe_confirm_action'),
                cancelLabel: t('common.cancel'),
            });
            if (go) handleSaveAndNext();
        },
        [nextStudent, handleSaveAndNext, confirmSwipe, t]
    );

    const anchorSR = useMemo(() => {
        if (!rubricId) return null;
        return studentRubrics.find((s) => s.rubricId === rubricId && s.isAnchor && s.id !== existingSR?.id) ?? null;
    }, [studentRubrics, rubricId, existingSR?.id]);

    // Offline, recordings are stored as base64 in localStorage (~5MB), so cap them to what still fits.
    const recordingLimitRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const stopAudioRecordingRef = useRef<(criterionId: string) => void>(() => {});
    useEffect(
        () => () => {
            if (recordingLimitRef.current) clearTimeout(recordingLimitRef.current);
        },
        []
    );

    const recordingGenerationRef = useRef<number | null>(null);
    // Saving a group grade copies its collaborative entries, recordings included, into every member's grade.
    const audioCopies = useCallback(
        (criterionId: string) => {
            const groupId = existingSR?.groupId;
            if (secondMarker || !groupId) return 1;
            if (rubric?.criteria.find((c) => c.id === criterionId)?.collaborative === false) return 1;
            return Math.max(1, allStudentRubrics.filter((g) => g.groupId === groupId).length);
        },
        [existingSR?.groupId, secondMarker, rubric, allStudentRubrics]
    );

    const beginAudioRecording = useCallback(
        (criterionId: string) => {
            recordingGenerationRef.current = localDataGeneration();
            let budget: number | null = null;
            // Only a recording that has to stay inline counts against localStorage; the device blob store has its own quota.
            const inlineOnly = secondMarker || feedbackAudioNeedsInline();
            if (isOffline() && inlineOnly) {
                const used = secondMarker
                    ? localStorageUsedChars()
                    : localStorageCharsAfterSavingGrades(allStudentRubrics);
                if (used === null) {
                    showToast(t('gradeStudent.voice_storage_unavailable'), 'warning');
                    return;
                }
                const copies = audioCopies(criterionId);
                budget = Math.floor(
                    voiceRecordingBudgetSeconds(
                        used + unsavedAudioChars(sr?.entries ?? [], existingSR?.entries, audioCopies),
                        LOCAL_STORAGE_QUOTA_CHARS
                    ) / copies
                );
                if (budget < MIN_RECORDING_SECONDS) {
                    showToast(t('gradeStudent.voice_storage_full'), 'warning');
                    return;
                }
                if (budget < LOW_STORAGE_RECORDING_SECONDS) {
                    showToast(t('gradeStudent.voice_storage_low', { seconds: budget }), 'warning');
                }
            }
            // getUserMedia denial surfaces as hook error state — silently ignored here, as before.
            // The limit starts once recording does: a stop() while getUserMedia is pending is a no-op.
            void audioRecorder.start({ key: criterionId }).then((started) => {
                if (!started || budget === null) return;
                if (recordingLimitRef.current) clearTimeout(recordingLimitRef.current);
                const limit = budget;
                recordingLimitRef.current = setTimeout(() => stopAudioRecordingRef.current(criterionId), limit * 1000);
            });
        },
        [audioRecorder, showToast, t, sr?.entries, existingSR?.entries, secondMarker, allStudentRubrics, audioCopies]
    );

    const startAudioRecording = useCallback(
        (criterionId: string) => {
            if (audioRecorder.recordingKey && audioRecorder.recordingKey !== criterionId) return;
            if (isOffline() && !secondMarker) {
                // Find out whether the device store takes writes before deciding the recording needs no limit.
                const generation = localDataGeneration();
                void checkFeedbackAudioStore().then(() => {
                    if (generation === localDataGeneration()) beginAudioRecording(criterionId);
                });
                return;
            }
            beginAudioRecording(criterionId);
        },
        [audioRecorder.recordingKey, secondMarker, beginAudioRecording]
    );

    const stopAudioRecording = useCallback(
        async (criterionId: string) => {
            const draftEntries = sr?.entries ?? [];
            const savedEntries = existingSR?.entries;
            const grades = allStudentRubrics;
            const copiesOf = audioCopies;
            const copies = copiesOf(criterionId);
            // A recording begun before local data was wiped (sign-out, account switch) must not be kept after it.
            const generation = recordingGenerationRef.current ?? localDataGeneration();
            recordingGenerationRef.current = null;
            const wiped = () => generation !== localDataGeneration();
            if (recordingLimitRef.current) {
                clearTimeout(recordingLimitRef.current);
                recordingLimitRef.current = null;
            }
            const result = await audioRecorder.stop(criterionId);
            if (!result || wiped()) return;
            // A second mark is pushed as a whole record without the upload step, so it keeps its audio inline.
            const audioBlobKey = secondMarker ? null : await storeFeedbackAudio(result.blob);
            if (wiped()) {
                if (audioBlobKey) await deleteFeedbackAudio([audioBlobKey]);
                return;
            }
            if (isOffline()) void askToKeepDeviceData();
            if (audioBlobKey) {
                updateEntry(criterionId, { audioBlobKey, audioDataUrl: undefined });
                return;
            }
            try {
                const audioDataUrl = await fileToDataUrl(result.blob);
                if (wiped()) return;
                if (!secondMarker && isOffline()) {
                    // The device store refused this recording after all and it was not limited to what fits
                    // inline, so a save that runs out of room would drop it: hand the teacher a copy.
                    const used = localStorageCharsAfterSavingGrades(grades);
                    const needed =
                        copies * audioDataUrl.length + unsavedAudioChars(draftEntries, savedEntries, copiesOf);
                    if (used === null || used + needed > LOCAL_STORAGE_QUOTA_CHARS) {
                        saveAs(result.blob, `voice-feedback-${criterionId}.webm`);
                        showToast(t('gradeStudent.voice_saved_as_download'), 'warning');
                    }
                }
                updateEntry(criterionId, { audioDataUrl, audioBlobKey: undefined });
            } catch (err) {
                console.error('Failed to encode voice feedback recording', err);
            }
        },
        [
            audioRecorder,
            updateEntry,
            secondMarker,
            sr?.entries,
            existingSR?.entries,
            showToast,
            t,
            allStudentRubrics,
            audioCopies,
        ]
    );
    useEffect(() => {
        stopAudioRecordingRef.current = (criterionId) => void stopAudioRecording(criterionId);
    }, [stopAudioRecording]);

    const voice = useVoiceGrading(
        (critIdx, lvlIdx) => {
            const crit = rubric?.criteria[critIdx];
            if (!crit) return;
            const level = crit.levels[lvlIdx];
            if (!level) return;
            updateEntry(crit.id, { levelId: level.id, overridePoints: undefined });
        },
        (text) => {
            /* v8 ignore next -- sr is non-null whenever the voice hook is active */
            setSr((p) => (p ? { ...p, overallComment: (p.overallComment ? p.overallComment + ' ' : '') + text } : p));
            setIsDirty(true);
        },
        ({ nl: 'nl-NL', fr: 'fr-FR', de: 'de-DE', es: 'es-ES' } as Record<string, string>)[settings.language] ?? 'en-US'
    );

    const handlePrint = useCallback(() => {
        /* v8 ignore next -- orientation is required on RubricFormat */
        const orientation = rubric?.format?.orientation ?? 'portrait';
        const style = document.createElement('style');
        style.textContent = `@page { size: A4 ${orientation}; }`;
        document.head.appendChild(style);
        window.print();
        document.head.removeChild(style);
    }, [rubric]);

    // Memoized so a keystroke in the comment editor (which re-renders this component on every
    // change) doesn't re-scan the full app-wide attachments/analysisResults arrays each time.
    const rubricAttachments = useMemo(
        () => attachments.filter((a) => a.rubricId === rubricId),
        [attachments, rubricId]
    );
    const studentAttachments = useMemo(
        () => attachments.filter((a) => a.studentId === studentId),
        [attachments, studentId]
    );
    const existingAnalysisResult = useMemo(
        () => analysisResults.find((r) => r.rubricId === rubricId && r.studentId === studentId),
        [analysisResults, rubricId, studentId]
    );

    // The classmate just before this one in the roster: their feedback on the same criterion is the
    // most useful starting point when a class hands in similar work.
    const previousFeedbackFor = useCallback(
        (criterionId: string) => {
            const index = classStudents.findIndex((s) => s.id === studentId);
            if (index <= 0) return undefined;
            const previous = classStudents[index - 1];
            const entry = studentRubrics
                .find((item) => item.rubricId === rubricId && item.studentId === previous.id)
                ?.entries.find((e) => e.criterionId === criterionId);
            const text = stripCommentHtml(entry?.comment ?? '').trim();
            return text ? { name: previous.name, text } : undefined;
        },
        [classStudents, studentId, studentRubrics, rubricId]
    );
    // Every criterion comment from earlier grades, with the student it was written for. Built once
    // per roster change so the composer's phrase search never re-scans the grade collection (#887).
    const pastFeedbackComments = useMemo<PriorCommentSource[]>(() => {
        const names = new Map(students.map((s) => [s.id, s.name]));
        const comments: PriorCommentSource[] = [];
        for (const item of studentRubrics) {
            const name = names.get(item.studentId);
            for (const entry of item.entries) {
                const text = stripCommentHtml(entry.comment ?? '').trim();
                if (!text) continue;
                comments.push({
                    id: `${item.id}:${entry.criterionId}`,
                    text,
                    source: 'feedback',
                    label: name,
                });
            }
        }
        return comments;
    }, [students, studentRubrics]);

    // One menu for the whole card list: it opens on whichever criterion card was right-clicked.
    const cardMenu = useContextMenu();
    const copyFeedback = useCopyFeedback();
    const copyFeedbackText = (text: string) => void copyFeedback(text);

    if (!rubric || !student || !sr)
        return (
            <div className="page-content">
                {t('gradeStudent.error_not_found')}{' '}
                <button onClick={() => navigate(-1)}>{t('gradeStudent.action_back')}</button>
            </div>
        );

    const handleExportPdf = async () => {
        /* v8 ignore next -- the not-found render above gates on sr/rubric/student */
        if (!sr || !rubric || !student) return;
        try {
            await exportSinglePdf(sr, rubric, student, scale, { orientation: rubric.format.orientation });
            logAuditEvent('export', 'export_pdf', 'rubric', rubric.id);
        } catch {
            // No print dialog opened, so nothing was exported: say so instead of logging a saved file (#701).
            showToast(t('toast.export_error'), 'error');
        }
    };

    const fmt = rubric.format;
    const orderedLevels = (c: (typeof rubric.criteria)[0]) => sharedOrderedLevels(c, fmt);

    const hasSelfAssessment = rubricSelfAssessment(sr, rubric).hasAny;

    // Helper to set a sub-item score
    function setSubItemScore(entry: ScoreEntry, subItemId: string, score: number) {
        const currentScores = entry.subItemScores ?? {};
        updateEntry(entry.criterionId, { subItemScores: { ...currentScores, [subItemId]: score } });
    }

    // Quick-insert a bank comment into the focused criterion's editor (grid detail panel).
    const insertCommentChip = (item: CommentBankItem) => {
        commentEditorRef.current?.insertContent(item.text);
        recordCommentBankUsage(item.id);
    };

    // A hit from the "similar past comments" search: bank snippets keep their usage count,
    // feedback copied from a past grade is inserted as plain text.
    const insertPriorComment = (item: RankedPriorComment) => {
        commentEditorRef.current?.insertContent(escapeHtml(item.text));
        if (item.source === 'bank') recordCommentBankUsage(item.id);
    };

    const isSinglePoint = rubric.scoringMode === 'single-point';
    const useGrid = gradingView === 'grid' && !isSinglePoint;

    // Rarely-used header actions collapse behind the settings-cog menu (directive 3);
    // Back / Save / Save-&-Next stay surfaced in the Topbar.
    const allMenuActions: GradingAction[] = [
        {
            key: 'voice',
            icon: voice.isListening ? <MicOff size={15} /> : <Mic size={15} />,
            label: voice.isListening ? t('gradeStudent.action_voice_stop') : t('gradeStudent.action_voice_start'),
            onClick: voice.toggleListening,
            active: voice.isListening,
        },
        {
            key: 'nav-scope',
            icon: <Users size={15} />,
            // The label names what clicking does; the checkmark shows which scope is live now.
            label:
                navScope === 'current-class'
                    ? t('gradeStudent.nav_scope_switch_all')
                    : t('gradeStudent.nav_scope_switch_current'),
            active: navScope === 'rubric-classes',
            onClick: () =>
                updateSettings({
                    gradeNavigationScope: navScope === 'current-class' ? 'rubric-classes' : 'current-class',
                }),
        },
        {
            key: 'attachments',
            icon: <Paperclip size={15} />,
            label: t('gradeStudent.action_attachments'),
            onClick: () => setShowAttachPanel((p) => !p),
        },
        ...(studentAttachments.length > 0
            ? [
                  {
                      key: 'analyse',
                      icon: <ScanSearch size={15} />,
                      label: t('analysis.open_panel', 'Analyse student document'),
                      onClick: () => setShowAnalysisPanel(true),
                  },
              ]
            : []),
        {
            key: 'essay-assign',
            icon: <PenLine size={15} />,
            label: t('gradeStudent.action_essay'),
            onClick: () => setShowEssayAssignment(true),
        },
        {
            key: 'essay-import',
            icon: <Upload size={15} />,
            label: t('gradeStudent.action_import_essay'),
            onClick: () => setShowEssayImport(true),
        },
        {
            key: 'not-handed-in',
            icon: <XCircle size={15} />,
            label: t('gradeStudent.action_not_handed_in'),
            onClick: handleNotHandedIn,
        },
        ...(existingSR
            ? [
                  {
                      key: 'co-grade',
                      icon: <UserCheck size={15} />,
                      label: t('coGrading.action_co_grade'),
                      onClick: () => setShowCoGradeModal(true),
                  },
              ]
            : []),
        {
            key: 'export-pdf',
            icon: <FileDown size={15} />,
            label: t('gradeStudent.action_export_pdf'),
            onClick: handleExportPdf,
        },
        {
            key: 'print',
            icon: <Printer size={15} />,
            label: t('gradeStudent.action_print'),
            onClick: handlePrint,
        },
        {
            key: 'shortcuts',
            icon: <Keyboard size={15} />,
            label: t('gradeStudent.shortcuts_title'),
            onClick: () => setShowShortcuts(true),
        },
        {
            key: 'tour',
            icon: <HelpCircle size={15} />,
            label: t('tutorial.grading_tour_button'),
            onClick: () => setTourRun(true),
        },
        ...(existingSR
            ? [
                  {
                      key: 'delete-grade',
                      icon: <Trash2 size={15} />,
                      label: t('gradeStudent.action_delete_grade'),
                      onClick: () => {
                          setDeleteGradeScope('student');
                          setShowDeleteGrade(true);
                      },
                      danger: true,
                  },
              ]
            : []),
    ];
    // A second mark is a colleague's view of the same work: it assigns nothing, records no hand-in
    // and is deleted or settled on Second marking, not here.
    const menuActions = secondMarker
        ? allMenuActions.filter((a) => !SECOND_MARKING_HIDDEN_ACTIONS.has(a.key))
        : allMenuActions;

    // Phase 1 group grading: other students sharing this groupId get this grade's scores/comment
    // copied to them on save (AppContext's SAVE_STUDENT_RUBRIC reducer case does the fan-out).
    // groupId is set at group-creation time and never edited locally, so existingSR (not the
    // possibly-unsaved sr state) is the right read here.
    const groupMemberNames: string[] = existingSR?.groupId
        ? studentRubrics
              .filter((other) => other.groupId === existingSR.groupId && other.studentId !== studentId)
              .map((other) => students.find((s) => s.id === other.studentId)?.name)
              .filter((name): name is string => Boolean(name))
        : [];
    const groupName = existingSR?.groupId ? existingSR.groupName : undefined;

    return (
        <>
            <ConfirmDialog {...confirmDialogProps} />
            <PageTour
                steps={gradingTourSteps}
                run={tourRun}
                onFinish={() => setTourRun(false)}
                onStartRequest={() => setTourRun(true)}
                tourId="grading"
            />
            <Topbar
                title={`${t('gradeStudent.title_prefix')} ${student.name}`}
                actions={
                    <>
                        {/* The page grading was opened from (carried in ?from=), else the rubric's grading
                            queue: a named destination that survives a bookmark or refresh, where navigate(-1) did not. */}
                        <button className="btn btn-ghost btn-sm" onClick={() => navigate(queueBackPath)}>
                            <ArrowLeft size={15} /> {t('gradeStudent.action_back')}
                        </button>
                        {voice.isListening && (
                            <button
                                className="btn btn-danger btn-sm pulse no-print"
                                onClick={voice.toggleListening}
                                title={t('gradeStudent.action_voice_stop')}
                            >
                                <MicOff size={15} /> {t('gradeStudent.voice_listening')}
                            </button>
                        )}
                        <GradingActionsMenu actions={menuActions} />
                        <button className="btn btn-primary btn-sm" onClick={handleSave}>
                            <Save size={15} /> {saved ? t('gradeStudent.action_saved') : t('gradeStudent.action_save')}
                        </button>
                        {nextStudent && (
                            <button
                                className="btn btn-primary btn-sm"
                                onClick={handleSaveAndNext}
                                title={
                                    nextReason === 'notHandedIn'
                                        ? t('gradeStudent.next_not_handed_in_title')
                                        : t('gradeStudent.action_save_next_named', { name: nextStudent.name })
                                }
                                aria-label={t('gradeStudent.action_save_next_named', { name: nextStudent.name })}
                            >
                                <Save size={15} />
                                <ChevronRight size={14} />
                                {nextStudent.name.split(' ')[0]}
                            </button>
                        )}
                    </>
                }
            />
            <div className="page-content fade-in" onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd}>
                <div className="no-print" style={{ marginBottom: 8 }}>
                    <AccommodationBadges
                        readAloud={student.readAloudAccommodation}
                        time={student.timeAccommodation}
                        extraTimePercent={student.extraTimePercent}
                        style={{ marginLeft: 0, marginRight: 6 }}
                    />
                </div>
                {/* Print-only header */}
                <div className="print-only" style={{ marginBottom: 16 }}>
                    <h2 style={{ margin: 0 }}>{rubric.name}</h2>
                    <p style={{ margin: '4px 0 0', color: '#555', fontSize: '0.9rem' }}>
                        {student.name} &middot; {formatDate(new Date())}
                    </p>
                </div>

                {sr.notHandedIn && (
                    <div
                        role="status"
                        className="card no-print"
                        style={{
                            marginBottom: 16,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 12,
                            flexWrap: 'wrap',
                            fontSize: '0.85rem',
                            borderColor: 'var(--amber, #f59e0b)',
                            background: 'color-mix(in srgb, var(--amber, #f59e0b) 10%, transparent)',
                        }}
                    >
                        <XCircle size={16} style={{ color: 'var(--amber, #f59e0b)', flexShrink: 0 }} />
                        <span style={{ flex: 1, minWidth: 200 }}>{t('gradeStudent.nhi_banner')}</span>
                        <button className="btn btn-secondary btn-sm" onClick={handleUndoNotHandedIn}>
                            {t('gradeStudent.nhi_undo')}
                        </button>
                    </div>
                )}

                {readOnly && (
                    <div
                        role="status"
                        className="card no-print"
                        style={{
                            marginBottom: 16,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 10,
                            fontSize: '0.85rem',
                            borderColor: 'var(--accent)',
                            background: 'var(--accent-soft)',
                        }}
                    >
                        <Eye size={16} style={{ color: 'var(--accent-text)', flexShrink: 0 }} aria-hidden="true" />
                        {t('gradeStudent.view_only_class')}
                    </div>
                )}
                {secondMarker && (
                    <div
                        role="status"
                        className="card no-print"
                        data-testid="second-marking-banner"
                        style={{
                            marginBottom: 16,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 12,
                            flexWrap: 'wrap',
                            fontSize: '0.85rem',
                            borderColor: 'var(--accent)',
                            background: 'color-mix(in srgb, var(--accent) 8%, transparent)',
                        }}
                    >
                        <UserCheck
                            size={16}
                            style={{ color: 'var(--accent-text)', flexShrink: 0 }}
                            aria-hidden="true"
                        />
                        <span style={{ flex: 1, minWidth: 200 }}>
                            {t('coGrading.second_marking_banner', { name: secondMarkerName })}
                        </span>
                        <Link to="/second-marking" className="btn btn-ghost btn-sm">
                            {t('navigation.moderation')}
                        </Link>
                    </div>
                )}
                {dbStatus.isConnected && (
                    <LastEditedNote
                        editorId={existingSR?.lastEditedBy}
                        currentUserId={dbStatus.userId}
                        at={existingSR?.updatedAt ?? existingSR?.gradedAt}
                    />
                )}

                {hasNewerVersion && (
                    <div
                        role="status"
                        className="card no-print"
                        style={{
                            marginBottom: 16,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 12,
                            flexWrap: 'wrap',
                            fontSize: '0.85rem',
                            borderColor: 'var(--accent)',
                            background: 'color-mix(in srgb, var(--accent) 8%, transparent)',
                        }}
                    >
                        <History size={16} style={{ color: 'var(--accent-text)', flexShrink: 0 }} aria-hidden="true" />
                        <span style={{ flex: 1, minWidth: 200 }}>
                            {rubricChanges.length > 0
                                ? t('gradeStudent.version_banner_rubric', { count: rubricChanges.length })
                                : scaleChanged
                                  ? t('gradeStudent.version_banner_scale')
                                  : t('gradeStudent.version_banner_scoring')}
                            {rubricChanges.length > 0 &&
                                scaleChanged &&
                                ` ${t('gradeStudent.version_banner_scale_too')}`}
                        </span>
                        {rubricChanges.length > 0 && (
                            <button className="btn btn-ghost btn-sm" onClick={() => setShowVersionDiff(true)}>
                                {t('gradeStudent.version_show_changes')}
                            </button>
                        )}
                        <button className="btn btn-secondary btn-sm" onClick={() => void handleRegradeOnLatest()}>
                            {t('gradeStudent.regrade_latest_action')}
                        </button>
                    </div>
                )}

                {groupMemberNames.length > 0 && (
                    <div
                        className="card no-print"
                        style={{
                            marginBottom: 16,
                            fontSize: '0.85rem',
                            color: 'var(--text-muted)',
                            background: 'var(--bg-elevated)',
                        }}
                    >
                        {groupName
                            ? t('gradeStudent.group_grade_banner_named', {
                                  name: groupName,
                                  names: groupMemberNames.join(', '),
                              })
                            : t('gradeStudent.group_grade_banner', { names: groupMemberNames.join(', ') })}
                    </div>
                )}

                {/* Modifier + export panel */}
                <div
                    data-tour="grading-modifier"
                    className="card no-print"
                    style={{ marginBottom: 16, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}
                >
                    <span
                        style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            fontSize: '0.72rem',
                            color: 'var(--text-muted)',
                            fontWeight: 600,
                            textTransform: 'uppercase',
                            flexShrink: 0,
                        }}
                    >
                        {t('gradeStudent.label_modifier')}
                        <HelpPopover title={t('help.score_modifier_title')}>
                            {t('help.score_modifier_body')}
                        </HelpPopover>
                    </span>
                    <div
                        style={{
                            display: 'flex',
                            gap: 6,
                            alignItems: 'center',
                            flex: 1,
                            minWidth: 280,
                            flexWrap: 'wrap',
                        }}
                    >
                        {/* maxWidth bounds the select so a long translated option can't push the
                            number input, reason field, or export button out of the row; minWidth
                            keeps it from clipping "Points offset" (and longer translations) mid-word. */}
                        <select
                            aria-label={t('gradeStudent.label_modifier')}
                            value={sr.globalModifier?.type ?? 'percentage'}
                            onChange={(e) => {
                                /* v8 ignore next -- sr is non-null whenever the inputs render */
                                setSr((p) =>
                                    p
                                        ? {
                                              ...p,
                                              globalModifier: {
                                                  type: e.target.value as Modifier['type'],
                                                  value: p.globalModifier?.value ?? 0,
                                                  reason: p.globalModifier?.reason ?? '',
                                              },
                                          }
                                        : p
                                );
                                setIsDirty(true);
                            }}
                            style={{ flexShrink: 0, minWidth: 110, maxWidth: 190 }}
                        >
                            <option value="percentage">{t('gradeStudent.offset_percentage')}</option>
                            <option value="points">{t('gradeStudent.offset_points')}</option>
                        </select>
                        <input
                            type="number"
                            aria-label={t('gradeStudent.label_modifier')}
                            value={sr.globalModifier?.value ?? 0}
                            onChange={(e) => {
                                /* v8 ignore next -- sr is non-null whenever the inputs render */
                                setSr((p) =>
                                    p
                                        ? {
                                              ...p,
                                              globalModifier: {
                                                  type: p.globalModifier?.type ?? 'percentage',
                                                  value: Number(e.target.value),
                                                  reason: p.globalModifier?.reason ?? '',
                                              },
                                          }
                                        : p
                                );
                                setIsDirty(true);
                            }}
                            style={{ width: 60, flexShrink: 0 }}
                        />
                        <input
                            type="text"
                            placeholder={t('gradeStudent.modifier_reason_placeholder')}
                            value={sr.globalModifier?.reason ?? ''}
                            onChange={(e) => {
                                /* v8 ignore next -- sr is non-null whenever the inputs render */
                                setSr((p) =>
                                    p
                                        ? {
                                              ...p,
                                              globalModifier: {
                                                  type: p.globalModifier?.type ?? 'percentage',
                                                  value: p.globalModifier?.value ?? 0,
                                                  reason: e.target.value,
                                              },
                                          }
                                        : p
                                );
                                setIsDirty(true);
                            }}
                            style={{ flex: 1, minWidth: 80 }}
                        />
                    </div>
                    <button className="btn btn-secondary btn-sm" onClick={handleExportPdf} style={{ flexShrink: 0 }}>
                        <FileDown size={14} /> {t('gradeStudent.action_export_pdf')}
                    </button>
                </div>

                {/* Grading layout toggle — grid applies to multi-level rubrics only */}
                {!isSinglePoint && (
                    <div className="no-print" style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
                        <SegmentedToggle
                            size="sm"
                            ariaLabel={t('gradeStudent.view_layout_label')}
                            value={gradingView}
                            onChange={setGradingView}
                            options={[
                                {
                                    value: 'cards',
                                    label: t('common.view_cards'),
                                    icon: <Rows3 size={14} />,
                                },
                                {
                                    value: 'grid',
                                    label: t('common.view_grid'),
                                    icon: <LayoutGrid size={14} />,
                                },
                            ]}
                        />
                    </div>
                )}

                {/* Standards display toggle */}
                {rubric.criteria.some(
                    (c) => c.linkedStandard || (c.linkedStandards && c.linkedStandards.length > 0)
                ) && (
                    <div className="no-print" style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
                        <div
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 4,
                                fontSize: '0.75rem',
                                color: 'var(--text-muted)',
                            }}
                        >
                            Standards:
                            <div
                                style={{
                                    display: 'flex',
                                    background: 'var(--bg-elevated)',
                                    borderRadius: 6,
                                    padding: 2,
                                    marginLeft: 4,
                                }}
                            >
                                <button
                                    className={`btn btn-sm ${!showStdDesc ? 'btn-white shadow-sm' : 'btn-ghost'}`}
                                    onClick={() => setShowStdDesc(false)}
                                    style={{ fontSize: '0.72rem', padding: '2px 8px' }}
                                >
                                    Code
                                </button>
                                <button
                                    className={`btn btn-sm ${showStdDesc ? 'btn-white shadow-sm' : 'btn-ghost'}`}
                                    onClick={() => setShowStdDesc(true)}
                                    style={{ fontSize: '0.72rem', padding: '2px 8px' }}
                                >
                                    Description
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {rubric.tiered && summary && (
                    <TieredGradingBar
                        config={rubric.tiered}
                        tierId={tierId}
                        classTierId={classTierId}
                        requirementsMet={sr.requirementsMet}
                        verdictOverride={sr.verdictOverride}
                        verdict={summary.verdict}
                        percentage={summary.modifiedPercentage}
                        complete={gradingComplete}
                        onChange={updateTiered}
                    />
                )}

                {/* Rubric — grid layout (multi-level rubrics) */}
                {useGrid && (
                    <GradingGrid
                        criteria={criteria}
                        sr={sr}
                        fmt={fmt}
                        orderedLevels={orderedLevels}
                        focusedIdx={focusedCriterionIdx}
                        setFocusedIdx={setFocusedCriterionIdx}
                        updateEntry={updateEntry}
                        setSubItemScore={setSubItemScore}
                        commentBank={commentBank}
                        pastFeedback={pastFeedbackComments}
                        commentEditorRef={commentEditorRef}
                        onInsertChip={insertCommentChip}
                        onInsertPriorComment={insertPriorComment}
                        onBrowseAll={(cid) => setShowCommentBankFor(cid)}
                        recordingKey={audioRecorder.recordingKey}
                        onStartAudio={startAudioRecording}
                        onStopAudio={stopAudioRecording}
                        previousFeedbackFor={previousFeedbackFor}
                        onInsertPreviousFeedback={(_criterionId, text) =>
                            commentEditorRef.current?.insertContent(escapeHtml(text))
                        }
                    />
                )}

                {/* Rubric — card per criterion */}
                {!useGrid && (
                    <div
                        data-tour="grading-criteria"
                        style={{
                            marginBottom: 20,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 12,
                            fontFamily: fmt.fontFamily,
                            fontSize: fmt.fontSize,
                        }}
                    >
                        <ContextMenu {...cardMenu.menuProps} />
                        {criteria.map((c, criterionIndex) => {
                            const entry = sr.entries.find((e) => e.criterionId === c.id)!;
                            const levels = orderedLevels(c);
                            const isCriterionFocused = focusedCriterionIdx === criterionIndex;

                            return (
                                <div
                                    key={c.id}
                                    className="card print-criterion"
                                    // Focusable so Escape can hand focus back to the card after a
                                    // right-click on a part of it that is not a control itself.
                                    tabIndex={-1}
                                    data-longpress
                                    onContextMenu={(e) =>
                                        cardMenu.open(
                                            e,
                                            criterionMenuItems({
                                                // A single-point card scores through its outcome buttons, so
                                                // its menu omits the level actions.
                                                levels: isSinglePoint ? [] : levels,
                                                entry,
                                                labels: {
                                                    setLevel: (level) => t('gradeStudent.menu_set_level', { level }),
                                                    openCommentBank: t('gradeStudent.comment_open_bank'),
                                                    copyFeedback: t('gradeStudent.menu_copy_feedback'),
                                                    usePrevious: (name) =>
                                                        t('gradeStudent.menu_use_previous_feedback', { name }),
                                                },
                                                previous: previousFeedbackFor(c.id),
                                                selectLevel: (levelId) =>
                                                    updateEntry(c.id, { levelId, overridePoints: undefined }),
                                                openCommentBank: () => {
                                                    setActiveCommentCrit(c.id);
                                                    setShowCommentBankFor(c.id);
                                                },
                                                copyFeedback: copyFeedbackText,
                                                // Nothing to insert into while this card's comment box is closed.
                                                insertPrevious:
                                                    activeCommentCrit === c.id
                                                        ? (text) =>
                                                              commentEditorRef.current?.insertContent(escapeHtml(text))
                                                        : undefined,
                                            }),
                                            t('gradeStudent.menu_label')
                                        )
                                    }
                                    style={{
                                        padding: 16,
                                        outline: isCriterionFocused ? '2px solid var(--focus-ring)' : undefined,
                                        outlineOffset: 2,
                                    }}
                                    ref={(el) => {
                                        criterionCardsRef.current[criterionIndex] = el;
                                    }}
                                    onFocus={() => {
                                        scrollToFocusedRef.current = false;
                                        setFocusedCriterionIdx(criterionIndex);
                                    }}
                                >
                                    {/* Criterion header */}
                                    <div
                                        style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 12 }}
                                    >
                                        <div style={{ flex: 1 }}>
                                            <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>{c.title}</div>
                                            {c.description && (
                                                <div
                                                    style={{
                                                        fontSize: '0.8em',
                                                        color: 'var(--text-muted)',
                                                        marginTop: 2,
                                                    }}
                                                >
                                                    {c.description}
                                                </div>
                                            )}
                                            {c.linkedStandard && (
                                                <div
                                                    style={{
                                                        marginTop: 4,
                                                        fontSize: '0.72em',
                                                        color: 'var(--accent-text)',
                                                        display: 'flex',
                                                        alignItems: 'flex-start',
                                                        gap: 3,
                                                    }}
                                                    title={
                                                        showStdDesc
                                                            ? (c.linkedStandard.statementNotation ?? '')
                                                            : c.linkedStandard.description
                                                    }
                                                >
                                                    <Info size={10} style={{ flexShrink: 0, marginTop: 2 }} />{' '}
                                                    {showStdDesc
                                                        ? c.linkedStandard.description
                                                        : (c.linkedStandard.statementNotation ??
                                                          t('gradeStudent.label_standard'))}
                                                </div>
                                            )}
                                            {(c.linkedStandards || []).map((std, idx) => (
                                                <div
                                                    key={idx}
                                                    style={{
                                                        marginTop: 4,
                                                        fontSize: '0.72em',
                                                        color: 'var(--accent-text)',
                                                        display: 'flex',
                                                        alignItems: 'flex-start',
                                                        gap: 3,
                                                    }}
                                                    title={
                                                        showStdDesc ? (std.statementNotation ?? '') : std.description
                                                    }
                                                >
                                                    <Info size={10} style={{ flexShrink: 0, marginTop: 2 }} />{' '}
                                                    {showStdDesc
                                                        ? std.description
                                                        : (std.statementNotation ?? t('gradeStudent.label_standard'))}
                                                </div>
                                            ))}
                                            {entry.overridePoints !== undefined && (
                                                <div
                                                    style={{
                                                        fontSize: '0.75em',
                                                        color: 'var(--yellow-text)',
                                                        marginTop: 3,
                                                    }}
                                                >
                                                    {t('gradeStudent.label_override')} {entry.overridePoints}
                                                    {t('gradeStudent.table_points')}
                                                </div>
                                            )}
                                            <BestFitHint
                                                criterion={c}
                                                entry={entry}
                                                accentColor={fmt.accentColor}
                                                style={{ marginTop: 6 }}
                                                onApply={(levelId) =>
                                                    updateEntry(c.id, { levelId, overridePoints: undefined })
                                                }
                                            />
                                        </div>
                                        <div
                                            className="no-print"
                                            style={{ display: 'flex', gap: 6, alignItems: 'center', flexShrink: 0 }}
                                        >
                                            {fmt.showWeights && <span className="badge badge-blue">{c.weight}%</span>}
                                            <MenuButton
                                                className="menu-touch-only"
                                                label={t('gradeStudent.menu_label')}
                                            />
                                            <button
                                                type="button"
                                                className="btn btn-ghost btn-icon btn-sm"
                                                data-tour={criterionIndex === 0 ? 'grading-comment' : undefined}
                                                onClick={() =>
                                                    setActiveCommentCrit(activeCommentCrit === c.id ? null : c.id)
                                                }
                                                style={{
                                                    color: entry.comment ? 'var(--accent-text)' : 'var(--text-dim)',
                                                }}
                                                title={t('gradeStudent.comment_open_bank')}
                                                aria-label={t('gradeStudent.comment_open_bank')}
                                            >
                                                <MessageSquare size={15} />
                                            </button>
                                        </div>
                                    </div>

                                    {/* Single-point rubric: Exceeds / Meets / Not Yet buttons */}
                                    {rubric.scoringMode === 'single-point' &&
                                        (() => {
                                            const proficiency = c.levels[0];
                                            const outcomes: Array<{
                                                value: 'exceeds' | 'meets' | 'not-yet';
                                                label: string;
                                                color: string;
                                            }> = [
                                                {
                                                    value: 'exceeds',
                                                    label: t('gradeStudent.single_point_exceeds'),
                                                    color: '#10b981',
                                                },
                                                {
                                                    value: 'meets',
                                                    label: t('gradeStudent.single_point_meets'),
                                                    color: fmt.accentColor,
                                                },
                                                {
                                                    value: 'not-yet',
                                                    label: t('gradeStudent.single_point_not_yet'),
                                                    color: '#ef4444',
                                                },
                                            ];
                                            return (
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                                                    {proficiency?.description && (
                                                        <div
                                                            style={{
                                                                padding: '10px 14px',
                                                                background: 'var(--bg-elevated)',
                                                                borderRadius: 8,
                                                                fontSize: '0.85em',
                                                                color: 'var(--text-muted)',
                                                                border: '1px solid var(--border)',
                                                            }}
                                                        >
                                                            <span
                                                                style={{
                                                                    fontSize: '0.7em',
                                                                    textTransform: 'uppercase',
                                                                    fontWeight: 600,
                                                                    color: 'var(--text-dim)',
                                                                    display: 'block',
                                                                    marginBottom: 4,
                                                                }}
                                                            >
                                                                {t('gradeStudent.single_point_standard_label')}
                                                            </span>
                                                            {proficiency.description}
                                                        </div>
                                                    )}
                                                    <div style={{ display: 'flex', gap: 10 }}>
                                                        {outcomes.map((o) => {
                                                            const isSelected = entry.singlePointOutcome === o.value;
                                                            return (
                                                                <button
                                                                    key={o.value}
                                                                    type="button"
                                                                    className="level-btn"
                                                                    style={
                                                                        isSelected
                                                                            ? {
                                                                                  borderColor: o.color,
                                                                                  background: `${o.color}1a`,
                                                                                  flex: 1,
                                                                              }
                                                                            : { flex: 1 }
                                                                    }
                                                                    onClick={() =>
                                                                        updateEntry(c.id, {
                                                                            singlePointOutcome: isSelected
                                                                                ? undefined
                                                                                : o.value,
                                                                            levelId: null,
                                                                        })
                                                                    }
                                                                >
                                                                    <span
                                                                        style={{
                                                                            fontWeight: 700,
                                                                            fontSize: '0.95em',
                                                                            color: isSelected ? o.color : 'var(--text)',
                                                                        }}
                                                                    >
                                                                        {o.label}
                                                                    </span>
                                                                </button>
                                                            );
                                                        })}
                                                    </div>
                                                </div>
                                            );
                                        })()}

                                    {/* Level cards (standard mode) */}
                                    {rubric.scoringMode !== 'single-point' && (
                                        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                                            {levels.map((level, levelIndex) => {
                                                const isSelected = entry.levelId === level.id;
                                                const shortcutNum = levelIndex + 1;
                                                const toggleLevel = () =>
                                                    updateEntry(c.id, {
                                                        levelId: isSelected ? null : level.id,
                                                        overridePoints: undefined,
                                                    });
                                                // The card holds sliders and steppers, so it can't itself be a
                                                // <button>: only its header is, and the controls sit beside it.
                                                return (
                                                    <div
                                                        key={level.id}
                                                        role="group"
                                                        aria-label={level.label}
                                                        data-tour={
                                                            levelIndex === 0 && criterionIndex === 0
                                                                ? 'grading-level-btn'
                                                                : undefined
                                                        }
                                                        className={`level-btn${isSelected ? ' selected' : ''}`}
                                                        style={
                                                            isSelected
                                                                ? {
                                                                      borderColor: fmt.accentColor,
                                                                      background: `${fmt.accentColor}1a`,
                                                                  }
                                                                : {}
                                                        }
                                                        onClick={(e) => {
                                                            if (e.target === e.currentTarget) toggleLevel();
                                                        }}
                                                    >
                                                        <button
                                                            type="button"
                                                            className="level-btn-select"
                                                            aria-pressed={isSelected}
                                                            title={
                                                                characterShortcuts && shortcutNum <= 5
                                                                    ? t('gradeStudent.level_shortcut_hint', {
                                                                          num: shortcutNum,
                                                                      })
                                                                    : undefined
                                                            }
                                                            onClick={toggleLevel}
                                                        >
                                                            {/* Label + points badge */}
                                                            <div
                                                                style={{
                                                                    display: 'flex',
                                                                    justifyContent: 'space-between',
                                                                    alignItems: 'baseline',
                                                                    marginBottom: 5,
                                                                    gap: 6,
                                                                }}
                                                            >
                                                                <span
                                                                    style={{
                                                                        fontWeight: 700,
                                                                        fontSize: '0.88em',
                                                                        color: isSelected
                                                                            ? fmt.accentColor
                                                                            : 'var(--text)',
                                                                    }}
                                                                >
                                                                    {characterShortcuts &&
                                                                        isCriterionFocused &&
                                                                        shortcutNum <= 5 && (
                                                                            <span
                                                                                className="level-btn-shortcut-hint"
                                                                                style={{
                                                                                    display: 'inline-block',
                                                                                    marginRight: 5,
                                                                                    fontSize: '0.75em',
                                                                                    fontWeight: 700,
                                                                                    background: isSelected
                                                                                        ? fmt.accentColor
                                                                                        : 'var(--bg)',
                                                                                    color: isSelected
                                                                                        ? '#fff'
                                                                                        : 'var(--text-muted)',
                                                                                    border: '1px solid var(--border)',
                                                                                    borderRadius: 3,
                                                                                    padding: '0 4px',
                                                                                    verticalAlign: 'middle',
                                                                                }}
                                                                            >
                                                                                {shortcutNum}
                                                                            </span>
                                                                        )}
                                                                    {level.label}
                                                                </span>
                                                                {level.cefrLevel && (
                                                                    <span
                                                                        style={{
                                                                            fontSize: '0.65em',
                                                                            fontWeight: 700,
                                                                            padding: '1px 5px',
                                                                            borderRadius: 3,
                                                                            background: isSelected
                                                                                ? 'rgba(255,255,255,0.25)'
                                                                                : 'var(--accent-soft)',
                                                                            color: isSelected
                                                                                ? '#fff'
                                                                                : 'var(--accent)',
                                                                            flexShrink: 0,
                                                                            letterSpacing: '0.03em',
                                                                        }}
                                                                    >
                                                                        {level.cefrLevel}
                                                                    </span>
                                                                )}
                                                                {fmt.showPoints && (
                                                                    <span
                                                                        style={{
                                                                            fontSize: '0.72em',
                                                                            color: isSelected
                                                                                ? fmt.accentColor
                                                                                : 'var(--text-muted)',
                                                                            fontWeight: 600,
                                                                            flexShrink: 0,
                                                                        }}
                                                                    >
                                                                        {level.minPoints === level.maxPoints
                                                                            ? `${level.minPoints}${t('gradeStudent.table_points')}`
                                                                            : `${level.minPoints}–${level.maxPoints}${t('gradeStudent.table_points')}`}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            {/* Description */}
                                                            {level.description ? (
                                                                <p
                                                                    style={{
                                                                        margin: 0,
                                                                        fontSize: '0.8em',
                                                                        color: isSelected
                                                                            ? 'var(--text)'
                                                                            : 'var(--text-muted)',
                                                                        lineHeight: 1.45,
                                                                    }}
                                                                >
                                                                    {level.description}
                                                                </p>
                                                            ) : (
                                                                <p
                                                                    style={{
                                                                        margin: 0,
                                                                        fontSize: '0.8em',
                                                                        color: 'var(--text-dim)',
                                                                        fontStyle: 'italic',
                                                                    }}
                                                                >
                                                                    {t('gradeStudent.level_select')}
                                                                </p>
                                                            )}
                                                        </button>
                                                        {level.subItems.length > 0 && (
                                                            <div
                                                                style={{
                                                                    marginTop: 8,
                                                                    paddingTop: 8,
                                                                    borderTop: `1px solid ${isSelected ? fmt.accentColor + '40' : 'var(--border)'}`,
                                                                }}
                                                            >
                                                                <SubItemChecklist
                                                                    criterion={c}
                                                                    level={level}
                                                                    entry={entry}
                                                                    accentColor={fmt.accentColor}
                                                                    selected={isSelected}
                                                                    standardsDisplay={
                                                                        showStdDesc ? 'description' : 'notation'
                                                                    }
                                                                    onToggleTick={(id) =>
                                                                        updateEntry(c.id, {
                                                                            checkedSubItems: toggleTick(entry, id),
                                                                        })
                                                                    }
                                                                    onScore={(id, v) => setSubItemScore(entry, id, v)}
                                                                />
                                                            </div>
                                                        )}
                                                        {/* Base-points range slider (selected only, when range exists) */}
                                                        {isSelected &&
                                                            (level.minPoints !== level.maxPoints ||
                                                                level.subItems.length === 0) && (
                                                                <div
                                                                    style={{
                                                                        marginTop: 8,
                                                                        paddingTop: 8,
                                                                        borderTop: `1px solid ${fmt.accentColor}30`,
                                                                    }}
                                                                >
                                                                    <div
                                                                        style={{
                                                                            display: 'flex',
                                                                            flexDirection: 'column',
                                                                            gap: 4,
                                                                        }}
                                                                    >
                                                                        <label
                                                                            style={{
                                                                                fontSize: '0.7em',
                                                                                color: 'var(--text-muted)',
                                                                                textTransform: 'uppercase',
                                                                            }}
                                                                        >
                                                                            {scoresSubItems(c)
                                                                                ? t('gradeStudent.label_base_points')
                                                                                : t('gradeStudent.label_points')}
                                                                        </label>
                                                                        <div
                                                                            style={{
                                                                                display: 'flex',
                                                                                alignItems: 'center',
                                                                                gap: 8,
                                                                            }}
                                                                        >
                                                                            <input
                                                                                type="range"
                                                                                min={level.minPoints}
                                                                                max={level.maxPoints}
                                                                                step={0.5}
                                                                                aria-label={`${c.title} — ${level.label} ${
                                                                                    scoresSubItems(c)
                                                                                        ? t(
                                                                                              'gradeStudent.label_base_points'
                                                                                          )
                                                                                        : t('gradeStudent.label_points')
                                                                                }`}
                                                                                value={
                                                                                    entry.selectedPoints ??
                                                                                    level.minPoints
                                                                                }
                                                                                onChange={(e) =>
                                                                                    updateEntry(c.id, {
                                                                                        selectedPoints: Number(
                                                                                            e.target.value
                                                                                        ),
                                                                                    })
                                                                                }
                                                                                style={{
                                                                                    flex: 1,
                                                                                    minWidth: 0,
                                                                                    accentColor: fmt.accentColor,
                                                                                }}
                                                                            />
                                                                            <div
                                                                                style={{
                                                                                    fontSize: '0.75em',
                                                                                    fontWeight: 600,
                                                                                    minWidth: 24,
                                                                                    flexShrink: 0,
                                                                                    textAlign: 'right',
                                                                                }}
                                                                            >
                                                                                {entry.selectedPoints ??
                                                                                    level.minPoints}
                                                                            </div>
                                                                        </div>
                                                                        <TouchStepper
                                                                            value={
                                                                                entry.selectedPoints ?? level.minPoints
                                                                            }
                                                                            min={level.minPoints}
                                                                            max={level.maxPoints}
                                                                            step={0.5}
                                                                            accentColor={fmt.accentColor}
                                                                            label={
                                                                                scoresSubItems(c)
                                                                                    ? t(
                                                                                          'gradeStudent.label_base_points'
                                                                                      )
                                                                                    : t('gradeStudent.label_points')
                                                                            }
                                                                            onChange={(v) =>
                                                                                updateEntry(c.id, { selectedPoints: v })
                                                                            }
                                                                        />
                                                                    </div>
                                                                </div>
                                                            )}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}

                                    {/* Inline comment editor */}
                                    {activeCommentCrit === c.id && (
                                        <div
                                            style={{
                                                marginTop: 12,
                                                padding: 12,
                                                background: 'var(--bg-elevated)',
                                                borderRadius: 8,
                                                border: '1px solid var(--border)',
                                            }}
                                        >
                                            <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                                                <div style={{ flex: 1 }}>
                                                    <TiptapEditor
                                                        ref={commentEditorRef}
                                                        content={entry.comment || ''}
                                                        onChange={(html) => updateEntry(c.id, { comment: html })}
                                                        placeholder={t('gradeStudent.comment_placeholder')}
                                                    />
                                                </div>
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                                    <button
                                                        type="button"
                                                        className="btn btn-secondary btn-sm"
                                                        onClick={() => setShowCommentBankFor(c.id)}
                                                        title={t('gradeStudent.comment_open_bank')}
                                                    >
                                                        <BookOpen size={16} /> {t('gradeStudent.comment_open_bank')}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="btn btn-secondary btn-sm"
                                                        onClick={() => setScanForCrit(c.id)}
                                                        title={t('scan.button')}
                                                    >
                                                        <ScanLine size={16} /> {t('scan.button')}
                                                    </button>
                                                </div>
                                            </div>
                                            {/* Audio feedback */}
                                            <div
                                                style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}
                                            >
                                                {audioRecorder.recordingKey === c.id ? (
                                                    <button
                                                        type="button"
                                                        className="btn btn-danger btn-sm pulse"
                                                        onClick={() => stopAudioRecording(c.id)}
                                                    >
                                                        <MicOff size={13} /> {t('gradeStudent.audio_stop')}
                                                    </button>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        className="btn btn-secondary btn-sm"
                                                        onClick={() => startAudioRecording(c.id)}
                                                    >
                                                        <Mic size={13} /> {t('gradeStudent.audio_record')}
                                                    </button>
                                                )}
                                                <FeedbackAudioPlayer
                                                    audioDataUrl={entry.audioDataUrl}
                                                    audioStoragePath={entry.audioStoragePath}
                                                    audioBlobKey={entry.audioBlobKey}
                                                    onRemove={() => {
                                                        if (entry.audioStoragePath)
                                                            void storageSync.feedbackAudioSync.deleteByPath(
                                                                entry.audioStoragePath
                                                            );
                                                        updateEntry(c.id, NO_FEEDBACK_AUDIO);
                                                    }}
                                                />
                                            </div>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}

                <div style={{ marginBottom: 20 }}>
                    <RubricGrammarPanel rubric={rubric} entries={sr.entries} lang={lang} />
                </div>

                {/* Overall comment */}
                <div className="card">
                    <div className="form-group">
                        <label>{t('gradeStudent.overall_comment_label')}</label>
                        <TiptapEditor
                            content={sr.overallComment}
                            onChange={(html) => {
                                /* v8 ignore next -- sr is non-null whenever the editor renders */
                                setSr((p) => (p ? { ...p, overallComment: html } : p));
                                setIsDirty(true);
                            }}
                            placeholder={t('gradeStudent.overall_comment_placeholder')}
                        />
                    </div>
                </div>

                {/* Anchor paper panel */}
                {anchorSR &&
                    showAnchorPanel &&
                    (() => {
                        const anchorStudent = students.find((s) => s.id === anchorSR.studentId);
                        const anchorRubric = anchorSR.rubricSnapshot ?? liveRubric;
                        return (
                            <div className="card" style={{ marginTop: 16, borderLeft: '4px solid var(--accent)' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                                    <BookOpen size={16} style={{ color: 'var(--accent-text)' }} />
                                    <h3 style={{ margin: 0 }}>
                                        {t('gradeStudent.anchor_panel_title')}: {anchorStudent?.name ?? '?'}
                                    </h3>
                                </div>
                                {anchorRubric?.criteria.map((c) => {
                                    const entry = anchorSR.entries.find((e) => e.criterionId === c.id);
                                    const comment = entry?.comment ? stripCommentHtml(entry.comment) : '';
                                    const levelLabel = entry?.singlePointOutcome
                                        ? entry.singlePointOutcome === 'exceeds'
                                            ? '▲ Exceeds'
                                            : entry.singlePointOutcome === 'meets'
                                              ? '✓ Meets'
                                              : '✗ Not Yet'
                                        : entry?.levelId
                                          ? (c.levels.find((l) => l.id === entry.levelId)?.label ?? '—')
                                          : '—';
                                    return (
                                        <div
                                            key={c.id}
                                            style={{
                                                marginBottom: 10,
                                                padding: '8px 12px',
                                                background: 'var(--bg-elevated)',
                                                borderRadius: 6,
                                            }}
                                        >
                                            <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>{c.title}</div>
                                            <div
                                                style={{
                                                    fontSize: '0.8rem',
                                                    color: 'var(--accent-text)',
                                                    marginTop: 2,
                                                }}
                                            >
                                                {levelLabel}
                                            </div>
                                            {comment && (
                                                <div
                                                    style={{
                                                        fontSize: '0.78rem',
                                                        color: 'var(--text-muted)',
                                                        fontStyle: 'italic',
                                                        marginTop: 2,
                                                    }}
                                                >
                                                    {comment}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        );
                    })()}

                {/* Attachments panel */}
                {showAttachPanel && (
                    <div className="card" style={{ marginTop: 16 }}>
                        <div
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 8,
                                flexWrap: 'wrap',
                            }}
                        >
                            <h3 style={{ margin: 0 }}>{t('gradeStudent.attachments_title')}</h3>
                            <Link
                                to={libraryPath('attachments', { rubric: rubricId ?? '', student: studentId ?? '' })}
                                className="btn btn-ghost btn-sm"
                            >
                                <Paperclip size={14} aria-hidden="true" /> {t('gradeStudent.manage_attachments')}
                            </Link>
                        </div>
                        {studentAttachments.length > 0 && (
                            <>
                                <p
                                    className="text-xs text-muted"
                                    style={{ margin: '12px 0 8px', fontWeight: 600, textTransform: 'uppercase' }}
                                >
                                    {t('gradeStudent.student_attachments', 'Student files')}
                                </p>
                                <div>
                                    {studentAttachments.map((att) => (
                                        <AttachmentViewer key={att.id} attachment={att} commentable />
                                    ))}
                                </div>
                            </>
                        )}
                        {rubricAttachments.length > 0 && (
                            <>
                                <p
                                    className="text-xs text-muted"
                                    style={{ margin: '12px 0 8px', fontWeight: 600, textTransform: 'uppercase' }}
                                >
                                    {t('gradeStudent.rubric_attachments', 'Rubric materials')}
                                </p>
                                <div>
                                    {rubricAttachments.map((att) => (
                                        <AttachmentViewer key={att.id} attachment={att} commentable />
                                    ))}
                                </div>
                            </>
                        )}
                        <RubricSelfAssessmentSummary sr={sr} rubric={rubric} />
                        {studentAttachments.length === 0 && rubricAttachments.length === 0 && !hasSelfAssessment && (
                            <p className="text-muted text-sm" style={{ marginTop: 16 }}>
                                {t('gradeStudent.no_attachments', 'No attachments.')}
                            </p>
                        )}
                    </div>
                )}
            </div>
            {showAnalysisPanel && rubric && studentId && rubricId && (
                <DocumentAnalysisPanel
                    studentId={studentId}
                    rubricId={rubricId}
                    rubricName={rubric.name}
                    vocabularyItems={liveRubric?.vocabularyItems ?? []}
                    criteria={rubric.criteria}
                    studentAttachments={studentAttachments}
                    existingResult={existingAnalysisResult}
                    grammarEnglishVariant={settings.grammarEnglishVariant}
                    onClose={() => setShowAnalysisPanel(false)}
                    onSaveResult={saveAnalysisResult}
                    onAddToCommentBank={(phrase) => addCommentBankItem(phrase, ['vocabulary'])}
                    onApplyToEntry={(criterionId, subItemId) => {
                        const entry = sr?.entries.find((e) => e.criterionId === criterionId);
                        if (!entry) return;
                        if (!entry.checkedSubItems.includes(subItemId)) {
                            updateEntry(criterionId, { checkedSubItems: [...entry.checkedSubItems, subItemId] });
                        }
                    }}
                    onApplyComment={(criterionId, html) => {
                        const entry = sr?.entries.find((e) => e.criterionId === criterionId);
                        const existing = entry?.comment ?? '';
                        updateEntry(criterionId, { comment: existing ? `${existing}${html}` : html });
                    }}
                />
            )}
            {showCommentBankFor && (
                <CommentBankModal
                    suggestedTags={
                        interventionFlags.some((f) => f.targetId === showCommentBankFor)
                            ? ([
                                  rubric?.criteria.find((c) => c.id === showCommentBankFor)?.cefrSkill ??
                                      rubric?.cefrSkill,
                                  rubric?.cefrTargetLevel,
                              ].filter(Boolean) as string[])
                            : undefined
                    }
                    onClose={() => setShowCommentBankFor(null)}
                    onSelect={(item) => {
                        /* v8 ignore next -- onSelect only fires while the modal is open */
                        if (!showCommentBankFor) return;
                        // Use the TipTap editor's insertContent API so the text lands as a
                        // proper document node rather than being appended to raw HTML.
                        /* v8 ignore next -- the bank is only reachable from an editor, so the ref is always set */
                        if (commentEditorRef.current) {
                            commentEditorRef.current.insertContent(item.text);
                        }
                        recordCommentBankUsage(item.id);
                        setShowCommentBankFor(null);
                    }}
                />
            )}
            {scanForCrit &&
                (() => {
                    const scanSettings = resolveScanOcrSettings(settings.scanOcr);
                    return (
                        <ScanCaptureModal
                            defaultLang={scanSettings.defaultLang}
                            userWords={scanUserWords}
                            onClose={() => setScanForCrit(null)}
                            onInsert={(text) => {
                                // Land the recognised text as a document node via the TipTap
                                // insertContent API, matching the comment-bank insert path.
                                if (commentEditorRef.current) commentEditorRef.current.insertContent(text);
                            }}
                        />
                    );
                })()}

            {showEssayAssignment && rubricId && studentId && rubric && student && (
                <EssayAssignmentModal
                    rubricId={rubricId}
                    rubricName={rubric.name}
                    studentId={studentId}
                    studentName={student.name}
                    classStudents={classStudents}
                    onClose={() => setShowEssayAssignment(false)}
                    onSaveAssignment={handleSaveEssayAssignment}
                    // Reuse this student's own persisted teacherKey so reopening the modal
                    // re-serves the SAME link (and upserts the SAME essay_assignments row)
                    // instead of minting a fresh nanoid. Only the student's OWN row — never
                    // the single-group fallback in matchedEssayAssignmentForRubric, whose
                    // teacherKey belongs to a different assignment.
                    teacherKey={
                        matchedEssayAssignmentForRubric?.studentId === studentId
                            ? matchedEssayAssignmentForRubric.teacherKey
                            : undefined
                    }
                    // Reuse the prompt/instructions already authored for this rubric on the Essay
                    // Builder page — without this, the modal here starts blank (only a saved
                    // template pre-fills it), so a teacher assigning from the grading page silently
                    // ships an assignment with no prompt even though one was written elsewhere.
                    // Only fall back to "any" match when this student already has their own row —
                    // a rubric can be reused across unrelated essays, so guessing among several
                    // distinct groups would risk prefilling the wrong prompt/limits.
                    initialValues={matchedEssayAssignmentForRubric}
                    savedTemplate={essayTemplates.find((t) => t.rubricId === rubricId)}
                    onSaveTemplate={saveEssayTemplate}
                    onOpenSlipSheet={(assignment, sts) => {
                        setSlipSheetData({ assignment, students: sts });
                        setShowEssayAssignment(false);
                    }}
                />
            )}

            {showEssayImport && rubricId && studentId && student && (
                <EssayImportModal
                    rubricId={rubricId}
                    studentId={studentId}
                    studentName={student.name}
                    onFetchSubmissions={(_key) => fetchEssaySubmissionsForStudent(rubricId, studentId)}
                    onGetSignedUrl={getEssaySignedUrl}
                    onDeleteSubmission={deleteEssaySubmission}
                    onImport={(attachment) => {
                        addAttachment(attachment);
                        setShowEssayImport(false);
                        setShowAttachPanel(true);
                    }}
                    onClose={() => setShowEssayImport(false)}
                />
            )}

            {slipSheetData && (
                <EssaySlipSheet
                    baseAssignment={slipSheetData.assignment}
                    students={slipSheetData.students}
                    onClose={() => setSlipSheetData(null)}
                />
            )}

            {showDeleteGrade && existingSR && groupMemberNames.length === 0 && (
                <ConfirmDialog
                    open
                    title={t('gradeStudent.delete_grade_title')}
                    message={t('gradeStudent.delete_grade_message')}
                    confirmLabel={t('common.delete')}
                    onCancel={() => setShowDeleteGrade(false)}
                    onConfirm={() => {
                        deleteStudentRubric(existingSR.id, 'student');
                        setShowDeleteGrade(false);
                        allowNavigation();
                        navigate(queueBackPath);
                    }}
                />
            )}

            {showDeleteGrade && existingSR && groupMemberNames.length > 0 && (
                <Modal titleId="delete-grade-title" onClose={() => setShowDeleteGrade(false)} maxWidth={420}>
                    <div style={{ padding: 20 }}>
                        <h3 id="delete-grade-title" style={{ marginTop: 0 }}>
                            {t('gradeStudent.delete_grade_title')}
                        </h3>
                        <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                            {t('gradeStudent.delete_grade_group_message', { names: groupMemberNames.join(', ') })}
                        </p>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
                            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <input
                                    type="radio"
                                    name="delete-grade-scope"
                                    checked={deleteGradeScope === 'student'}
                                    onChange={() => setDeleteGradeScope('student')}
                                />
                                {t('gradeStudent.delete_grade_scope_student')}
                            </label>
                            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <input
                                    type="radio"
                                    name="delete-grade-scope"
                                    checked={deleteGradeScope === 'group'}
                                    onChange={() => setDeleteGradeScope('group')}
                                />
                                {t('gradeStudent.delete_grade_scope_group', { names: groupMemberNames.join(', ') })}
                            </label>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 20 }}>
                            <button className="btn btn-secondary btn-sm" onClick={() => setShowDeleteGrade(false)}>
                                {t('common.cancel')}
                            </button>
                            <button
                                className="btn btn-danger btn-sm"
                                onClick={() => {
                                    deleteStudentRubric(existingSR.id, deleteGradeScope);
                                    setShowDeleteGrade(false);
                                    allowNavigation();
                                    navigate(queueBackPath);
                                }}
                            >
                                {t('common.delete')}
                            </button>
                        </div>
                    </div>
                </Modal>
            )}

            {showCoGradeModal && (
                <Modal titleId="co-grade-title" onClose={() => setShowCoGradeModal(false)} maxWidth={420}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
                        <h3 id="co-grade-title" style={{ margin: 0, flex: 1 }}>
                            {t('coGrading.modal_title')}
                        </h3>
                        <button
                            className="btn btn-ghost btn-icon"
                            aria-label={t('common.close')}
                            onClick={() => setShowCoGradeModal(false)}
                        >
                            <X size={18} />
                        </button>
                    </div>
                    <p className="text-muted text-sm" style={{ marginBottom: 14 }}>
                        {t('coGrading.modal_desc')}
                    </p>
                    {dbStatus.isConnected && settings.schoolId ? (
                        <div className="form-group">
                            <label htmlFor="co-grader-select">{t('coGrading.colleague_label')}</label>
                            <select
                                id="co-grader-select"
                                autoFocus
                                value={selectedColleagueId}
                                onChange={(e) => setSelectedColleagueId(e.target.value)}
                            >
                                <option value="">{t('coGrading.colleague_select_placeholder')}</option>
                                {colleagues.map((c) => (
                                    <option key={c.id} value={c.id}>
                                        {c.displayName || c.email || c.id}
                                    </option>
                                ))}
                            </select>
                            {colleagues.length === 0 && (
                                <p className="text-muted text-xs" style={{ marginTop: 6 }}>
                                    {t('coGrading.colleague_none')}
                                </p>
                            )}
                        </div>
                    ) : (
                        <div className="form-group">
                            <label htmlFor="co-grader-name">{t('coGrading.colleague_label')}</label>
                            <input
                                id="co-grader-name"
                                type="text"
                                autoFocus
                                value={coGraderName}
                                onChange={(e) => setCoGraderName(e.target.value)}
                                placeholder={t('coGrading.colleague_placeholder')}
                            />
                        </div>
                    )}
                    <div className="modal-footer" style={{ marginTop: 18 }}>
                        <button className="btn btn-secondary" onClick={() => setShowCoGradeModal(false)}>
                            {t('common.cancel')}
                        </button>
                        <button
                            className="btn btn-primary"
                            disabled={
                                dbStatus.isConnected && settings.schoolId ? !selectedColleagueId : !coGraderName.trim()
                            }
                            onClick={() => {
                                const reviewerId =
                                    dbStatus.isConnected && settings.schoolId
                                        ? selectedColleagueId
                                        : coGraderName.trim();
                                navigate(secondMarkingPath(rubricId!, studentId!, reviewerId, herePath));
                            }}
                        >
                            <UserCheck size={15} /> {t('coGrading.action_start')}
                        </button>
                    </div>
                </Modal>
            )}

            {showShortcuts && (
                <Modal titleId="grade-shortcuts-title" onClose={() => setShowShortcuts(false)} maxWidth={440}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
                        <h3 id="grade-shortcuts-title" style={{ margin: 0, flex: 1 }}>
                            {t('gradeStudent.shortcuts_title')}
                        </h3>
                        <button
                            className="btn btn-ghost btn-icon"
                            aria-label={t('common.close')}
                            onClick={() => setShowShortcuts(false)}
                        >
                            <X size={18} />
                        </button>
                    </div>
                    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                        <tbody>
                            {[
                                { key: '1 – 5', desc: t('gradeStudent.shortcut_level') },
                                { key: 'A + 1, B + 2 …', desc: t('gradeStudent.shortcut_chord') },
                                { key: '↑ / ↓', desc: t('gradeStudent.shortcut_tab') },
                                { key: 'Ctrl+S', desc: t('gradeStudent.shortcut_save') },
                                { key: 'Ctrl+Enter', desc: t('gradeStudent.shortcut_save_next') },
                                { key: '?', desc: t('gradeStudent.shortcut_help') },
                                { key: 'Esc', desc: t('gradeStudent.shortcut_esc') },
                            ].map(({ key, desc }) => (
                                <tr key={key} style={{ borderBottom: '1px solid var(--border)' }}>
                                    <td style={{ padding: '10px 16px 10px 0', whiteSpace: 'nowrap' }}>
                                        <kbd
                                            style={{
                                                background: 'var(--bg-elevated)',
                                                border: '1px solid var(--border)',
                                                borderRadius: 5,
                                                padding: '2px 8px',
                                                fontSize: '0.8rem',
                                                fontFamily: 'monospace',
                                            }}
                                        >
                                            {key}
                                        </kbd>
                                    </td>
                                    <td
                                        style={{
                                            padding: '10px 0',
                                            color: 'var(--text-muted)',
                                            fontSize: '0.875rem',
                                        }}
                                    >
                                        {desc}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    <div style={{ marginTop: 16 }}>
                        <CharacterShortcutsToggle />
                    </div>
                </Modal>
            )}

            {/* Sticky grade footer */}
            {summary && rubric.format.showCalculatedGrade !== false && (
                <div
                    data-tour="grading-footer"
                    className="grade-footer"
                    role="status"
                    aria-live="polite"
                    aria-label={t('gradeStudent.aria_grade_summary')}
                >
                    <div className="grade-footer-summary">
                        {scale &&
                            (gradingComplete ? (
                                <span
                                    className="grade-chip"
                                    style={{
                                        background: `${summary.gradeColor}22`,
                                        border: `2px solid ${summary.gradeColor}`,
                                        color: summary.gradeColor,
                                    }}
                                >
                                    {summary.letterGrade}
                                </span>
                            ) : (
                                <span
                                    className="grade-chip grade-chip-pending"
                                    title={t('gradeStudent.grade_pending_hint')}
                                    aria-label={t('gradeStudent.grade_pending_hint')}
                                >
                                    —
                                </span>
                            ))}
                        {scale && (
                            <span style={{ fontSize: '1.05rem', fontWeight: 700 }}>
                                {summary.modifiedPercentage.toFixed(1)}%
                            </span>
                        )}
                        <span className="text-muted text-sm">
                            {summary.modifiedPoints !== summary.rawScore && (
                                <span title={t('gradeStudent.points_before_modifier')}>
                                    ({formatPoints(summary.rawScore)}{' '}
                                    {summary.modifiedPoints > summary.rawScore ? '+' : '−'}{' '}
                                    {formatPoints(Math.abs(summary.modifiedPoints - summary.rawScore))}){' '}
                                </span>
                            )}
                            {formatPoints(summary.modifiedPoints)} / {formatPoints(summary.configuredMaxPoints)}{' '}
                            {pointsAreWeighted ? (
                                <span title={t('gradeStudent.points_raw_hint')}>
                                    {t('gradeStudent.raw_points_unit')}
                                </span>
                            ) : (
                                t('gradeStudent.table_points')
                            )}
                        </span>
                        <span className="text-muted text-sm" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            {t('gradeStudent.criteria_graded', {
                                graded: summary.gradedCount,
                                count: summary.totalCriteria,
                            })}
                        </span>
                    </div>
                    <button
                        type="button"
                        className={`btn btn-sm btn-icon grade-footer-options-toggle ${
                            feedbackOnly || isAnchor ? 'btn-secondary' : 'btn-ghost'
                        }`}
                        aria-expanded={showFooterOptions}
                        aria-controls="grade-footer-options"
                        aria-label={t('gradeStudent.footer_options')}
                        title={t('gradeStudent.footer_options')}
                        onClick={() => setShowFooterOptions((v) => !v)}
                    >
                        <SlidersHorizontal size={14} aria-hidden="true" />
                    </button>
                    <div
                        id="grade-footer-options"
                        className={`grade-footer-options${showFooterOptions ? ' open' : ''}`}
                    >
                        <label
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                                fontSize: '0.8rem',
                                color: 'var(--text-muted)',
                                cursor: 'pointer',
                                userSelect: 'none',
                            }}
                        >
                            <input
                                type="checkbox"
                                checked={feedbackOnly}
                                onChange={(e) => {
                                    setFeedbackOnly(e.target.checked);
                                    setIsDirty(true);
                                }}
                                style={{ accentColor: 'var(--accent)' }}
                            />
                            {t('gradeStudent.feedback_only_label')}
                        </label>
                        <label
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                                fontSize: '0.8rem',
                                color: 'var(--text-muted)',
                                cursor: 'pointer',
                                userSelect: 'none',
                            }}
                        >
                            <input
                                type="checkbox"
                                checked={isAnchor}
                                onChange={(e) => {
                                    setIsAnchor(e.target.checked);
                                    setIsDirty(true);
                                }}
                                style={{ accentColor: 'var(--accent)' }}
                            />
                            {t('gradeStudent.mark_as_anchor')}
                            <span
                                title={t('gradeStudent.anchor_help_text')}
                                aria-label={t('gradeStudent.anchor_help_text')}
                                style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    width: 14,
                                    height: 14,
                                    borderRadius: '50%',
                                    background: 'var(--bg-elevated)',
                                    border: '1px solid var(--border)',
                                    fontSize: '0.65rem',
                                    fontWeight: 700,
                                    color: 'var(--text-dim)',
                                    cursor: 'help',
                                    flexShrink: 0,
                                }}
                            >
                                ?
                            </span>
                        </label>
                        {anchorSR && (
                            <button
                                className="btn btn-ghost btn-sm"
                                onClick={() => setShowAnchorPanel((p) => !p)}
                                style={{ fontSize: '0.75rem' }}
                            >
                                <BookOpen size={12} />{' '}
                                {showAnchorPanel
                                    ? t('gradeStudent.anchor_panel_hide')
                                    : t('gradeStudent.anchor_panel_title')}
                            </button>
                        )}
                    </div>
                    <div className="grade-footer-actions">
                        {nextStudent && (
                            <button className="btn btn-secondary btn-sm" onClick={handleSaveAndNext}>
                                <Save size={14} /> <ChevronRight size={14} />{' '}
                                <span className="grade-footer-next-name" title={nextStudent.name}>
                                    {nextStudent.name.split(' ')[0]}
                                </span>
                            </button>
                        )}
                        <button className={`btn btn-sm ${saved ? 'btn-success' : 'btn-primary'}`} onClick={handleSave}>
                            <Save size={14} /> {saved ? t('gradeStudent.action_saved') : t('gradeStudent.action_save')}
                        </button>
                    </div>
                </div>
            )}
            {showVersionDiff && snapshotRubric && liveRubric && (
                <RubricVersionDiffModal
                    from={snapshotRubric}
                    to={liveRubric}
                    onClose={() => setShowVersionDiff(false)}
                />
            )}
            <ConfirmDialog {...swipeConfirmProps} />
            <ConfirmDialog {...nhiConfirmProps} />
            <ConfirmDialog {...unsavedDialogProps} />
        </>
    );
}
