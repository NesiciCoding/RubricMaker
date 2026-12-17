import React, { useState, useRef, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { saveAs } from 'file-saver';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
    Plus,
    Users as UsersIcon,
    Upload,
    Download,
    TrendingUp,
    MoreVertical,
    Search,
    BookOpen,
    Link,
    GraduationCap,
    ClipboardCopy,
    ClipboardCheck,
    FileText,
    KeyRound,
    ArrowUp,
    ArrowDown,
    Minus,
    Share2,
    ChevronDown,
} from 'lucide-react';
import PageTour from '../components/Tour/PageTour';
import { DragDropContext, Droppable, Draggable, type DropResult } from '@hello-pangea/dnd';
import { getStudentsTourSteps } from '../data/TutorialSteps';
import Topbar from '../components/Layout/Topbar';
import Modal from '../components/ui/Modal';
import { useStoreActions, useStoreSelector } from '../context/useStore';
import { useSharedMaterials } from '../hooks/useSharedMaterials';
import { useTestPool, withOwner } from '../hooks/useMaterialPool';
import { useDbStatus } from '../hooks/useDbStatus';
import { useCanEditRoster } from '../hooks/useClassRoles';
import { useClassAccess } from '../hooks/useRosterScope';
import { useActiveClassCohorts } from '../hooks/useActiveClassCohorts';
import { useToast } from '../hooks/useToast';
import Papa from 'papaparse';
import { staleCohortOverridePatch } from '../utils/cohortOverrides';
import { CSV_UNPARSE_OPTIONS } from '../utils/csvOptions';
import { downloadCsv } from '../utils/csvDownload';
import { parseTimeAccommodation } from '../utils/timeAccommodation';
import { findDuplicateStudent, isValidEmail, studentExportRows } from '../utils/studentValidation';
import CsvImportModal from '../components/Students/CsvImportModal';
import ClassShareModal from '../components/Students/ClassShareModal';
import StudentPasswordSlipSheet, { type PasswordSlip } from '../components/Students/StudentPasswordSlipSheet';
import { useTranslation, Trans } from 'react-i18next';
import { VO_TRACKS, VO_TRACK_LABELS, VO_TRACK_COLORS, getClassVoTracks, getEffectiveVoTrack } from '../data/voTracks';
import {
    SCHOOL_YEARS,
    SCHOOL_YEAR_LABELS,
    SCHOOL_YEAR_HAS_TRACK,
    getClassYears,
    getEffectiveSchoolYear,
} from '../data/schoolYears';
import type {
    VoTrack,
    SchoolYear,
    Student,
    Class,
    StudentRubric,
    Rubric,
    GradeScale,
    SelfAssessment,
    DocumentAnalysisResult,
    Test,
    StudentTest,
    TimeAccommodation,
} from '../types';
import Avatar from '../components/ui/Avatar';
import DropdownMenu from '../components/ui/DropdownMenu';
import ContextMenu from '../components/ui/ContextMenu';
import { useContextMenu } from '../hooks/useContextMenu';
import MenuButton from '../components/ui/MenuButton';
import { studentRowMenuItems } from '../components/Students/studentRowMenuItems';
import ToggleChipGroup from '../components/ui/ToggleChipGroup';
import CefrBadge from '../components/CEFR/CefrBadge';
import { getCefrStudentOverview, skillLevelStatus, type CefrLevelStatus } from '../utils/cefrStudentAggregator';
import { formatShortDate } from '../utils/dateInput';
import { formatDate } from '../utils/dateFormat';
import {
    calcGradeSummary,
    calcEntryPoints,
    calcLetterGrade,
    calcGradeColor,
    criterionMaxPoints,
} from '../utils/gradeCalc';
import { sortByDisplayOrder, reorderDisplayOrder } from '../utils/displayOrder';
import { generateStudentPassword } from '../utils/studentPassword';
import { sanitizeFilename, stripCommentHtml } from '../utils/exportDataPrep';
import { EmptyState } from '../components/ui/EmptyState';
import CardGrip from '../components/ui/CardGrip';
import { useHerePath } from '../hooks/useHerePath';
import { gradeStudentPath } from '../utils/gradingQueue';

// A 44 px target (2.5.5) that eats the header cell's 10 px vertical padding, so the row barely grows.
const sortHeaderButtonStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    width: '100%',
    minHeight: 44,
    margin: '-10px 0',
    textAlign: 'left',
    background: 'none',
    border: 'none',
    padding: 0,
    font: 'inherit',
    color: 'inherit',
    cursor: 'pointer',
    userSelect: 'none',
};

/** Build a plain-text rubric summary for one student, suitable for pasting into a tracking system. */
function buildStudentSummary(
    studentName: string,
    srs: StudentRubric[],
    rubrics: Rubric[],
    gradeScales: GradeScale[],
    defaultGradeScaleId: string
): string {
    const blocks = srs
        .map((sr) => {
            const liveR = rubrics.find((r) => r.id === sr.rubricId);
            const r = sr.rubricSnapshot || liveR;
            if (!r) return null;
            const scaleId = r.gradeScaleId ?? defaultGradeScaleId;
            const scale = scaleId === 'none' ? null : (gradeScales.find((g) => g.id === scaleId) ?? gradeScales[0]);
            const summary = calcGradeSummary(sr, r.criteria, scale, r);

            const lines: string[] = [];
            lines.push(`Rubric: ${r.name}`);
            if (scale) {
                lines.push(
                    `Score: ${summary.modifiedPercentage.toFixed(1)}% (${summary.letterGrade}) — ${summary.rawScore}/${summary.configuredMaxPoints} pts`
                );
            } else {
                lines.push(`Score: ${summary.rawScore}/${summary.configuredMaxPoints} pts`);
            }
            lines.push('');

            r.criteria.forEach((c) => {
                const entry = sr.entries.find((e) => e.criterionId === c.id);
                if (!entry) {
                    lines.push(`  ${c.title}: —`);
                    return;
                }
                const level = entry.levelId ? c.levels.find((l) => l.id === entry.levelId) : null;
                const pts = calcEntryPoints(entry, c);
                const max = criterionMaxPoints(c);
                const levelLabel = level ? `${level.label} (${pts}/${max} pts)` : `${pts}/${max} pts`;
                lines.push(`  ${c.title}: ${levelLabel}`);
                if (entry.comment) {
                    const plain = stripCommentHtml(entry.comment);
                    if (plain) lines.push(`    → ${plain}`);
                }
            });

            if (sr.overallComment) {
                const plain = stripCommentHtml(sr.overallComment);
                if (plain) {
                    lines.push('');
                    lines.push(`Feedback: ${plain}`);
                }
            }

            return lines.join('\n');
        })
        .filter((b): b is string => b !== null);

    if (blocks.length === 0) return `${studentName}\n\n(No graded rubrics yet)`;
    return `${studentName}\n${'─'.repeat(studentName.length)}\n\n${blocks.join('\n\n---\n\n')}`;
}

function calcGradedPercentages(
    srs: StudentRubric[],
    rubrics: Rubric[],
    gradeScales: GradeScale[],
    defaultGradeScaleId: string
): number[] {
    return srs
        .map((sr) => {
            const liveR = rubrics.find((r) => r.id === sr.rubricId);
            const r = sr.rubricSnapshot || liveR;
            if (!r) return null;
            const scaleId = r.gradeScaleId ?? defaultGradeScaleId;
            const scale = scaleId === 'none' ? null : (gradeScales.find((g) => g.id === scaleId) ?? gradeScales[0]);
            const summary = calcGradeSummary(sr, r.criteria, scale, r);
            return summary.gradedCount > 0 ? summary.modifiedPercentage : null;
        })
        .filter((p): p is number => p !== null);
}

function calcStudentOverall(
    pcts: number[],
    gradeScales: GradeScale[],
    defaultGradeScaleId: string
): { pct: number; letter: string; color: string } | null {
    if (pcts.length === 0) return null;
    const avg = pcts.reduce((sum, p) => sum + p, 0) / pcts.length;
    const scale = gradeScales.find((g) => g.id === defaultGradeScaleId) ?? gradeScales[0] ?? null;
    return {
        pct: avg,
        letter: scale ? calcLetterGrade(avg, scale) : `${Math.round(avg)}%`,
        color: scale ? calcGradeColor(avg, scale) : 'var(--text)',
    };
}

/** Per-student roster extras (CEFR writing level, score trend, last-active date, graded percentages). */
interface StudentDerivedValue {
    writing: CefrLevelStatus | null;
    trend: 'up' | 'down' | 'flat' | null;
    lastActive: string | null;
    pcts: number[];
}

/**
 * Identity-keyed fingerprint of everything one student's derived row depends on. When the fingerprint
 * is unchanged, the expensive per-student aggregation is skipped entirely — so e.g. grading one student
 * only recomputes that student instead of the whole roster. All per-student arrays arrive pre-sliced;
 * rubrics/tests stay whole because the aggregator indexes them by id (only the ones this student
 * references are fingerprinted, so edits to unrelated records don't invalidate this entry).
 */
type StudentDerivedKey = (object | string | null)[];

function studentDerivedKey(
    s: Student,
    cls: Class | null,
    srs: StudentRubric[],
    sas: SelfAssessment[],
    ars: DocumentAnalysisResult[],
    sts: StudentTest[],
    rubricsById: Map<string, Rubric>,
    testsById: Map<string, Test>,
    gradeScales: GradeScale[],
    defaultGradeScaleId: string,
    cefrAchieveThreshold: number | undefined
): StudentDerivedKey {
    const key: StudentDerivedKey = [s, cls];
    for (const sr of srs) key.push(sr);
    for (const sa of sas) key.push(sa);
    for (const ar of ars) key.push(ar);
    for (const st of sts) key.push(st);
    for (const id of [...new Set(srs.map((sr) => sr.rubricId))].sort()) key.push(rubricsById.get(id) ?? null);
    for (const id of [...new Set(sts.map((st) => st.testId))].sort()) key.push(testsById.get(id) ?? null);
    key.push(gradeScales, defaultGradeScaleId, String(cefrAchieveThreshold));
    return key;
}

function sameStudentDerivedKey(a: StudentDerivedKey, b: StudentDerivedKey): boolean {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
}

/** Compute the derived row for ONE student. The aggregator re-filters by studentId internally, so passing
 *  the pre-sliced arrays is behavior-identical to passing the full collections. */
function computeStudentDerived(
    s: Student,
    cls: Class | null,
    srs: StudentRubric[],
    sas: SelfAssessment[],
    ars: DocumentAnalysisResult[],
    sts: StudentTest[],
    rubrics: Rubric[],
    gradeScales: GradeScale[],
    defaultGradeScaleId: string,
    tests: Test[],
    cefrAchieveThreshold: number | undefined
): StudentDerivedValue {
    const gradedTimed = srs.filter((sr) => sr.gradedAt).sort((a, b) => a.gradedAt!.localeCompare(b.gradedAt!));
    const lastActive = gradedTimed.length ? gradedTimed[gradedTimed.length - 1].gradedAt! : null;

    const pcts = calcGradedPercentages(gradedTimed, rubrics, gradeScales, defaultGradeScaleId);
    let trend: 'up' | 'down' | 'flat' | null = null;
    if (pcts.length >= 2) {
        const recent = pcts[pcts.length - 1];
        const baseline = pcts.slice(0, -1).reduce((a, b) => a + b, 0) / (pcts.length - 1);
        const delta = recent - baseline;
        trend = delta > 3 ? 'up' : delta < -3 ? 'down' : 'flat';
    }

    const ov = getCefrStudentOverview(
        s.id,
        srs,
        rubrics,
        sas,
        ars,
        getEffectiveSchoolYear(s, cls ?? undefined),
        getEffectiveVoTrack(s, cls ?? undefined),
        tests,
        sts,
        cefrAchieveThreshold
    );
    return { writing: skillLevelStatus(ov.cells, 'writing'), trend, lastActive, pcts };
}

/**
 * Cross-render memo cache for derivedByStudent. Lives at module scope (not in a ref) so no ref is
 * read or written during render, and entries are rebuilt from the current roster on every run so
 * students who leave the roster are evicted automatically. Correctness is gated by the identity
 * signature — a stale entry is only ever reused when every input object is still the same reference.
 */
const NO_TESTS: Test[] = [];

const derivedByStudentCache = new Map<string, { key: StudentDerivedKey; value: StudentDerivedValue }>();

function LinkMaterialsModal({
    titleId,
    title,
    intro,
    emptyLabel,
    items,
    linkedIds,
    onToggle,
    onClear,
    onClose,
    returnFocusTo,
}: {
    titleId: string;
    title: string;
    intro: string;
    emptyLabel: string;
    items: { id: string; name: string; subtitle?: string }[];
    linkedIds: string[];
    onToggle: (id: string) => void;
    onClear: () => void;
    onClose: () => void;
    returnFocusTo?: HTMLElement | null;
}) {
    const { t } = useTranslation();
    return (
        <Modal titleId={titleId} onClose={onClose} returnFocusTo={returnFocusTo}>
            <div className="modal-header">
                <h3 id={titleId}>{title}</h3>
                <button className="btn btn-ghost btn-icon" onClick={onClose} aria-label={t('common.close')}>
                    ✕
                </button>
            </div>
            <div className="modal-body">
                <p style={{ marginBottom: 16, color: 'var(--text-muted)', fontSize: '0.9rem' }}>{intro}</p>
                {items.length === 0 ? (
                    <EmptyState icon={BookOpen} iconSize={28} description={emptyLabel} />
                ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {items.map((item) => {
                            const linked = linkedIds.includes(item.id);
                            return (
                                <label
                                    key={item.id}
                                    style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: 10,
                                        padding: '10px 12px',
                                        borderRadius: 8,
                                        cursor: 'pointer',
                                        background: linked ? 'var(--accent-soft)' : 'var(--bg-2)',
                                        border: `1px solid ${linked ? 'var(--accent)' : 'var(--border)'}`,
                                    }}
                                >
                                    <input
                                        type="checkbox"
                                        checked={linked}
                                        onChange={() => onToggle(item.id)}
                                        style={{
                                            width: 16,
                                            height: 16,
                                            accentColor: 'var(--accent)',
                                            flexShrink: 0,
                                        }}
                                    />
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                        <div style={{ fontWeight: 500, fontSize: '0.92rem' }}>{item.name}</div>
                                        {item.subtitle && (
                                            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                                {item.subtitle}
                                            </div>
                                        )}
                                    </div>
                                </label>
                            );
                        })}
                    </div>
                )}
            </div>
            <div className="modal-footer">
                <button className="btn btn-secondary" onClick={onClear}>
                    {t('studentsPage.link_materials_clear')}
                </button>
                <button className="btn btn-primary" onClick={onClose}>
                    {t('common.close')}
                </button>
            </div>
        </Modal>
    );
}

export default function StudentsPage() {
    const { t, i18n } = useTranslation();
    const navigate = useNavigate();
    const herePath = useHerePath();
    const {
        classes,
        students: allStudents,
        studentRubrics: allStudentRubrics,
        rubrics,
        gradeScales,
        selfAssessments,
        analysisResults,
        tests,
        studentTests,
        essayAssignments,
        settings,
    } = useStoreSelector((s) => ({
        classes: s.classes,
        students: s.students,
        studentRubrics: s.studentRubrics,
        rubrics: s.rubrics,
        gradeScales: s.gradeScales,
        selfAssessments: s.selfAssessments,
        analysisResults: s.analysisResults,
        tests: s.tests,
        studentTests: s.studentTests,
        essayAssignments: s.essayAssignments,
        settings: s.settings,
    }));
    // The roster domain hooks filtered soft-deleted rows; keep that behavior here.
    // (DELETE_STUDENT soft-deletes via archivedAt — without this filter the student
    // row would remain visible after deletion.)
    const students = useMemo(() => (allStudents ?? []).filter((s) => !s.archivedAt), [allStudents]);
    const studentRubrics = useMemo(() => (allStudentRubrics ?? []).filter((sr) => !sr.deletedAt), [allStudentRubrics]);
    const {
        addStudent,
        updateStudent,
        deleteStudent,
        setStudentPassword,
        addClass,
        updateClass,
        deleteClass,
        mergeClasses,
        updateSettings,
    } = useStoreActions();

    const dbStatus = useDbStatus();
    const { showToast } = useToast();
    const canEditRoster = useCanEditRoster();
    // A class an admin can see but does not own (a co-taught class, or a colleague's class while
    // the roster scope is "whole school") only offers management when the toggle allows it.
    const { canManageClass } = useClassAccess();

    const { selectedCohorts, setSelectedCohorts, toggleCohort, isAllCohorts, singleClassId } = useActiveClassCohorts({
        activeClassId: settings.activeClassId,
        classes,
        setActiveClassId: (activeClassId) => updateSettings({ activeClassId }),
    });
    const selectedSet = useMemo(() => new Set(selectedCohorts), [selectedCohorts]);

    const sortedClasses = sortByDisplayOrder(classes);
    function handleClassDragEnd(result: DropResult) {
        if (!result.destination) return;
        for (const [c, order] of reorderDisplayOrder(sortedClasses, result.source.index, result.destination.index)) {
            if (c.displayOrder !== order) updateClass({ ...c, displayOrder: order });
        }
    }

    const [showAddModal, setShowAddModal] = useState(false);
    const [editStudent, setEditStudent] = useState<null | { id: string; name: string; email: string }>(null);
    const [passwordSlips, setPasswordSlips] = useState<PasswordSlip[] | null>(null);
    const [generatingSlips, setGeneratingSlips] = useState(false);

    async function handleGeneratePasswordSlips(targets: { id: string; name: string; email: string }[]) {
        setGeneratingSlips(true);
        const slips = await Promise.all(
            targets.map(async (s): Promise<PasswordSlip> => {
                const password = generateStudentPassword();
                const result = await setStudentPassword(s.email, password);
                return result.success ? { ...s, password } : { ...s, error: result.error };
            })
        );
        setGeneratingSlips(false);
        setPasswordSlips(slips);
        const failedCount = slips.filter((s) => s.error).length;
        if (failedCount > 0) {
            showToast(t('studentsPage.password_slip_partial_failure', { count: failedCount }), 'warning');
        }
    }
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [editStudentClassId, setEditStudentClassId] = useState('');
    const [editStudentTrack, setEditStudentTrack] = useState<VoTrack | ''>('');
    const [editStudentReadAloud, setEditStudentReadAloud] = useState(false);
    const [editStudentTimeAccommodation, setEditStudentTimeAccommodation] = useState<TimeAccommodation | ''>('');
    const rowMenu = useContextMenu();
    const [rowMenuStudentId, setRowMenuStudentId] = useState<string | null>(null);
    const { close: closeRowMenu } = rowMenu;
    useEffect(() => {
        if (rowMenuStudentId && !students.some((st) => st.id === rowMenuStudentId)) {
            closeRowMenu();
            setRowMenuStudentId(null);
        }
    }, [rowMenuStudentId, students, closeRowMenu]);
    const [editStudentYear, setEditStudentYear] = useState<SchoolYear | ''>('');
    const [newClassName, setNewClassName] = useState('');
    const [importFile, setImportFile] = useState<File | null>(null);
    const [tourRun, setTourRun] = useState(false);
    const studentsTourSteps = React.useMemo(() => getStudentsTourSteps(t), [t]);

    // Context Menu State for Classes. The menu floats above the chip bar in a body portal — the
    // chip row scrolls horizontally, so an in-flow popover would be clipped by its overflow box.
    const [classMenu, setClassMenu] = useState<null | { id: string; top: number; right: number }>(null);
    // The "⋯" button stays on the page while the dialogs it opens are up, so it — not the menu
    // item that opens them — is what should get focus back when they close.
    const [classMenuTrigger, setClassMenuTrigger] = useState<HTMLButtonElement | null>(null);
    const classMenuOpen = classMenu?.id ?? null;
    const classMenuTarget = classes.find((c) => c.id === classMenu?.id);
    const [gradeMenuOpen, setGradeMenuOpen] = useState<string | null>(null);
    const gradeMenuAnchorRef = useRef<HTMLButtonElement | null>(null);

    // Class Management Modal States
    const [renameClassId, setRenameClassId] = useState<string | null>(null);
    const [renameClassVal, setRenameClassVal] = useState('');
    const [renameClassTracks, setRenameClassTracks] = useState<VoTrack[]>([]);
    const [renameClassYears, setRenameClassYears] = useState<SchoolYear[]>([]);
    const [renameClassColor, setRenameClassColor] = useState('');

    // A class that only teaches primary years (groep 7/8) has no VO tracks to choose from.
    const renameClassTracksVisible =
        renameClassYears.length === 0 || renameClassYears.some((y) => SCHOOL_YEAR_HAS_TRACK[y]);

    function toggleRenameClassYear(year: SchoolYear) {
        setRenameClassYears((prev) => (prev.includes(year) ? prev.filter((y) => y !== year) : [...prev, year]));
    }

    function toggleRenameClassTrack(track: VoTrack) {
        setRenameClassTracks((prev) => (prev.includes(track) ? prev.filter((tr) => tr !== track) : [...prev, track]));
    }

    function saveClassRename() {
        const c = classes.find((cl) => cl.id === renameClassId);
        /* v8 ignore next -- saveClassRename only fires from the guarded Save button/Enter handler */
        if (!c || !renameClassVal.trim()) return;
        const years = SCHOOL_YEARS.filter((y) => renameClassYears.includes(y));
        const tracks = renameClassTracksVisible ? VO_TRACKS.filter((track) => renameClassTracks.includes(track)) : [];
        const updatedClass: Class = {
            ...c,
            name: renameClassVal.trim(),
            // The singular fields stay the class's primary/default cohort for every surface that
            // only has room for one (class-level analytics, exports); the arrays carry the rest.
            year: years[0],
            years: years.length ? years : undefined,
            voTrack: tracks[0],
            voTracks: tracks.length ? tracks : undefined,
            color: renameClassColor || undefined,
        };
        updateClass(updatedClass);
        // Dropping a year or track strands the overrides of students pinned to it, and the picker
        // disappears once a single option is left, so the mismatch would go unnoticed.
        for (const s of students.filter((st) => st.classId === c.id)) {
            const patch = staleCohortOverridePatch(s, updatedClass);
            if (patch) updateStudent({ ...s, ...patch });
        }
        setRenameClassId(null);
    }

    const [mergeClassId, setMergeClassId] = useState<string | null>(null);
    const [mergeTargetId, setMergeTargetId] = useState('');
    const [mergeConfirming, setMergeConfirming] = useState(false);

    const [deleteClassId, setDeleteClassId] = useState<string | null>(null);
    const [shareClassId, setShareClassId] = useState<string | null>(null);
    const fileRef = useRef<HTMLInputElement>(null);
    const [studentSearch, setStudentSearch] = useState('');
    const [confirmDeleteStudent, setConfirmDeleteStudent] = useState<string | null>(null);
    const [showLinkRubrics, setShowLinkRubrics] = useState(false);
    const [showLinkMaterials, setShowLinkMaterials] = useState<'test' | 'essay' | null>(null);

    // Sorting
    const [sortKey, setSortKey] = useState<'name' | 'email' | 'grades'>('name');
    const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
    function handleSort(key: typeof sortKey) {
        if (sortKey === key) {
            setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
        } else {
            setSortKey(key);
            setSortDir('asc');
        }
    }
    const sortArrow = (key: typeof sortKey) => (sortKey === key ? (sortDir === 'asc' ? ' ↑' : ' ↓') : '');
    const ariaSort = (key: typeof sortKey): 'ascending' | 'descending' | undefined =>
        sortKey === key ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined;

    // Summary export modal
    const [summaryStudentId, setSummaryStudentId] = useState<string | null>(null);
    const [copied, setCopied] = useState(false);

    // The single selected class (single-select only) drives class-scoped defaults + the grade menu.
    const activeClassData = classes.find((c) => c.id === singleClassId);

    // Link-rubrics targets a specific class (opened from that class's chip menu), independent of selection.
    const [linkRubricsClassId, setLinkRubricsClassId] = useState<string | null>(null);
    const linkClass = classes.find((c) => c.id === linkRubricsClassId);

    // A co-taught class can link its owner's tests, which are not in my own list; list those too
    // (with the owner's name) so they can be seen and unlinked, but no other colleague test.
    const { tests: testPool, isOwnTest, ownerNameOf: testOwnerName } = useTestPool(tests ?? NO_TESTS);
    const linkTests = useMemo(() => {
        const linkedIds = new Set(linkClass?.testIds ?? []);
        return testPool
            .filter((test) => !test.archivedAt && (isOwnTest(test.id) || linkedIds.has(test.id)))
            .map((test) => ({
                id: test.id,
                name: withOwner(test.name, testOwnerName(test.id)),
                subtitle: formatDate(test.createdAt),
            }));
    }, [testPool, isOwnTest, testOwnerName, linkClass?.testIds]);
    // Essay rows are one per assigned student; the class links the whole teacherKey group.
    const linkEssays = useMemo(() => {
        const byKey = new Map<string, { id: string; name: string; subtitle?: string }>();
        for (const a of essayAssignments ?? []) {
            if (a.archivedAt || byKey.has(a.teacherKey)) continue;
            byKey.set(a.teacherKey, {
                id: a.teacherKey,
                name: a.title,
                subtitle: formatDate(a.createdAt),
            });
        }
        return [...byKey.values()];
    }, [essayAssignments]);

    function toggleClassRubric(rubricId: string) {
        /* v8 ignore next -- the link modal only renders when linkClass is set */
        if (!linkClass) return;
        const current = linkClass.rubricIds ?? [];
        const next = current.includes(rubricId) ? current.filter((id) => id !== rubricId) : [...current, rubricId];
        updateClass({ ...linkClass, rubricIds: next });
    }

    function toggleClassTest(testId: string) {
        /* v8 ignore next -- the link modal only renders when linkClass is set */
        if (!linkClass) return;
        const current = linkClass.testIds ?? [];
        const next = current.includes(testId) ? current.filter((id) => id !== testId) : [...current, testId];
        updateClass({ ...linkClass, testIds: next });
    }

    function toggleClassEssay(teacherKey: string) {
        /* v8 ignore next -- the link modal only renders when linkClass is set */
        if (!linkClass) return;
        const current = linkClass.essayKeys ?? [];
        const next = current.includes(teacherKey)
            ? current.filter((key) => key !== teacherKey)
            : [...current, teacherKey];
        updateClass({ ...linkClass, essayKeys: next });
    }

    const chipStyle = (active: boolean): React.CSSProperties => ({
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        padding: '5px 12px',
        borderRadius: 999,
        fontSize: '0.85rem',
        fontWeight: 600,
        cursor: 'pointer',
        border: '1px solid var(--border)',
        background: active ? 'var(--accent)' : 'var(--bg-raised)',
        color: active ? 'var(--accent-fg)' : 'var(--text-muted)',
    });

    const showClassColumn = singleClassId === undefined; // combined roster (All or multi) needs attribution

    // Index classes once so per-row roster lookups don't scan the array on every render.
    const classById = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
    // Per-class rubric lists, so the roster doesn't re-filter rubrics for every student row.
    // A shared class links (and grades with) its owner's rubrics, which never sit in our own list;
    // colleagues' rubrics come from the shared list and are offered for the classes that use them.
    const { items: sharedRubricEntries } = useSharedMaterials('rubric');
    const classRubricsById = useMemo(() => {
        const ownIds = new Set(rubrics.map((r) => r.id));
        const shared = sharedRubricEntries.map((e) => e.item).filter((r) => !ownIds.has(r.id));
        const pool = [...rubrics, ...shared];
        const classOfStudent = new Map(students.map((st) => [st.id, st.classId]));
        const gradedInClass = new Map<string, Set<string>>();
        for (const sr of studentRubrics) {
            const classId = classOfStudent.get(sr.studentId);
            if (!classId) continue;
            if (!gradedInClass.has(classId)) gradedInClass.set(classId, new Set());
            gradedInClass.get(classId)!.add(sr.rubricId);
        }
        const map = new Map<string, Rubric[]>();
        for (const c of classes) {
            const ids = c.rubricIds;
            const linked = ids?.length ? pool.filter((r) => ids.includes(r.id)) : rubrics;
            const graded = gradedInClass.get(c.id);
            const extra = graded ? shared.filter((r) => graded.has(r.id) && !linked.includes(r)) : [];
            map.set(c.id, extra.length ? [...linked, ...extra] : linked);
        }
        return map;
    }, [classes, rubrics, sharedRubricEntries, students, studentRubrics]);

    // The row's Grade button repeats the class's last-graded rubric in one click; the menu stays
    // for every other rubric and marks which ones already hold a grade for that student.
    const { lastRubricByClass, gradedRubricsByStudent } = useMemo(() => {
        const classOfStudent = new Map(students.map((st) => [st.id, st.classId]));
        const lastByClass = new Map<string, { rubricId: string; at: number }>();
        const gradedByStudent = new Map<string, Set<string>>();
        for (const sr of studentRubrics) {
            // `gradedAt` marks a saved grade; a blank record created by grouping is not one, and
            // must not mark its rubric as graded nor become the class's last-used rubric.
            if (sr.isPeerReview || !sr.gradedAt) continue;
            let graded = gradedByStudent.get(sr.studentId);
            if (!graded) {
                graded = new Set();
                gradedByStudent.set(sr.studentId, graded);
            }
            graded.add(sr.rubricId);
            const classId = classOfStudent.get(sr.studentId);
            if (!classId) continue;
            const at = sr.gradedAt ? Date.parse(sr.gradedAt) : 0;
            const prev = lastByClass.get(classId);
            if (!prev || at >= prev.at) lastByClass.set(classId, { rubricId: sr.rubricId, at });
        }
        return {
            lastRubricByClass: new Map([...lastByClass].map(([classId, v]) => [classId, v.rubricId])),
            gradedRubricsByStudent: gradedByStudent,
        };
    }, [studentRubrics, students]);

    /* v8 ignore start -- singleClassId always resolves to a live class, so the ?? fallback never fires */
    const rosterLabel = singleClassId
        ? (classById.get(singleClassId)?.name ?? t('studentsPage.default_class_name'))
        : isAllCohorts
          ? t('studentsPage.all_classes_label')
          : t('studentsPage.n_cohorts_label', { count: selectedCohorts.length });
    /* v8 ignore stop */

    // Per-student roster extras (CEFR writing level, score trend, last-active date), memoized over the
    // full data set so search/selection changes don't recompute the CEFR aggregation. A per-student
    // identity cache additionally skips the expensive aggregation for students whose inputs are
    // unchanged, so a single student's data change recomputes only that student.
    const derivedByStudent = useMemo(() => {
        const map = new Map<string, StudentDerivedValue>();
        const nextCache = new Map<string, { key: StudentDerivedKey; value: StudentDerivedValue }>();
        // Index the per-student records once, rather than re-filtering per student.
        const srsByStudent = new Map<string, StudentRubric[]>();
        /* v8 ignore next -- studentRubrics is the line-307 memo, which always produces an array */
        for (const sr of studentRubrics ?? []) {
            const arr = srsByStudent.get(sr.studentId);
            if (arr) arr.push(sr);
            else srsByStudent.set(sr.studentId, [sr]);
        }
        const sasByStudent = new Map<string, SelfAssessment[]>();
        for (const sa of selfAssessments ?? []) {
            const arr = sasByStudent.get(sa.studentId);
            if (arr) arr.push(sa);
            else sasByStudent.set(sa.studentId, [sa]);
        }
        const arsByStudent = new Map<string, DocumentAnalysisResult[]>();
        for (const ar of analysisResults ?? []) {
            const arr = arsByStudent.get(ar.studentId);
            if (arr) arr.push(ar);
            else arsByStudent.set(ar.studentId, [ar]);
        }
        const stsByStudent = new Map<string, StudentTest[]>();
        for (const st of studentTests ?? []) {
            const arr = stsByStudent.get(st.studentId);
            if (arr) arr.push(st);
            else stsByStudent.set(st.studentId, [st]);
        }
        const rubricsById = new Map(rubrics.map((r) => [r.id, r]));
        const testsById = new Map((tests ?? []).map((t) => [t.id, t]));
        const classById = new Map(classes.map((c) => [c.id, c]));

        for (const s of students) {
            const srs = srsByStudent.get(s.id) ?? [];
            const sas = sasByStudent.get(s.id) ?? [];
            const ars = arsByStudent.get(s.id) ?? [];
            const sts = stsByStudent.get(s.id) ?? [];
            const cls = classById.get(s.classId) ?? null;
            const key = studentDerivedKey(
                s,
                cls,
                srs,
                sas,
                ars,
                sts,
                rubricsById,
                testsById,
                gradeScales,
                settings.defaultGradeScaleId,
                settings.cefrAchieveThreshold
            );
            const cached = derivedByStudentCache.get(s.id);
            if (cached && sameStudentDerivedKey(cached.key, key)) {
                nextCache.set(s.id, cached);
                map.set(s.id, cached.value);
                continue;
            }
            const value = computeStudentDerived(
                s,
                cls,
                srs,
                sas,
                ars,
                sts,
                rubrics,
                gradeScales,
                settings.defaultGradeScaleId,
                tests,
                settings.cefrAchieveThreshold
            );
            nextCache.set(s.id, { key, value });
            map.set(s.id, value);
        }
        derivedByStudentCache.clear();
        for (const [id, entry] of nextCache) derivedByStudentCache.set(id, entry);
        return map;
    }, [
        students,
        studentRubrics,
        rubrics,
        gradeScales,
        selfAssessments,
        analysisResults,
        tests,
        studentTests,
        classes,
        settings.defaultGradeScaleId,
        settings.cefrAchieveThreshold,
    ]);

    const classStudentsWithEmail = useMemo(
        () =>
            students
                .filter((s) => (isAllCohorts || selectedSet.has(s.classId)) && s.email)
                .map((s) => ({ id: s.id, name: s.name, email: s.email! })),
        [students, isAllCohorts, selectedSet]
    );

    const filteredStudents = useMemo(
        () =>
            students
                .filter((s) => isAllCohorts || selectedSet.has(s.classId))
                .filter(
                    (s) =>
                        !studentSearch.trim() ||
                        s.name.toLowerCase().includes(studentSearch.toLowerCase()) ||
                        (s.email ?? '').toLowerCase().includes(studentSearch.toLowerCase())
                )
                .sort((a, b) => {
                    let valA: string | number, valB: string | number;
                    if (sortKey === 'name') {
                        valA = a.name.toLowerCase();
                        valB = b.name.toLowerCase();
                    } else if (sortKey === 'email') {
                        valA = (a.email ?? '').toLowerCase();
                        valB = (b.email ?? '').toLowerCase();
                    } else {
                        // Reuse the per-student graded-percentage array already computed in
                        // derivedByStudent instead of re-scanning studentRubrics twice per comparison.
                        /* v8 ignore start -- every filtered student has a derived entry, so the ?? 0 never fires */
                        valA = derivedByStudent.get(a.id)?.pcts.length ?? 0;
                        valB = derivedByStudent.get(b.id)?.pcts.length ?? 0;
                        /* v8 ignore stop */
                    }
                    if (valA < valB) return sortDir === 'asc' ? -1 : 1;
                    if (valA > valB) return sortDir === 'asc' ? 1 : -1;
                    return 0;
                }),
        [students, isAllCohorts, selectedSet, studentSearch, sortKey, sortDir, derivedByStudent]
    );

    const studentFormClassId = editStudent
        ? editStudentClassId
        : editStudentClassId || singleClassId || classes[0]?.id || '';
    const emailInvalid = email.trim() !== '' && !isValidEmail(email);
    const duplicateStudent = showAddModal
        ? findDuplicateStudent(students, name, studentFormClassId, editStudent?.id)
        : undefined;

    const rosterReadOnly = !!editStudent && !canEditRoster(students.find((s) => s.id === editStudent.id)?.classId);

    function handleAddStudent() {
        /* v8 ignore next -- the submit button is disabled while the name is empty, the email is invalid or the student is read-only */
        if (!name.trim() || emailInvalid || rosterReadOnly) return;
        const trimmedName = name.trim();
        const trimmedEmail = email.trim();
        if (editStudent) {
            const prev = students.find((s) => s.id === editStudent.id)!;
            const isTransfer = prev.classId !== editStudentClassId;
            const targetClass = classes.find((c) => c.id === editStudentClassId);
            const targetYears = getClassYears(targetClass);
            const targetTracks = getClassVoTracks(targetClass);
            updateStudent({
                ...prev,
                name: trimmedName,
                email: trimmedEmail,
                classId: editStudentClassId,
                voTrack: targetTracks.length ? editStudentTrack || undefined : undefined,
                schoolYear: targetYears.length ? editStudentYear || undefined : undefined,
                readAloudAccommodation: editStudentReadAloud || undefined,
                timeAccommodation: editStudentTimeAccommodation || undefined,
                pastClassMemberships: isTransfer
                    ? [
                          ...(prev.pastClassMemberships ?? []),
                          {
                              classId: prev.classId,
                              enrolledAt: prev.pastClassMemberships?.at(-1)?.leftAt,
                              leftAt: new Date().toISOString(),
                          },
                      ]
                    : prev.pastClassMemberships,
            });
        } else {
            const newStudentClass = classes.find((c) => c.id === studentFormClassId);
            addStudent({
                name: trimmedName,
                email: trimmedEmail,
                classId: studentFormClassId,
                voTrack: getClassVoTracks(newStudentClass).length ? editStudentTrack || undefined : undefined,
                schoolYear: getClassYears(newStudentClass).length ? editStudentYear || undefined : undefined,
                readAloudAccommodation: editStudentReadAloud || undefined,
                timeAccommodation: editStudentTimeAccommodation || undefined,
            });
        }
        setName('');
        setEmail('');
        setShowAddModal(false);
        setEditStudent(null);
    }

    // Open the add-student modal, seeding the class from the current selection so the target is
    // explicit even when the combined roster ("All" / multi) has no single active class.
    function openAddStudent() {
        setEditStudent(null);
        setName('');
        setEmail('');
        setEditStudentClassId(singleClassId ?? selectedCohorts[0] ?? classes[0]?.id ?? '');
        setEditStudentTrack('');
        setEditStudentYear('');
        setEditStudentReadAloud(false);
        setEditStudentTimeAccommodation('');
        setShowAddModal(true);
    }

    // ?add=1 (the Dashboard's "Add student") opens the dialog straight away, once.
    const [searchParams, setSearchParams] = useSearchParams();
    const addRequested = searchParams.get('add') === '1';
    useEffect(() => {
        if (!addRequested) return;
        openAddStudent();
        setSearchParams(
            (prev) => {
                const params = new URLSearchParams(prev);
                params.delete('add');
                return params;
            },
            { replace: true }
        );
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [addRequested]);

    function openEditStudent(s: Student) {
        setEditStudent({ id: s.id, name: s.name, email: s.email ?? '' });
        setName(s.name);
        setEmail(s.email ?? '');
        setEditStudentClassId(s.classId);
        setEditStudentTrack(s.voTrack ?? '');
        setEditStudentYear(s.schoolYear ?? '');
        setEditStudentReadAloud(s.readAloudAccommodation ?? false);
        setEditStudentTimeAccommodation(s.timeAccommodation ?? '');
        setShowAddModal(true);
    }

    function handleCSVImport(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        if (!file) return;
        setImportFile(file);
        e.target.value = '';
    }

    function exportCSV() {
        const csv = Papa.unparse(studentExportRows(filteredStudents, classes), CSV_UNPARSE_OPTIONS);
        downloadCsv(csv, 'students.csv');
    }

    function exportAllSummaries() {
        const className = activeClassData?.name ?? 'class';
        const text = filteredStudents
            .map((s) => {
                const srs = studentRubrics.filter((sr) => sr.studentId === s.id);
                return buildStudentSummary(s.name, srs, rubrics, gradeScales, settings.defaultGradeScaleId);
            })
            .join('\n\n' + '═'.repeat(40) + '\n\n');
        saveAs(new Blob([text], { type: 'text/plain;charset=utf-8' }), `summaries_${sanitizeFilename(className)}.txt`);
    }

    /* v8 ignore start -- summaryStudentId always comes from the roster, so the name ?? '' never fires */
    const summaryText = summaryStudentId
        ? buildStudentSummary(
              students.find((s) => s.id === summaryStudentId)?.name ?? '',
              studentRubrics.filter((sr) => sr.studentId === summaryStudentId),
              rubrics,
              gradeScales,
              settings.defaultGradeScaleId
          )
        : '';
    /* v8 ignore stop */

    // Helper to close all context menus on outside click
    React.useEffect(() => {
        const handleClick = () => {
            setClassMenu(null);
            setGradeMenuOpen(null);
        };
        window.addEventListener('click', handleClick);
        return () => window.removeEventListener('click', handleClick);
    }, []);

    return (
        <>
            <PageTour
                steps={studentsTourSteps}
                run={tourRun}
                onFinish={() => setTourRun(false)}
                onStartRequest={() => setTourRun(true)}
                tourId="students"
            />
            <Topbar
                classSelector
                title={t('studentsPage.title')}
                actions={
                    <>
                        <button className="btn btn-ghost btn-sm" onClick={() => setTourRun(true)}>
                            {t('tutorial.students_tour_button')}
                        </button>
                        <button
                            className="btn btn-secondary btn-sm"
                            data-tour="students-import"
                            onClick={() => fileRef.current?.click()}
                        >
                            <Upload size={15} /> {t('studentsPage.import_csv')}
                        </button>
                        <input
                            ref={fileRef}
                            type="file"
                            accept=".csv"
                            onChange={handleCSVImport}
                            style={{ display: 'none' }}
                        />
                        <button className="btn btn-secondary btn-sm" onClick={exportCSV}>
                            <Download size={15} /> {t('studentsPage.export_csv')}
                        </button>
                        {filteredStudents.length > 0 && (
                            <button
                                className="btn btn-secondary btn-sm"
                                onClick={exportAllSummaries}
                                title={t('studentsPage.action_export_summaries')}
                            >
                                <FileText size={15} /> {t('studentsPage.action_export_summaries')}
                            </button>
                        )}
                        {dbStatus.isConnected && classStudentsWithEmail.length > 0 && (
                            <button
                                className="btn btn-secondary btn-sm"
                                disabled={generatingSlips}
                                onClick={() => void handleGeneratePasswordSlips(classStudentsWithEmail)}
                                title={t('studentsPage.action_generate_class_passwords')}
                            >
                                <KeyRound size={15} />
                                {generatingSlips
                                    ? t('studentsPage.password_generating')
                                    : t('studentsPage.action_generate_class_passwords')}
                            </button>
                        )}
                        <button className="btn btn-primary btn-sm" data-tour="students-add" onClick={openAddStudent}>
                            <Plus size={15} /> {t('studentsPage.add_student')}
                        </button>
                    </>
                }
            />
            <div className="page-content fade-in">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    {/* Cohort chips */}
                    <div
                        role="group"
                        aria-label={t('studentsPage.cohort_filter_label')}
                        data-tour="students-cohorts"
                        className="focus-room"
                        style={{
                            display: 'flex',
                            flexWrap: 'nowrap',
                            gap: 8,
                            alignItems: 'center',
                            overflowX: 'auto',
                            paddingBottom: 4,
                        }}
                    >
                        <button
                            type="button"
                            aria-pressed={isAllCohorts}
                            onClick={() => setSelectedCohorts([])}
                            style={chipStyle(isAllCohorts)}
                        >
                            {t('studentsPage.all_cohorts')}
                            <span style={{ opacity: 0.7, fontSize: '0.75rem' }}>{students.length}</span>
                        </button>
                        <DragDropContext onDragEnd={handleClassDragEnd}>
                            <Droppable droppableId="class-list" direction="horizontal">
                                {(classDroppableProvided) => (
                                    <div
                                        ref={classDroppableProvided.innerRef}
                                        {...classDroppableProvided.droppableProps}
                                        style={{ display: 'flex', flexWrap: 'nowrap', gap: 8, alignItems: 'center' }}
                                    >
                                        {sortedClasses.map((c, classIdx) => (
                                            <Draggable
                                                key={c.id}
                                                draggableId={c.id}
                                                index={classIdx}
                                                isDragDisabled={!canManageClass(c)}
                                            >
                                                {(classDragProvided) => (
                                                    <div
                                                        ref={classDragProvided.innerRef}
                                                        {...classDragProvided.draggableProps}
                                                        style={{
                                                            position: 'relative',
                                                            display: 'flex',
                                                            alignItems: 'center',
                                                            ...classDragProvided.draggableProps.style,
                                                        }}
                                                    >
                                                        <CardGrip
                                                            {...classDragProvided.dragHandleProps}
                                                            label={t('rubricList.drag_to_reorder')}
                                                            size={13}
                                                            // A 13px glyph in a row this tight: the
                                                            // padding alone never reaches 25px, so the
                                                            // minimums set the target.
                                                            style={{
                                                                padding: '0 2px',
                                                                margin: 0,
                                                                minWidth: 25,
                                                                minHeight: 25,
                                                                justifyContent: 'center',
                                                            }}
                                                        />
                                                        <button
                                                            type="button"
                                                            aria-pressed={selectedSet.has(c.id)}
                                                            onClick={() => toggleCohort(c.id)}
                                                            style={chipStyle(selectedSet.has(c.id))}
                                                        >
                                                            <UsersIcon size={14} />
                                                            <span
                                                                title={c.name}
                                                                style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}
                                                            >
                                                                {c.name}
                                                            </span>
                                                            <span
                                                                style={{
                                                                    fontSize: '0.75rem',
                                                                    opacity: 0.8,
                                                                    display: 'flex',
                                                                    alignItems: 'center',
                                                                    gap: 4,
                                                                }}
                                                            >
                                                                {getClassYears(c).length > 1 &&
                                                                    getClassYears(c).map((year) => (
                                                                        <span
                                                                            key={year}
                                                                            style={{
                                                                                fontSize: 9,
                                                                                fontWeight: 700,
                                                                                padding: '1px 5px',
                                                                                borderRadius: 3,
                                                                                background: 'var(--bg-raised)',
                                                                                color: 'var(--text-muted)',
                                                                                border: '1px solid var(--border)',
                                                                                opacity: 1,
                                                                            }}
                                                                        >
                                                                            {SCHOOL_YEAR_LABELS[year]}
                                                                        </span>
                                                                    ))}
                                                                {getClassVoTracks(c).length > 0
                                                                    ? getClassVoTracks(c).map((track) => (
                                                                          <span
                                                                              key={track}
                                                                              style={{
                                                                                  fontSize: 9,
                                                                                  fontWeight: 700,
                                                                                  padding: '1px 5px',
                                                                                  borderRadius: 3,
                                                                                  background: VO_TRACK_COLORS[track],
                                                                                  color: '#fff',
                                                                                  opacity: 1,
                                                                              }}
                                                                          >
                                                                              {VO_TRACK_LABELS[track]}
                                                                          </span>
                                                                      ))
                                                                    : c.color && (
                                                                          <span
                                                                              aria-hidden="true"
                                                                              style={{
                                                                                  width: 9,
                                                                                  height: 9,
                                                                                  borderRadius: '50%',
                                                                                  background: c.color,
                                                                                  display: 'inline-block',
                                                                              }}
                                                                          />
                                                                      )}
                                                                {c.rubricIds && c.rubricIds.length > 0 && (
                                                                    <span
                                                                        title={`${c.rubricIds.length} ${
                                                                            c.rubricIds.length !== 1
                                                                                ? t('studentsPage.rubric_plural')
                                                                                : t('studentsPage.rubric_single')
                                                                        }`}
                                                                        style={{
                                                                            display: 'inline-flex',
                                                                            alignItems: 'center',
                                                                            gap: 2,
                                                                        }}
                                                                    >
                                                                        <BookOpen size={11} />
                                                                        {c.rubricIds.length}
                                                                    </span>
                                                                )}
                                                                {students.filter((s) => s.classId === c.id).length}
                                                            </span>
                                                        </button>

                                                        <button
                                                            type="button"
                                                            className="btn btn-ghost btn-icon btn-sm"
                                                            aria-label={
                                                                canManageClass(c)
                                                                    ? t('studentsPage.action_class_menu')
                                                                    : `${t('studentsPage.action_class_menu')} — ${t('studentsPage.class_managed_by_owner')}`
                                                            }
                                                            aria-expanded={classMenuOpen === c.id}
                                                            disabled={!canManageClass(c)}
                                                            title={
                                                                canManageClass(c)
                                                                    ? undefined
                                                                    : t('studentsPage.class_managed_by_owner')
                                                            }
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                if (classMenuOpen === c.id) {
                                                                    setClassMenu(null);
                                                                    return;
                                                                }
                                                                const rect = e.currentTarget.getBoundingClientRect();
                                                                setClassMenuTrigger(e.currentTarget);
                                                                setClassMenu({
                                                                    id: c.id,
                                                                    top: rect.bottom + 4,
                                                                    right: Math.max(4, window.innerWidth - rect.right),
                                                                });
                                                            }}
                                                            style={{
                                                                opacity: classMenuOpen === c.id ? 1 : 0.6,
                                                            }}
                                                        >
                                                            <MoreVertical size={14} />
                                                        </button>
                                                    </div>
                                                )}
                                            </Draggable>
                                        ))}
                                        {classDroppableProvided.placeholder}
                                    </div>
                                )}
                            </Droppable>
                        </DragDropContext>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                            <input
                                type="text"
                                placeholder={t('studentsPage.new_class_placeholder')}
                                value={newClassName}
                                onChange={(e) => setNewClassName(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' && newClassName.trim()) {
                                        addClass({ name: newClassName.trim() });
                                        setNewClassName('');
                                    }
                                }}
                                style={{ width: 150, fontSize: '0.82rem' }}
                            />
                            <button
                                className="btn btn-primary btn-icon btn-sm"
                                aria-label={t('studentsPage.add_class')}
                                onClick={() => {
                                    if (newClassName.trim()) {
                                        addClass({ name: newClassName.trim() });
                                        setNewClassName('');
                                    }
                                }}
                            >
                                <Plus size={14} />
                            </button>
                        </div>
                    </div>

                    {/* Student list */}
                    <div className="card" data-tour="students-roster">
                        <div className="card-header">
                            <h2 className="card-heading">
                                {rosterLabel} — {filteredStudents.length} {t('studentsPage.students_count')}
                            </h2>
                        </div>
                        {/* Student search */}
                        <div style={{ position: 'relative', marginBottom: 14 }}>
                            <Search
                                size={14}
                                style={{
                                    position: 'absolute',
                                    left: 10,
                                    top: '50%',
                                    transform: 'translateY(-50%)',
                                    color: 'var(--text-dim)',
                                    pointerEvents: 'none',
                                }}
                            />
                            <input
                                type="text"
                                placeholder={t('studentsPage.search_students')}
                                value={studentSearch}
                                onChange={(e) => setStudentSearch(e.target.value)}
                                style={{ paddingLeft: 32, width: '100%' }}
                            />
                        </div>
                        {filteredStudents.length === 0 ? (
                            <EmptyState
                                icon={UsersIcon}
                                title={
                                    studentSearch ? t('studentsPage.no_students_match') : t('studentsPage.no_students')
                                }
                                description={
                                    studentSearch
                                        ? undefined
                                        : t(
                                              'studentsPage.add_student_hint',
                                              'Add students to this class to start grading.'
                                          )
                                }
                                action={
                                    studentSearch
                                        ? undefined
                                        : { label: t('studentsPage.add_student'), icon: Plus, onClick: openAddStudent }
                                }
                            />
                        ) : (
                            <div style={{ overflowX: 'auto' }}>
                                <table className="data-table">
                                    <thead>
                                        <tr>
                                            <th aria-sort={ariaSort('name')}>
                                                <button
                                                    type="button"
                                                    style={sortHeaderButtonStyle}
                                                    onClick={() => handleSort('name')}
                                                >
                                                    {t('studentsPage.table_name')}
                                                    {sortArrow('name')}
                                                </button>
                                            </th>
                                            {showClassColumn && <th>{t('studentsPage.table_class')}</th>}
                                            <th aria-sort={ariaSort('email')}>
                                                <button
                                                    type="button"
                                                    style={sortHeaderButtonStyle}
                                                    onClick={() => handleSort('email')}
                                                >
                                                    {t('studentsPage.table_email')}
                                                    {sortArrow('email')}
                                                </button>
                                            </th>
                                            <th aria-sort={ariaSort('grades')}>
                                                <button
                                                    type="button"
                                                    style={sortHeaderButtonStyle}
                                                    onClick={() => handleSort('grades')}
                                                >
                                                    {t('studentsPage.table_grades')}
                                                    {sortArrow('grades')}
                                                </button>
                                            </th>
                                            <th>{t('studentsPage.table_cefr_writing')}</th>
                                            <th>{t('studentsPage.table_trend')}</th>
                                            <th>{t('studentsPage.table_last_active')}</th>
                                            <th>{t('studentsPage.table_overall')}</th>
                                            <th>{t('studentsPage.table_actions')}</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filteredStudents.map((s) => {
                                            const d = derivedByStudent.get(s.id);
                                            /* v8 ignore next -- every roster student has a derived entry */
                                            const gradedPcts = d?.pcts ?? [];
                                            const graded = gradedPcts.length;
                                            const overall = calcStudentOverall(
                                                gradedPcts,
                                                gradeScales,
                                                settings.defaultGradeScaleId
                                            );
                                            // Grade menu shows the rubrics linked to THIS student's class (not the
                                            // single active class), so links stay effective in the combined roster.
                                            const studentRubricList = classRubricsById.get(s.classId) ?? rubrics;
                                            // Only repeat a rubric the student's class actually lists.
                                            const lastRubric =
                                                studentRubricList.find(
                                                    (r) => r.id === lastRubricByClass.get(s.classId)
                                                ) ?? null;
                                            const gradedRubricIds = gradedRubricsByStudent.get(s.id);
                                            const openRowMenu = (e: React.MouseEvent) => {
                                                setRowMenuStudentId(s.id);
                                                rowMenu.open(
                                                    e,
                                                    studentRowMenuItems({
                                                        labels: {
                                                            gradeLast: t('studentsPage.grade_last_used', {
                                                                rubric: lastRubric?.name ?? '',
                                                            }),
                                                            profile: t('studentsPage.view_profile'),
                                                            copySummary: t('studentsPage.action_copy_summary'),
                                                            generatePassword: t(
                                                                'studentsPage.action_generate_password'
                                                            ),
                                                            edit: t('studentsPage.action_edit_student'),
                                                            remove: t('studentsPage.action_delete_student'),
                                                        },
                                                        gradeLast: lastRubric
                                                            ? () =>
                                                                  navigate(
                                                                      gradeStudentPath(lastRubric.id, s.id, herePath)
                                                                  )
                                                            : undefined,
                                                        openProfile: () => navigate(`/students/${s.id}`),
                                                        copySummary: () => {
                                                            setSummaryStudentId(s.id);
                                                            setCopied(false);
                                                        },
                                                        generatePassword:
                                                            dbStatus.isConnected && s.email
                                                                ? () =>
                                                                      void handleGeneratePasswordSlips([
                                                                          { id: s.id, name: s.name, email: s.email! },
                                                                      ])
                                                                : undefined,
                                                        edit: () => {
                                                            const current = students.find((st) => st.id === s.id);
                                                            if (current) openEditStudent(current);
                                                        },
                                                        remove: () => setConfirmDeleteStudent(s.id),
                                                    }),
                                                    t('studentsPage.row_menu_label')
                                                );
                                            };
                                            return (
                                                <tr key={s.id} data-longpress tabIndex={-1} onContextMenu={openRowMenu}>
                                                    <td style={{ fontWeight: 500 }}>
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                                            <Avatar name={s.name} size={26} fontSize="0.75rem" />
                                                            {s.name}
                                                            {/* Only a mixed class needs per-student cohort tags — a single-track/
                                                                single-year class already shows them on its chip. */}
                                                            {(() => {
                                                                const studentClass = classById.get(s.classId);
                                                                const tracks = getClassVoTracks(studentClass);
                                                                const years = getClassYears(studentClass);
                                                                const track = tracks.length > 1 ? s.voTrack : undefined;
                                                                const year =
                                                                    years.length > 1 ? s.schoolYear : undefined;
                                                                if (!track && !year) return null;
                                                                return (
                                                                    <span
                                                                        style={{
                                                                            display: 'inline-flex',
                                                                            alignItems: 'center',
                                                                            gap: 4,
                                                                            fontSize: 9,
                                                                            fontWeight: 700,
                                                                        }}
                                                                    >
                                                                        {year && (
                                                                            <span
                                                                                style={{
                                                                                    padding: '1px 5px',
                                                                                    borderRadius: 3,
                                                                                    background: 'var(--bg-raised)',
                                                                                    color: 'var(--text-muted)',
                                                                                    border: '1px solid var(--border)',
                                                                                }}
                                                                            >
                                                                                {SCHOOL_YEAR_LABELS[year]}
                                                                            </span>
                                                                        )}
                                                                        {track && (
                                                                            <span
                                                                                style={{
                                                                                    padding: '1px 5px',
                                                                                    borderRadius: 3,
                                                                                    background: VO_TRACK_COLORS[track],
                                                                                    color: '#fff',
                                                                                }}
                                                                            >
                                                                                {VO_TRACK_LABELS[track]}
                                                                            </span>
                                                                        )}
                                                                    </span>
                                                                );
                                                            })()}
                                                        </div>
                                                    </td>
                                                    {showClassColumn && (
                                                        <td className="text-muted text-sm">
                                                            {classById.get(s.classId)?.name ?? '—'}
                                                        </td>
                                                    )}
                                                    <td className="text-muted text-sm">{s.email || '—'}</td>
                                                    <td>
                                                        {graded > 0 ? (
                                                            <span className="badge badge-green">
                                                                {graded}{' '}
                                                                {graded !== 1
                                                                    ? t('studentsPage.rubric_plural')
                                                                    : t('studentsPage.rubric_single')}
                                                            </span>
                                                        ) : (
                                                            <span className="badge badge-yellow">
                                                                {t('studentsPage.not_graded')}
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td>
                                                        {d?.writing ? (
                                                            <CefrBadge
                                                                level={d.writing.level}
                                                                size="sm"
                                                                developing={!d.writing.achieved}
                                                                title={
                                                                    d.writing.achieved
                                                                        ? undefined
                                                                        : t('cefrOverview.working_toward', {
                                                                              level: d.writing.level,
                                                                          })
                                                                }
                                                            />
                                                        ) : (
                                                            <span className="text-muted text-sm">—</span>
                                                        )}
                                                    </td>
                                                    <td>
                                                        {d?.trend === 'up' ? (
                                                            <span
                                                                title={t('studentsPage.trend_up')}
                                                                aria-label={t('studentsPage.trend_up')}
                                                            >
                                                                <ArrowUp size={16} color="var(--green)" />
                                                            </span>
                                                        ) : d?.trend === 'down' ? (
                                                            <span
                                                                title={t('studentsPage.trend_down')}
                                                                aria-label={t('studentsPage.trend_down')}
                                                            >
                                                                <ArrowDown size={16} color="var(--red)" />
                                                            </span>
                                                        ) : d?.trend === 'flat' ? (
                                                            <span
                                                                title={t('studentsPage.trend_flat')}
                                                                aria-label={t('studentsPage.trend_flat')}
                                                            >
                                                                <Minus size={16} color="var(--text-muted)" />
                                                            </span>
                                                        ) : (
                                                            <span className="text-muted text-sm">—</span>
                                                        )}
                                                    </td>
                                                    <td className="text-muted text-sm">
                                                        {d?.lastActive
                                                            ? formatShortDate(d.lastActive, i18n.language)
                                                            : '—'}
                                                    </td>
                                                    <td>
                                                        {overall ? (
                                                            <span
                                                                className="badge"
                                                                style={{
                                                                    background: overall.color,
                                                                    color: '#fff',
                                                                }}
                                                                title={`${Math.round(overall.pct)}%`}
                                                            >
                                                                {overall.letter}
                                                            </span>
                                                        ) : (
                                                            <span className="text-muted text-sm">—</span>
                                                        )}
                                                    </td>
                                                    <td>
                                                        <div
                                                            style={{
                                                                display: 'flex',
                                                                gap: 6,
                                                                flexWrap: 'wrap',
                                                            }}
                                                        >
                                                            {studentRubricList.length > 0 && (
                                                                <div style={{ display: 'flex' }}>
                                                                    <button
                                                                        type="button"
                                                                        className="btn btn-primary btn-sm"
                                                                        title={
                                                                            lastRubric
                                                                                ? t('studentsPage.grade_last_used', {
                                                                                      rubric: lastRubric.name,
                                                                                  })
                                                                                : undefined
                                                                        }
                                                                        onClick={(e) => {
                                                                            e.stopPropagation();
                                                                            if (lastRubric) {
                                                                                navigate(
                                                                                    gradeStudentPath(
                                                                                        lastRubric.id,
                                                                                        s.id,
                                                                                        herePath
                                                                                    )
                                                                                );
                                                                                return;
                                                                            }
                                                                            setGradeMenuOpen(
                                                                                gradeMenuOpen === s.id ? null : s.id
                                                                            );
                                                                        }}
                                                                    >
                                                                        {t('studentsPage.grade_prefix')}
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        ref={
                                                                            gradeMenuOpen === s.id
                                                                                ? gradeMenuAnchorRef
                                                                                : undefined
                                                                        }
                                                                        className="btn btn-primary btn-icon btn-sm"
                                                                        aria-haspopup="menu"
                                                                        aria-expanded={gradeMenuOpen === s.id}
                                                                        aria-label={t(
                                                                            'studentsPage.grade_choose_rubric'
                                                                        )}
                                                                        onClick={(e) => {
                                                                            e.stopPropagation();
                                                                            setGradeMenuOpen(
                                                                                gradeMenuOpen === s.id ? null : s.id
                                                                            );
                                                                        }}
                                                                    >
                                                                        <ChevronDown size={14} />
                                                                    </button>
                                                                    <DropdownMenu
                                                                        open={gradeMenuOpen === s.id}
                                                                        onClose={() => setGradeMenuOpen(null)}
                                                                        anchorRef={gradeMenuAnchorRef}
                                                                        minWidth={220}
                                                                        ariaLabel={t(
                                                                            'studentsPage.grade_choose_rubric'
                                                                        )}
                                                                    >
                                                                        {studentRubricList.map((r) => (
                                                                            <button
                                                                                key={r.id}
                                                                                type="button"
                                                                                role="menuitem"
                                                                                className="btn btn-ghost btn-sm"
                                                                                style={{
                                                                                    width: '100%',
                                                                                    justifyContent: 'flex-start',
                                                                                    gap: 8,
                                                                                }}
                                                                                onClick={() => {
                                                                                    setGradeMenuOpen(null);
                                                                                    navigate(
                                                                                        gradeStudentPath(
                                                                                            r.id,
                                                                                            s.id,
                                                                                            herePath
                                                                                        )
                                                                                    );
                                                                                }}
                                                                            >
                                                                                <span
                                                                                    style={{
                                                                                        flex: 1,
                                                                                        textAlign: 'left',
                                                                                    }}
                                                                                >
                                                                                    {r.name}
                                                                                </span>
                                                                                {gradedRubricIds?.has(r.id) && (
                                                                                    <span className="badge badge-green">
                                                                                        {t('studentsPage.graded_badge')}
                                                                                    </span>
                                                                                )}
                                                                            </button>
                                                                        ))}
                                                                    </DropdownMenu>
                                                                </div>
                                                            )}
                                                            <button
                                                                type="button"
                                                                className="btn btn-secondary btn-icon btn-sm"
                                                                onClick={() => navigate(`/students/${s.id}`)}
                                                                title={t('studentsPage.view_profile')}
                                                                aria-label={t('studentsPage.view_profile')}
                                                            >
                                                                <TrendingUp size={14} />
                                                            </button>
                                                            <MenuButton
                                                                label={t('studentsPage.row_menu_label')}
                                                                onOpen={openRowMenu}
                                                            />
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </div>

                {showAddModal && (
                    <Modal
                        titleId="student-modal-title"
                        onClose={() => {
                            setShowAddModal(false);
                            setEditStudent(null);
                        }}
                    >
                        <div className="modal-header">
                            <h3 id="student-modal-title">
                                {editStudent
                                    ? t('studentsPage.edit_student_title')
                                    : t('studentsPage.add_student_title')}
                            </h3>
                            <button
                                className="btn btn-ghost btn-icon"
                                onClick={() => {
                                    setShowAddModal(false);
                                    setEditStudent(null);
                                }}
                                aria-label={t('common.close', 'Close')}
                            >
                                ✕
                            </button>
                        </div>
                        <div className="modal-body">
                            {rosterReadOnly && (
                                <p
                                    role="note"
                                    className="text-sm text-muted"
                                    data-testid="student-roster-read-only"
                                    style={{ marginTop: 0, marginBottom: 12 }}
                                >
                                    {t('studentsPage.roster_read_only_notice')}
                                </p>
                            )}
                            <fieldset
                                disabled={rosterReadOnly}
                                style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}
                            >
                                <div className="form-group" style={{ marginBottom: 12 }}>
                                    <label htmlFor="student-name">{t('studentsPage.form_full_name')}</label>
                                    <input
                                        id="student-name"
                                        type="text"
                                        value={name}
                                        onChange={(e) => setName(e.target.value)}
                                        placeholder={t('studentsPage.form_name_placeholder')}
                                        aria-describedby={duplicateStudent ? 'student-name-duplicate' : undefined}
                                        autoFocus
                                    />
                                    {duplicateStudent && (
                                        <p
                                            id="student-name-duplicate"
                                            role="status"
                                            className="text-xs"
                                            style={{ margin: '4px 0 0', color: 'var(--yellow, #b45309)' }}
                                        >
                                            {t('studentsPage.form_duplicate_warning', {
                                                name: duplicateStudent.name,
                                                className:
                                                    classes.find((c) => c.id === duplicateStudent.classId)?.name ?? '',
                                            })}
                                        </p>
                                    )}
                                </div>
                                <div className="form-group" style={{ marginBottom: 12 }}>
                                    <label htmlFor="student-email">{t('studentsPage.form_email')}</label>
                                    <input
                                        id="student-email"
                                        type="email"
                                        value={email}
                                        onChange={(e) => setEmail(e.target.value)}
                                        placeholder={t('studentsPage.form_email_placeholder')}
                                        aria-invalid={emailInvalid || undefined}
                                        aria-describedby={emailInvalid ? 'student-email-error' : undefined}
                                    />
                                    {emailInvalid && (
                                        <p
                                            id="student-email-error"
                                            className="text-xs"
                                            style={{ margin: '4px 0 0', color: 'var(--red, #ef4444)' }}
                                        >
                                            {t('studentsPage.form_email_invalid')}
                                        </p>
                                    )}
                                </div>
                                {(editStudent || !singleClassId) && (
                                    <div className="form-group">
                                        <label htmlFor="student-class">{t('studentsPage.form_class')}</label>
                                        <select
                                            id="student-class"
                                            value={editStudentClassId}
                                            onChange={(e) => {
                                                setEditStudentClassId(e.target.value);
                                                setEditStudentTrack('');
                                                setEditStudentYear('');
                                            }}
                                        >
                                            {classes.map((c) => (
                                                <option key={c.id} value={c.id}>
                                                    {c.name}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                )}
                                {/* A class may teach several years and/or several tracks: the student is
                                pinned to one of each, defaulting to the class's primary cohort. */}
                                {(() => {
                                    const cls = classes.find((c) => c.id === editStudentClassId);
                                    const classYears = getClassYears(cls);
                                    if (classYears.length === 0) return null;
                                    return (
                                        <div className="form-group" style={{ marginTop: 12 }}>
                                            <label htmlFor="student-year">{t('studentsPage.form_school_year')}</label>
                                            <select
                                                id="student-year"
                                                value={editStudentYear}
                                                onChange={(e) => setEditStudentYear(e.target.value as SchoolYear | '')}
                                            >
                                                <option value="">
                                                    {t('studentsPage.form_student_year_same_as_class')}
                                                </option>
                                                {classYears.map((year) => (
                                                    <option key={year} value={year}>
                                                        {SCHOOL_YEAR_LABELS[year]}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                    );
                                })()}
                                {(() => {
                                    const cls = classes.find((c) => c.id === editStudentClassId);
                                    const classTracks = getClassVoTracks(cls);
                                    if (classTracks.length === 0) return null;
                                    return (
                                        <div className="form-group" style={{ marginTop: 12 }}>
                                            <label htmlFor="student-track">{t('voTrack.section_label')}</label>
                                            <select
                                                id="student-track"
                                                value={editStudentTrack}
                                                onChange={(e) => setEditStudentTrack(e.target.value as VoTrack | '')}
                                            >
                                                <option value="">
                                                    {classTracks.length === 1
                                                        ? t('voTrack.same_as_class', {
                                                              track: VO_TRACK_LABELS[classTracks[0]],
                                                          })
                                                        : t('studentsPage.form_student_track_same_as_class')}
                                                </option>
                                                {classTracks.map((track) => (
                                                    <option key={track} value={track}>
                                                        {VO_TRACK_LABELS[track]}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                    );
                                })()}
                                <div className="form-group" style={{ marginTop: 12 }}>
                                    <label
                                        htmlFor="student-read-aloud"
                                        style={{ display: 'flex', alignItems: 'center', gap: 8 }}
                                    >
                                        <input
                                            id="student-read-aloud"
                                            type="checkbox"
                                            checked={editStudentReadAloud}
                                            onChange={(e) => setEditStudentReadAloud(e.target.checked)}
                                        />
                                        {t('studentsPage.form_read_aloud_accommodation')}
                                    </label>
                                    <p className="text-xs text-muted" style={{ margin: '4px 0 0' }}>
                                        {t('studentsPage.form_read_aloud_accommodation_hint')}
                                    </p>
                                </div>
                                <div className="form-group" style={{ marginTop: 12 }}>
                                    <label htmlFor="student-time-accommodation">
                                        {t('studentsPage.form_time_accommodation')}
                                    </label>
                                    <select
                                        id="student-time-accommodation"
                                        value={editStudentTimeAccommodation}
                                        onChange={(e) =>
                                            setEditStudentTimeAccommodation(
                                                parseTimeAccommodation(e.target.value) ?? ''
                                            )
                                        }
                                    >
                                        <option value="">{t('studentsPage.form_time_accommodation_none')}</option>
                                        <option value="extra">{t('studentsPage.form_time_accommodation_extra')}</option>
                                        <option value="untimed">
                                            {t('studentsPage.form_time_accommodation_untimed')}
                                        </option>
                                    </select>
                                    <p className="text-xs text-muted" style={{ margin: '4px 0 0' }}>
                                        {t('studentsPage.form_time_accommodation_hint')}
                                    </p>
                                </div>
                            </fieldset>
                        </div>
                        <div className="modal-footer">
                            <button
                                className="btn btn-secondary"
                                onClick={() => {
                                    setShowAddModal(false);
                                    setEditStudent(null);
                                }}
                            >
                                {t('common.cancel')}
                            </button>
                            {!rosterReadOnly && (
                                <button
                                    className="btn btn-primary"
                                    onClick={handleAddStudent}
                                    disabled={!name.trim() || emailInvalid}
                                >
                                    {editStudent
                                        ? t('studentsPage.action_save_changes')
                                        : t('studentsPage.add_student')}
                                </button>
                            )}
                        </div>
                    </Modal>
                )}

                {importFile && (
                    <CsvImportModal
                        file={importFile}
                        onClose={() => setImportFile(null)}
                        onSuccess={() => setImportFile(null)}
                    />
                )}

                {/* Class Management Modals */}
                {renameClassId && (
                    <Modal
                        titleId="students-class-settings-title"
                        onClose={() => setRenameClassId(null)}
                        returnFocusTo={classMenuTrigger}
                    >
                        <div className="modal-header">
                            <h3
                                id="students-class-settings-title"
                                style={{ display: 'flex', alignItems: 'center', gap: 8 }}
                            >
                                <GraduationCap size={18} style={{ color: 'var(--accent-text)' }} />
                                {t('voTrack.class_settings_title')}
                            </h3>
                            <button
                                className="btn btn-ghost btn-icon"
                                onClick={() => setRenameClassId(null)}
                                aria-label={t('common.close', 'Close')}
                            >
                                ✕
                            </button>
                        </div>
                        <div className="modal-body">
                            <div className="form-group" style={{ marginBottom: 14 }}>
                                <label>{t('studentsPage.form_new_name')}</label>
                                <input
                                    type="text"
                                    value={renameClassVal}
                                    onChange={(e) => setRenameClassVal(e.target.value)}
                                    autoFocus
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' && renameClassVal.trim()) saveClassRename();
                                    }}
                                />
                            </div>
                            <div style={{ marginBottom: 14 }}>
                                <ToggleChipGroup
                                    label={t('studentsPage.form_school_year')}
                                    options={SCHOOL_YEARS.map((year) => ({
                                        value: year,
                                        label: SCHOOL_YEAR_LABELS[year],
                                    }))}
                                    values={renameClassYears}
                                    onToggle={toggleRenameClassYear}
                                    hint={t('studentsPage.form_school_years_hint')}
                                />
                            </div>
                            {renameClassTracksVisible && (
                                <div style={{ marginBottom: 14 }}>
                                    <ToggleChipGroup
                                        label={t('voTrack.section_label')}
                                        options={VO_TRACKS.map((track) => ({
                                            value: track,
                                            label: VO_TRACK_LABELS[track],
                                            activeColor: VO_TRACK_COLORS[track],
                                        }))}
                                        values={renameClassTracks}
                                        onToggle={toggleRenameClassTrack}
                                        hint={t('studentsPage.form_class_tracks_hint')}
                                    />
                                </div>
                            )}
                            <div className="form-group">
                                <label htmlFor="class-rename-color">{t('studentsPage.form_class_color')}</label>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                    <input
                                        id="class-rename-color"
                                        type="color"
                                        value={renameClassColor || '#94a3b8'}
                                        onChange={(e) => setRenameClassColor(e.target.value)}
                                        style={{ width: 44, height: 32, padding: 0, border: 'none' }}
                                    />
                                    {renameClassColor && (
                                        <button
                                            type="button"
                                            className="btn btn-ghost btn-sm"
                                            onClick={() => setRenameClassColor('')}
                                        >
                                            {t('common.clear')}
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>
                        <div className="modal-footer">
                            <button className="btn btn-secondary" onClick={() => setRenameClassId(null)}>
                                {t('common.cancel')}
                            </button>
                            <button
                                className="btn btn-primary"
                                disabled={!renameClassVal.trim()}
                                onClick={saveClassRename}
                            >
                                {t('common.save')}
                            </button>
                        </div>
                    </Modal>
                )}

                {mergeClassId && (
                    <Modal
                        titleId="students-merge-class-title"
                        onClose={() => {
                            setMergeClassId(null);
                            setMergeConfirming(false);
                        }}
                        returnFocusTo={classMenuTrigger}
                    >
                        <div className="modal-header">
                            <h3 id="students-merge-class-title">{t('studentsPage.merge_class_title')}</h3>
                            <button
                                className="btn btn-ghost btn-icon"
                                onClick={() => setMergeClassId(null)}
                                aria-label={t('common.close', 'Close')}
                            >
                                ✕
                            </button>
                        </div>
                        <div className="modal-body">
                            <p style={{ marginBottom: 16 }}>
                                <Trans
                                    i18nKey="studentsPage.merge_class_description"
                                    values={{ className: classes.find((c) => c.id === mergeClassId)?.name }}
                                >
                                    Select the target class to move all students into. The current class (
                                    <strong>{'{{className}}'}</strong>) will be deleted.
                                </Trans>
                            </p>
                            <div className="form-group">
                                <label>{t('studentsPage.form_target_class')}</label>
                                <select
                                    value={mergeTargetId}
                                    onChange={(e) => {
                                        setMergeTargetId(e.target.value);
                                        setMergeConfirming(false);
                                    }}
                                >
                                    <option value="" disabled>
                                        {t('studentsPage.select_class_placeholder')}
                                    </option>
                                    {classes
                                        .filter((c) => c.id !== mergeClassId)
                                        .map((c) => (
                                            <option key={c.id} value={c.id}>
                                                {c.name}
                                            </option>
                                        ))}
                                </select>
                            </div>
                        </div>
                        {mergeConfirming && (
                            <div
                                style={{
                                    margin: '0 0 12px',
                                    padding: 12,
                                    background: 'var(--bg-elevated)',
                                    borderRadius: 8,
                                    border: '1px solid var(--red)',
                                    fontSize: '0.875rem',
                                }}
                            >
                                <Trans
                                    i18nKey="studentsPage.merge_confirm_description"
                                    values={{
                                        source: classes.find((c) => c.id === mergeClassId)?.name,
                                        target: classes.find((c) => c.id === mergeTargetId)?.name,
                                    }}
                                >
                                    All students from <strong>{'{{source}}'}</strong> will be moved into{' '}
                                    <strong>{'{{target}}'}</strong>. The source class will be deleted. This cannot be
                                    undone.
                                </Trans>
                            </div>
                        )}
                        <div className="modal-footer">
                            <button
                                className="btn btn-secondary"
                                onClick={() => {
                                    setMergeClassId(null);
                                    setMergeConfirming(false);
                                }}
                            >
                                {t('common.cancel')}
                            </button>
                            {!mergeConfirming ? (
                                <button
                                    className="btn btn-primary"
                                    disabled={!mergeTargetId}
                                    onClick={() => setMergeConfirming(true)}
                                >
                                    {t('studentsPage.action_merge_classes')}
                                </button>
                            ) : (
                                <button
                                    className="btn btn-danger"
                                    onClick={() => {
                                        mergeClasses(mergeClassId!, mergeTargetId);
                                        setSelectedCohorts((prev) =>
                                            prev.includes(mergeClassId!)
                                                ? [
                                                      ...new Set(
                                                          prev.map((id) => (id === mergeClassId ? mergeTargetId : id))
                                                      ),
                                                  ]
                                                : prev
                                        );
                                        setMergeClassId(null);
                                        setMergeConfirming(false);
                                    }}
                                >
                                    {t('studentsPage.merge_confirm_action')}
                                </button>
                            )}
                        </div>
                    </Modal>
                )}

                {shareClassId && classById.get(shareClassId) && (
                    <ClassShareModal
                        classItem={classById.get(shareClassId)!}
                        onClose={() => setShareClassId(null)}
                        returnFocusTo={classMenuTrigger}
                    />
                )}

                {deleteClassId && (
                    <Modal
                        titleId="students-delete-class-title"
                        onClose={() => setDeleteClassId(null)}
                        returnFocusTo={classMenuTrigger}
                    >
                        <div className="modal-header">
                            <h3 id="students-delete-class-title">{t('studentsPage.delete_class_title')}</h3>
                            <button
                                className="btn btn-ghost btn-icon"
                                onClick={() => setDeleteClassId(null)}
                                aria-label={t('common.close', 'Close')}
                            >
                                ✕
                            </button>
                        </div>
                        <div className="modal-body">
                            <p>
                                <Trans
                                    i18nKey="studentsPage.delete_class_confirmation"
                                    values={{ className: classes.find((c) => c.id === deleteClassId)?.name }}
                                >
                                    Are you sure you want to delete <strong>{'{{className}}'}</strong>?
                                </Trans>
                            </p>

                            <div
                                style={{
                                    background: 'var(--red-soft)',
                                    color: 'var(--red-text)',
                                    padding: '12px 16px',
                                    borderRadius: 8,
                                    marginTop: 16,
                                    fontSize: '0.9rem',
                                }}
                            >
                                <strong>{t('studentsPage.warning_label')}</strong>{' '}
                                {t('studentsPage.delete_class_warning', {
                                    count: students.filter((s) => s.classId === deleteClassId).length,
                                })}
                            </div>
                        </div>
                        <div className="modal-footer">
                            <button className="btn btn-secondary" onClick={() => setDeleteClassId(null)}>
                                {t('common.cancel')}
                            </button>
                            <button
                                className="btn btn-primary"
                                style={{ background: 'var(--red)', borderColor: 'var(--red)' }}
                                onClick={() => {
                                    deleteClass(deleteClassId!, true);
                                    setSelectedCohorts((prev) => prev.filter((id) => id !== deleteClassId));
                                    setDeleteClassId(null);
                                }}
                            >
                                {t('common.delete')}
                            </button>
                        </div>
                    </Modal>
                )}

                {confirmDeleteStudent && (
                    <Modal titleId="students-delete-student-title" onClose={() => setConfirmDeleteStudent(null)}>
                        <div className="modal-header">
                            <h3 id="students-delete-student-title">
                                {t('studentsPage.delete_student_title') ||
                                    /* v8 ignore next -- t always returns a string */ 'Delete Student'}
                            </h3>
                            <button
                                className="btn btn-ghost btn-icon"
                                onClick={() => setConfirmDeleteStudent(null)}
                                aria-label={t('common.close', 'Close')}
                            >
                                ✕
                            </button>
                        </div>
                        <div className="modal-body">
                            <p>
                                <Trans
                                    i18nKey="studentsPage.delete_student_confirmation"
                                    values={{
                                        studentName: students.find((s) => s.id === confirmDeleteStudent)?.name,
                                    }}
                                >
                                    Are you sure you want to delete <strong>{'{{studentName}}'}</strong>?
                                </Trans>
                            </p>
                            <div
                                style={{
                                    background: 'var(--red-soft)',
                                    color: 'var(--red-text)',
                                    padding: '12px 16px',
                                    borderRadius: 8,
                                    marginTop: 16,
                                    fontSize: '0.9rem',
                                }}
                            >
                                <strong>
                                    {t('studentsPage.warning_label') ||
                                        /* v8 ignore next -- t always returns a string */ 'Warning:'}
                                </strong>{' '}
                                {t('studentsPage.delete_student_warning') ||
                                    /* v8 ignore next -- t always returns a string */
                                    'This will permanently delete all grades and rubrics associated with this student.'}
                            </div>
                        </div>
                        <div className="modal-footer">
                            <button className="btn btn-secondary" onClick={() => setConfirmDeleteStudent(null)}>
                                {t('common.cancel')}
                            </button>
                            <button
                                className="btn btn-primary"
                                style={{ background: 'var(--red)', borderColor: 'var(--red)' }}
                                onClick={() => {
                                    deleteStudent(confirmDeleteStudent);
                                    setConfirmDeleteStudent(null);
                                }}
                            >
                                {t('common.delete')}
                            </button>
                        </div>
                    </Modal>
                )}

                {summaryStudentId && (
                    <Modal
                        titleId="students-summary-title"
                        onClose={() => setSummaryStudentId(null)}
                        maxWidth={560}
                        style={{ width: '100%' }}
                    >
                        <div className="modal-header">
                            <h3 id="students-summary-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <ClipboardCopy size={17} style={{ color: 'var(--accent-text)' }} />
                                {students.find((s) => s.id === summaryStudentId)?.name} — Rubric Summary
                            </h3>
                            <button
                                className="btn btn-ghost btn-icon"
                                onClick={() => setSummaryStudentId(null)}
                                aria-label={t('common.close', 'Close')}
                            >
                                ✕
                            </button>
                        </div>
                        <div className="modal-body">
                            <textarea
                                readOnly
                                value={summaryText}
                                rows={16}
                                style={{
                                    width: '100%',
                                    fontFamily: 'monospace',
                                    fontSize: '0.82rem',
                                    resize: 'vertical',
                                    background: 'var(--bg-elevated)',
                                    border: '1px solid var(--border)',
                                    borderRadius: 8,
                                    padding: 12,
                                    color: 'var(--text)',
                                }}
                                onClick={(e) => (e.target as HTMLTextAreaElement).select()}
                            />
                        </div>
                        <div className="modal-footer">
                            <button className="btn btn-secondary" onClick={() => setSummaryStudentId(null)}>
                                {t('common.close')}
                            </button>
                            <button
                                className={`btn ${copied ? 'btn-secondary' : 'btn-primary'}`}
                                onClick={() => navigator.clipboard.writeText(summaryText).then(() => setCopied(true))}
                            >
                                <ClipboardCopy size={14} />
                                {copied ? t('studentsPage.summary_copied') : t('studentsPage.summary_copy')}
                            </button>
                        </div>
                    </Modal>
                )}

                {passwordSlips && (
                    <StudentPasswordSlipSheet slips={passwordSlips} onClose={() => setPasswordSlips(null)} />
                )}

                {showLinkRubrics && linkClass && (
                    <Modal
                        titleId="students-link-rubrics-title"
                        onClose={() => setShowLinkRubrics(false)}
                        returnFocusTo={classMenuTrigger}
                    >
                        <div className="modal-header">
                            <h3 id="students-link-rubrics-title">
                                {t('studentsPage.link_rubrics_title', { className: linkClass.name })}
                            </h3>
                            <button
                                className="btn btn-ghost btn-icon"
                                onClick={() => setShowLinkRubrics(false)}
                                aria-label={t('common.close', 'Close')}
                            >
                                ✕
                            </button>
                        </div>
                        <div className="modal-body">
                            <p style={{ marginBottom: 16, color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                                {t('studentsPage.link_rubrics_intro')}
                            </p>
                            {rubrics.length === 0 ? (
                                <EmptyState
                                    icon={BookOpen}
                                    iconSize={28}
                                    description={t('studentsPage.link_rubrics_empty')}
                                />
                            ) : (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                    {rubrics.map((r) => {
                                        const linked = (linkClass.rubricIds ?? []).includes(r.id);
                                        return (
                                            <label
                                                key={r.id}
                                                style={{
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    gap: 10,
                                                    padding: '10px 12px',
                                                    borderRadius: 8,
                                                    cursor: 'pointer',
                                                    background: linked ? 'var(--accent-soft)' : 'var(--bg-2)',
                                                    border: `1px solid ${linked ? 'var(--accent)' : 'var(--border)'}`,
                                                }}
                                            >
                                                <input
                                                    type="checkbox"
                                                    checked={linked}
                                                    onChange={() => toggleClassRubric(r.id)}
                                                    style={{
                                                        width: 16,
                                                        height: 16,
                                                        accentColor: 'var(--accent)',
                                                        flexShrink: 0,
                                                    }}
                                                />
                                                <div style={{ flex: 1, minWidth: 0 }}>
                                                    <div style={{ fontWeight: 500, fontSize: '0.92rem' }}>{r.name}</div>
                                                    {r.subject && (
                                                        <div
                                                            style={{
                                                                fontSize: '0.78rem',
                                                                color: 'var(--text-muted)',
                                                            }}
                                                        >
                                                            {r.subject}
                                                        </div>
                                                    )}
                                                </div>
                                            </label>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                        <div className="modal-footer">
                            <button
                                className="btn btn-secondary"
                                onClick={() => {
                                    updateClass({ ...linkClass, rubricIds: [] });
                                }}
                            >
                                Clear all
                            </button>
                            <button className="btn btn-primary" onClick={() => setShowLinkRubrics(false)}>
                                Done
                            </button>
                        </div>
                    </Modal>
                )}

                {showLinkMaterials === 'test' && linkClass && (
                    <LinkMaterialsModal
                        titleId="students-link-tests-title"
                        title={t('studentsPage.link_tests_title', { className: linkClass.name })}
                        intro={t('studentsPage.link_tests_intro')}
                        emptyLabel={t('studentsPage.link_tests_empty')}
                        items={linkTests}
                        linkedIds={linkClass.testIds ?? []}
                        onToggle={toggleClassTest}
                        onClear={() => updateClass({ ...linkClass, testIds: [] })}
                        onClose={() => setShowLinkMaterials(null)}
                        returnFocusTo={classMenuTrigger}
                    />
                )}

                {showLinkMaterials === 'essay' && linkClass && (
                    <LinkMaterialsModal
                        titleId="students-link-essays-title"
                        title={t('studentsPage.link_essays_title', { className: linkClass.name })}
                        intro={t('studentsPage.link_essays_intro')}
                        emptyLabel={t('studentsPage.link_essays_empty')}
                        items={linkEssays}
                        linkedIds={linkClass.essayKeys ?? []}
                        onToggle={toggleClassEssay}
                        onClear={() => updateClass({ ...linkClass, essayKeys: [] })}
                        onClose={() => setShowLinkMaterials(null)}
                        returnFocusTo={classMenuTrigger}
                    />
                )}

                <ContextMenu {...rowMenu.menuProps} />

                {/* Class options menu — portaled to the body and positioned against the trigger, so
                    the cohort bar's horizontal overflow can never clip or scroll it. */}
                {classMenu &&
                    classMenuTarget &&
                    createPortal(
                        <div
                            className="card"
                            role="menu"
                            style={{
                                position: 'fixed',
                                top: classMenu.top,
                                right: classMenu.right,
                                zIndex: 1002,
                                padding: 4,
                                minWidth: 160,
                                boxShadow: 'var(--shadow-lg)',
                            }}
                            onClick={(e) => e.stopPropagation()}
                        >
                            <button
                                type="button"
                                role="menuitem"
                                className="btn btn-ghost btn-sm"
                                style={{ width: '100%', justifyContent: 'flex-start' }}
                                onClick={() => {
                                    setRenameClassId(classMenuTarget.id);
                                    setRenameClassVal(classMenuTarget.name);
                                    setRenameClassTracks(getClassVoTracks(classMenuTarget));
                                    setRenameClassYears(getClassYears(classMenuTarget));
                                    setRenameClassColor(classMenuTarget.color ?? '');
                                    setClassMenu(null);
                                }}
                            >
                                {t('studentsPage.action_rename')}
                            </button>
                            <button
                                type="button"
                                role="menuitem"
                                className="btn btn-ghost btn-sm"
                                style={{ width: '100%', justifyContent: 'flex-start' }}
                                onClick={() => {
                                    setLinkRubricsClassId(classMenuTarget.id);
                                    setShowLinkRubrics(true);
                                    setClassMenu(null);
                                }}
                            >
                                <Link size={13} style={{ marginRight: 4 }} /> {t('studentsPage.link_rubrics')}
                            </button>
                            <button
                                type="button"
                                role="menuitem"
                                className="btn btn-ghost btn-sm"
                                style={{ width: '100%', justifyContent: 'flex-start' }}
                                onClick={() => {
                                    setLinkRubricsClassId(classMenuTarget.id);
                                    setShowLinkMaterials('test');
                                    setClassMenu(null);
                                }}
                            >
                                <ClipboardCheck size={13} style={{ marginRight: 4 }} /> {t('studentsPage.link_tests')}
                            </button>
                            <button
                                type="button"
                                role="menuitem"
                                className="btn btn-ghost btn-sm"
                                style={{ width: '100%', justifyContent: 'flex-start' }}
                                onClick={() => {
                                    setLinkRubricsClassId(classMenuTarget.id);
                                    setShowLinkMaterials('essay');
                                    setClassMenu(null);
                                }}
                            >
                                <FileText size={13} style={{ marginRight: 4 }} /> {t('studentsPage.link_essays')}
                            </button>
                            <button
                                type="button"
                                role="menuitem"
                                className="btn btn-ghost btn-sm"
                                style={{ width: '100%', justifyContent: 'flex-start' }}
                                onClick={() => {
                                    setShareClassId(classMenuTarget.id);
                                    setClassMenu(null);
                                }}
                            >
                                <Share2 size={13} style={{ marginRight: 4 }} aria-hidden="true" />{' '}
                                {t('classShare.menu_item')}
                            </button>
                            <button
                                type="button"
                                role="menuitem"
                                className="btn btn-ghost btn-sm"
                                style={{ width: '100%', justifyContent: 'flex-start' }}
                                onClick={() => {
                                    setMergeClassId(classMenuTarget.id);
                                    setMergeTargetId('');
                                    setClassMenu(null);
                                }}
                            >
                                {t('studentsPage.action_merge')}
                            </button>
                            <button
                                type="button"
                                role="menuitem"
                                className="btn btn-ghost btn-sm text-red"
                                style={{ width: '100%', justifyContent: 'flex-start' }}
                                onClick={() => {
                                    setDeleteClassId(classMenuTarget.id);
                                    setClassMenu(null);
                                }}
                            >
                                {t('studentsPage.action_delete')}
                            </button>
                        </div>,
                        document.body
                    )}
            </div>
        </>
    );
}
