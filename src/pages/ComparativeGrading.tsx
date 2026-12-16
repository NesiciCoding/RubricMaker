import { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuthoring, useClasses, useGrading, useSettings, useStudents } from '../context/AppContext';
import Topbar from '../components/Layout/Topbar';
import {
    ArrowLeft,
    Check,
    Equal,
    ChevronRight,
    ChevronLeft,
    MessageSquare,
    Shuffle,
    ChevronDown,
    ChevronUp,
    Printer,
} from 'lucide-react';
import PageTour from '../components/Tour/PageTour';
import { getComparativeTourSteps } from '../data/TutorialSteps';
import { SCHOOL_YEAR_LABELS } from '../data/schoolYears';
import { nanoid } from '../utils/nanoid';
import { textOnTheme } from '../utils/contrastCheck';
import { useTranslation } from 'react-i18next';
import { calcGradeSummary, patchScoreEntry } from '../utils/gradeCalc';
import { scoresSubItems, subItemMode, subItemRange, toggleTick } from '../utils/subItems';
import { gradeTier, levelForTier, tierLabel } from '../utils/tieredRubric';
import SubItemChecklist from '../components/Grading/SubItemChecklist';
import {
    countPartnersPerStudent,
    getMatchKey,
    matchupCapacity,
    pickNextMatchupPair,
} from '../utils/comparativeMatchups';
import AttachmentViewer from '../components/Attachments/AttachmentViewer';
import { ComparativeMatchup, ScoreEntry, Student, StudentRubric, TieredConfig } from '../types';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { useUnsavedChangesGuard } from '../hooks/useUnsavedChangesGuard';
import { useOwnOrSharedItem } from '../hooks/useSharedMaterials';
import { comparePath } from '../utils/rubricPaths';
import { useGoBack } from '../hooks/useGoBack';
import { FROM_QUEUE_PARAM, returnPathFromParam } from '../utils/gradingQueue';

const COMBINED_ID = '__combined__';

// ─── Class + Student picker ───────────────────────────────────────────────────
// Step 1: pick a class (or "all linked classes"). Step 2: pick a starting student (or random).
function ClassPicker({ rubricId }: { rubricId: string }) {
    const navigate = useNavigate();
    const goBack = useGoBack();
    const [searchParams] = useSearchParams();
    const { t } = useTranslation();
    const { students } = useStudents();
    const { classes } = useClasses();

    const { rubrics } = useAuthoring();

    const [selectedClassId, setSelectedClassId] = useState<string | null>(null);

    // A colleague's rubric (shared with us, or used in a class we co-teach) names this page too.
    const { item: rubric } = useOwnOrSharedItem(
        'rubric',
        rubricId,
        rubrics.find((r) => r.id === rubricId && !r.archivedAt)
    );

    const linkedClasses = classes.filter((c) => c.rubricIds?.includes(rubricId));
    const offerClasses = linkedClasses.length > 0 ? linkedClasses : classes;

    // Students for the chosen scope: all linked classes or a single class.
    const pickerStudents = useMemo(() => {
        if (!selectedClassId) return [];
        if (selectedClassId === COMBINED_ID) {
            const ids = new Set(offerClasses.map((c) => c.id));
            return students.filter((s) => ids.has(s.classId));
        }
        return students.filter((s) => s.classId === selectedClassId);
    }, [students, selectedClassId, offerClasses]);

    const goToSession = (classId: string, startId?: string) => {
        const url = comparePath(rubricId, classId, returnPathFromParam(searchParams.get(FROM_QUEUE_PARAM)));
        const start = startId ? `${url.includes('?') ? '&' : '?'}start=${encodeURIComponent(startId)}` : '';
        navigate(`${url}${start}`, { replace: true });
    };

    if (selectedClassId) {
        const isCombined = selectedClassId === COMBINED_ID;
        const cls = isCombined ? null : classes.find((c) => c.id === selectedClassId);
        const scopeLabel = isCombined
            ? t('comparativeGrading.all_classes_scope', { names: offerClasses.map((c) => c.name).join(', ') })
            : `${cls?.name}${cls?.year ? ` — ${SCHOOL_YEAR_LABELS[cls.year]}` : ''}`;

        return (
            <>
                <Topbar
                    title={
                        rubric
                            ? t('comparativeGrading.title_compare', { name: rubric.name })
                            : t('comparativeGrading.page_title')
                    }
                    actions={
                        <button className="btn btn-ghost btn-sm" onClick={() => setSelectedClassId(null)}>
                            <ArrowLeft size={15} /> {t('common.back')}
                        </button>
                    }
                />
                <div
                    className="page-content fade-in"
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 300 }}
                >
                    <div
                        className="card"
                        style={{ maxWidth: 420, width: '100%', textAlign: 'center', padding: '32px 28px' }}
                    >
                        <h2 style={{ marginBottom: 4 }}>{t('comparativeGrading.select_student_title')}</h2>
                        <p className="text-muted text-sm" style={{ marginBottom: 8 }}>
                            {scopeLabel}
                        </p>
                        <p className="text-muted text-sm" style={{ marginBottom: 24 }}>
                            {t('comparativeGrading.select_student_description')}
                        </p>
                        <button
                            className="btn btn-primary"
                            style={{ marginBottom: 16, width: '100%' }}
                            onClick={() => goToSession(selectedClassId)}
                        >
                            <Shuffle size={15} /> {t('comparativeGrading.action_start_random')}
                        </button>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                            {pickerStudents.length === 0 && (
                                <p className="text-muted text-sm">{t('comparativeGrading.no_students')}</p>
                            )}
                            {[...pickerStudents]
                                .sort((a, b) => a.name.localeCompare(b.name))
                                .map((s) => {
                                    const studentClass = isCombined ? classes.find((c) => c.id === s.classId) : null;
                                    return (
                                        <button
                                            key={s.id}
                                            className="btn btn-secondary"
                                            onClick={() => goToSession(selectedClassId, s.id)}
                                        >
                                            {s.name}
                                            {studentClass && (
                                                <span
                                                    className="text-muted"
                                                    style={{ fontSize: '0.8em', marginLeft: 6 }}
                                                >
                                                    ({studentClass.name})
                                                </span>
                                            )}
                                        </button>
                                    );
                                })}
                        </div>
                    </div>
                </div>
            </>
        );
    }

    return (
        <>
            <Topbar
                title={
                    rubric
                        ? t('comparativeGrading.title_compare', { name: rubric.name })
                        : t('comparativeGrading.page_title')
                }
                actions={
                    <button className="btn btn-ghost btn-sm" onClick={() => goBack()}>
                        <ArrowLeft size={15} /> {t('common.back')}
                    </button>
                }
            />
            <div
                className="page-content fade-in"
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 300 }}
            >
                <div
                    className="card"
                    style={{ maxWidth: 420, width: '100%', textAlign: 'center', padding: '32px 28px' }}
                >
                    <h2 style={{ marginBottom: 8 }}>{t('comparativeGrading.select_class_title')}</h2>
                    <p className="text-muted text-sm" style={{ marginBottom: 24 }}>
                        {t('comparativeGrading.select_class_description')}
                    </p>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {offerClasses.length === 0 && (
                            <p className="text-muted text-sm">{t('comparativeGrading.no_classes')}</p>
                        )}
                        {offerClasses.length > 1 && (
                            <button className="btn btn-primary" onClick={() => setSelectedClassId(COMBINED_ID)}>
                                {t('comparativeGrading.all_classes')}
                            </button>
                        )}
                        {offerClasses.map((c) => (
                            <button key={c.id} className="btn btn-secondary" onClick={() => setSelectedClassId(c.id)}>
                                {c.name}
                                {c.year ? ` — ${SCHOOL_YEAR_LABELS[c.year]}` : ''}
                            </button>
                        ))}
                    </div>
                </div>
            </div>
        </>
    );
}

function TierTag({ config, tierId }: { config: TieredConfig; tierId: string }) {
    const tier = config.tiers.find((x) => x.id === tierId);
    // v8 ignore next 1 -- tierA/tierB only ever name a tier of this config
    if (!tier) return null;
    return (
        <span className="badge badge-blue" style={{ fontSize: '0.72rem' }}>
            {tierLabel(tier)}
        </span>
    );
}

// ─── Grading session ─────────────────────────────────────────────────────────
// classId is either a real class ID or COMBINED_ID for all linked classes.
function ComparativeGradingSession({ classId, rubricId }: { classId: string; rubricId: string }) {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const goBack = useGoBack();
    const { students } = useStudents();
    const { classes } = useClasses();
    const {
        studentRubrics,
        attachments,
        saveStudentRubric,
        deleteStudentRubric,
        comparativeMatchups,
        addComparativeMatchup,
    } = useGrading();

    const { rubrics, gradeScales, updateRubric } = useAuthoring();
    const { settings } = useSettings();

    const [searchParams] = useSearchParams();
    const startStudentId = searchParams.get('start');

    const ownRubric = rubrics.find((r) => r.id === rubricId && !r.archivedAt);
    // A co-teacher can run comparative grading with the class owner's rubric too (shared, or used
    // in a co-taught class). Session settings (pairing, per-student limit) only persist back to
    // the rubric itself — see setPairing/commitMatchupLimit — when it's the teacher's own.
    const { item: rubric } = useOwnOrSharedItem('rubric', rubricId, ownRubric);
    const isOwnRubric = !!ownRubric;

    // When COMBINED_ID, pull from every class that has this rubric linked.
    const classStudents = useMemo(() => {
        if (classId === COMBINED_ID) {
            const linkedIds = new Set(classes.filter((c) => c.rubricIds?.includes(rubricId)).map((c) => c.id));
            return students.filter((s) => linkedIds.has(s.classId));
        }
        return students.filter((s) => s.classId === classId);
    }, [students, classes, classId, rubricId]);

    const [studentA, setStudentA] = useState<(typeof students)[0] | null>(null);
    const [studentB, setStudentB] = useState<(typeof students)[0] | null>(null);
    const [srA, setSrA] = useState<(typeof studentRubrics)[0] | null>(null);
    const [srB, setSrB] = useState<(typeof studentRubrics)[0] | null>(null);
    const [error, setError] = useState('');
    // Set by teacher edits only — loading a matchup's existing grades leaves the page clean.
    const [isDirty, setIsDirty] = useState(false);
    const { dialogProps: unsavedDialogProps } = useUnsavedChangesGuard(isDirty);
    const [sessionDone, setSessionDone] = useState(false);
    // Per-student limit, persisted on the rubric so it survives reloads and applies across
    // devices/sessions. Seeded from the rubric (falling back to the global default setting for
    // a rubric that hasn't set its own yet) and adjustable on the fly; committed back to the
    // rubric on blur rather than on every keystroke, to avoid an auto-version snapshot per digit.
    const [matchupLimit, setMatchupLimit] = useState(
        () => rubric?.comparativeMatchupLimit ?? settings.comparativeMatchupLimit ?? 0
    );

    // Matchups already completed (and persisted) for this rubric — the source of truth for
    // per-student counts, so they survive reloads and follow the teacher across devices/sessions
    // instead of resetting with the in-memory session.
    const rubricMatchups = useMemo(
        () => (rubric ? comparativeMatchups.filter((m) => m.rubricId === rubric.id) : []),
        [comparativeMatchups, rubric]
    );

    // A tiered rubric pairs students within their tier unless set to pair across tiers. A student's
    // tier is the one on their grade for this rubric, else their class tier; a student with neither
    // gets a group of their own, so two students of unknown tier are never paired as if they matched.
    const pairing = rubric?.tiered ? (rubric.tiered.comparativePairing ?? 'tier') : 'all';
    // Indexed once per (studentRubrics, rubric) change instead of re-scanning the full
    // studentRubrics array inside tierKey on every call — tierKey runs up to twice per matchup
    // inside countable()'s filter, so this was O(matchups x studentRubrics).
    const gradedByStudentId = useMemo(() => {
        const map = new Map<string, StudentRubric>();
        if (!rubric) return map;
        for (const r of studentRubrics) {
            if (r.rubricId === rubric.id && !r.isPeerReview && !map.has(r.studentId)) map.set(r.studentId, r);
        }
        return map;
    }, [studentRubrics, rubric]);
    const tierKey = useCallback(
        (s: Student) => {
            if (!rubric?.tiered) return '';
            const sr = gradedByStudentId.get(s.id);
            const cls = classes.find((c) => c.id === s.classId);
            return gradeTier(rubric.tiered, sr ?? {}, s, cls)?.id ?? `\u0000${s.id}`;
        },
        [rubric, gradedByStudentId, classes]
    );
    const groupOf = pairing === 'tier' ? tierKey : undefined;
    // Within tiers, only same-tier matchups count toward progress and each student's limit, so
    // cross-tier comparisons from before a switch don't use up the within-tier budget.
    const countable = useCallback(
        (matchups: ComparativeMatchup[]) => {
            if (!groupOf) return matchups;
            const byId = new Map(classStudents.map((s) => [s.id, s]));
            return matchups.filter((m) => {
                const a = byId.get(m.studentAId);
                const b = byId.get(m.studentBId);
                return !a || !b || groupOf(a) === groupOf(b);
            });
        },
        [groupOf, classStudents]
    );
    const countedMatchups = useMemo(() => countable(rubricMatchups), [countable, rubricMatchups]);

    function setPairing(next: 'tier' | 'all') {
        if (!rubric?.tiered || !isOwnRubric) return;
        updateRubric({ ...rubric, tiered: { ...rubric.tiered, comparativePairing: next } });
    }

    function commitMatchupLimit(limit: number) {
        if (!rubric || !isOwnRubric || (rubric.comparativeMatchupLimit ?? 0) === limit) return;
        updateRubric({ ...rubric, comparativeMatchupLimit: limit });
    }
    const [tourRun, setTourRun] = useState(false);
    const comparativeTourSteps = useMemo(() => getComparativeTourSteps(t), [t]);

    // Which criterion comment panels are open
    const [openComments, setOpenComments] = useState<Set<string>>(new Set());
    const [progressOpen, setProgressOpen] = useState(false);

    useEffect(() => {
        if (!rubric) return;
        if (classStudents.length < 2) {
            setError(t('comparativeGrading.not_enough_students'));
            return;
        }
        // v8 ignore next 1 -- this effect runs once on mount when both students are unset
        if (!studentA && !studentB) {
            pickNextMatchup(startStudentId);
        }
        // Seeds the first matchup when the class or rubric loads; later matchups come from the
        // judge buttons, so reacting to studentA/studentB here would pick a pair unasked.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [classStudents, rubric]);

    // Older sessions appended a second record per matchup (#618); flag those and let the teacher keep
    // the one on screen. The rest are soft-deleted, so they stay restorable from Admin → Archive.
    const otherRecords = (sr: (typeof studentRubrics)[0]) =>
        studentRubrics.filter((o) => o.rubricId === sr.rubricId && o.studentId === sr.studentId && o.id !== sr.id);
    const keepOnlyShownRecord = (sr: (typeof studentRubrics)[0]) =>
        otherRecords(sr).forEach((o) => deleteStudentRubric(o.id, 'student'));

    function getEmptySR(studentId: string) {
        // v8 ignore next 1 -- only reachable once the rubric-not-found state has been ruled out
        if (!rubric) throw new Error('No rubric');
        const existing = studentRubrics.find((sr) => sr.rubricId === rubric.id && sr.studentId === studentId);
        if (existing) return existing;
        return getBlankSR(studentId);
    }

    // A grade saved before a criterion was added has no entry for it; the compare buttons and level
    // selects only update existing entries, so add the missing ones (existing entries are kept).
    function withAllCriteria(sr: (typeof studentRubrics)[0]) {
        // v8 ignore next 1 -- only reachable once the rubric-not-found state has been ruled out
        if (!rubric) return sr;
        const missing = rubric.criteria.filter((c) => !sr.entries.some((e) => e.criterionId === c.id));
        if (missing.length === 0) return sr;
        return {
            ...sr,
            entries: [
                ...sr.entries,
                ...missing.map((c) => ({ criterionId: c.id, levelId: null, comment: '', checkedSubItems: [] })),
            ],
        };
    }

    function getBlankSR(studentId: string) {
        // v8 ignore next 1 -- only reachable once the rubric-not-found state has been ruled out
        if (!rubric) throw new Error('No rubric');
        return {
            id: nanoid(),
            rubricId: rubric.id,
            studentId,
            entries: rubric.criteria.map((c) => ({
                criterionId: c.id,
                levelId: null,
                comment: '',
                checkedSubItems: [],
            })),
            overallComment: '',
            isPeerReview: false,
            gradedAt: new Date().toISOString(),
        };
    }

    // matchupsOverride lets a caller pass an up-to-date matchup list synchronously: addComparativeMatchup
    // dispatches to context state, which only lands on the *next* render, so handleSaveAndNext (which
    // picks the next pair in the very same call) must hand pickNextMatchup a list that already includes
    // the comparison it just completed — otherwise that pair's cap wouldn't count until one render late.
    function pickNextMatchup(
        anchorId: string | null,
        keepSrA?: (typeof studentRubrics)[0] | null,
        matchupsOverride?: ComparativeMatchup[],
        justSaved: (typeof studentRubrics)[0][] = []
    ) {
        // v8 ignore next 1 -- the session (and this callback) only runs with 2+ class students
        if (classStudents.length < 2) return;

        // Eligibility and pairing preference are both based on rubricMatchups — the persisted
        // history for this rubric — so they hold up across reloads/devices, not just this session.
        const pick = pickNextMatchupPair(
            classStudents,
            countable(matchupsOverride ?? rubricMatchups),
            matchupLimit,
            anchorId,
            groupOf
        );
        if (!pick) {
            setSessionDone(true);
            return;
        }
        const { a, b } = pick;

        setStudentA(a);
        setStudentB(b);
        // Always edit the student's existing grade record (same lookup as GradeStudent) so a
        // matchup updates it instead of appending a duplicate (#618). justSaved covers the pair
        // saved in this same call, whose dispatch hasn't reached studentRubrics yet.
        const loadSR = (id: string) => withAllCriteria(justSaved.find((sr) => sr.studentId === id) ?? getEmptySR(id));
        // The pair helper can move the anchor; a kept record must belong to the new Student A.
        setSrA(keepSrA && keepSrA.studentId === a.id ? keepSrA : loadSR(a.id));
        setSrB(loadSR(b.id));
        setIsDirty(false);
    }

    // A tiered grade is in its saved tier, else the student's class tier; saving pins it.
    const tierOf = (student: Student, sr: StudentRubric) =>
        rubric?.tiered
            ? gradeTier(
                  rubric.tiered,
                  sr,
                  student,
                  classes.find((c) => c.id === student.classId)
              )?.id
            : undefined;

    function handleSaveAndNext() {
        // v8 ignore next 1 -- the save button only renders once every student/score pair is set
        if (!srA || !srB || !studentA || !studentB || !rubric) return;
        const tierA = tierOf(studentA, srA);
        const tierB = tierOf(studentB, srB);
        const snap = structuredClone(rubric);
        const snapScaleId = rubric.gradeScaleId ?? settings.defaultGradeScaleId;
        const snapScale =
            snapScaleId === 'none' ? null : (gradeScales.find((g) => g.id === snapScaleId) ?? gradeScales[0]);
        const gradeScaleSnapshot = snapScale ? structuredClone(snapScale) : undefined;
        const gradedAt = new Date().toISOString();
        const savedSrA = {
            ...srA,
            ...(tierA && { tierId: tierA }),
            gradedAt,
            rubricSnapshot: snap,
            gradeScaleSnapshot,
        };
        const savedSrB = {
            ...srB,
            ...(tierB && { tierId: tierB }),
            gradedAt,
            rubricSnapshot: snap,
            gradeScaleSnapshot,
        };
        saveStudentRubric(savedSrA);
        saveStudentRubric(savedSrB);
        // Only a completed (saved) comparison counts against the per-student cap — an abandoned
        // or reloaded-away-from matchup never gets here, so it doesn't burn a slot.
        const justCompleted: ComparativeMatchup = {
            id: nanoid(),
            rubricId: rubric.id,
            studentAId: studentA.id,
            studentBId: studentB.id,
            gradedAt: new Date().toISOString(),
        };
        addComparativeMatchup(rubric.id, studentA.id, studentB.id);
        setIsDirty(false);

        // pickNextMatchup handles per-student eligibility and sets sessionDone when done.
        pickNextMatchup(studentA.id, savedSrA, [...rubricMatchups, justCompleted], [savedSrA, savedSrB]);
    }

    function compareCriterion(criterionId: string, comparison: 'A_BETTER' | 'EQUAL' | 'B_BETTER') {
        // v8 ignore next 1 -- the compare buttons only render once both sides and the rubric are present
        if (!srA || !srB || !rubric) return;
        const criteria = rubric.criteria.find((c) => c.id === criterionId);
        if (!criteria || criteria.levels.length === 0) return;

        const sortedLevels = [...criteria.levels].sort((l1, l2) => (l1.minPoints || 0) - (l2.minPoints || 0));
        const mode = subItemMode(criteria);
        const entryA = srA.entries.find((e) => e.criterionId === criterionId)!;
        const entryB = srB.entries.find((e) => e.criterionId === criterionId)!;

        let idxA = sortedLevels.findIndex((l) => l.id === entryA.levelId);
        let idxB = sortedLevels.findIndex((l) => l.id === entryB.levelId);

        if (idxA === -1 && idxB === -1) {
            const mid = Math.floor(sortedLevels.length / 2);
            idxA = mid;
            idxB = mid;
        } else if (idxA === -1) {
            idxA = idxB;
        } else if (idxB === -1) {
            idxB = idxA;
        }

        if (comparison === 'A_BETTER') {
            if (idxA <= idxB) {
                if (idxA < sortedLevels.length - 1) idxA = idxB + 1;
                else if (idxB > 0) idxB = idxA - 1;
            }
        } else if (comparison === 'B_BETTER') {
            if (idxB <= idxA) {
                if (idxB < sortedLevels.length - 1) idxB = idxA + 1;
                else if (idxA > 0) idxA = idxB - 1;
            }
        } else {
            // EQUAL is the only remaining union member
            idxB = idxA;
        }

        idxA = Math.max(0, Math.min(idxA, sortedLevels.length - 1));
        idxB = Math.max(0, Math.min(idxB, sortedLevels.length - 1));

        setIsDirty(true);
        setSrA({
            ...srA,
            entries: srA.entries.map((e) =>
                e.criterionId === criterionId
                    ? patchScoreEntry(e, { levelId: sortedLevels[idxA].id, overridePoints: undefined }, mode)
                    : e
            ),
        });
        setSrB({
            ...srB,
            entries: srB.entries.map((e) =>
                e.criterionId === criterionId
                    ? patchScoreEntry(e, { levelId: sortedLevels[idxB].id, overridePoints: undefined }, mode)
                    : e
            ),
        });
    }

    function manuallyUpdateLevel(isA: boolean, criterionId: string, levelId: string) {
        updateEntry(isA, criterionId, { levelId, overridePoints: undefined });
    }

    const updateEntry = useCallback(
        (isA: boolean, criterionId: string, patch: Partial<ScoreEntry>) => {
            const setter = isA ? setSrA : setSrB;
            setIsDirty(true);
            const criterion = rubric?.criteria.find((c) => c.id === criterionId);
            const mode = criterion ? subItemMode(criterion) : 'points';
            setter((prev) => {
                // v8 ignore next 1 -- updateEntry only runs from session controls while both SRs are set
                if (!prev) return prev;
                return {
                    ...prev,
                    entries: prev.entries.map((e) =>
                        e.criterionId === criterionId ? patchScoreEntry(e, patch, mode) : e
                    ),
                };
            });
        },
        [setSrA, setSrB, rubric]
    );

    function setSubItemScore(isA: boolean, criterionId: string, subItemId: string, score: number) {
        const sr = isA ? srA : srB;
        // v8 ignore next 1 -- the range inputs only render once both SRs and their entries exist
        if (!sr) return;
        const entry = sr.entries.find((e) => e.criterionId === criterionId);
        // v8 ignore next 1 -- entries are pre-created for every criterion when a session starts
        if (!entry) return;
        updateEntry(isA, criterionId, { subItemScores: { ...(entry.subItemScores ?? {}), [subItemId]: score } });
    }

    function compareSubItem(
        criterionId: string,
        subItemId: string,
        min: number,
        max: number,
        comparison: 'A_BETTER' | 'EQUAL' | 'B_BETTER'
    ) {
        // v8 ignore next 1 -- sub-item compare buttons only render once both sides are set
        if (!srA || !srB) return;
        const eA = srA.entries.find((e) => e.criterionId === criterionId);
        const eB = srB.entries.find((e) => e.criterionId === criterionId);
        let scoreA = eA?.subItemScores?.[subItemId] ?? min;
        let scoreB = eB?.subItemScores?.[subItemId] ?? min;

        if (comparison === 'EQUAL') {
            const avg = Math.round(((scoreA + scoreB) / 2) * 2) / 2;
            scoreA = scoreB = avg;
        } else if (comparison === 'A_BETTER') {
            if (scoreA <= scoreB) {
                if (scoreA < max) scoreA = Math.min(max, scoreB + 0.5);
                else if (scoreB > min) scoreB = Math.max(min, scoreA - 0.5);
            }
        } else {
            // B_BETTER is the only remaining union member
            if (scoreB <= scoreA) {
                if (scoreB < max) scoreB = Math.min(max, scoreA + 0.5);
                else if (scoreA > min) scoreA = Math.max(min, scoreB - 0.5);
            }
        }

        updateEntry(true, criterionId, { subItemScores: { ...(eA?.subItemScores ?? {}), [subItemId]: scoreA } });
        updateEntry(false, criterionId, { subItemScores: { ...(eB?.subItemScores ?? {}), [subItemId]: scoreB } });
    }

    function toggleComment(criterionId: string) {
        setOpenComments((prev) => {
            const next = new Set(prev);
            if (next.has(criterionId)) {
                next.delete(criterionId);
            } else {
                next.add(criterionId);
            }
            return next;
        });
    }

    // A pair compared twice (the picker repeats one once every partner is used) counts once, matching
    // the distinct-pair capacity below.
    const matchupsDone = new Set(countedMatchups.map((m) => getMatchKey(m.studentAId, m.studentBId))).size;
    // Per-student limit: each student can appear in at most matchupLimit matchups.
    // Maximum matchups given that limit = floor(n * matchupLimit / 2), capped at totalPossible.
    const { sessionMax, partners } = matchupCapacity(classStudents, matchupLimit, groupOf);
    const matchupsLeft = Math.max(0, sessionMax - matchupsDone);
    const matchupProgress = sessionMax > 0 ? Math.min(100, (matchupsDone / sessionMax) * 100) : 0;

    const perStudentDone = useMemo(() => countPartnersPerStudent(countedMatchups), [countedMatchups]);

    // F32: dead-end recovery — a bare message strands deep-link openers.
    if (!rubric)
        return (
            <>
                <Topbar title={t('comparativeGrading.page_title')} />
                <div
                    className="page-content fade-in"
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 300 }}
                >
                    <div className="card" style={{ textAlign: 'center', padding: '40px 32px', maxWidth: 380 }}>
                        <h2 style={{ marginBottom: 8 }}>{t('comparativeGrading.rubric_not_found')}</h2>
                        <p className="text-muted text-sm" style={{ marginBottom: 24 }}>
                            {t('comparativeGrading.select_class_description')}
                        </p>
                        <button className="btn btn-primary btn-sm" onClick={() => navigate('/rubrics')}>
                            {t('comparativeGrading.go_to_rubrics')}
                        </button>
                    </div>
                </div>
            </>
        );
    if (error)
        return (
            <>
                <Topbar
                    // v8 ignore next 1 -- the error state only renders when a rubric exists
                    title={rubric?.name ?? t('comparativeGrading.title')}
                    actions={
                        <button className="btn btn-ghost btn-sm" onClick={() => goBack()}>
                            <ArrowLeft size={15} /> {t('comparativeGrading.action_back')}
                        </button>
                    }
                />
                <div
                    className="page-content fade-in"
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 300 }}
                >
                    <div className="card" style={{ textAlign: 'center', padding: '40px 32px', maxWidth: 380 }}>
                        <Equal size={36} style={{ color: 'var(--text-dim)', marginBottom: 16 }} />
                        <h2 style={{ marginBottom: 8 }}>{t('comparativeGrading.not_enough_students')}</h2>
                        <p className="text-muted text-sm" style={{ marginBottom: 24 }}>
                            {t('comparativeGrading.not_enough_explanation')}
                        </p>
                        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
                            <button className="btn btn-primary btn-sm" onClick={() => navigate('/students')}>
                                {t('comparativeGrading.go_to_students')}
                            </button>
                            <button className="btn btn-secondary btn-sm" onClick={() => goBack()}>
                                <ArrowLeft size={14} /> {t('comparativeGrading.action_back')}
                            </button>
                        </div>
                    </div>
                </div>
            </>
        );
    // Checked before the loading placeholder: if the mount's very first pick already finds
    // fewer than 2 eligible students (e.g. persisted history already has everyone at their
    // cap), studentA/srA never get set — so "sessionDone" must win, or the page would be
    // stuck on "Setting up matchup…" forever instead of showing the completion screen.
    if (sessionDone)
        return (
            <>
                <Topbar
                    // v8 ignore next 1 -- the completion state only renders when a rubric exists
                    title={t('comparativeGrading.title_compare', { name: rubric?.name ?? '' })}
                    actions={
                        <button className="btn btn-ghost btn-sm" onClick={() => goBack()}>
                            <ArrowLeft size={15} /> {t('common.back')}
                        </button>
                    }
                />
                <div
                    className="page-content fade-in"
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 300 }}
                >
                    <div
                        className="card"
                        style={{ maxWidth: 420, width: '100%', textAlign: 'center', padding: '32px 28px' }}
                    >
                        <Check size={40} style={{ color: 'var(--accent-text)', marginBottom: 16 }} />
                        <h2 style={{ marginBottom: 8 }}>{t('comparativeGrading.session_complete_title')}</h2>
                        <p className="text-muted text-sm" style={{ marginBottom: 24 }}>
                            {t('comparativeGrading.session_complete_body', { count: matchupLimit })}
                        </p>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                            <button
                                className="btn btn-primary"
                                onClick={() => {
                                    setSessionDone(false);
                                    // studentA/srA can still be null here — the very first pick may have
                                    // already landed on sessionDone before ever setting them.
                                    pickNextMatchup(studentA?.id ?? null, srA);
                                }}
                            >
                                {t('comparativeGrading.action_continue')}
                            </button>
                            <button className="btn btn-secondary" onClick={() => goBack()}>
                                <ArrowLeft size={15} /> {t('comparativeGrading.action_back')}
                            </button>
                        </div>
                    </div>
                </div>
            </>
        );

    if (!studentA || !studentB || !srA || !srB)
        return <div className="page-content">{t('comparativeGrading.loading')}</div>;

    const attA = attachments.filter((a) => a.studentId === studentA.id);
    const attB = attachments.filter((a) => a.studentId === studentB.id);
    // v8 ignore next 1 -- gradeScaleId is required on Rubric, so the settings fallback is unreachable
    const scaleId = rubric.gradeScaleId ?? settings.defaultGradeScaleId;
    const scale = scaleId === 'none' ? null : (gradeScales.find((g) => g.id === scaleId) ?? gradeScales[0]);
    const sumA = calcGradeSummary(srA, rubric.criteria, scale, rubric);
    const sumB = calcGradeSummary(srB, rubric.criteria, scale, rubric);
    const tierA = tierOf(studentA, srA);
    const tierB = tierOf(studentB, srB);

    return (
        <>
            <PageTour
                steps={comparativeTourSteps}
                run={tourRun}
                onFinish={() => setTourRun(false)}
                onStartRequest={() => setTourRun(true)}
                tourId="comparative"
            />
            <Topbar
                title={t('comparativeGrading.title_compare', { name: rubric.name })}
                actions={
                    <>
                        <button className="btn btn-ghost btn-sm no-print" onClick={() => setTourRun(true)}>
                            {t('tutorial.cg_tour_button')}
                        </button>
                        <button className="btn btn-ghost btn-sm no-print" onClick={() => window.print()}>
                            <Printer size={14} /> {t('common.print')}
                        </button>
                        <button className="btn btn-ghost btn-sm no-print" onClick={() => goBack()}>
                            <ArrowLeft size={15} /> {t('common.back')}
                        </button>
                    </>
                }
            />
            <div
                className="page-content fade-in"
                style={{
                    padding: '20px',
                    maxWidth: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    height: 'calc(100vh - 60px)',
                }}
            >
                {/* Header Strip */}
                <div className="card" data-tour="cg-header" style={{ marginBottom: 16, padding: '12px 20px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        {/* Student A */}
                        <div style={{ flex: 1 }}>
                            <h2 style={{ fontSize: '1.2rem' }}>{studentA.name}</h2>
                            {tierA && <TierTag config={rubric.tiered!} tierId={tierA} />}
                            {otherRecords(srA).length > 0 && (
                                <div className="text-xs" role="status" style={{ color: 'var(--warning, #b45309)' }}>
                                    {t('comparativeGrading.duplicate_records', { count: otherRecords(srA).length + 1 })}{' '}
                                    <button
                                        type="button"
                                        className="btn btn-ghost btn-sm"
                                        title={t('comparativeGrading.duplicate_records_keep_hint')}
                                        onClick={() => keepOnlyShownRecord(srA)}
                                    >
                                        {t('comparativeGrading.duplicate_records_keep')}
                                    </button>
                                </div>
                            )}
                            <div
                                className="text-muted text-sm"
                                style={{
                                    fontWeight: 'bold',
                                    color: sumA?.gradeColor ? textOnTheme(sumA.gradeColor) : undefined,
                                }}
                            >
                                {sumA?.rawScore} pts ({sumA?.modifiedPercentage.toFixed(1)}%)
                            </div>
                            <div className="text-xs text-muted" style={{ marginTop: 2 }}>
                                {t('comparativeGrading.matchups_done', {
                                    /* v8 ignore next 1 -- the current matchup guarantees an entry for student A */
                                    done: perStudentDone[studentA.id] ?? 0,
                                    max: partners[studentA.id],
                                })}
                            </div>
                        </div>

                        {/* Centre: VS + overall progress + limit control */}
                        <div
                            data-tour="cg-center"
                            style={{
                                flex: 1,
                                textAlign: 'center',
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                gap: 6,
                            }}
                        >
                            <span style={{ fontWeight: 'bold', fontSize: '1.2rem', color: 'var(--text-muted)' }}>
                                VS
                            </span>
                            <div style={{ width: '100%', maxWidth: 200 }}>
                                <div
                                    style={{
                                        background: 'var(--bg-body)',
                                        borderRadius: 4,
                                        height: 6,
                                        overflow: 'hidden',
                                        border: '1px solid var(--border)',
                                    }}
                                >
                                    <div
                                        style={{
                                            width: `${matchupProgress}%`,
                                            height: '100%',
                                            background: 'var(--accent)',
                                            borderRadius: 4,
                                            transition: 'width 0.3s ease',
                                        }}
                                    />
                                </div>
                                <div className="text-xs text-muted" style={{ marginTop: 4 }}>
                                    {t('comparativeGrading.progress_matchups', {
                                        done: matchupsDone,
                                        total: sessionMax,
                                        left: matchupsLeft,
                                    })}
                                </div>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
                                <label className="text-xs text-muted" style={{ whiteSpace: 'nowrap' }}>
                                    {t('comparativeGrading.per_student_limit')}
                                </label>
                                <input
                                    type="number"
                                    min={0}
                                    value={matchupLimit === 0 ? '' : matchupLimit}
                                    placeholder="∞"
                                    onChange={(e) => setMatchupLimit(Math.max(0, parseInt(e.target.value) || 0))}
                                    onBlur={(e) => commitMatchupLimit(Math.max(0, parseInt(e.target.value) || 0))}
                                    style={{ width: 48, fontSize: '0.8rem', textAlign: 'center', padding: '2px 4px' }}
                                    title={t('comparativeGrading.per_student_limit_hint')}
                                    aria-label={t('comparativeGrading.per_student_limit_hint')}
                                />
                                {matchupLimit === 0 && (
                                    <span className="text-xs text-muted" style={{ whiteSpace: 'nowrap' }}>
                                        {t('comparativeGrading.per_student_limit_unlimited', { count: sessionMax })}
                                    </span>
                                )}
                            </div>
                            {rubric.tiered && (
                                <label
                                    className="text-xs text-muted"
                                    style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: 6,
                                        marginTop: 4,
                                        textTransform: 'none',
                                        letterSpacing: 'normal',
                                    }}
                                >
                                    {t('comparativeGrading.pairing_label')}
                                    <select
                                        value={pairing}
                                        onChange={(e) => setPairing(e.target.value as 'tier' | 'all')}
                                        disabled={!isOwnRubric}
                                        style={{ fontSize: '0.8rem', padding: '2px 4px' }}
                                    >
                                        <option value="tier">{t('comparativeGrading.pairing_tier')}</option>
                                        <option value="all">{t('comparativeGrading.pairing_all')}</option>
                                    </select>
                                </label>
                            )}
                        </div>

                        {/* Student B */}
                        <div style={{ flex: 1, textAlign: 'right' }}>
                            <h2 style={{ fontSize: '1.2rem' }}>{studentB.name}</h2>
                            {tierB && <TierTag config={rubric.tiered!} tierId={tierB} />}
                            {otherRecords(srB).length > 0 && (
                                <div className="text-xs" role="status" style={{ color: 'var(--warning, #b45309)' }}>
                                    {t('comparativeGrading.duplicate_records', { count: otherRecords(srB).length + 1 })}{' '}
                                    <button
                                        type="button"
                                        className="btn btn-ghost btn-sm"
                                        title={t('comparativeGrading.duplicate_records_keep_hint')}
                                        onClick={() => keepOnlyShownRecord(srB)}
                                    >
                                        {t('comparativeGrading.duplicate_records_keep')}
                                    </button>
                                </div>
                            )}
                            <div
                                className="text-muted text-sm"
                                style={{
                                    fontWeight: 'bold',
                                    color: sumB?.gradeColor ? textOnTheme(sumB.gradeColor) : undefined,
                                }}
                            >
                                {sumB?.rawScore} pts ({sumB?.modifiedPercentage.toFixed(1)}%)
                            </div>
                            <div className="text-xs text-muted" style={{ marginTop: 2 }}>
                                {t('comparativeGrading.matchups_done', {
                                    /* v8 ignore next 1 -- the current matchup guarantees an entry for student B */
                                    done: perStudentDone[studentB.id] ?? 0,
                                    max: partners[studentB.id],
                                })}
                            </div>
                        </div>
                    </div>
                </div>

                {/* 3 Column Layout */}
                <div
                    className="comparative-grid"
                    style={{
                        display: 'grid',
                        gridTemplateColumns: 'minmax(250px, 1fr) minmax(400px, 1.5fr) minmax(250px, 1fr)',
                        gap: 20,
                        flex: 1,
                        overflow: 'hidden',
                    }}
                >
                    {/* Left Column (Student A attachments + collapsible progress) */}
                    <div
                        style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 16,
                            overflowY: 'auto',
                            paddingRight: 4,
                        }}
                    >
                        {/* Student A attachments — shown first; collapsed to a strip when empty */}
                        {attA.length === 0 ? (
                            <p className="text-muted text-sm" style={{ padding: '4px 2px' }}>
                                {t('comparativeGrading.attachments')}: {t('comparativeGrading.no_attachments')}
                            </p>
                        ) : (
                            <div className="card" style={{ background: 'var(--bg-elevated)' }}>
                                <h3 style={{ marginBottom: 12 }}>{t('comparativeGrading.attachments')}</h3>
                                {attA.map((a) => (
                                    <AttachmentViewer key={a.id} attachment={a} commentable />
                                ))}
                            </div>
                        )}

                        {/* Per-student progress — collapsible */}
                        <div
                            className="card focus-inset"
                            style={{ background: 'var(--bg-elevated)', padding: 0, overflow: 'hidden' }}
                        >
                            <button
                                onClick={() => setProgressOpen((o) => !o)}
                                style={{
                                    width: '100%',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    padding: '12px 16px',
                                    background: 'none',
                                    border: 'none',
                                    cursor: 'pointer',
                                    color: 'var(--text)',
                                    fontSize: '0.9rem',
                                    fontWeight: 600,
                                }}
                            >
                                <span>
                                    {t('comparativeGrading.student_progress_count', {
                                        count: classStudents.length,
                                    })}
                                </span>
                                {progressOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                            </button>
                            {progressOpen && (
                                <div
                                    style={{ padding: '0 16px 14px', display: 'flex', flexDirection: 'column', gap: 6 }}
                                >
                                    {[...classStudents]
                                        .sort((a, b) => (perStudentDone[a.id] ?? 0) - (perStudentDone[b.id] ?? 0))
                                        .map((s) => {
                                            const done = perStudentDone[s.id] ?? 0;
                                            // v8 ignore next 1 -- the progress panel only renders with 2+ students
                                            const max = partners[s.id] ?? 0;
                                            const pct = max > 0 ? (done / max) * 100 : 0;
                                            const isCurrent = s.id === studentA?.id || s.id === studentB?.id;
                                            return (
                                                <div key={s.id}>
                                                    <div
                                                        style={{
                                                            display: 'flex',
                                                            justifyContent: 'space-between',
                                                            fontSize: '0.78rem',
                                                            marginBottom: 2,
                                                        }}
                                                    >
                                                        <span
                                                            style={{
                                                                fontWeight: isCurrent ? 600 : 400,
                                                                color: isCurrent ? 'var(--accent-text)' : 'var(--text)',
                                                            }}
                                                        >
                                                            {s.name}
                                                        </span>
                                                        <span className="text-muted">
                                                            {done} / {max}
                                                        </span>
                                                    </div>
                                                    <div
                                                        style={{
                                                            background: 'var(--bg-body)',
                                                            borderRadius: 3,
                                                            height: 4,
                                                            overflow: 'hidden',
                                                        }}
                                                    >
                                                        <div
                                                            style={{
                                                                width: `${pct}%`,
                                                                height: '100%',
                                                                background: isCurrent
                                                                    ? 'var(--accent)'
                                                                    : 'var(--text-muted)',
                                                                borderRadius: 3,
                                                                transition: 'width 0.3s ease',
                                                            }}
                                                        />
                                                    </div>
                                                </div>
                                            );
                                        })}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Middle Column (Rubric & Controls) */}
                    <div
                        data-tour="cg-compare"
                        style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 16,
                            overflowY: 'auto',
                            padding: '0 4px',
                        }}
                    >
                        {rubric.criteria.map((c) => {
                            const eA = srA.entries.find((e) => e.criterionId === c.id);
                            const eB = srB.entries.find((e) => e.criterionId === c.id);
                            const lvlA = c.levels.find((l) => l.id === eA?.levelId);
                            const lvlB = c.levels.find((l) => l.id === eB?.levelId);
                            const commentOpen = openComments.has(c.id);
                            const hasComment = !!(eA?.comment || eB?.comment);

                            return (
                                <div key={c.id} className="card" style={{ padding: '16px 20px' }}>
                                    {/* Criterion header with comment toggle */}
                                    <div
                                        style={{
                                            display: 'flex',
                                            alignItems: 'flex-start',
                                            justifyContent: 'space-between',
                                            marginBottom: 4,
                                        }}
                                    >
                                        <div style={{ flex: 1, textAlign: 'center' }}>
                                            <div style={{ fontWeight: 600, fontSize: '1.1rem' }}>{c.title}</div>
                                            {c.description && (
                                                <div className="text-muted text-sm" style={{ marginTop: 2 }}>
                                                    {c.description}
                                                </div>
                                            )}
                                        </div>
                                        <button
                                            className="btn btn-ghost btn-icon btn-sm"
                                            onClick={() => toggleComment(c.id)}
                                            title={t('comparativeGrading.toggle_comments')}
                                            aria-label={t('comparativeGrading.toggle_comments')}
                                            style={{
                                                color: hasComment ? 'var(--accent-text)' : 'var(--text-dim)',
                                                flexShrink: 0,
                                                marginLeft: 8,
                                            }}
                                        >
                                            <MessageSquare size={15} />
                                        </button>
                                    </div>

                                    <div
                                        style={{
                                            display: 'flex',
                                            justifyContent: 'space-between',
                                            alignItems: 'flex-start',
                                            flexWrap: 'wrap',
                                            gap: 12,
                                            marginBottom: commentOpen ? 0 : 0,
                                            marginTop: 16,
                                        }}
                                    >
                                        {/* Student A score */}
                                        <div
                                            style={{
                                                // Wide enough for the level names: two flexible panels
                                                // plus the 140px comparison buttons used to leave the
                                                // "Select level…" dropdown showing "Sele".
                                                flex: '1 1 180px',
                                                minWidth: 160,
                                                padding: 10,
                                                background: 'var(--bg-body)',
                                                borderRadius: 8,
                                                border: `2px solid ${eA?.levelId ? 'var(--accent)' : 'var(--border)'}`,
                                            }}
                                        >
                                            <div className="text-xs text-muted" style={{ marginBottom: 4 }}>
                                                {t('comparativeGrading.label_score', { name: studentA.name })}
                                            </div>
                                            <select
                                                className="comparative-level-select"
                                                aria-label={`${c.title} — ${t('comparativeGrading.label_score', { name: studentA.name })}`}
                                                value={eA?.levelId || ''}
                                                onChange={(e) => manuallyUpdateLevel(true, c.id, e.target.value)}
                                                style={{ width: '100%', fontSize: '0.85rem', marginBottom: 8 }}
                                            >
                                                <option value="" disabled>
                                                    {t('comparativeGrading.select_level')}
                                                </option>
                                                {c.levels.map((l) => (
                                                    <option key={l.id} value={l.id}>
                                                        {l.label} ({l.minPoints} pts)
                                                    </option>
                                                ))}
                                            </select>
                                            {lvlA && (
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                                    {eA && (
                                                        <SubItemChecklist
                                                            criterion={c}
                                                            level={levelForTier(lvlA, tierA)}
                                                            entry={eA}
                                                            accentColor="var(--accent)"
                                                            selected
                                                            onToggleTick={(id) =>
                                                                updateEntry(true, c.id, {
                                                                    checkedSubItems: toggleTick(eA, id),
                                                                })
                                                            }
                                                            onScore={(id, v) => setSubItemScore(true, c.id, id, v)}
                                                        />
                                                    )}
                                                    {(lvlA.minPoints !== lvlA.maxPoints ||
                                                        lvlA.subItems.length === 0) && (
                                                        <div
                                                            className="text-xs"
                                                            style={{
                                                                borderTop: '1px solid var(--border)',
                                                                paddingTop: 4,
                                                            }}
                                                        >
                                                            <div
                                                                style={{
                                                                    display: 'flex',
                                                                    justifyContent: 'space-between',
                                                                    marginBottom: 2,
                                                                }}
                                                            >
                                                                <span>{t('comparativeGrading.label_points')}</span>
                                                                <span style={{ fontWeight: 600 }}>
                                                                    {eA?.selectedPoints ?? lvlA.minPoints}
                                                                </span>
                                                            </div>
                                                            <input
                                                                type="range"
                                                                min={lvlA.minPoints}
                                                                max={lvlA.maxPoints}
                                                                step={0.5}
                                                                aria-label={`${c.title} — ${t('comparativeGrading.label_score', { name: studentA.name })} ${t('comparativeGrading.label_points')}`}
                                                                value={eA?.selectedPoints ?? lvlA.minPoints}
                                                                onChange={(e) =>
                                                                    updateEntry(true, c.id, {
                                                                        selectedPoints: Number(e.target.value),
                                                                    })
                                                                }
                                                                style={{ width: '100%', accentColor: 'var(--accent)' }}
                                                            />
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </div>

                                        {/* Comparative buttons */}
                                        <div
                                            style={{
                                                display: 'flex',
                                                flexDirection: 'column',
                                                gap: 6,
                                                width: 140,
                                                paddingTop: 20,
                                            }}
                                        >
                                            <button
                                                className="btn btn-secondary btn-sm"
                                                onClick={() => compareCriterion(c.id, 'A_BETTER')}
                                                title={t('comparativeGrading.performed_better', {
                                                    name: studentA.name,
                                                })}
                                            >
                                                <ChevronLeft size={16} /> {t('comparativeGrading.action_a_better')}
                                            </button>
                                            <button
                                                className="btn btn-secondary btn-sm"
                                                onClick={() => compareCriterion(c.id, 'EQUAL')}
                                            >
                                                <Equal size={16} /> {t('comparativeGrading.action_equal')}
                                            </button>
                                            <button
                                                className="btn btn-secondary btn-sm"
                                                onClick={() => compareCriterion(c.id, 'B_BETTER')}
                                                title={t('comparativeGrading.performed_better', {
                                                    name: studentB.name,
                                                })}
                                            >
                                                {t('comparativeGrading.action_b_better')} <ChevronRight size={16} />
                                            </button>

                                            {/* Sub-item comparison buttons (only when sharing the same level) */}
                                            {eA?.levelId &&
                                                eA.levelId === eB?.levelId &&
                                                (() => {
                                                    const sharedLevel = c.levels.find((l) => l.id === eA.levelId);
                                                    if (
                                                        !sharedLevel ||
                                                        sharedLevel.subItems.length === 0 ||
                                                        !scoresSubItems(c)
                                                    )
                                                        return null;
                                                    return (
                                                        <div
                                                            style={{
                                                                marginTop: 8,
                                                                borderTop: '1px solid var(--border)',
                                                                paddingTop: 8,
                                                                display: 'flex',
                                                                flexDirection: 'column',
                                                                gap: 8,
                                                            }}
                                                        >
                                                            <div
                                                                className="text-xs text-muted"
                                                                style={{
                                                                    textAlign: 'center',
                                                                    textTransform: 'uppercase',
                                                                    letterSpacing: '0.05em',
                                                                }}
                                                            >
                                                                {t('comparativeGrading.sub_criteria')}
                                                            </div>
                                                            {sharedLevel.subItems.map((si) => {
                                                                const { min, max } = subItemRange(si);
                                                                return (
                                                                    <div
                                                                        key={si.id}
                                                                        style={{
                                                                            display: 'flex',
                                                                            flexDirection: 'column',
                                                                            gap: 3,
                                                                        }}
                                                                    >
                                                                        <div
                                                                            className="text-xs text-muted"
                                                                            style={{
                                                                                textAlign: 'center',
                                                                                overflow: 'hidden',
                                                                                textOverflow: 'ellipsis',
                                                                                whiteSpace: 'nowrap',
                                                                            }}
                                                                            title={si.label}
                                                                        >
                                                                            {si.label}
                                                                        </div>
                                                                        <div style={{ display: 'flex', gap: 3 }}>
                                                                            <button
                                                                                className="btn btn-secondary btn-sm"
                                                                                style={{
                                                                                    flex: 1,
                                                                                    padding: '2px 4px',
                                                                                    fontSize: '0.7rem',
                                                                                }}
                                                                                onClick={() =>
                                                                                    compareSubItem(
                                                                                        c.id,
                                                                                        si.id,
                                                                                        min,
                                                                                        max,
                                                                                        'A_BETTER'
                                                                                    )
                                                                                }
                                                                                title={t(
                                                                                    'comparativeGrading.a_better_on_sub'
                                                                                )}
                                                                                aria-label={t(
                                                                                    'comparativeGrading.a_better_on_sub'
                                                                                )}
                                                                            >
                                                                                <ChevronLeft size={12} />
                                                                            </button>
                                                                            <button
                                                                                className="btn btn-secondary btn-sm"
                                                                                style={{
                                                                                    flex: 1,
                                                                                    padding: '2px 4px',
                                                                                    fontSize: '0.7rem',
                                                                                }}
                                                                                onClick={() =>
                                                                                    compareSubItem(
                                                                                        c.id,
                                                                                        si.id,
                                                                                        min,
                                                                                        max,
                                                                                        'EQUAL'
                                                                                    )
                                                                                }
                                                                                title={t(
                                                                                    'comparativeGrading.equal_on_sub'
                                                                                )}
                                                                                aria-label={t(
                                                                                    'comparativeGrading.equal_on_sub'
                                                                                )}
                                                                            >
                                                                                <Equal size={12} />
                                                                            </button>
                                                                            <button
                                                                                className="btn btn-secondary btn-sm"
                                                                                style={{
                                                                                    flex: 1,
                                                                                    padding: '2px 4px',
                                                                                    fontSize: '0.7rem',
                                                                                }}
                                                                                onClick={() =>
                                                                                    compareSubItem(
                                                                                        c.id,
                                                                                        si.id,
                                                                                        min,
                                                                                        max,
                                                                                        'B_BETTER'
                                                                                    )
                                                                                }
                                                                                title={t(
                                                                                    'comparativeGrading.b_better_on_sub'
                                                                                )}
                                                                                aria-label={t(
                                                                                    'comparativeGrading.b_better_on_sub'
                                                                                )}
                                                                            >
                                                                                <ChevronRight size={12} />
                                                                            </button>
                                                                        </div>
                                                                    </div>
                                                                );
                                                            })}
                                                        </div>
                                                    );
                                                })()}
                                        </div>

                                        {/* Student B score */}
                                        <div
                                            style={{
                                                // Wide enough for the level names: two flexible panels
                                                // plus the 140px comparison buttons used to leave the
                                                // "Select level…" dropdown showing "Sele".
                                                flex: '1 1 180px',
                                                minWidth: 160,
                                                padding: 10,
                                                background: 'var(--bg-body)',
                                                borderRadius: 8,
                                                border: `2px solid ${eB?.levelId ? 'var(--accent)' : 'var(--border)'}`,
                                            }}
                                        >
                                            <div className="text-xs text-muted" style={{ marginBottom: 4 }}>
                                                {t('comparativeGrading.label_score', { name: studentB.name })}
                                            </div>
                                            <select
                                                className="comparative-level-select"
                                                aria-label={`${c.title} — ${t('comparativeGrading.label_score', { name: studentB.name })}`}
                                                value={eB?.levelId || ''}
                                                onChange={(e) => manuallyUpdateLevel(false, c.id, e.target.value)}
                                                style={{ width: '100%', fontSize: '0.85rem', marginBottom: 8 }}
                                            >
                                                <option value="" disabled>
                                                    {t('comparativeGrading.select_level')}
                                                </option>
                                                {c.levels.map((l) => (
                                                    <option key={l.id} value={l.id}>
                                                        {l.label} ({l.minPoints} pts)
                                                    </option>
                                                ))}
                                            </select>
                                            {lvlB && (
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                                    {eB && (
                                                        <SubItemChecklist
                                                            criterion={c}
                                                            level={levelForTier(lvlB, tierB)}
                                                            entry={eB}
                                                            accentColor="var(--accent)"
                                                            selected
                                                            onToggleTick={(id) =>
                                                                updateEntry(false, c.id, {
                                                                    checkedSubItems: toggleTick(eB, id),
                                                                })
                                                            }
                                                            onScore={(id, v) => setSubItemScore(false, c.id, id, v)}
                                                        />
                                                    )}
                                                    {(lvlB.minPoints !== lvlB.maxPoints ||
                                                        lvlB.subItems.length === 0) && (
                                                        <div
                                                            className="text-xs"
                                                            style={{
                                                                borderTop: '1px solid var(--border)',
                                                                paddingTop: 4,
                                                            }}
                                                        >
                                                            <div
                                                                style={{
                                                                    display: 'flex',
                                                                    justifyContent: 'space-between',
                                                                    marginBottom: 2,
                                                                }}
                                                            >
                                                                <span>{t('comparativeGrading.label_points')}</span>
                                                                <span style={{ fontWeight: 600 }}>
                                                                    {eB?.selectedPoints ?? lvlB.minPoints}
                                                                </span>
                                                            </div>
                                                            <input
                                                                type="range"
                                                                min={lvlB.minPoints}
                                                                max={lvlB.maxPoints}
                                                                step={0.5}
                                                                aria-label={`${c.title} — ${t('comparativeGrading.label_score', { name: studentB.name })} ${t('comparativeGrading.label_points')}`}
                                                                value={eB?.selectedPoints ?? lvlB.minPoints}
                                                                onChange={(e) =>
                                                                    updateEntry(false, c.id, {
                                                                        selectedPoints: Number(e.target.value),
                                                                    })
                                                                }
                                                                style={{ width: '100%', accentColor: 'var(--accent)' }}
                                                            />
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    {/* Per-criterion comments (toggled via MessageSquare button) */}
                                    {commentOpen && (
                                        <div
                                            style={{
                                                display: 'grid',
                                                gridTemplateColumns: '1fr 1fr',
                                                gap: 10,
                                                marginTop: 12,
                                                paddingTop: 12,
                                                borderTop: '1px solid var(--border)',
                                            }}
                                        >
                                            <div>
                                                <label
                                                    className="text-xs text-muted"
                                                    style={{ display: 'block', marginBottom: 4 }}
                                                >
                                                    {studentA.name}
                                                </label>
                                                <textarea
                                                    rows={2}
                                                    placeholder={t('comparativeGrading.comment_placeholder')}
                                                    value={eA?.comment || ''}
                                                    onChange={(e) =>
                                                        updateEntry(true, c.id, { comment: e.target.value })
                                                    }
                                                    style={{ width: '100%', fontSize: '0.8rem', resize: 'vertical' }}
                                                />
                                            </div>
                                            <div>
                                                <label
                                                    className="text-xs text-muted"
                                                    style={{ display: 'block', marginBottom: 4 }}
                                                >
                                                    {studentB.name}
                                                </label>
                                                <textarea
                                                    rows={2}
                                                    placeholder={t('comparativeGrading.comment_placeholder')}
                                                    value={eB?.comment || ''}
                                                    onChange={(e) =>
                                                        updateEntry(false, c.id, { comment: e.target.value })
                                                    }
                                                    style={{ width: '100%', fontSize: '0.8rem', resize: 'vertical' }}
                                                />
                                            </div>
                                        </div>
                                    )}
                                </div>
                            );
                        })}

                        {/* Overall comments */}
                        <div className="card" style={{ padding: '16px 20px' }}>
                            <div style={{ fontWeight: 600, fontSize: '1rem', marginBottom: 12, textAlign: 'center' }}>
                                {t('comparativeGrading.overall_comments_title')}
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                                <div>
                                    <label className="text-xs text-muted" style={{ display: 'block', marginBottom: 4 }}>
                                        {studentA.name}
                                    </label>
                                    <textarea
                                        rows={3}
                                        placeholder={t('comparativeGrading.overall_feedback_placeholder')}
                                        value={srA.overallComment || ''}
                                        onChange={(e) => {
                                            setIsDirty(true);
                                            /* v8 ignore next -- srA is non-null whenever the textarea renders */
                                            setSrA((prev) =>
                                                prev ? { ...prev, overallComment: e.target.value } : prev
                                            );
                                        }}
                                        style={{ width: '100%', fontSize: '0.85rem', resize: 'vertical' }}
                                    />
                                </div>
                                <div>
                                    <label className="text-xs text-muted" style={{ display: 'block', marginBottom: 4 }}>
                                        {studentB.name}
                                    </label>
                                    <textarea
                                        rows={3}
                                        placeholder={t('comparativeGrading.overall_feedback_placeholder')}
                                        value={srB.overallComment || ''}
                                        onChange={(e) => {
                                            setIsDirty(true);
                                            /* v8 ignore next -- srB is non-null whenever the textarea renders */
                                            setSrB((prev) =>
                                                prev ? { ...prev, overallComment: e.target.value } : prev
                                            );
                                        }}
                                        style={{ width: '100%', fontSize: '0.85rem', resize: 'vertical' }}
                                    />
                                </div>
                            </div>
                        </div>

                        <div
                            className="comparative-actions"
                            style={{ marginTop: 20, marginBottom: 40, display: 'flex', justifyContent: 'center' }}
                        >
                            <button
                                className="btn btn-primary"
                                data-tour="cg-save"
                                onClick={handleSaveAndNext}
                                style={{ padding: '12px 30px', fontSize: '1.1rem' }}
                            >
                                <Check size={18} /> {t('comparativeGrading.action_save_next')}
                            </button>
                        </div>
                    </div>

                    {/* Right Column (Student B attachments) */}
                    <div
                        style={{ display: 'flex', flexDirection: 'column', gap: 16, overflowY: 'auto', paddingLeft: 4 }}
                    >
                        {attB.length === 0 ? (
                            <p className="text-muted text-sm" style={{ padding: '4px 2px' }}>
                                {t('comparativeGrading.attachments')}: {t('comparativeGrading.no_attachments')}
                            </p>
                        ) : (
                            <div className="card" style={{ background: 'var(--bg-elevated)' }}>
                                <h3 style={{ marginBottom: 12 }}>{t('comparativeGrading.attachments')}</h3>
                                {attB.map((a) => (
                                    <AttachmentViewer key={a.id} attachment={a} commentable />
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            </div>
            <ConfirmDialog {...unsavedDialogProps} />
        </>
    );
}

// ─── Router ───────────────────────────────────────────────────────────────────
// Decides whether to show the class picker or jump straight into grading.
export default function ComparativeGrading() {
    const { classId, rubricId } = useParams();
    const { t } = useTranslation();
    const navigate = useNavigate();

    // F32: dead-end recovery — a bare message strands deep-link openers.
    if (!rubricId)
        return (
            <>
                <Topbar title={t('comparativeGrading.page_title')} />
                <div
                    className="page-content fade-in"
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 300 }}
                >
                    <div className="card" style={{ textAlign: 'center', padding: '40px 32px', maxWidth: 380 }}>
                        <h2 style={{ marginBottom: 8 }}>{t('comparativeGrading.rubric_not_found')}</h2>
                        <p className="text-muted text-sm" style={{ marginBottom: 24 }}>
                            {t('comparativeGrading.select_class_description')}
                        </p>
                        <button className="btn btn-primary btn-sm" onClick={() => navigate('/rubrics')}>
                            {t('comparativeGrading.go_to_rubrics')}
                        </button>
                    </div>
                </div>
            </>
        );

    if (!classId) {
        return <ClassPicker rubricId={rubricId} />;
    }
    // COMBINED_ID and real class IDs both go straight to the session.

    return <ComparativeGradingSession classId={classId} rubricId={rubricId} />;
}
