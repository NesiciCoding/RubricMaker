import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { flushSync } from 'react-dom';
import { saveAs } from 'file-saver';
import { Link, useNavigate, useParams, useLocation } from 'react-router-dom';
import {
    Plus,
    Trash2,
    Save,
    ChevronUp,
    ChevronDown,
    Settings,
    Eye,
    ArrowLeft,
    BookOpen,
    FileDown,
    FileText,
    Wand2,
    AlignLeft,
    AlignCenter,
    AlignRight,
    LayoutGrid,
    Rows3,
    CheckSquare,
    Square,
    MoveLeft,
    MoveRight,
    Files,
    Layers,
    Clock,
    RotateCcw,
    GitCompare,
    Printer,
    Info,
    ListChecks,
    UsersRound,
    UserRoundCheck,
    BarChart3,
    Download,
} from 'lucide-react';
import { DragDropContext, Droppable, DropResult } from '@hello-pangea/dnd';
import Topbar from '../components/Layout/Topbar';
import { SkeletonRow } from '../components/ui/Skeleton';
import { useStoreActions, useStoreSelector } from '../context/useStore';
import { useTranslation, Trans } from 'react-i18next';
import type {
    Rubric,
    RubricCriterion,
    RubricLevel,
    RubricFormat,
    SubItem,
    LinkedStandard,
    ScoringMode,
    CefrLevel,
    CefrSkill,
    LinkedCefrDescriptor,
    LinkedFrameworkDescriptor,
    RubricVersion,
    TieredConfig,
} from '../types';
import { DEFAULT_FORMAT } from '../types';
import { loadCriterionClipboard } from '../store/storage';
import { formatDateTime } from '../utils/dateFormat';
import { nanoid } from '../utils/nanoid';
import { subItemMode, subItemRange } from '../utils/subItems';
import { createTieredConfig, newTieredCriterion, syncBandLevels } from '../utils/tieredRubric';
import TieredConfigPanel from '../components/Rubric/TieredConfigPanel';
import GroupGradeModal from '../components/Rubric/GroupGradeModal';
import TieredSheetView from '../components/Rubric/TieredSheetView';
import { buildTieredSheet } from '../utils/tieredSheet';
import StandardsPickerModal from '../components/Standards/StandardsPickerModal';
import RubricVersionDiffModal from '../components/Modals/RubricVersionDiffModal';
import CefrPickerModal from '../components/CEFR/CefrPickerModal';
import Modal from '../components/ui/Modal';
import DropdownMenu from '../components/ui/DropdownMenu';
import VocabularyListEditor from '../components/Vocabulary/VocabularyListEditor';
import CriterionCard, { type CriterionStandardTarget as StandardTarget } from '../components/Rubric/CriterionCard';
import { CEFR_LEVELS, CEFR_SKILLS, CEFR_SKILL_LABELS, CEFR_LEVEL_COLORS } from '../data/cefrDescriptors';
import { exportRubricGridPdf } from '../utils/pdfExport';
import { sanitizeFilename } from '../utils/exportDataPrep';
import { distributeWeights, hasEvenWeights, remainingWeight } from '../utils/rubricWeights';
import { accentLabelFor, legibleFillFor } from '../utils/contrastCheck';
import { logAuditEvent } from '../services/database/AuditLogger';
import { getSpeakingDimensions } from '../data/speakingDimensions';
import { useToast } from '../hooks/useToast';
import { useUnsavedChangesGuard } from '../hooks/useUnsavedChangesGuard';
import { useConfirm } from '../hooks/useConfirm';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import PageTour from '../components/Tour/PageTour';
import { getRubricBuilderTourSteps } from '../data/TutorialSteps';
import { EmptyState } from '../components/ui/EmptyState';
import { useSharedMaterials } from '../hooks/useSharedMaterials';
import type { SharedEntry } from '../utils/materialSharing';
import { cloneRubricForCopy } from '../utils/rubricClone';
import { STANDARDS_KEY_SETTINGS_PATH, teachingSettingsPath } from '../utils/settingsLinks';
import SharedMaterialBanner from '../components/Sharing/SharedMaterialBanner';
import { useHerePath } from '../hooks/useHerePath';
import { gradeStudentPath } from '../utils/gradingQueue';

function newLevel(min = 0, max = 0, label = ''): RubricLevel {
    return {
        id: nanoid(),
        label,
        minPoints: min,
        maxPoints: max,
        description: '',
        subItems: [],
    };
}

// Criteria can carry different level counts (levels are added per criterion in the form view),
// so grids are as wide as the widest criterion and each column is labelled by its first level.
function sharedColumns(criteria: RubricCriterion[]): { columnCount: number; headerLevels: RubricLevel[] } {
    const columnCount = Math.max(0, ...criteria.map((c) => c.levels.length));
    const headerLevels = Array.from({ length: columnCount }, (_, i) => criteria.find((c) => c.levels[i])!.levels[i]);
    return { columnCount, headerLevels };
}

function insertLevel(criterion: RubricCriterion, index: number, level: RubricLevel): RubricCriterion {
    if (criterion.levels.some((l) => l.id === level.id)) return criterion;
    const levels = [...criterion.levels];
    levels.splice(Math.min(index, levels.length), 0, level);
    return { ...criterion, levels };
}

/** "☐ label" for a checklist item, "label (2 pts)" or "label (1–3 pts)" for a points item. */
function subItemPreview(c: RubricCriterion, si: SubItem, unit: string): string {
    if (subItemMode(c) === 'checklist') return `☐ ${si.label}`;
    const { min, max } = subItemRange(si);
    return `${si.label} (${min > 0 ? `${min}–${max}` : max} ${unit})`;
}

function newCriterion(weight: number): RubricCriterion {
    return {
        id: nanoid(),
        title: 'New Criterion',
        description: '',
        weight,
        levels: [
            { id: nanoid(), label: 'Excellent', minPoints: 4, maxPoints: 4, description: '', subItems: [] },
            { id: nanoid(), label: 'Good', minPoints: 3, maxPoints: 3, description: '', subItems: [] },
            { id: nanoid(), label: 'Adequate', minPoints: 2, maxPoints: 2, description: '', subItems: [] },
            { id: nanoid(), label: 'Poor', minPoints: 1, maxPoints: 1, description: '', subItems: [] },
        ],
    };
}

export default function RubricBuilder() {
    const { rubricId: id } = useParams();
    const navigate = useNavigate();
    const { t } = useTranslation();
    const found = useStoreSelector((s) => !id || s.rubrics.some((r) => r.id === id));
    // A colleague's rubric is never in our own state; look it up among the shared ones instead.
    const shared = useSharedMaterials('rubric', !found);
    if (found) return <RubricBuilderEditor />;
    const sharedEntry = shared.items.find((e) => e.item.id === id);
    if (sharedEntry) return <RubricBuilderEditor key={sharedEntry.item.id} shared={sharedEntry} />;
    if (shared.connected && (shared.status === 'idle' || shared.status === 'loading')) {
        return (
            <>
                <Topbar title={t('rubricBuilder.edit_rubric')} />
                <div className="page-content fade-in" aria-busy="true">
                    <SkeletonRow />
                    <SkeletonRow />
                </div>
            </>
        );
    }
    return (
        <>
            <Topbar title={t('rubricBuilder.edit_rubric')} />
            <div className="page-content fade-in">
                <EmptyState icon={FileText} title={t('rubricBuilder.not_found')}>
                    <button className="btn btn-secondary" onClick={() => navigate('/rubrics')}>
                        <ArrowLeft size={16} /> {t('common.back')}
                    </button>
                </EmptyState>
            </div>
        </>
    );
}

function RubricBuilderEditor({ shared }: { shared?: SharedEntry<Rubric> }) {
    const navigate = useNavigate();
    const herePath = useHerePath();
    const { rubricId: id } = useParams();
    const location = useLocation();
    const {
        studentRubrics: allStudentRubrics,
        rubrics,
        gradeScales,
        peerReviews,
        settings,
        students,
        classes,
    } = useStoreSelector((s) => ({
        studentRubrics: s.studentRubrics,
        rubrics: s.rubrics,
        gradeScales: s.gradeScales,
        peerReviews: s.peerReviews,
        settings: s.settings,
        students: s.students,
        classes: s.classes,
    }));
    // The roster domain hooks filtered soft-deleted rows; keep that behavior here.
    const studentRubrics = React.useMemo(() => allStudentRubrics.filter((sr) => !sr.deletedAt), [allStudentRubrics]);

    const {
        addRubric,
        updateRubric,
        syncRubricSnapshot,
        fetchRubricVersions,
        saveRubricVersion,
        restoreRubricVersion,
        addVocabularyItem,
        updateVocabularyItem,
        deleteVocabularyItem,
        deleteVocabularyItems,
        saveUserTemplate,
        createGroupStudentRubrics,
    } = useStoreActions();

    const { save: saveSharedRubric } = useSharedMaterials('rubric', false);
    const existing = shared ? shared.item : id ? rubrics.find((r) => r.id === id) : undefined;
    const readOnly = shared?.access === 'view';
    const template = location.state?.template as Partial<Rubric> | undefined;

    const [name, setName] = useState(existing?.name ?? template?.name ?? '');
    const [nameError, setNameError] = useState('');
    const [subject, setSubject] = useState(existing?.subject ?? template?.subject ?? '');
    const [description, setDescription] = useState(existing?.description ?? template?.description ?? '');
    const [criteria, setCriteria] = useState<RubricCriterion[]>(
        existing?.criteria ?? template?.criteria ?? [newCriterion(100)]
    );
    const [gradeScaleId, setGradeScaleId] = useState(
        existing?.gradeScaleId ?? template?.gradeScaleId ?? settings.defaultGradeScaleId
    );
    const [format, setFormat] = useState<RubricFormat>(existing?.format ?? template?.format ?? DEFAULT_FORMAT);
    const [scoringMode, setScoringMode] = useState<ScoringMode>(
        existing?.scoringMode ?? template?.scoringMode ?? 'weighted-percentage'
    );
    const [totalMaxPoints, setTotalMaxPoints] = useState(existing?.totalMaxPoints ?? template?.totalMaxPoints ?? 100);
    const [tiered, setTiered] = useState<TieredConfig | undefined>(existing?.tiered ?? template?.tiered);
    // True only when a tiered config already existed before this page opened (editing an
    // existing rubric, or duplicating a tiered template); reset to false whenever tiered mode is
    // (re-)enabled within this session, so a freshly created config — including one created by
    // switching off and back on — stays open to edit rather than collapsing immediately.
    const [tieredPanelDefaultCollapsed, setTieredPanelDefaultCollapsed] = useState(
        () => !!(existing?.tiered ?? template?.tiered)
    );
    const [showFormat, setShowFormat] = useState(false);
    const [showVocabulary, setShowVocabulary] = useState(false);
    const [showPreview, setShowPreview] = useState(false);
    const [showMarkdownHint, setShowMarkdownHint] = useState(false);
    const [viewMode, setViewMode] = useState<'form' | 'designer'>('form');
    const [saved, setSaved] = useState(false);

    const [pickingStandardFor, setPickingStandardFor] = useState<StandardTarget | null>(null);
    const [showExportMenu, setShowExportMenu] = useState(false);
    const exportBtnRef = useRef<HTMLButtonElement>(null);
    const closeExportMenu = useCallback(() => setShowExportMenu(false), []);
    const { t, i18n } = useTranslation();
    const { showToast } = useToast();

    // ── CEFR state ──────────────────────────────────────────────────────────────
    const [cefrTargetLevel, setCefrTargetLevel] = useState<CefrLevel | ''>(existing?.cefrTargetLevel ?? '');
    const [cefrSkill, setCefrSkill] = useState<CefrSkill | ''>(existing?.cefrSkill ?? '');
    const [cefrAchieveThreshold, setCefrAchieveThreshold] = useState<number>(existing?.cefrAchieveThreshold ?? 70);
    const [pickingCefrFor, setPickingCefrFor] = useState<string | null>(null); // criterion id
    // Sub-item descriptor picker target (#1002). Separate from pickingCefrFor so the
    // criterion picker stays a plain criterion-id state.
    const [pickingDescriptorForSubitem, setPickingDescriptorForSubitem] = useState<Extract<
        StandardTarget,
        { type: 'subitem' }
    > | null>(null);

    // ── Rubric sync dialog state ─────────────────────────────────────────────
    const [syncDialogRubric, setSyncDialogRubric] = useState<Rubric | null>(null);
    const [showVersionHistory, setShowVersionHistory] = useState(false);
    const [versionLabel, setVersionLabel] = useState('');
    const [versionHistory, setVersionHistory] = useState<RubricVersion[]>([]);
    const [versionHistoryLoading, setVersionHistoryLoading] = useState(false);
    const [savingVersion, setSavingVersion] = useState(false);
    const [diffAgainstVersion, setDiffAgainstVersion] = useState<RubricVersion | null>(null);
    const [showPreviewStdDesc, setShowPreviewStdDesc] = useState(false);
    const [tourRun, setTourRun] = useState(false);
    const [groupGradeOpen, setGroupGradeOpen] = useState(false);
    const rubricTourSteps = React.useMemo(() => getRubricBuilderTourSteps(t), [t]);

    // ── Collapsible criteria ─────────────────────────────────────────────────
    const [collapsedCriteria, setCollapsedCriteria] = useState<Set<string>>(new Set());
    const toggleCollapseCriterion = useCallback((id: string) => {
        setCollapsedCriteria((prev) => {
            const next = new Set(prev);
            if (next.has(id)) {
                next.delete(id);
            } else {
                next.add(id);
            }
            return next;
        });
    }, []);

    // ── Unsaved changes tracking ─────────────────────────────────────────────
    // Dirty is derived by comparing the current form values with the snapshot taken at mount
    // (and refreshed on Save), rather than "any change after the first render". Comparing values
    // keeps a pristine form clean even when React double-invokes effects in dev/StrictMode,
    // where the old mount-skip ref raised a bogus 'unsaved changes' dialog.
    // Stringifying `criteria` is the expensive part of this snapshot (it walks every criterion's
    // levels and sub-items), so it's cached on its own and only recomputed when `criteria` itself
    // changes — otherwise every keystroke in name/subject/description re-serialized the whole
    // criteria tree on a large rubric for no reason (#670).
    const criteriaSnapshot = useMemo(() => JSON.stringify(criteria), [criteria]);
    // Keep criteriaSnapshot out of this JSON.stringify — it's already a serialized string, and
    // folding it back into an outer stringify call re-copies/escapes all of it on every keystroke
    // in an unrelated field, which is proportional to criteria size and defeats the point above.
    const formSnapshot = JSON.stringify({
        // `handleSave` persists the trimmed name, so the baseline has to compare the trimmed value:
        // saving " Essay " and then tidying the field to "Essay" is not an unsaved change, and
        // neither is typing the trailing space in the first place.
        name: name.trim(),
        subject,
        description,
        gradeScaleId,
        format,
        scoringMode,
        totalMaxPoints,
        cefrTargetLevel,
        cefrSkill,
        cefrAchieveThreshold,
        tiered,
    });
    const savedSnapshotRef = useRef<{ formSnapshot: string; criteriaSnapshot: string } | null>(null);
    // The form as it is right now, for async saves that finish after further edits.
    const latestSnapshotRef = useRef({ formSnapshot, criteriaSnapshot });
    useEffect(() => {
        latestSnapshotRef.current = { formSnapshot, criteriaSnapshot };
    }, [formSnapshot, criteriaSnapshot]);
    // handle for the "Saved" badge's auto-hide, cleared on unmount below
    const savedBadgeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const [isDirty, setIsDirty] = useState(false);
    useEffect(() => {
        if (savedSnapshotRef.current === null) {
            savedSnapshotRef.current = { formSnapshot, criteriaSnapshot };
            return;
        }
        setIsDirty(
            formSnapshot !== savedSnapshotRef.current.formSnapshot ||
                criteriaSnapshot !== savedSnapshotRef.current.criteriaSnapshot
        );
    }, [formSnapshot, criteriaSnapshot]);
    // The badge's timer must not outlive the page. Saving a *new* rubric navigates away in the
    // same tick, so the pending timeout would otherwise call setSaved on an unmounted tree — which
    // under jsdom lands after the environment is torn down and surfaces as an unhandled
    // `ReferenceError: window is not defined` that fails the whole run.
    useEffect(
        () => () => {
            if (savedBadgeTimerRef.current !== null) clearTimeout(savedBadgeTimerRef.current);
        },
        []
    );
    const { dialogProps: unsavedDialogProps } = useUnsavedChangesGuard(isDirty && !readOnly);
    const { confirm, dialogProps: confirmDialogProps } = useConfirm();

    // Version history lives outside rubric/AppContext state (Phase 18.4) — fetch it
    // only while the panel is actually open.
    useEffect(() => {
        if (!showVersionHistory || !id) return;
        let cancelled = false;
        setVersionHistoryLoading(true);
        fetchRubricVersions(id)
            .then((v) => {
                if (!cancelled) setVersionHistory(v);
            })
            .finally(() => {
                if (!cancelled) setVersionHistoryLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [showVersionHistory, id, fetchRubricVersions]);

    // The preview and print fonts come from the app's own stylesheet (public/fonts/fonts.css), so
    // switching format.fontFamily needs nothing fetched here (#701).

    const getRubricData = useCallback(
        (): Rubric => ({
            id: existing?.id ?? 'temp',
            name: name || t('rubricBuilder.placeholder_name').replace('...', ''),
            subject,
            description,
            criteria,
            gradeScaleId,
            format,
            scoringMode,
            totalMaxPoints,
            attachmentIds: existing?.attachmentIds ?? [],
            createdAt: existing?.createdAt ?? new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            cefrTargetLevel: cefrTargetLevel || undefined,
            cefrSkill: cefrSkill || undefined,
            cefrAchieveThreshold: cefrTargetLevel ? cefrAchieveThreshold : undefined,
            tiered,
        }),
        [
            existing,
            name,
            subject,
            description,
            criteria,
            gradeScaleId,
            format,
            scoringMode,
            totalMaxPoints,
            t,
            cefrTargetLevel,
            cefrSkill,
            cefrAchieveThreshold,
            tiered,
        ]
    );

    const onDragEnd = (result: DropResult) => {
        if (!result.destination) return;
        const { source, destination } = result;
        const droppableId = destination.droppableId;

        if (droppableId === 'criteria') {
            // Reorder criteria
            const items = Array.from(criteria);
            const [moved] = items.splice(source.index, 1);
            items.splice(destination.index, 0, moved);
            setCriteria(items);
        } else if (droppableId.startsWith('levels-')) {
            // Reorder levels within a criterion
            const cid = droppableId.slice('levels-'.length);
            setCriteria((prev) =>
                prev.map((c) => {
                    if (c.id !== cid) return c;
                    const lvls = Array.from(c.levels);
                    const [moved] = lvls.splice(source.index, 1);
                    lvls.splice(destination.index, 0, moved);
                    return { ...c, levels: lvls };
                })
            );
        }
    };

    const handleExport = async (type: 'pdf' | 'docx' | 'json') => {
        setShowExportMenu(false);
        const rubric = getRubricData();
        try {
            if (type === 'pdf') {
                await exportRubricGridPdf(rubric);
                logAuditEvent('export', 'export_pdf', 'rubric', rubric.id);
            } else if (type === 'docx') {
                // Lazy chunk — the dynamic import can reject if it's unavailable/stale.
                const { exportRubricToDocx } = await import('../utils/docxExport');
                await exportRubricToDocx(rubric);
                logAuditEvent('export', 'export_docx', 'rubric', rubric.id);
            } else {
                const json = JSON.stringify(rubric, null, 2);
                saveAs(new Blob([json], { type: 'application/json' }), `${sanitizeFilename(rubric.name)}.json`);
                logAuditEvent('export', 'export_json', 'rubric', rubric.id);
            }
        } catch {
            showToast(t('toast.export_error'), 'error');
        }
    };

    function duplicateShared() {
        /* v8 ignore next -- only rendered for a shared rubric */
        if (!shared) return;
        const copy = addRubric(
            cloneRubricForCopy(
                { ...shared.item, ...getRubricData() },
                {
                    name: t('rubricList.copy_name', { name: name.trim() || shared.item.name }),
                    folderId: undefined,
                }
            )
        );
        showToast(t('rubricList.duplicated_toast', { name: copy.name }), 'success');
        navigate(`/rubrics/${copy.id}`);
    }

    function handleSaveAsTemplate() {
        const rubric = getRubricData();
        const template = {
            id: rubric.id !== 'temp' ? rubric.id : `tpl_${Date.now()}`,
            name: rubric.name,
            subject: rubric.subject,
            description: rubric.description,
            criteria: rubric.criteria,
            ...(rubric.tiered && { tiered: rubric.tiered }),
            savedAt: new Date().toISOString(),
        };
        try {
            saveUserTemplate(template);
            showToast(t('rubricBuilder.save_as_template_success', `"${rubric.name}" saved as template`), 'success');
        } catch {
            showToast(t('toast.export_error'), 'error');
        }
    }

    async function handlePrint() {
        // `window.print()` on the editor itself printed whatever happened to be on screen — one
        // viewport of the builder, sidebar and all (#1004). Printing now goes through the same
        // blank-rubric document as "PDF", which paginates the whole rubric in a print frame.
        try {
            await exportRubricGridPdf(getRubricData());
        } catch {
            showToast(t('toast.export_error'), 'error');
        }
    }

    const handleSave = useCallback(() => {
        if (!name.trim()) {
            setNameError(t('rubricBuilder.name_required', 'Rubric name is required.'));
            return;
        }
        setNameError('');
        // Warn (non-blocking) if weights are outside a sensible range in weighted mode
        if (scoringMode === 'weighted-percentage' && criteria.length > 0) {
            /* v8 ignore next -- weight is required on RubricCriterion */
            const totalWeight = criteria.reduce((sum, c) => sum + (c.weight || 0), 0);
            if (totalWeight < 85 || totalWeight > 115) {
                showToast(t('rubricBuilder.weight_total_warning', { total: totalWeight }), 'warning');
            }
        }
        const rubricData = {
            name: name.trim(),
            subject,
            description,
            criteria,
            gradeScaleId,
            format,
            scoringMode,
            totalMaxPoints,
            attachmentIds: existing?.attachmentIds ?? [],
            cefrTargetLevel: cefrTargetLevel || undefined,
            cefrSkill: cefrSkill || undefined,
            cefrAchieveThreshold: cefrTargetLevel ? cefrAchieveThreshold : undefined,
            tiered,
        };
        // The field can hold surrounding whitespace the save ignores, so show what actually got
        // persisted. Comparing trimmed values above keeps that re-render from marking the form dirty.
        setName(rubricData.name);
        if (shared) {
            /* v8 ignore next -- the Save button is disabled for a view-only share */
            if (readOnly) return;
            const savedRubric = { ...shared.item, ...rubricData, updatedAt: new Date().toISOString() };
            const snapshot = { formSnapshot, criteriaSnapshot };
            void saveSharedRubric(savedRubric).then((result) => {
                if (!result.success) {
                    showToast(t('sharing.save_failed'), 'error');
                    return;
                }
                savedSnapshotRef.current = snapshot;
                // Edits made while the save was in flight are not in the original yet.
                const latest = latestSnapshotRef.current;
                setIsDirty(
                    latest.formSnapshot !== snapshot.formSnapshot ||
                        latest.criteriaSnapshot !== snapshot.criteriaSnapshot
                );
                showToast(t('sharing.saved_to_owner', { name: shared.ownerName }), 'success');
            });
            return;
        }
        if (existing) {
            const savedRubric = { ...existing, ...rubricData };
            updateRubric(savedRubric);
            // Offer to sync rubricSnapshot for all existing graded submissions
            const affectedCount =
                studentRubrics.filter((sr) => sr.rubricId === existing.id).length +
                peerReviews.filter((pr) => pr.rubricId === existing.id).length;
            if (affectedCount > 0) {
                setSyncDialogRubric(savedRubric);
            }
            flushSync(() => {
                savedSnapshotRef.current = { formSnapshot, criteriaSnapshot };
                setIsDirty(false);
            });
        } else {
            const newR = addRubric(rubricData);
            // Flush only after the create succeeds, and before navigate so
            // useBlocker doesn't see stale isDirty=true.
            flushSync(() => {
                savedSnapshotRef.current = { formSnapshot, criteriaSnapshot };
                setIsDirty(false);
            });
            navigate(`/rubrics/${newR.id}`, { replace: true });
        }
        setSaved(true);
        if (savedBadgeTimerRef.current !== null) clearTimeout(savedBadgeTimerRef.current);
        savedBadgeTimerRef.current = setTimeout(() => {
            savedBadgeTimerRef.current = null;
            setSaved(false);
        }, 2000);
    }, [
        name,
        subject,
        description,
        criteria,
        gradeScaleId,
        format,
        scoringMode,
        totalMaxPoints,
        existing,
        addRubric,
        updateRubric,
        navigate,
        cefrTargetLevel,
        cefrSkill,
        cefrAchieveThreshold,
        tiered,
        t,
        studentRubrics,
        peerReviews,
        shared,
        readOnly,
        saveSharedRubric,
        formSnapshot,
        criteriaSnapshot,
        showToast,
    ]);

    // Ctrl/Cmd+S saves from anywhere in the builder, inputs included, instead of opening the
    // browser's Save Page dialog.
    useEffect(() => {
        function handleKeyDown(e: KeyboardEvent) {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                e.preventDefault();
                handleSave();
            }
        }
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [handleSave]);

    // ── Criterion operations ────────────────────────────────────────────────────
    // All stable useCallbacks so the memoized CriterionCard skips re-rendering on unrelated edits.
    const moveCriterion = useCallback((idx: number, dir: -1 | 1) => {
        setCriteria((prev) => {
            const next = [...prev];
            const swap = idx + dir;
            /* v8 ignore next -- the up/down buttons are disabled at the boundaries */
            if (swap < 0 || swap >= next.length) return prev;
            [next[idx], next[swap]] = [next[swap], next[idx]];
            return next;
        });
    }, []);
    const duplicateCriterion = useCallback((idx: number) => {
        setCriteria((prev) => {
            const source = prev[idx];
            const clone: RubricCriterion = {
                ...source,
                id: nanoid(),
                title: `${source.title} (Copy)`,
                levels: source.levels.map((l) => ({
                    ...l,
                    id: nanoid(),
                    subItems: l.subItems.map((si) => ({ ...si, id: nanoid() })),
                })),
            };
            const next = [...prev];
            next.splice(idx + 1, 0, clone);
            return next;
        });
    }, []);
    // Read at delete time so the undo toast knows what was removed and where, without
    // making the delete callbacks depend on (and re-create with) every criteria edit.
    const criteriaRef = useRef(criteria);
    useEffect(() => {
        criteriaRef.current = criteria;
    }, [criteria]);
    // A level whose Undo is pressed after its criterion was also deleted waits here, and comes
    // back with the criterion if that delete is undone too.
    const parkedLevels = useRef<{ cid: string; index: number; level: RubricLevel }[]>([]);
    const deleteCriterion = useCallback(
        (cid: string) => {
            const index = criteriaRef.current.findIndex((x) => x.id === cid);
            /* v8 ignore next -- delete buttons only render for existing criteria */
            if (index < 0) return;
            const removed = criteriaRef.current[index];
            setCriteria((c) => c.filter((x) => x.id !== cid));
            showToast(t('rubricBuilder.criterion_deleted', { title: removed.title }), 'info', {
                action: {
                    label: t('common.undo'),
                    onClick: () => {
                        const parked = parkedLevels.current.filter((p) => p.cid === removed.id);
                        parkedLevels.current = parkedLevels.current.filter((p) => p.cid !== removed.id);
                        const restored = parked.reduce((x, p) => insertLevel(x, p.index, p.level), removed);
                        setCriteria((c) => {
                            if (c.some((x) => x.id === removed.id)) return c;
                            const next = [...c];
                            next.splice(Math.min(index, next.length), 0, restored);
                            return next;
                        });
                    },
                },
            });
        },
        [showToast, t]
    );
    const appendCriterion = useCallback(
        () =>
            setCriteria((c) => [
                ...c,
                tiered ? newTieredCriterion(tiered, remainingWeight(c)) : newCriterion(remainingWeight(c)),
            ]),
        [tiered]
    );

    // An untouched (evenly split) set of weights is rebalanced whenever criteria are added or
    // removed, so a fresh rubric always totals 100%; a hand-tuned split is left alone. The snapshot
    // only advances in weighted mode, so criteria added under total points are caught on switching back.
    const prevCriteriaRef = useRef(criteria);
    useEffect(() => {
        if (scoringMode !== 'weighted-percentage') return;
        const prev = prevCriteriaRef.current;
        prevCriteriaRef.current = criteria;
        if (criteria.length === prev.length) return;
        if (hasEvenWeights(prev) && !hasEvenWeights(criteria)) setCriteria(distributeWeights(criteria));
    }, [criteria, scoringMode]);

    function setAllToChecklist() {
        const before = new Map(criteria.map((c) => [c.id, c.subItemMode]));
        const changed = criteria.filter((c) => subItemMode(c) !== 'checklist').length;
        setCriteria((c) => c.map((x) => ({ ...x, subItemMode: 'checklist' })));
        showToast(t('rubricBuilder.all_checklist_done', { count: changed }), 'info', {
            action: {
                label: t('common.undo'),
                onClick: () =>
                    setCriteria((c) => c.map((x) => (before.has(x.id) ? { ...x, subItemMode: before.get(x.id) } : x))),
            },
        });
    }

    async function switchRubricType(toTiered: boolean) {
        if (toTiered === !!tiered) return;
        if (toTiered) {
            const hasContent = criteria.some((c) =>
                c.levels.some((l) => l.description.trim() !== '' || l.subItems.length > 0)
            );
            const ok =
                !hasContent ||
                (await confirm({
                    title: t('rubricBuilder.tiered_switch_on_title'),
                    message: t('rubricBuilder.tiered_switch_on_message'),
                }));
            if (!ok) return;
            const config = createTieredConfig();
            setTiered(config);
            setTieredPanelDefaultCollapsed(false);
            setScoringMode('weighted-percentage');
            setViewMode('form');
            setFormat((f) => ({ ...f, levelOrder: 'worst-first' }));
            setCriteria((c) => distributeWeights(c.map((x) => syncBandLevels(x, config.bands))));
            return;
        }
        const ok = await confirm({
            title: t('rubricBuilder.tiered_switch_off_title'),
            message: t('rubricBuilder.tiered_switch_off_message'),
        });
        if (ok) setTiered(undefined);
    }

    // Removing a band deletes its level (and statements) in every criterion; removing a tier deletes
    // its statements. Both can orphan existing grades, so the teacher confirms with the counts.
    async function changeTieredConfig(next: TieredConfig) {
        /* v8 ignore next -- the panel only renders for a tiered rubric */
        if (!tiered) return;
        const removedBandIds = new Set(
            tiered.bands.filter((b) => !next.bands.some((x) => x.id === b.id)).map((b) => b.id)
        );
        const removedTierIds = new Set(
            tiered.tiers.filter((x) => !next.tiers.some((y) => y.id === x.id)).map((x) => x.id)
        );
        if (removedBandIds.size > 0 || removedTierIds.size > 0) {
            const removedLevelIds = new Set(
                criteria.flatMap((c) =>
                    c.levels.filter((l) => l.bandId && removedBandIds.has(l.bandId)).map((l) => l.id)
                )
            );
            const statements = criteria
                .flatMap((c) => c.levels)
                .reduce(
                    (n, l) =>
                        n +
                        l.subItems.filter(
                            (si) => removedLevelIds.has(l.id) || (!!si.tierId && removedTierIds.has(si.tierId))
                        ).length,
                    0
                );
            const grades = existing
                ? [...studentRubrics, ...peerReviews].filter(
                      (sr) =>
                          sr.rubricId === existing.id &&
                          ((!!sr.tierId && removedTierIds.has(sr.tierId)) ||
                              sr.entries.some((e) => !!e.levelId && removedLevelIds.has(e.levelId)))
                  ).length
                : 0;
            const ok =
                (statements === 0 && grades === 0) ||
                (await confirm({
                    title: t('rubricBuilder.tiered_remove_title'),
                    message: t('rubricBuilder.tiered_remove_message', { statements, grades }),
                }));
            if (!ok) return;
        }
        setTiered(next);
        if (next.bands === tiered.bands && removedTierIds.size === 0) return;
        setCriteria((c) =>
            c.map((x) => {
                const synced = syncBandLevels(x, next.bands);
                if (removedTierIds.size === 0) return synced;
                return {
                    ...synced,
                    levels: synced.levels.map((l) => ({
                        ...l,
                        subItems: l.subItems.filter((si) => !si.tierId || !removedTierIds.has(si.tierId)),
                    })),
                };
            })
        );
    }

    const canPasteCriterion = useCallback(() => loadCriterionClipboard() !== null, []);

    function pasteFromClipboard() {
        try {
            const source = loadCriterionClipboard();
            if (!source) return;
            const clone: RubricCriterion = {
                ...source,
                id: nanoid(),
                levels: source.levels.map((l) => ({
                    ...l,
                    id: nanoid(),
                    subItems: l.subItems.map((si) => ({ ...si, id: nanoid() })),
                })),
            };
            setCriteria((c) => [...c, tiered ? syncBandLevels(clone, tiered.bands) : clone]);
        } catch (e) {
            console.error('[rubric] paste criterion failed', e);
            showToast(t('toast.copy_paste_failed'), 'warning');
        }
    }
    // The card is memoized; a stable callback keeps pasting from re-rendering every card on each edit.
    const pasteRef = useRef(pasteFromClipboard);
    useEffect(() => {
        pasteRef.current = pasteFromClipboard;
    });
    const pasteCriterion = useCallback(() => pasteRef.current(), []);
    const updateCriterion = useCallback(
        (cid: string, patch: Partial<RubricCriterion>) =>
            setCriteria((c) => c.map((x) => (x.id === cid ? { ...x, ...patch } : x))),
        []
    );

    // ── Level operations ────────────────────────────────────────────────────────
    const addLevel = useCallback(
        (cid: string) =>
            setCriteria((c) =>
                c.map((x) => (x.id === cid ? { ...x, levels: [...x.levels, newLevel(0, 0, 'New Level')] } : x))
            ),
        []
    );
    const deleteLevel = useCallback(
        (cid: string, lid: string) => {
            const levels = criteriaRef.current.find((x) => x.id === cid)?.levels ?? [];
            const index = levels.findIndex((l) => l.id === lid);
            /* v8 ignore next -- delete buttons only render for existing levels */
            if (index < 0) return;
            const removed = levels[index];
            setCriteria((c) =>
                c.map((x) => (x.id === cid ? { ...x, levels: x.levels.filter((l) => l.id !== lid) } : x))
            );
            showToast(t('rubricBuilder.level_deleted', { label: removed.label }), 'info', {
                action: {
                    label: t('common.undo'),
                    onClick: () => {
                        if (!criteriaRef.current.some((x) => x.id === cid)) {
                            parkedLevels.current.push({ cid, index, level: removed });
                            return;
                        }
                        setCriteria((c) => c.map((x) => (x.id === cid ? insertLevel(x, index, removed) : x)));
                    },
                },
            });
        },
        [showToast, t]
    );
    const updateLevel = useCallback(
        (cid: string, lid: string, patch: Partial<RubricLevel>) =>
            setCriteria((c) =>
                c.map((x) =>
                    x.id === cid ? { ...x, levels: x.levels.map((l) => (l.id === lid ? { ...l, ...patch } : l)) } : x
                )
            ),
        []
    );

    // ── Sub-item operations ─────────────────────────────────────────────────────
    const setSubItems = useCallback((cid: string, lid: string, items: SubItem[]) => {
        setCriteria((c) =>
            c.map((x) =>
                x.id === cid ? { ...x, levels: x.levels.map((l) => (l.id === lid ? { ...l, subItems: items } : l)) } : x
            )
        );
    }, []);
    const moveSubItem = useCallback((cid: string, fromLid: string, sid: string, toLid: string) => {
        setCriteria((c) =>
            c.map((x) => {
                if (x.id !== cid) return x;
                const item = x.levels.find((l) => l.id === fromLid)?.subItems.find((s) => s.id === sid);
                /* v8 ignore next -- the move menu only lists sub-items that exist */
                if (!item) return x;
                return {
                    ...x,
                    levels: x.levels.map((l) =>
                        l.id === fromLid
                            ? { ...l, subItems: l.subItems.filter((s) => s.id !== sid) }
                            : l.id === toLid
                              ? { ...l, subItems: [...l.subItems, item] }
                              : l
                    ),
                };
            })
        );
    }, []);

    // ── Standards linking ───────────────────────────────────────────────────────
    function linkStandard(target: StandardTarget, std: LinkedStandard) {
        if (target.type === 'criterion') {
            setCriteria((c) =>
                c.map((x) => (x.id === target.cid ? { ...x, linkedStandards: [...(x.linkedStandards || []), std] } : x))
            );
        } /* v8 ignore start -- StandardTarget is a closed union ('criterion' | 'subitem') */ else if (
            target.type === 'subitem'
        ) {
            setCriteria((c) =>
                c.map((x) =>
                    x.id === target.cid
                        ? {
                              ...x,
                              levels: x.levels.map((l) =>
                                  l.id === target.lid
                                      ? {
                                            ...l,
                                            subItems: l.subItems.map((s) =>
                                                s.id === target.sid
                                                    ? { ...s, linkedStandards: [...(s.linkedStandards || []), std] }
                                                    : s
                                            ),
                                        }
                                      : l
                              ),
                          }
                        : x
                )
            );
        } /* v8 ignore end */
    }
    const unlinkStandard = useCallback((target: StandardTarget, stdIndex: number) => {
        if (target.type === 'criterion') {
            setCriteria((c) =>
                c.map((x) => {
                    if (x.id !== target.cid) return x;
                    /* v8 ignore next -- unlink is only offered when a linkedStandards array exists */
                    const newStandards = [...(x.linkedStandards || [])];
                    newStandards.splice(stdIndex, 1);
                    return { ...x, linkedStandards: newStandards };
                })
            );
        } /* v8 ignore start -- StandardTarget is a closed union ('criterion' | 'subitem') */ else if (
            target.type === 'subitem'
        ) {
            setCriteria((c) =>
                c.map((x) =>
                    x.id === target.cid
                        ? {
                              ...x,
                              levels: x.levels.map((l) =>
                                  l.id === target.lid
                                      ? {
                                            ...l,
                                            subItems: l.subItems.map((s) => {
                                                if (s.id !== target.sid) return s;
                                                /* v8 ignore next -- unlink is only offered when a linkedStandards array exists */
                                                const newStandards = [...(s.linkedStandards || [])];
                                                newStandards.splice(stdIndex, 1);
                                                return { ...s, linkedStandards: newStandards };
                                            }),
                                        }
                                      : l
                              ),
                          }
                        : x
                )
            );
        } /* v8 ignore end */
    }, []);

    // Legacy support for removing the single linkedStandard if it exists
    const unlinkLegacyStandard = useCallback((cid: string) => {
        setCriteria((c) =>
            c.map((x) => {
                if (x.id !== cid) return x;
                const { linkedStandard: _linkedStandard, ...rest } = x;
                return rest;
            })
        );
    }, []);

    // ── CEFR descriptor operations ──────────────────────────────────────────────
    function addCefrDescriptor(cid: string, descriptor: LinkedCefrDescriptor) {
        setCriteria((c) =>
            c.map((x) => (x.id === cid ? { ...x, cefrDescriptors: [...(x.cefrDescriptors || []), descriptor] } : x))
        );
    }
    const removeCefrDescriptor = useCallback((cid: string, descriptorId: string) => {
        setCriteria((c) =>
            c.map((x) =>
                x.id === cid
                    ? {
                          ...x,
                          /* v8 ignore next -- the remove button only renders when cefrDescriptors is non-empty */
                          cefrDescriptors: (x.cefrDescriptors || []).filter((d) => d.descriptorId !== descriptorId),
                      }
                    : x
            )
        );
    }, []);

    function addFrameworkDescriptor(cid: string, descriptor: LinkedFrameworkDescriptor) {
        setCriteria((c) =>
            c.map((x) =>
                x.id === cid ? { ...x, frameworkDescriptors: [...(x.frameworkDescriptors || []), descriptor] } : x
            )
        );
    }
    const removeFrameworkDescriptor = useCallback((cid: string, descriptorId: string) => {
        setCriteria((c) =>
            c.map((x) =>
                x.id === cid
                    ? {
                          ...x,
                          /* v8 ignore next -- the remove button only renders when frameworkDescriptors is non-empty */
                          frameworkDescriptors: (x.frameworkDescriptors || []).filter(
                              (d) => d.descriptorId !== descriptorId
                          ),
                      }
                    : x
            )
        );
    }, []);

    // ── Sub-item descriptor operations (#1002: informational links, no aggregation) ──
    function patchSubItem(target: Extract<StandardTarget, { type: 'subitem' }>, patch: (si: SubItem) => SubItem) {
        setCriteria((c) =>
            c.map((x) =>
                x.id === target.cid
                    ? {
                          ...x,
                          levels: x.levels.map((l) =>
                              l.id === target.lid
                                  ? {
                                        ...l,
                                        subItems: l.subItems.map((s) => (s.id === target.sid ? patch(s) : s)),
                                    }
                                  : l
                          ),
                      }
                    : x
            )
        );
    }
    function addSubItemCefrDescriptor(
        target: Extract<StandardTarget, { type: 'subitem' }>,
        descriptor: LinkedCefrDescriptor
    ) {
        patchSubItem(target, (si) => ({
            ...si,
            cefrDescriptors: [...(si.cefrDescriptors || []), descriptor],
        }));
    }
    function addSubItemFrameworkDescriptor(
        target: Extract<StandardTarget, { type: 'subitem' }>,
        descriptor: LinkedFrameworkDescriptor
    ) {
        patchSubItem(target, (si) => ({
            ...si,
            frameworkDescriptors: [...(si.frameworkDescriptors || []), descriptor],
        }));
    }
    const removeSubItemCefrDescriptor = useCallback(
        (target: Extract<StandardTarget, { type: 'subitem' }>, descriptorId: string) => {
            patchSubItem(target, (si) => ({
                ...si,
                /* v8 ignore next -- the remove button only renders when cefrDescriptors is non-empty */
                cefrDescriptors: (si.cefrDescriptors || []).filter((d) => d.descriptorId !== descriptorId),
            }));
        },
        []
    );
    const removeSubItemFrameworkDescriptor = useCallback(
        (target: Extract<StandardTarget, { type: 'subitem' }>, descriptorId: string) => {
            patchSubItem(target, (si) => ({
                ...si,
                /* v8 ignore next -- the remove button only renders when frameworkDescriptors is non-empty */
                frameworkDescriptors: (si.frameworkDescriptors || []).filter((d) => d.descriptorId !== descriptorId),
            }));
        },
        []
    );

    return (
        <>
            <PageTour
                steps={rubricTourSteps}
                run={tourRun}
                onFinish={() => setTourRun(false)}
                onStartRequest={() => setTourRun(true)}
                tourId="rubricbuilder"
            />
            {groupGradeOpen && existing && (
                <GroupGradeModal
                    rubric={existing}
                    students={
                        settings.activeClassId
                            ? students.filter((s) => s.classId === settings.activeClassId && !s.archivedAt)
                            : students.filter((s) => !s.archivedAt)
                    }
                    classes={classes}
                    studentRubrics={studentRubrics}
                    showClassNames={!settings.activeClassId}
                    onClose={() => setGroupGradeOpen(false)}
                    onStart={(studentIds, groupName) => {
                        const srs = createGroupStudentRubrics(
                            existing.id,
                            studentIds,
                            groupName.trim() || undefined,
                            existing.criteria
                        );
                        setGroupGradeOpen(false);
                        if (srs[0]) navigate(gradeStudentPath(existing.id, srs[0].studentId, herePath));
                    }}
                />
            )}
            <Topbar
                title={id ? t('rubricBuilder.edit_rubric') : t('rubricBuilder.new_rubric')}
                actions={
                    <>
                        <button className="btn btn-ghost btn-sm" onClick={() => navigate('/rubrics')}>
                            <ArrowLeft size={15} /> {t('rubricBuilder.action_back')}
                        </button>
                        {/* Grading and data surfaces for this rubric, linked from where it is edited
                            so the rubric never has to be picked again downstream. */}
                        {existing && !readOnly && (
                            <>
                                <Link to={`/rubrics/${existing.id}/grade`} className="btn btn-secondary btn-sm">
                                    <ListChecks size={15} /> {t('rubricQueue.title_short')}
                                </Link>
                                <button className="btn btn-secondary btn-sm" onClick={() => setGroupGradeOpen(true)}>
                                    <UsersRound size={15} /> {t('rubricList.action_group_grade')}
                                </button>
                                <Link to={`/rubrics/${existing.id}/peer-review`} className="btn btn-ghost btn-sm">
                                    <UserRoundCheck size={15} /> {t('rubricList.action_peer_review')}
                                </Link>
                                <Link
                                    to={`/statistics?rubric=${existing.id}${settings.activeClassId ? `&class=${settings.activeClassId}` : ''}`}
                                    className="btn btn-ghost btn-sm"
                                >
                                    <BarChart3 size={15} /> {t('rubricList.action_statistics')}
                                </Link>
                                <Link
                                    to={`/export?rubric=${existing.id}${settings.activeClassId ? `&class=${settings.activeClassId}` : ''}`}
                                    className="btn btn-ghost btn-sm"
                                >
                                    <Download size={15} /> {t('rubricList.action_export')}
                                </Link>
                            </>
                        )}
                        {/* Leading the toolbar keeps Save on screen: the action strip scrolls and narrower
                            windows hide its trailing buttons first. */}
                        <button
                            data-tour="rb-save"
                            className="btn btn-primary btn-sm"
                            onClick={handleSave}
                            disabled={readOnly}
                            title={readOnly ? t('sharing.view_only') : undefined}
                        >
                            <Save size={15} />{' '}
                            {saved && !isDirty ? t('rubricBuilder.action_saved') : t('rubricBuilder.action_save')}
                        </button>
                        {/* F34: persistent dirty state — isDirty wins over the 2s Saved flash so a
                            new edit never reads as saved. */}
                        {isDirty && !readOnly && (
                            <span
                                role="status"
                                className="text-muted"
                                style={{ fontSize: '0.78rem', whiteSpace: 'nowrap' }}
                            >
                                • {t('rubricBuilder.unsaved_badge')}
                            </span>
                        )}
                        {!tiered && (
                            <div
                                data-tour="rb-view-modes"
                                style={{
                                    display: 'flex',
                                    background: 'var(--bg-elevated)',
                                    border: '1px solid var(--border)',
                                    borderRadius: 8,
                                    padding: 2,
                                    marginRight: 8,
                                }}
                            >
                                <button
                                    className={`btn btn-sm ${viewMode === 'form' ? 'btn-secondary' : 'btn-ghost'}`}
                                    onClick={() => setViewMode('form')}
                                    style={{ border: 'none' }}
                                >
                                    {t('rubricBuilder.action_form_view')}
                                </button>
                                <button
                                    className={`btn btn-sm ${viewMode === 'designer' ? 'btn-secondary' : 'btn-ghost'}`}
                                    onClick={() => setViewMode('designer')}
                                    style={{ border: 'none' }}
                                >
                                    {t('rubricBuilder.action_designer_view')}
                                </button>
                            </div>
                        )}
                        <button className="btn btn-secondary btn-sm" onClick={() => setShowFormat(!showFormat)}>
                            <Settings size={15} /> {t('rubricBuilder.action_format')}
                        </button>
                        <button className="btn btn-secondary btn-sm" onClick={() => setShowPreview(!showPreview)}>
                            <Eye size={15} /> {t('rubricBuilder.action_preview')}
                        </button>
                        <button
                            ref={exportBtnRef}
                            className="btn btn-secondary btn-sm"
                            onClick={() => setShowExportMenu(!showExportMenu)}
                            aria-haspopup="menu"
                            aria-expanded={showExportMenu}
                        >
                            <FileDown size={15} /> {t('rubricBuilder.action_export')}
                        </button>
                        <DropdownMenu
                            open={showExportMenu}
                            onClose={closeExportMenu}
                            anchorRef={exportBtnRef}
                            ariaLabel={t('rubricBuilder.action_export')}
                        >
                            <button
                                role="menuitem"
                                className="btn btn-ghost btn-sm"
                                style={{ justifyContent: 'flex-start' }}
                                onClick={() => handleExport('pdf')}
                            >
                                <FileText size={14} /> {t('rubricBuilder.action_export_pdf')}
                            </button>
                            <button
                                role="menuitem"
                                className="btn btn-ghost btn-sm"
                                style={{ justifyContent: 'flex-start' }}
                                onClick={() => handleExport('docx')}
                            >
                                <FileText size={14} /> {t('rubricBuilder.action_export_docx')}
                            </button>
                            <button
                                role="menuitem"
                                className="btn btn-ghost btn-sm"
                                style={{ justifyContent: 'flex-start' }}
                                onClick={() => handleExport('json')}
                            >
                                <FileText size={14} /> {t('rubricBuilder.action_download_json')}
                            </button>
                            <button
                                role="menuitem"
                                className="btn btn-ghost btn-sm"
                                style={{ justifyContent: 'flex-start' }}
                                onClick={() => {
                                    setShowExportMenu(false);
                                    void handlePrint();
                                }}
                            >
                                <Printer size={14} /> {t('rubricBuilder.action_print')}
                            </button>
                            <hr
                                role="separator"
                                style={{
                                    margin: '4px 0',
                                    border: 'none',
                                    borderTop: '1px solid var(--border)',
                                }}
                            />
                            <button
                                role="menuitem"
                                className="btn btn-ghost btn-sm"
                                style={{ justifyContent: 'flex-start' }}
                                onClick={() => {
                                    setShowExportMenu(false);
                                    handleSaveAsTemplate();
                                }}
                            >
                                <Layers size={14} /> {t('rubricBuilder.action_save_as_template')}
                            </button>
                        </DropdownMenu>
                        {id && !shared && (
                            <button
                                className="btn btn-secondary btn-sm"
                                onClick={() => setShowVersionHistory((p) => !p)}
                                title={t('rubricBuilder.version_history')}
                            >
                                <Clock size={15} /> {t('rubricBuilder.version_history')}
                            </button>
                        )}
                        <button
                            className="btn btn-ghost btn-sm"
                            onClick={() => {
                                if (viewMode !== 'form') setViewMode('form');
                                setTourRun(true);
                            }}
                        >
                            {t('tutorial.rb_tour_button')}
                        </button>
                    </>
                }
            />
            <div className="page-content fade-in">
                {shared && (
                    <SharedMaterialBanner
                        ownerName={shared.ownerName}
                        access={shared.access}
                        onDuplicate={duplicateShared}
                    />
                )}
                <div
                    className="rubric-builder-layout"
                    style={{
                        display: 'grid',
                        gridTemplateColumns: showFormat ? 'minmax(0, 1fr) 300px' : 'minmax(0, 1fr)',
                        gap: 24,
                        alignItems: 'start',
                    }}
                >
                    <div style={{ display: viewMode === 'form' ? 'block' : 'none' }}>
                        {/* Rubric Meta */}
                        <div className="card" style={{ marginBottom: 20 }}>
                            <h2 className="card-heading" style={{ marginBottom: 16 }}>
                                {t('rubricBuilder.section_rubric_details')}
                            </h2>
                            <div data-tour="rb-meta" className="grid-2" style={{ gap: 12 }}>
                                <div className="form-group">
                                    <label htmlFor="rb-name">{t('rubricBuilder.name_label')}</label>
                                    <input
                                        id="rb-name"
                                        type="text"
                                        value={name}
                                        onChange={(e) => {
                                            setName(e.target.value);
                                            if (nameError) setNameError('');
                                        }}
                                        placeholder={t('rubricBuilder.placeholder_name')}
                                        className={nameError ? 'input-error' : undefined}
                                        aria-describedby={nameError ? 'name-error' : undefined}
                                    />
                                    {nameError && (
                                        <span id="name-error" className="field-error" role="alert">
                                            {nameError}
                                        </span>
                                    )}
                                </div>
                                <div className="form-group">
                                    <label htmlFor="rb-subject">{t('rubricBuilder.label_subject')}</label>
                                    <input
                                        id="rb-subject"
                                        type="text"
                                        value={subject}
                                        onChange={(e) => setSubject(e.target.value)}
                                        placeholder={t('rubricBuilder.placeholder_subject')}
                                    />
                                </div>
                            </div>
                            <div className="form-group" style={{ marginTop: 12 }}>
                                <label htmlFor="rb-description">{t('rubricBuilder.label_description')}</label>
                                <textarea
                                    id="rb-description"
                                    value={description}
                                    onChange={(e) => setDescription(e.target.value)}
                                    placeholder={t('rubricBuilder.placeholder_description')}
                                    rows={2}
                                />
                            </div>
                            <div className="grid-2" style={{ gap: 12, marginTop: 12 }}>
                                <div className="form-group">
                                    <label>{t('rubricBuilder.label_grade_scale')}</label>
                                    <select
                                        aria-label={t('rubricBuilder.label_grade_scale')}
                                        value={gradeScaleId}
                                        onChange={(e) => setGradeScaleId(e.target.value)}
                                    >
                                        <option value="none">{t('rubricBuilder.grade_scale_none')}</option>
                                        {gradeScales.map((gs) => (
                                            <option key={gs.id} value={gs.id}>
                                                {gs.name}
                                            </option>
                                        ))}
                                    </select>
                                    <Link
                                        to={teachingSettingsPath('gradeScales')}
                                        className="text-xs"
                                        style={{ display: 'inline-block', marginTop: 6, color: 'var(--accent-text)' }}
                                    >
                                        {t('rubricBuilder.manage_grade_scales')}
                                    </Link>
                                </div>
                            </div>

                            {/* ── Rubric type ── */}
                            <div
                                style={{
                                    background: 'var(--bg-elevated)',
                                    borderRadius: 10,
                                    padding: 16,
                                    marginTop: 16,
                                    border: '1px solid var(--border)',
                                }}
                            >
                                <h3
                                    style={{
                                        margin: '0 0 6px',
                                        fontSize: '0.9rem',
                                        fontWeight: 700,
                                        color: 'var(--text)',
                                    }}
                                >
                                    {t('rubricBuilder.rubric_type_label')}
                                </h3>
                                <div
                                    role="radiogroup"
                                    aria-label={t('rubricBuilder.rubric_type_label')}
                                    style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}
                                >
                                    {([false, true] as const).map((isTiered) => (
                                        <label
                                            key={String(isTiered)}
                                            style={{
                                                display: 'flex',
                                                alignItems: 'center',
                                                gap: 6,
                                                cursor: 'pointer',
                                                textTransform: 'none',
                                                letterSpacing: 'normal',
                                                color: 'var(--text)',
                                                fontWeight: !!tiered === isTiered ? 600 : 400,
                                            }}
                                        >
                                            <input
                                                type="radio"
                                                name="rubricType"
                                                checked={!!tiered === isTiered}
                                                onChange={() => void switchRubricType(isTiered)}
                                            />
                                            {t(
                                                isTiered
                                                    ? 'rubricBuilder.rubric_type_tiered'
                                                    : 'rubricBuilder.rubric_type_standard'
                                            )}
                                        </label>
                                    ))}
                                </div>
                                <p className="text-xs text-muted" style={{ margin: '6px 0 0' }}>
                                    {t(
                                        tiered
                                            ? 'rubricBuilder.rubric_type_tiered_help'
                                            : 'rubricBuilder.rubric_type_standard_help'
                                    )}
                                </p>
                                {tiered && (
                                    <TieredConfigPanel
                                        config={tiered}
                                        onChange={(next) => void changeTieredConfig(next)}
                                        defaultCollapsed={tieredPanelDefaultCollapsed}
                                    />
                                )}
                            </div>
                            {/* ── Scoring mode ── */}
                            {tiered ? (
                                <p className="text-xs text-muted" style={{ marginTop: 8 }}>
                                    {t('rubricBuilder.tiered_scoring_note')}
                                </p>
                            ) : (
                                <div
                                    data-tour="rb-scoring-mode"
                                    style={{
                                        background: 'var(--bg-elevated)',
                                        borderRadius: 10,
                                        padding: 16,
                                        marginTop: 16,
                                        border: '1px solid var(--border)',
                                    }}
                                >
                                    <h3
                                        style={{
                                            margin: '0 0 12px',
                                            fontSize: '0.9rem',
                                            fontWeight: 700,
                                            color: 'var(--text)',
                                        }}
                                    >
                                        {t('rubricBuilder.label_scoring_mode')}
                                    </h3>
                                    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                                        {(['weighted-percentage', 'total-points', 'single-point'] as ScoringMode[]).map(
                                            (mode) => (
                                                <label
                                                    key={mode}
                                                    style={{
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                        gap: 8,
                                                        cursor: 'pointer',
                                                        textTransform: 'none',
                                                        letterSpacing: 0,
                                                        fontWeight: scoringMode === mode ? 600 : 400,
                                                    }}
                                                >
                                                    <input
                                                        type="radio"
                                                        name="scoringMode"
                                                        value={mode}
                                                        checked={scoringMode === mode}
                                                        onChange={() => setScoringMode(mode)}
                                                    />
                                                    {mode === 'weighted-percentage'
                                                        ? t('rubricBuilder.mode_weighted')
                                                        : mode === 'total-points'
                                                          ? t('rubricBuilder.mode_total_points')
                                                          : t('rubricBuilder.mode_single_point')}
                                                </label>
                                            )
                                        )}
                                    </div>
                                    {scoringMode === 'total-points' && (
                                        <div className="form-group" style={{ marginTop: 12, maxWidth: 200 }}>
                                            <label>{t('rubricBuilder.label_total_max_points')}</label>
                                            <input
                                                type="number"
                                                min={1}
                                                value={totalMaxPoints}
                                                onChange={(e) => setTotalMaxPoints(Number(e.target.value))}
                                                placeholder={t('rubricBuilder.total_points_placeholder')}
                                            />
                                            <div className="text-xs text-muted" style={{ marginTop: 4 }}>
                                                {t('rubricBuilder.total_points_formula', { max: totalMaxPoints })}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* ── CEFR / ERK ── */}
                            <div
                                style={{
                                    background: 'var(--bg-elevated)',
                                    borderRadius: 10,
                                    padding: 16,
                                    marginTop: 16,
                                    border: '1px solid var(--border)',
                                }}
                            >
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                                    <BookOpen size={15} style={{ color: 'var(--accent-text)' }} />
                                    <h3
                                        style={{
                                            margin: 0,
                                            fontSize: '0.9rem',
                                            fontWeight: 700,
                                            color: 'var(--text)',
                                        }}
                                    >
                                        {t('cefr.rubric_section_title')}
                                    </h3>
                                    <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 4 }}>
                                        {t('cefr.rubric_section_subtitle')}
                                    </span>
                                </div>
                                <div className="grid-2" style={{ gap: 12 }}>
                                    <div className="form-group">
                                        <label>{t('cefr.target_level_label')}</label>
                                        <select
                                            aria-label={t('cefr.target_level_label')}
                                            value={cefrTargetLevel}
                                            onChange={(e) => setCefrTargetLevel(e.target.value as CefrLevel | '')}
                                        >
                                            <option value="">{t('cefr.no_level')}</option>
                                            {CEFR_LEVELS.map((lvl) => (
                                                <option key={lvl} value={lvl}>
                                                    {lvl} – {t(`cefr.level_${lvl}`)}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                    <div className="form-group">
                                        <label>{t('cefr.skill_label')}</label>
                                        <select
                                            aria-label={t('cefr.skill_label')}
                                            value={cefrSkill}
                                            onChange={(e) => setCefrSkill(e.target.value as CefrSkill | '')}
                                        >
                                            <option value="">{t('cefr.no_skill')}</option>
                                            {CEFR_SKILLS.map((skill) => (
                                                <option key={skill} value={skill}>
                                                    {
                                                        CEFR_SKILL_LABELS[skill][
                                                            i18n.language.startsWith('nl') ? 'nl' : 'en'
                                                        ]
                                                    }
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                </div>
                                {cefrTargetLevel && (
                                    <>
                                        <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
                                            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                                                {t('cefr.target_label')}:
                                            </span>
                                            <span
                                                style={{
                                                    background: legibleFillFor(
                                                        CEFR_LEVEL_COLORS[cefrTargetLevel as CefrLevel]
                                                    ),
                                                    color: accentLabelFor(
                                                        legibleFillFor(CEFR_LEVEL_COLORS[cefrTargetLevel as CefrLevel])
                                                    ),
                                                    borderRadius: 5,
                                                    padding: '2px 10px',
                                                    fontSize: 13,
                                                    fontWeight: 700,
                                                }}
                                            >
                                                {cefrTargetLevel}
                                            </span>
                                            {cefrSkill && (
                                                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                                                    ·{' '}
                                                    {
                                                        CEFR_SKILL_LABELS[cefrSkill as CefrSkill][
                                                            i18n.language.startsWith('nl') ? 'nl' : 'en'
                                                        ]
                                                    }
                                                </span>
                                            )}
                                        </div>
                                        <div className="form-group" style={{ marginTop: 12 }}>
                                            <label style={{ fontSize: '0.85rem' }}>
                                                {t('cefr.achieve_threshold_label')}
                                            </label>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                                <input
                                                    type="number"
                                                    min={1}
                                                    max={100}
                                                    aria-label={t('cefr.achieve_threshold_label')}
                                                    value={cefrAchieveThreshold}
                                                    onChange={(e) =>
                                                        setCefrAchieveThreshold(
                                                            Math.min(100, Math.max(1, Number(e.target.value)))
                                                        )
                                                    }
                                                    style={{ maxWidth: 80 }}
                                                />
                                                <span className="text-muted text-xs">%</span>
                                            </div>
                                            <div className="text-muted text-xs" style={{ marginTop: 4 }}>
                                                {t('cefr.achieve_threshold_help')}
                                            </div>
                                        </div>
                                    </>
                                )}
                            </div>
                        </div>

                        {/* Vocabulary List */}
                        <div
                            style={{
                                background: 'var(--bg-elevated)',
                                borderRadius: 10,
                                padding: 16,
                                marginTop: 16,
                                border: '1px solid var(--border)',
                            }}
                        >
                            <div
                                style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}
                                onClick={() => setShowVocabulary((v) => !v)}
                            >
                                <BookOpen size={15} style={{ color: 'var(--accent-text)' }} />
                                <h3
                                    style={{
                                        margin: 0,
                                        fontSize: '0.9rem',
                                        fontWeight: 700,
                                        color: 'var(--text)',
                                        flex: 1,
                                    }}
                                >
                                    {t('vocabulary.section_title', 'Vocabulary & Grammar List')}
                                    {existing?.vocabularyItems?.length ? (
                                        <span
                                            style={{
                                                marginLeft: 8,
                                                fontSize: 11,
                                                color: 'var(--text-muted)',
                                                fontWeight: 400,
                                            }}
                                        >
                                            {existing.vocabularyItems.length} {t('vocabulary.items', 'items')}
                                        </span>
                                    ) : null}
                                </h3>
                                <ChevronDown
                                    size={15}
                                    style={{
                                        transform: showVocabulary ? 'rotate(180deg)' : 'none',
                                        transition: 'transform 0.2s',
                                        color: 'var(--text-muted)',
                                    }}
                                />
                            </div>
                            {showVocabulary && shared && (
                                <p className="text-xs text-muted" style={{ marginTop: 12 }}>
                                    {t('sharing.vocabulary_owner_only')}
                                </p>
                            )}
                            {showVocabulary && id && !shared && (
                                <div style={{ marginTop: 16 }}>
                                    <p className="text-xs text-muted" style={{ marginBottom: 14 }}>
                                        {t(
                                            'vocabulary.section_help',
                                            'Add words, phrases, or grammar structures to detect when analysing student documents. Link items to rubric criteria to auto-check them during grading.'
                                        )}
                                    </p>
                                    <VocabularyListEditor
                                        rubricId={id}
                                        items={existing?.vocabularyItems ?? []}
                                        criteria={criteria}
                                        onAdd={(item) => addVocabularyItem(id, item)}
                                        onUpdate={(item) => updateVocabularyItem(id, item)}
                                        onDelete={(itemId) => deleteVocabularyItem(id, itemId)}
                                        onDeleteMultiple={(itemIds) => deleteVocabularyItems(id, itemIds)}
                                    />
                                </div>
                            )}
                            {showVocabulary && !id && (
                                <p className="text-xs text-muted" style={{ marginTop: 12 }}>
                                    {t('vocabulary.save_first', 'Save the rubric first to manage vocabulary items.')}
                                </p>
                            )}
                        </div>

                        {/* Weight running total (weighted-percentage mode only) */}
                        {scoringMode === 'weighted-percentage' &&
                            !tiered &&
                            criteria.length > 0 &&
                            (() => {
                                const totalWeight = criteria.reduce((sum, c) => sum + (c.weight || 0), 0);
                                const ok = totalWeight >= 98 && totalWeight <= 102;
                                const warn = !ok && totalWeight >= 85 && totalWeight <= 115;
                                const color = ok
                                    ? 'var(--green-text)'
                                    : warn
                                      ? 'var(--yellow-text)'
                                      : 'var(--red-text)';
                                return (
                                    <div
                                        style={{
                                            display: 'flex',
                                            flexWrap: 'wrap',
                                            alignItems: 'center',
                                            gap: 8,
                                            padding: '6px 12px',
                                            borderRadius: 8,
                                            background: ok
                                                ? 'color-mix(in srgb, var(--green) 10%, transparent)'
                                                : 'color-mix(in srgb, var(--yellow) 10%, transparent)',
                                            border: `1px solid ${color}40`,
                                            marginTop: 16,
                                            marginBottom: 4,
                                            fontSize: '0.82rem',
                                        }}
                                    >
                                        <span style={{ color: 'var(--text-muted)' }}>
                                            {t('rubricBuilder.weight_total_label', 'Total weight:')}
                                        </span>
                                        <span style={{ fontWeight: 700, color }}>{totalWeight}%</span>
                                        {!ok && (
                                            <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>
                                                {t('rubricBuilder.weight_total_hint', '(should be 100%)')}
                                            </span>
                                        )}
                                        <button
                                            className="btn btn-ghost btn-sm"
                                            style={{
                                                marginLeft: 'auto',
                                                fontSize: '0.75rem',
                                                color: 'var(--accent-text)',
                                            }}
                                            onClick={() => setCriteria(distributeWeights)}
                                            title={t('rubricBuilder.weight_distribute_evenly', 'Distribute evenly')}
                                        >
                                            {t('rubricBuilder.weight_distribute_evenly', 'Distribute evenly')}
                                        </button>
                                    </div>
                                );
                            })()}

                        {/* Total points scores the raw marks against the configured maximum and ignores
                            the per-criterion weights, so say so where the weights are edited (#681). */}
                        {scoringMode === 'total-points' && criteria.length > 0 && (
                            <div
                                className="text-xs text-muted"
                                data-testid="weights-ignored-hint"
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 8,
                                    padding: '6px 12px',
                                    borderRadius: 8,
                                    background: 'var(--bg-elevated)',
                                    border: '1px dashed var(--border)',
                                    marginTop: 16,
                                    marginBottom: 4,
                                }}
                            >
                                <Info size={14} aria-hidden="true" />
                                {t('rubricBuilder.weights_ignored_total_points')}
                            </div>
                        )}

                        {/* Criteria */}
                        <div
                            data-tour="rb-criteria-section"
                            style={{
                                display: 'flex',
                                flexWrap: 'wrap',
                                gap: 8,
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                marginBottom: 14,
                                marginTop: 20,
                            }}
                        >
                            <h2>{t('rubricBuilder.label_criterion')}</h2>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                                {criteria.length > 1 &&
                                    (collapsedCriteria.size === criteria.length ? (
                                        <button
                                            className="btn btn-ghost btn-sm"
                                            onClick={() => setCollapsedCriteria(new Set())}
                                        >
                                            {t('rubricBuilder.action_expand_all')}
                                        </button>
                                    ) : (
                                        <button
                                            className="btn btn-ghost btn-sm"
                                            onClick={() => setCollapsedCriteria(new Set(criteria.map((c) => c.id)))}
                                        >
                                            {t('rubricBuilder.action_collapse_all')}
                                        </button>
                                    ))}
                                {scoringMode !== 'single-point' &&
                                    criteria.some((c) => subItemMode(c) !== 'checklist') && (
                                        <button
                                            className="btn btn-ghost btn-sm"
                                            onClick={setAllToChecklist}
                                            title={t('rubricBuilder.action_all_checklist_title')}
                                        >
                                            <ListChecks size={14} /> {t('rubricBuilder.action_all_checklist')}
                                        </button>
                                    )}
                                {(cefrSkill === 'speaking_production' || cefrSkill === 'speaking_interaction') && (
                                    <button
                                        className="btn btn-secondary btn-sm"
                                        onClick={async () => {
                                            const ok =
                                                criteria.length === 0 ||
                                                (await confirm({
                                                    title: t('rubricBuilder.insert_speaking_confirm_title'),
                                                    message: t('rubricBuilder.insert_speaking_confirm'),
                                                }));
                                            if (ok) {
                                                const dims = getSpeakingDimensions('');
                                                /* v8 ignore next -- both ternary branches are identical */
                                                setCriteria(criteria.length > 0 ? dims : dims);
                                            }
                                        }}
                                    >
                                        <BookOpen size={14} /> {t('rubricBuilder.insert_speaking_dims')}
                                    </button>
                                )}
                                <button
                                    className="btn btn-secondary btn-sm"
                                    onClick={pasteFromClipboard}
                                    title={t('rubricBuilder.action_paste_criterion')}
                                >
                                    <Plus size={15} /> {t('rubricBuilder.action_paste_criterion')}
                                </button>
                                <button className="btn btn-primary btn-sm" onClick={appendCriterion}>
                                    <Plus size={15} />{' '}
                                    {t('rubricBuilder.action_add_first_criterion').replace('First ', '')}
                                </button>
                            </div>
                        </div>

                        <DragDropContext onDragEnd={onDragEnd}>
                            <Droppable droppableId="criteria">
                                {(provided) => (
                                    <div {...provided.droppableProps} ref={provided.innerRef}>
                                        {criteria.map((criterion, cIdx) => (
                                            <CriterionCard
                                                key={criterion.id}
                                                criterion={criterion}
                                                cIdx={cIdx}
                                                isFirst={cIdx === 0}
                                                isLast={cIdx === criteria.length - 1}
                                                collapsed={collapsedCriteria.has(criterion.id)}
                                                scoringMode={scoringMode}
                                                onMoveCriterion={moveCriterion}
                                                onDuplicateCriterion={duplicateCriterion}
                                                onDeleteCriterion={deleteCriterion}
                                                onUpdateCriterion={updateCriterion}
                                                onAddLevel={addLevel}
                                                onDeleteLevel={deleteLevel}
                                                onUpdateLevel={updateLevel}
                                                onSetSubItems={setSubItems}
                                                onMoveSubItem={moveSubItem}
                                                onToggleCollapse={toggleCollapseCriterion}
                                                onPickStandard={setPickingStandardFor}
                                                onPickCefr={setPickingCefrFor}
                                                onPickSubItemDescriptor={setPickingDescriptorForSubitem}
                                                onRemoveSubItemCefrDescriptor={removeSubItemCefrDescriptor}
                                                onRemoveSubItemFrameworkDescriptor={removeSubItemFrameworkDescriptor}
                                                onUnlinkStandard={unlinkStandard}
                                                onUnlinkLegacyStandard={unlinkLegacyStandard}
                                                onRemoveCefrDescriptor={removeCefrDescriptor}
                                                onRemoveFrameworkDescriptor={removeFrameworkDescriptor}
                                                onPasteCriterion={pasteCriterion}
                                                canPasteCriterion={canPasteCriterion}
                                                tiered={tiered}
                                            />
                                        ))}
                                        {provided.placeholder}
                                    </div>
                                )}
                            </Droppable>
                        </DragDropContext>

                        {criteria.length === 0 && (
                            <EmptyState
                                description={t('rubricBuilder.empty_state_criteria')}
                                action={{
                                    label: t('rubricBuilder.action_add_first_criterion'),
                                    icon: Plus,
                                    onClick: appendCriterion,
                                }}
                            />
                        )}
                    </div>

                    {/* Designer View */}
                    {viewMode === 'designer' && (
                        <div style={{ overflowX: 'auto', paddingBottom: 24 }}>
                            <RubricWysiwygEditor
                                name={name}
                                setName={setName}
                                criteria={criteria}
                                format={format}
                                updateCriterion={updateCriterion}
                                updateLevel={updateLevel}
                                addCriterion={appendCriterion}
                                criteriaSetter={setCriteria}
                                deleteCriterion={deleteCriterion}
                                totalMaxPoints={totalMaxPoints}
                                scoringMode={scoringMode}
                                onShowMarkdownHint={() => setShowMarkdownHint(true)}
                            />
                        </div>
                    )}

                    {/* Format Panel */}
                    {showFormat && (
                        <div className="card no-print" style={{ height: 'fit-content', position: 'sticky', top: 0 }}>
                            <h2 style={{ marginBottom: 16 }}>{t('rubricBuilder.format_title')}</h2>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                                {(
                                    [
                                        {
                                            label: t('rubricBuilder.format_criterion_width'),
                                            key: 'criterionColWidth',
                                            min: 120,
                                            max: 400,
                                        },
                                        {
                                            label: t('rubricBuilder.format_level_width'),
                                            key: 'levelColWidth',
                                            min: 100,
                                            max: 400,
                                        },
                                        {
                                            label: t('rubricBuilder.format_font_size'),
                                            key: 'fontSize',
                                            min: 10,
                                            max: 20,
                                        },
                                    ] as {
                                        label: string;
                                        key: 'criterionColWidth' | 'levelColWidth' | 'fontSize';
                                        min: number;
                                        max: number;
                                    }[]
                                ).map(({ label, key, min, max }) => (
                                    <div className="form-group" key={key}>
                                        <label htmlFor={`rb-format-${key}`}>{label}</label>
                                        <input
                                            id={`rb-format-${key}`}
                                            type="number"
                                            value={format[key]}
                                            min={min}
                                            max={max}
                                            onChange={(e) =>
                                                setFormat((f) => ({ ...f, [key]: Number(e.target.value) }))
                                            }
                                        />
                                    </div>
                                ))}
                                {(
                                    [
                                        { label: t('rubricBuilder.format_header_bg'), key: 'headerColor' },
                                        { label: t('rubricBuilder.format_header_text'), key: 'headerTextColor' },
                                        { label: t('rubricBuilder.format_accent_color'), key: 'accentColor' },
                                    ] as {
                                        label: string;
                                        key: 'headerColor' | 'headerTextColor' | 'accentColor';
                                    }[]
                                ).map(({ label, key }) => (
                                    <div className="form-group" key={key}>
                                        <label htmlFor={`rb-format-${key}`}>{label}</label>
                                        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                                            <input
                                                type="color"
                                                aria-label={label}
                                                value={format[key]}
                                                onChange={(e) => setFormat((f) => ({ ...f, [key]: e.target.value }))}
                                                style={{
                                                    width: 40,
                                                    height: 36,
                                                    padding: 2,
                                                    border: '1px solid var(--border)',
                                                    borderRadius: 6,
                                                }}
                                            />
                                            <input
                                                id={`rb-format-${key}`}
                                                type="text"
                                                value={format[key]}
                                                onChange={(e) => setFormat((f) => ({ ...f, [key]: e.target.value }))}
                                                style={{ flex: 1 }}
                                            />
                                        </div>
                                    </div>
                                ))}
                                <div className="form-group">
                                    <label htmlFor="rb-format-font">{t('rubricBuilder.format_font_family')}</label>
                                    <select
                                        id="rb-format-font"
                                        value={format.fontFamily}
                                        onChange={(e) => setFormat((f) => ({ ...f, fontFamily: e.target.value }))}
                                    >
                                        <option value="Inter, system-ui, sans-serif">Sans Serif (Inter)</option>
                                        <option value="Arial, Helvetica, sans-serif">Arial</option>
                                        <option value='"Times New Roman", Times, serif'>Times New Roman</option>
                                        <option value="Georgia, serif">Georgia</option>
                                        <option value='"Courier New", Courier, monospace'>Monospace (Courier)</option>
                                        <option value="'Playfair Display', Georgia, serif">Playfair Display</option>
                                        <option value="'Oswald', Arial, sans-serif">Oswald</option>
                                        <option value="'Bebas Neue', Arial, sans-serif">Bebas Neue</option>
                                        <option value="'Special Elite', 'Courier New', monospace">Special Elite</option>
                                        <option value="'Courier Prime', 'Courier New', monospace">Courier Prime</option>
                                    </select>
                                </div>
                                <div className="form-group">
                                    <label htmlFor="rb-format-order">{t('rubricBuilder.format_level_order')}</label>
                                    <select
                                        id="rb-format-order"
                                        value={format.levelOrder}
                                        onChange={(e) =>
                                            setFormat((f) => ({
                                                ...f,
                                                levelOrder: e.target.value as 'best-first' | 'worst-first',
                                            }))
                                        }
                                    >
                                        <option value="best-first">{t('rubricBuilder.format_order_best_first')}</option>
                                        <option value="worst-first">
                                            {t('rubricBuilder.format_order_worst_first')}
                                        </option>
                                    </select>
                                </div>
                                <div className="form-group">
                                    <label htmlFor="rb-format-orientation">
                                        {t('rubricBuilder.format_orientation')}
                                    </label>
                                    <select
                                        id="rb-format-orientation"
                                        /* v8 ignore next -- orientation is required on RubricFormat */
                                        value={format.orientation || 'portrait'}
                                        onChange={(e) =>
                                            setFormat((f) => ({
                                                ...f,
                                                orientation: e.target.value as 'portrait' | 'landscape',
                                            }))
                                        }
                                    >
                                        <option value="portrait">{t('rubricBuilder.format_portrait')}</option>
                                        <option value="landscape">{t('rubricBuilder.format_landscape')}</option>
                                    </select>
                                </div>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 4 }}>
                                    <div className="form-group">
                                        <label>{t('rubricBuilder.format_header_align')}</label>
                                        <div style={{ display: 'flex', gap: 4 }}>
                                            {(['left', 'center', 'right'] as const).map((align) => (
                                                <button
                                                    key={align}
                                                    className={`btn btn-sm ${format.headerTextAlign === align ? 'btn-secondary' : 'btn-ghost'}`}
                                                    onClick={() => setFormat((f) => ({ ...f, headerTextAlign: align }))}
                                                    aria-label={t(
                                                        align === 'center'
                                                            ? 'editor.align_centre'
                                                            : `editor.align_${align}`
                                                    )}
                                                    aria-pressed={format.headerTextAlign === align}
                                                    style={{ flex: 1, textTransform: 'capitalize' }}
                                                >
                                                    {align === 'left' ? (
                                                        <AlignLeft size={14} />
                                                    ) : align === 'center' ? (
                                                        <AlignCenter size={14} />
                                                    ) : (
                                                        <AlignRight size={14} />
                                                    )}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                    {[
                                        {
                                            label: t('rubricBuilder.format_show_weights'),
                                            key: 'showWeights' as keyof RubricFormat,
                                        },
                                        {
                                            label: t('rubricBuilder.format_show_points'),
                                            key: 'showPoints' as keyof RubricFormat,
                                        },
                                        {
                                            label: t('rubricBuilder.format_calculate_grade'),
                                            key: 'showCalculatedGrade' as keyof RubricFormat,
                                        },
                                        {
                                            label: t('rubricBuilder.format_show_borders'),
                                            key: 'showBorders' as keyof RubricFormat,
                                            icon: <LayoutGrid size={14} />,
                                        },
                                        {
                                            label: t('rubricBuilder.format_alternate_rows'),
                                            key: 'rowStriping' as keyof RubricFormat,
                                            icon: <Rows3 size={14} />,
                                        },
                                    ].map(({ label, key, icon }) => (
                                        <label
                                            key={key}
                                            style={{
                                                display: 'flex',
                                                alignItems: 'center',
                                                gap: 8,
                                                cursor: 'pointer',
                                                textTransform: 'none',
                                                letterSpacing: 0,
                                                paddingLeft: 2,
                                            }}
                                        >
                                            <div
                                                style={{
                                                    color: format[key] ? 'var(--accent-text)' : 'var(--text-muted)',
                                                }}
                                                onClick={() => setFormat((f) => ({ ...f, [key]: !f[key] }))}
                                            >
                                                {format[key] ? <CheckSquare size={16} /> : <Square size={16} />}
                                            </div>
                                            {icon && (
                                                <span
                                                    style={{
                                                        color: 'var(--text-muted)',
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                    }}
                                                >
                                                    {icon}
                                                </span>
                                            )}
                                            {label}
                                        </label>
                                    ))}
                                </div>
                                <button className="btn btn-secondary btn-sm" onClick={() => setFormat(DEFAULT_FORMAT)}>
                                    {t('rubricBuilder.format_reset_defaults')}
                                </button>
                            </div>
                        </div>
                    )}
                </div>

                {/* Preview Modal */}
                {showPreview && (
                    <Modal
                        titleId="rubric-preview-title"
                        onClose={() => setShowPreview(false)}
                        maxWidth="90vw"
                        style={{ padding: 24 }}
                    >
                        <div
                            style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                marginBottom: 16,
                                gap: 12,
                            }}
                        >
                            <h3 id="rubric-preview-title">{t('rubricBuilder.preview_title')}</h3>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                {criteria.some(
                                    (c) => c.linkedStandard || (c.linkedStandards && c.linkedStandards.length > 0)
                                ) && (
                                    <div
                                        style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: 4,
                                            fontSize: '0.75rem',
                                            color: 'var(--text-muted)',
                                        }}
                                    >
                                        {t('rubricBuilder.preview_standards_label')}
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
                                                className={`btn btn-sm ${!showPreviewStdDesc ? 'btn-white shadow-sm' : 'btn-ghost'}`}
                                                onClick={() => setShowPreviewStdDesc(false)}
                                                style={{ fontSize: '0.72rem', padding: '2px 8px' }}
                                            >
                                                {t('rubricBuilder.preview_standards_code')}
                                            </button>
                                            <button
                                                className={`btn btn-sm ${showPreviewStdDesc ? 'btn-white shadow-sm' : 'btn-ghost'}`}
                                                onClick={() => setShowPreviewStdDesc(true)}
                                                style={{ fontSize: '0.72rem', padding: '2px 8px' }}
                                            >
                                                {t('rubricBuilder.preview_standards_description')}
                                            </button>
                                        </div>
                                    </div>
                                )}
                                <button className="btn btn-ghost btn-sm" onClick={() => setShowPreview(false)}>
                                    ✕ {t('rubricBuilder.action_close')}
                                </button>
                            </div>
                        </div>
                        {tiered ? (
                            <>
                                <h2 style={{ margin: '0 0 12px', fontSize: '1.2rem' }}>
                                    {name || t('rubricBuilder.placeholder_name').replace('...', '')}
                                </h2>
                                <TieredSheetView
                                    sheet={buildTieredSheet({ name, subject, criteria, tiered, format })!}
                                    headerColor={format.headerColor}
                                    headerTextColor={format.headerTextColor}
                                />
                            </>
                        ) : (
                            <RubricPreviewTable
                                name={name || t('rubricBuilder.placeholder_name').replace('...', '')}
                                criteria={criteria}
                                format={format}
                                showDescriptions={showPreviewStdDesc}
                            />
                        )}
                    </Modal>
                )}

                {/* Standards Picker Modal */}
                {pickingStandardFor && settings.standardsApiKey ? (
                    <StandardsPickerModal
                        apiKey={settings.standardsApiKey}
                        onSelect={(std) => {
                            linkStandard(pickingStandardFor, std);
                            setPickingStandardFor(null);
                        }}
                        onClose={() => setPickingStandardFor(null)}
                    />
                ) : pickingStandardFor && !settings.standardsApiKey ? (
                    <Modal titleId="rubric-standards-title" onClose={() => setPickingStandardFor(null)} maxWidth={460}>
                        <div className="modal-header">
                            <h3 id="rubric-standards-title">
                                <BookOpen size={16} /> {t('rubricBuilder.standards_modal_title')}
                            </h3>
                            <button
                                className="btn btn-ghost btn-icon"
                                aria-label={t('common.close')}
                                onClick={() => setPickingStandardFor(null)}
                            >
                                ✕
                            </button>
                        </div>
                        <div className="modal-body">
                            <p style={{ marginBottom: 12 }}>
                                <Trans i18nKey="rubricBuilder.standards_modal_desc">
                                    To link academic standards you need a{' '}
                                    <strong>Common Standards Project API key</strong>.
                                </Trans>
                            </p>
                            <ol style={{ paddingLeft: 20, lineHeight: 2, fontSize: '0.9rem' }}>
                                <li>
                                    <Trans i18nKey="rubricBuilder.standards_step_register">
                                        Register at{' '}
                                        <a
                                            href="https://commonstandardsproject.com"
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            style={{ color: 'var(--accent-text)' }}
                                        >
                                            commonstandardsproject.com
                                        </a>
                                    </Trans>
                                </li>
                                <li>{t('rubricBuilder.standards_step_copy')}</li>
                                <li>
                                    <Trans i18nKey="rubricBuilder.standards_step_cors">
                                        Add your app URL to the <strong>CORS Allowed Origins</strong> list
                                    </Trans>
                                </li>
                                <li>
                                    <Trans i18nKey="rubricBuilder.standards_step_paste">
                                        Paste the key in <strong>Settings → Teaching → Standards Integration</strong>
                                    </Trans>
                                </li>
                            </ol>
                        </div>
                        <div className="modal-footer">
                            <button className="btn btn-secondary" onClick={() => setPickingStandardFor(null)}>
                                {t('rubricBuilder.action_close')}
                            </button>
                            <button
                                className="btn btn-primary"
                                onClick={() => {
                                    setPickingStandardFor(null);
                                    navigate(STANDARDS_KEY_SETTINGS_PATH);
                                }}
                            >
                                {t('rubricBuilder.action_open_settings')}
                            </button>
                        </div>
                    </Modal>
                ) : null}

                {/* Framework Picker Modal */}
                {pickingCefrFor &&
                    (() => {
                        const criterion = criteria.find((c) => c.id === pickingCefrFor);
                        /* v8 ignore next -- the picker is only opened with a live criterion id */
                        if (!criterion) return null;
                        return (
                            <CefrPickerModal
                                linkedDescriptors={criterion.cefrDescriptors || []}
                                onAdd={(d) => addCefrDescriptor(pickingCefrFor, d)}
                                onRemove={(dId) => removeCefrDescriptor(pickingCefrFor, dId)}
                                linkedFrameworkDescriptors={criterion.frameworkDescriptors || []}
                                onAddFramework={(d) => addFrameworkDescriptor(pickingCefrFor, d)}
                                onRemoveFramework={(dId) => removeFrameworkDescriptor(pickingCefrFor, dId)}
                                onClose={() => setPickingCefrFor(null)}
                            />
                        );
                    })()}

                {/* Sub-item descriptor picker (#1002): same shared picker, bound to one sub-item */}
                {pickingDescriptorForSubitem &&
                    (() => {
                        const target = pickingDescriptorForSubitem;
                        const subItem = criteria
                            .find((c) => c.id === target.cid)
                            ?.levels.find((l) => l.id === target.lid)
                            ?.subItems.find((s) => s.id === target.sid);
                        /* v8 ignore next -- the picker is only opened with a live sub-item id */
                        if (!subItem) return null;
                        return (
                            <CefrPickerModal
                                linkedDescriptors={subItem.cefrDescriptors || []}
                                onAdd={(d) => addSubItemCefrDescriptor(target, d)}
                                onRemove={(dId) => removeSubItemCefrDescriptor(target, dId)}
                                linkedFrameworkDescriptors={subItem.frameworkDescriptors || []}
                                onAddFramework={(d) => addSubItemFrameworkDescriptor(target, d)}
                                onRemoveFramework={(dId) => removeSubItemFrameworkDescriptor(target, dId)}
                                onClose={() => setPickingDescriptorForSubitem(null)}
                            />
                        );
                    })()}

                {/* Markdown Hint Modal */}
                {showMarkdownHint && (
                    <Modal titleId="md-hint-title" onClose={() => setShowMarkdownHint(false)} maxWidth={400}>
                        <div className="modal-header">
                            <h3 id="md-hint-title">{t('rubricBuilder.md_modal_title')}</h3>
                            <button
                                className="btn btn-ghost btn-icon"
                                aria-label={t('common.close')}
                                onClick={() => setShowMarkdownHint(false)}
                            >
                                ✕
                            </button>
                        </div>
                        <div className="modal-body">
                            <p style={{ marginBottom: 16 }}>{t('rubricBuilder.md_modal_desc')}</p>
                            <ul style={{ paddingLeft: 20, lineHeight: 2 }}>
                                <li>
                                    <Trans i18nKey="rubricBuilder.md_bold_hint">
                                        <code>**bold**</code> for <strong>bold text</strong>
                                    </Trans>
                                </li>
                                <li>
                                    <Trans i18nKey="rubricBuilder.md_italic_hint">
                                        <code>*italic*</code> for <em>italic text</em>
                                    </Trans>
                                </li>
                            </ul>
                            <p style={{ marginTop: 16, fontSize: '0.9em', color: 'var(--text-muted)' }}>
                                {t('rubricBuilder.md_modal_tip')}
                            </p>
                        </div>
                        <div className="modal-footer">
                            <button className="btn btn-primary" onClick={() => setShowMarkdownHint(false)}>
                                {t('rubricBuilder.action_got_it')}
                            </button>
                        </div>
                    </Modal>
                )}
            </div>

            {/* Rubric snapshot sync dialog */}
            {/* Version History Panel */}
            {showVersionHistory && id && (
                <Modal titleId="version-history-title" onClose={() => setShowVersionHistory(false)} maxWidth={500}>
                    <div className="modal-header">
                        <h3 id="version-history-title">
                            <Clock size={16} style={{ marginRight: 6, verticalAlign: 'middle' }} />
                            {t('rubricBuilder.version_history')}
                        </h3>
                        <button
                            className="btn btn-ghost btn-icon"
                            aria-label={t('common.close')}
                            onClick={() => setShowVersionHistory(false)}
                        >
                            ✕
                        </button>
                    </div>
                    <div className="modal-body">
                        {/* Save new version */}
                        <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
                            <input
                                type="text"
                                value={versionLabel}
                                onChange={(e) => setVersionLabel(e.target.value)}
                                placeholder={t('rubricBuilder.version_label_placeholder')}
                                style={{ flex: 1 }}
                            />
                            <button
                                className="btn btn-primary btn-sm"
                                disabled={savingVersion}
                                onClick={async () => {
                                    /* v8 ignore next -- the button is disabled while saving, so the guard never trips */
                                    if (savingVersion) return;
                                    setSavingVersion(true);
                                    try {
                                        await saveRubricVersion(id, versionLabel || undefined);
                                        setVersionLabel('');
                                        setVersionHistory(await fetchRubricVersions(id));
                                    } finally {
                                        setSavingVersion(false);
                                    }
                                }}
                            >
                                <Save size={13} /> {t('rubricBuilder.save_version')}
                            </button>
                        </div>
                        {/* Version list */}
                        {versionHistoryLoading ? (
                            <div role="status" aria-label={t('a11y.loading')}>
                                {Array.from({ length: 3 }).map((_, i) => (
                                    <SkeletonRow key={i} />
                                ))}
                            </div>
                        ) : versionHistory.length === 0 ? (
                            <p className="text-muted text-sm">{t('rubricBuilder.no_versions_yet')}</p>
                        ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                {[...versionHistory].reverse().map((v, ri) => {
                                    const ordinal = versionHistory.length - ri;
                                    return (
                                        <div
                                            key={v.id}
                                            style={{
                                                display: 'flex',
                                                alignItems: 'center',
                                                gap: 10,
                                                padding: '10px 12px',
                                                background: 'var(--bg-elevated)',
                                                borderRadius: 8,
                                                border: '1px solid var(--border)',
                                            }}
                                        >
                                            <div style={{ flex: 1 }}>
                                                <div
                                                    style={{
                                                        fontWeight: 600,
                                                        fontSize: '0.87rem',
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                        gap: 6,
                                                    }}
                                                >
                                                    {v.label?.startsWith('auto:')
                                                        ? t('rubricBuilder.version_n', { n: ordinal })
                                                        : v.label || t('rubricBuilder.version_n', { n: ordinal })}
                                                    {v.label?.startsWith('auto:') && (
                                                        <span
                                                            style={{
                                                                fontSize: '0.65rem',
                                                                padding: '1px 5px',
                                                                borderRadius: 4,
                                                                background: 'var(--bg-panel)',
                                                                color: 'var(--text-muted)',
                                                                border: '1px solid var(--border)',
                                                                fontWeight: 400,
                                                            }}
                                                        >
                                                            {t('rubricBuilder.auto_save_badge')}
                                                        </span>
                                                    )}
                                                </div>
                                                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                                    {formatDateTime(v.savedAt, i18n.language)} ·{' '}
                                                    {t('rubricBuilder.criteria_count', {
                                                        count: v.snapshot.criteria.length,
                                                    })}
                                                </div>
                                            </div>
                                            <button
                                                className="btn btn-secondary btn-sm"
                                                onClick={() => setDiffAgainstVersion(v)}
                                            >
                                                <GitCompare size={13} /> {t('rubricBuilder.compare_version')}
                                            </button>
                                            <button
                                                className="btn btn-secondary btn-sm"
                                                onClick={async () => {
                                                    const ok = await confirm({
                                                        title: t('rubricBuilder.confirm_restore_title'),
                                                        message: t('rubricBuilder.confirm_restore'),
                                                    });
                                                    if (!ok) return;
                                                    restoreRubricVersion(id, v.snapshot);
                                                    setShowVersionHistory(false);
                                                    window.location.reload();
                                                }}
                                            >
                                                <RotateCcw size={13} /> {t('rubricBuilder.restore_version')}
                                            </button>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </Modal>
            )}

            {diffAgainstVersion && (
                <RubricVersionDiffModal
                    from={diffAgainstVersion.snapshot}
                    to={getRubricData()}
                    onClose={() => setDiffAgainstVersion(null)}
                />
            )}

            {syncDialogRubric && (
                <Modal titleId="rubric-sync-title" onClose={() => setSyncDialogRubric(null)} maxWidth={420}>
                    <div className="modal-header">
                        <h3 id="rubric-sync-title">{t('rubricBuilder.sync_dialog_title')}</h3>
                        <button
                            className="btn btn-ghost btn-icon"
                            aria-label={t('common.close')}
                            onClick={() => setSyncDialogRubric(null)}
                        >
                            ✕
                        </button>
                    </div>
                    <div className="modal-body">
                        <p>
                            {t('rubricBuilder.sync_dialog_body', {
                                count:
                                    studentRubrics.filter((sr) => sr.rubricId === syncDialogRubric.id).length +
                                    peerReviews.filter((pr) => pr.rubricId === syncDialogRubric.id).length,
                            })}
                        </p>
                    </div>
                    <div className="modal-footer">
                        <button className="btn btn-secondary" onClick={() => setSyncDialogRubric(null)}>
                            {t('rubricBuilder.sync_dialog_skip')}
                        </button>
                        <button
                            className="btn btn-primary"
                            onClick={() => {
                                syncRubricSnapshot(syncDialogRubric.id, syncDialogRubric);
                                setSyncDialogRubric(null);
                            }}
                        >
                            {t('rubricBuilder.sync_dialog_confirm')}
                        </button>
                    </div>
                </Modal>
            )}
            <ConfirmDialog {...unsavedDialogProps} />
            <ConfirmDialog {...confirmDialogProps} />
        </>
    );
}

function RubricPreviewTable({
    name,
    criteria,
    format,
    showDescriptions = false,
}: {
    name: string;
    criteria: RubricCriterion[];
    format: RubricFormat;
    showDescriptions?: boolean;
}) {
    const { t } = useTranslation();
    const { columnCount, headerLevels: headers } = sharedColumns(criteria);
    return (
        <div style={{ fontFamily: format.fontFamily, fontSize: format.fontSize }}>
            <h2 style={{ marginBottom: 12 }}>{name}</h2>
            <table className="rubric-grid" style={{ tableLayout: 'fixed' }}>
                <thead>
                    <tr style={{ background: format.headerColor, color: format.headerTextColor }}>
                        <th
                            style={{
                                width: format.criterionColWidth,
                                textAlign: 'left',
                                border: format.showBorders ? '1px solid var(--border)' : 'none',
                                padding: 8,
                            }}
                        >
                            {t('rubricBuilder.label_criterion')}
                        </th>
                        {headers.map((h) => (
                            <th
                                key={h.id}
                                style={{
                                    width: format.levelColWidth,
                                    textAlign: format.headerTextAlign,
                                    border: format.showBorders ? '1px solid var(--border)' : 'none',
                                    padding: 8,
                                }}
                            >
                                {h.label}
                                {format.showPoints
                                    ? ` (${h.minPoints}${h.minPoints !== h.maxPoints ? `–${h.maxPoints}` : ''} ${t('rubricBuilder.points_unit')})`
                                    : ''}
                            </th>
                        ))}
                        {format.showWeights && (
                            <th
                                style={{
                                    width: 80,
                                    border: format.showBorders ? '1px solid var(--border)' : 'none',
                                    padding: 8,
                                }}
                            >
                                {t('rubricBuilder.label_weight_th')}
                            </th>
                        )}
                    </tr>
                </thead>
                <tbody>
                    {criteria.map((c, i) => (
                        <tr
                            key={c.id}
                            style={{
                                background: format.rowStriping && i % 2 !== 0 ? 'var(--bg-elevated)' : 'transparent',
                            }}
                        >
                            <td
                                className="criterion-cell"
                                style={{ border: format.showBorders ? '1px solid var(--border)' : 'none', padding: 8 }}
                            >
                                <div style={{ fontWeight: 600 }}>{c.title}</div>
                                {c.description && (
                                    <div style={{ fontSize: '0.8em', color: 'var(--text-muted)', marginTop: 4 }}>
                                        {c.description}
                                    </div>
                                )}
                                {c.linkedStandard && (
                                    <div
                                        style={{ marginTop: 6, fontSize: '0.75em', color: 'var(--accent-text)' }}
                                        title={
                                            showDescriptions
                                                ? (c.linkedStandard.statementNotation ?? '')
                                                : c.linkedStandard.description
                                        }
                                    >
                                        📌{' '}
                                        {showDescriptions
                                            ? c.linkedStandard.description
                                            : (c.linkedStandard.statementNotation ?? c.linkedStandard.guid)}
                                    </div>
                                )}
                                {(c.linkedStandards || []).map((std, idx) => (
                                    <div
                                        key={idx}
                                        style={{ marginTop: 6, fontSize: '0.75em', color: 'var(--accent-text)' }}
                                        title={showDescriptions ? (std.statementNotation ?? '') : std.description}
                                    >
                                        📌 {showDescriptions ? std.description : (std.statementNotation ?? std.guid)}
                                    </div>
                                ))}
                            </td>
                            {c.levels.map((l) => (
                                <td
                                    key={l.id}
                                    className="level-cell"
                                    style={{
                                        border: format.showBorders ? '1px solid var(--border)' : 'none',
                                        padding: 8,
                                    }}
                                >
                                    {l.description || <span style={{ color: 'var(--text-dim)' }}>—</span>}
                                    {l.subItems.length > 0 && (
                                        <ul
                                            style={{
                                                margin: '6px 0 0',
                                                padding: '0 0 0 14px',
                                                fontSize: '0.85em',
                                                color: 'var(--text-muted)',
                                            }}
                                        >
                                            {l.subItems.map((si) => (
                                                <li key={si.id}>
                                                    {subItemPreview(c, si, t('rubricBuilder.points_unit'))}
                                                    {si.linkedStandards && si.linkedStandards.length > 0 && (
                                                        <div
                                                            style={{
                                                                fontSize: '0.85em',
                                                                color: 'var(--accent-text)',
                                                                marginTop: 2,
                                                            }}
                                                        >
                                                            {si.linkedStandards
                                                                .map((std) =>
                                                                    showDescriptions
                                                                        ? std.description
                                                                        : `[${std.statementNotation ?? std.guid}]`
                                                                )
                                                                .join(' ')}
                                                        </div>
                                                    )}
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </td>
                            ))}
                            {Array.from({ length: columnCount - c.levels.length }, (_, k) => (
                                <td
                                    key={`missing-${k}`}
                                    className="level-cell"
                                    aria-label={t('rubricBuilder.level_missing')}
                                    style={{
                                        border: format.showBorders ? '1px solid var(--border)' : 'none',
                                        padding: 8,
                                        color: 'var(--text-dim)',
                                    }}
                                >
                                    —
                                </td>
                            ))}
                            {format.showWeights && (
                                <td
                                    style={{
                                        textAlign: 'center',
                                        border: format.showBorders ? '1px solid var(--border)' : 'none',
                                        padding: 8,
                                    }}
                                >
                                    {c.weight}%
                                </td>
                            )}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

// WYSIWYG Editor
interface WYSIWYGProps {
    name: string;
    setName: (n: string) => void;
    criteria: RubricCriterion[];
    format: RubricFormat;
    updateCriterion: (cid: string, patch: Partial<RubricCriterion>) => void;
    updateLevel: (cid: string, lid: string, patch: Partial<RubricLevel>) => void;
    addCriterion: () => void;
    criteriaSetter: React.Dispatch<React.SetStateAction<RubricCriterion[]>>;
    deleteCriterion: (cid: string) => void;
    totalMaxPoints: number;
    scoringMode: ScoringMode;
    onShowMarkdownHint: () => void;
}

// Very basic Markdown parser
function MarkdownRender({
    text,
    style,
    className,
    onClick,
}: {
    text: string;
    style?: React.CSSProperties;
    className?: string;
    onClick?: () => void;
}) {
    const { t } = useTranslation();
    if (!text)
        return (
            <div style={style} className={className} onClick={onClick}>
                <span style={{ opacity: 0.5 }}>{t('rubricBuilder.placeholder_click_to_edit')}</span>
            </div>
        );

    // Very naive markdown parsing for bold and italics
    const parts = text.split(/(\*\*.*?\*\*|\*.*?\*)/g);

    return (
        <div style={{ ...style, whiteSpace: 'pre-wrap', minHeight: 18 }} className={className} onClick={onClick}>
            {parts.map((part, i) => {
                if (part.startsWith('**') && part.endsWith('**')) {
                    return <strong key={i}>{part.slice(2, -2)}</strong>;
                }
                if (part.startsWith('*') && part.endsWith('*')) {
                    return <em key={i}>{part.slice(1, -1)}</em>;
                }
                return <span key={i}>{part}</span>;
            })}
        </div>
    );
}

const RUBRIC_BANK = [
    { title: 'Grammar & Spelling', desc: 'Correct usage of punctuation, spelling, and grammar.' },
    { title: 'Formatting & Layout', desc: 'Document follows required formatting rules and spacing.' },
    { title: 'Clarity of Expression', desc: 'Ideas are expressed clearly and logically.' },
    { title: 'Evidence & Support', desc: 'Claims are backed by solid evidence or citations.' },
    { title: 'Creativity & Originality', desc: 'Work shows unique thought and goes beyond basics.' },
];

function RubricWysiwygEditor({
    name,
    setName,
    criteria,
    format,
    updateCriterion,
    updateLevel,
    addCriterion,
    criteriaSetter,
    deleteCriterion,
    scoringMode,
    totalMaxPoints,
    onShowMarkdownHint,
}: WYSIWYGProps) {
    const { t } = useTranslation();
    const headers = criteria[0]?.levels ?? [];
    const { columnCount, headerLevels } = sharedColumns(criteria);
    const [editingCell, setEditingCell] = useState<string | null>(null);
    const [showStdDesc, setShowStdDesc] = useState(false);

    function updateLevelColumn(i: number, patch: Partial<RubricLevel>) {
        criteria.forEach((c) => {
            if (c.levels[i]) updateLevel(c.id, c.levels[i].id, patch);
        });
    }

    // Decided per level, so a single-point header never collapses another criterion's range.
    function setColumnPoints(i: number, field: 'minPoints' | 'maxPoints', value: number) {
        criteria.forEach((c) => {
            const l = c.levels[i];
            if (!l) return;
            updateLevel(
                c.id,
                l.id,
                l.minPoints === l.maxPoints ? { minPoints: value, maxPoints: value } : { [field]: value }
            );
        });
    }

    // Swapping on blur (not per keystroke) lets a teacher retype a bound without the other one
    // jumping, while still never leaving an inverted range behind.
    function normaliseColumnRange(i: number) {
        criteria.forEach((c) => {
            const l = c.levels[i];
            if (l && l.minPoints > l.maxPoints) {
                updateLevel(c.id, l.id, { minPoints: l.maxPoints, maxPoints: l.minPoints });
            }
        });
    }

    // Auto-resize textarea
    const handleInput = (e: React.FormEvent<HTMLTextAreaElement>) => {
        const target = e.target as HTMLTextAreaElement;
        target.style.height = 'auto';
        target.style.height = `${target.scrollHeight}px`;
    };

    const textareaStyle: React.CSSProperties = {
        width: '100%',
        background: 'transparent',
        border: '1px solid transparent',
        resize: 'none',
        overflow: 'hidden',
        fontFamily: 'inherit',
        fontSize: 'inherit',
        color: 'inherit',
        padding: 4,
        margin: -4,
        borderRadius: 4,
        fontWeight: 'inherit',
        textAlign: 'inherit',
    };

    const inputStyle: React.CSSProperties = {
        ...textareaStyle,
        display: 'inline-block',
        width: 'auto',
    };
    const pointInputStyle: React.CSSProperties = {
        ...inputStyle,
        width: '6ch',
        textAlign: 'center',
        padding: 0,
        margin: 0,
    };

    function addColumn() {
        criteriaSetter((prev) => {
            const { columnCount, headerLevels } = sharedColumns(prev);
            // Gaps in shorter criteria take over the existing column's label and points; only the
            // genuinely new column gets a fresh level.
            const fill = (j: number) => {
                const h = headerLevels[j];
                return h ? newLevel(h.minPoints, h.maxPoints, h.label) : newLevel(0, 0, 'New Level');
            };
            return prev.map((c) => ({
                ...c,
                levels: [
                    ...c.levels,
                    ...Array.from({ length: columnCount + 1 - c.levels.length }, (_, k) => fill(c.levels.length + k)),
                ],
            }));
        });
    }

    function moveLevel(lIdx: number, dir: -1 | 1) {
        criteriaSetter((prev) =>
            prev.map((c) => {
                const nextL = [...c.levels];
                const swap = lIdx + dir;
                if (swap < 0 || swap >= nextL.length) return c;
                [nextL[lIdx], nextL[swap]] = [nextL[swap], nextL[lIdx]];
                return { ...c, levels: nextL };
            })
        );
    }

    function moveCriterion(cIdx: number, dir: -1 | 1) {
        criteriaSetter((prev) => {
            const next = [...prev];
            const swap = cIdx + dir;
            /* v8 ignore next -- the up/down buttons are disabled at the boundaries */
            if (swap < 0 || swap >= next.length) return prev;
            [next[cIdx], next[swap]] = [next[swap], next[cIdx]];
            return next;
        });
    }

    function duplicateCriterionWysiwyg(cIdx: number) {
        criteriaSetter((prev) => {
            const source = prev[cIdx];
            const clone: RubricCriterion = {
                ...source,
                id: nanoid(),
                title: `${source.title} (Copy)`,
                levels: source.levels.map((l) => ({
                    ...l,
                    id: nanoid(),
                    subItems: l.subItems.map((si) => ({ ...si, id: nanoid() })),
                })),
            };
            const next = [...prev];
            next.splice(cIdx + 1, 0, clone);
            return next;
        });
    }

    function balanceWeights() {
        if (!criteria.length) return;
        criteriaSetter(distributeWeights);
    }

    function smartAllocatePoints() {
        if (!criteria.length || headers.length < 2) return;

        criteriaSetter((prev) =>
            prev.map((c) => {
                const nextLevels = [...c.levels];
                // Find max and min points from first and last level (assuming order)
                const pts1 = nextLevels[0].maxPoints;
                const pts2 = nextLevels[nextLevels.length - 1].maxPoints;

                const maxPts = Math.max(pts1, pts2);
                const minPts = Math.min(pts1, pts2);

                // Distribute evenly
                const step = (maxPts - minPts) / (nextLevels.length - 1);

                // Re-apply to all levels linearly
                return {
                    ...c,
                    levels: nextLevels.map((l, i) => {
                        // if it's highest to lowest
                        const rawScore = pts1 > pts2 ? pts1 - step * i : pts1 + step * i;
                        const roundedScore = Math.round(rawScore * 10) / 10;
                        return { ...l, minPoints: roundedScore, maxPoints: roundedScore };
                    }),
                };
            })
        );
    }

    function insertFromBank(item: { title: string; desc: string }) {
        criteriaSetter((c) => {
            const nc = newCriterion(remainingWeight(c));
            nc.title = item.title;
            nc.description = item.desc;
            // Match the level headers of the active rubric if they exist
            if (c.length > 0 && c[0].levels.length > 0) {
                nc.levels = c[0].levels.map((l) => ({
                    id: nanoid(),
                    label: l.label,
                    minPoints: l.minPoints,
                    maxPoints: l.maxPoints,
                    description: '',
                    subItems: [],
                }));
            }
            return [...c, nc];
        });
    }

    return (
        <div
            style={{
                fontFamily: format.fontFamily,
                fontSize: format.fontSize,
                background: 'var(--bg-card)',
                padding: 24,
                borderRadius: 12,
                border: '1px solid var(--border)',
                minHeight: 400,
            }}
        >
            {/* Toolbar */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginBottom: 16 }}>
                <button
                    className="btn btn-ghost btn-sm"
                    onClick={onShowMarkdownHint}
                    title={t('rubricBuilder.action_formatting_help')}
                    style={{ marginRight: 'auto', color: 'var(--text-muted)' }}
                >
                    <BookOpen size={13} style={{ marginRight: 4 }} /> {t('rubricBuilder.action_formatting_help')}
                </button>
                {criteria.some((c) => c.linkedStandard || (c.linkedStandards && c.linkedStandards.length > 0)) && (
                    <div
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 4,
                            fontSize: '0.75rem',
                            color: 'var(--text-muted)',
                        }}
                    >
                        {t('rubricBuilder.preview_standards_label')}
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
                                {t('rubricBuilder.preview_standards_code')}
                            </button>
                            <button
                                className={`btn btn-sm ${showStdDesc ? 'btn-white shadow-sm' : 'btn-ghost'}`}
                                onClick={() => setShowStdDesc(true)}
                                style={{ fontSize: '0.72rem', padding: '2px 8px' }}
                            >
                                {t('rubricBuilder.preview_standards_description')}
                            </button>
                        </div>
                    </div>
                )}
                <button
                    className="btn btn-secondary btn-sm"
                    onClick={smartAllocatePoints}
                    title={t('rubricBuilder.action_smart_allocate')}
                >
                    <Wand2 size={13} /> {t('rubricBuilder.action_smart_allocate')}
                    {scoringMode === 'total-points' && (
                        <span style={{ opacity: 0.5, fontSize: '0.9em' }}>
                            ({totalMaxPoints} {t('rubricBuilder.label_max')})
                        </span>
                    )}
                </button>
                {format.showWeights && (
                    <button
                        className="btn btn-secondary btn-sm"
                        onClick={balanceWeights}
                        title={t('rubricBuilder.action_balance_weights')}
                    >
                        <Wand2 size={13} /> {t('rubricBuilder.action_balance_weights')}
                    </button>
                )}
            </div>

            <textarea
                value={name}
                onChange={(e) => setName(e.target.value)}
                onInput={handleInput}
                placeholder={t('rubricBuilder.placeholder_name')}
                aria-label={t('rubricBuilder.name_label')}
                style={{ ...textareaStyle, fontSize: '1.8em', fontWeight: 700, marginBottom: 16, width: '100%' }}
                className="hover-border"
            />
            <table className="rubric-grid" style={{ tableLayout: 'fixed', width: '100%' }}>
                <thead>
                    <tr style={{ background: format.headerColor, color: format.headerTextColor }}>
                        <th
                            style={{
                                width: format.criterionColWidth,
                                textAlign: 'left',
                                border: format.showBorders ? '1px solid var(--border)' : 'none',
                            }}
                        >
                            <div style={{ padding: '12px 14px' }}>{t('rubricBuilder.label_criterion')}</div>
                        </th>
                        {headerLevels.map((h, i) => (
                            <th
                                key={h.id}
                                style={{
                                    width: format.levelColWidth,
                                    border: format.showBorders ? '1px solid var(--border)' : 'none',
                                    position: 'relative',
                                }}
                                className="designer-th"
                            >
                                <div
                                    style={{
                                        display: 'flex',
                                        gap: 4,
                                        position: 'absolute',
                                        top: 4,
                                        right: 4,
                                        opacity: 0,
                                    }}
                                    className="th-actions"
                                >
                                    <button
                                        className="btn btn-ghost btn-icon btn-sm"
                                        aria-label={t('rubricBuilder.action_move_level_left')}
                                        onClick={() => moveLevel(i, -1)}
                                        disabled={i === 0}
                                        style={{ padding: 2, height: 20, width: 20, color: 'inherit' }}
                                    >
                                        <MoveLeft size={12} />
                                    </button>
                                    <button
                                        className="btn btn-ghost btn-icon btn-sm"
                                        aria-label={t('rubricBuilder.action_move_level_right')}
                                        onClick={() => moveLevel(i, 1)}
                                        disabled={i === columnCount - 1}
                                        style={{ padding: 2, height: 20, width: 20, color: 'inherit' }}
                                    >
                                        <MoveRight size={12} />
                                    </button>
                                </div>
                                <div
                                    style={{
                                        display: 'flex',
                                        flexDirection: 'column',
                                        alignItems:
                                            format.headerTextAlign === 'left'
                                                ? 'flex-start'
                                                : format.headerTextAlign === 'right'
                                                  ? 'flex-end'
                                                  : 'center',
                                        padding: '12px 14px',
                                    }}
                                >
                                    <textarea
                                        value={h.label}
                                        onChange={(e) => updateLevelColumn(i, { label: e.target.value })}
                                        onInput={handleInput}
                                        placeholder={t('rubricBuilder.placeholder_level_name')}
                                        aria-label={t('rubricBuilder.placeholder_level_name')}
                                        style={{ ...textareaStyle, textAlign: 'center', fontWeight: 'bold' }}
                                        className="hover-border"
                                    />
                                    {/* CEFR badge — shown if any criterion has this level tagged */}
                                    {(() => {
                                        const tagged = criteria.map((c) => c.levels[i]?.cefrLevel).find(Boolean);
                                        if (!tagged) return null;
                                        const allSame = criteria.every((c) => c.levels[i]?.cefrLevel === tagged);
                                        return (
                                            <div
                                                style={{
                                                    marginTop: 4,
                                                    fontSize: '0.7rem',
                                                    fontWeight: 700,
                                                    padding: '1px 7px',
                                                    borderRadius: 4,
                                                    background: 'var(--accent)',
                                                    color: '#fff',
                                                    display: 'inline-block',
                                                }}
                                            >
                                                {allSame ? tagged : '~'}
                                            </div>
                                        );
                                    })()}
                                    {format.showPoints && (
                                        <div
                                            style={{
                                                fontSize: '0.85em',
                                                opacity: 0.8,
                                                marginTop: 4,
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                gap: 2,
                                            }}
                                        >
                                            (
                                            <input
                                                type="number"
                                                aria-label={
                                                    h.minPoints === h.maxPoints
                                                        ? t('rubricBuilder.label_level_points')
                                                        : t('rubricBuilder.label_min_pts')
                                                }
                                                value={h.minPoints}
                                                onChange={(e) =>
                                                    setColumnPoints(i, 'minPoints', Number(e.target.value))
                                                }
                                                onBlur={() => normaliseColumnRange(i)}
                                                style={pointInputStyle}
                                                className="hover-border"
                                            />
                                            {h.minPoints !== h.maxPoints && (
                                                <>
                                                    -
                                                    <input
                                                        type="number"
                                                        aria-label={t('rubricBuilder.label_max_pts')}
                                                        value={h.maxPoints}
                                                        onChange={(e) =>
                                                            setColumnPoints(i, 'maxPoints', Number(e.target.value))
                                                        }
                                                        onBlur={() => normaliseColumnRange(i)}
                                                        style={pointInputStyle}
                                                        className="hover-border"
                                                    />
                                                </>
                                            )}
                                            {t('rubricBuilder.points_unit')})
                                        </div>
                                    )}
                                </div>
                            </th>
                        ))}
                        {format.showWeights && (
                            <th
                                style={{
                                    width: 80,
                                    textAlign: 'center',
                                    border: format.showBorders ? '1px solid var(--border)' : 'none',
                                    padding: '12px 14px',
                                }}
                            >
                                {t('rubricBuilder.label_weight_th')}
                            </th>
                        )}
                    </tr>
                </thead>
                <tbody>
                    {criteria.map((c, cIdx) => (
                        <tr
                            key={c.id}
                            style={{
                                background: format.rowStriping && cIdx % 2 !== 0 ? 'var(--bg-elevated)' : 'transparent',
                            }}
                        >
                            <td
                                className="criterion-cell designer-td"
                                style={{
                                    position: 'relative',
                                    border: format.showBorders ? '1px solid var(--border)' : 'none',
                                }}
                            >
                                <div
                                    style={{
                                        display: 'flex',
                                        flexDirection: 'column',
                                        gap: 2,
                                        position: 'absolute',
                                        top: 4,
                                        right: 4,
                                        opacity: 0,
                                    }}
                                    className="td-actions"
                                >
                                    <button
                                        className="btn btn-ghost btn-icon btn-sm"
                                        aria-label={t('rubricBuilder.action_move_criterion_up')}
                                        onClick={() => moveCriterion(cIdx, -1)}
                                        disabled={cIdx === 0}
                                        style={{ padding: 2, height: 20, width: 20 }}
                                    >
                                        <ChevronUp size={14} />
                                    </button>
                                    <button
                                        className="btn btn-ghost btn-icon btn-sm"
                                        onClick={() => duplicateCriterionWysiwyg(cIdx)}
                                        title={t('rubricBuilder.action_duplicate_criterion')}
                                        aria-label={t('rubricBuilder.action_duplicate_criterion')}
                                        style={{ padding: 2, height: 20, width: 20, color: 'var(--text-muted)' }}
                                    >
                                        <Files size={13} />
                                    </button>
                                    <button
                                        className="btn btn-ghost btn-icon btn-sm"
                                        aria-label={t('rubricBuilder.action_delete_criterion')}
                                        onClick={() => deleteCriterion(c.id)}
                                        style={{ padding: 2, height: 20, width: 20, color: 'var(--red-text)' }}
                                    >
                                        <Trash2 size={13} />
                                    </button>
                                    <button
                                        className="btn btn-ghost btn-icon btn-sm"
                                        aria-label={t('rubricBuilder.action_move_criterion_down')}
                                        onClick={() => moveCriterion(cIdx, 1)}
                                        disabled={cIdx === criteria.length - 1}
                                        style={{ padding: 2, height: 20, width: 20 }}
                                    >
                                        <ChevronDown size={14} />
                                    </button>
                                </div>
                                <div style={{ padding: '10px 12px', paddingRight: 30 }}>
                                    <textarea
                                        value={c.title}
                                        onChange={(e) => updateCriterion(c.id, { title: e.target.value })}
                                        onInput={handleInput}
                                        placeholder={t('rubricBuilder.placeholder_criterion_name')}
                                        aria-label={t('rubricBuilder.label_criterion')}
                                        style={{ ...textareaStyle, fontWeight: 600 }}
                                        className="hover-border"
                                    />
                                    {editingCell === `${c.id}_desc` ? (
                                        <textarea
                                            autoFocus
                                            value={c.description}
                                            onChange={(e) => updateCriterion(c.id, { description: e.target.value })}
                                            onBlur={() => setEditingCell(null)}
                                            onInput={handleInput}
                                            placeholder={t('rubricBuilder.placeholder_criterion_description')}
                                            aria-label={t('rubricBuilder.placeholder_criterion_description')}
                                            style={{
                                                ...textareaStyle,
                                                fontSize: '0.8em',
                                                color: 'var(--text-muted)',
                                                marginTop: 4,
                                                minHeight: 40,
                                            }}
                                            className="hover-border"
                                        />
                                    ) : (
                                        <MarkdownRender
                                            text={c.description}
                                            onClick={() => setEditingCell(`${c.id}_desc`)}
                                            style={{
                                                fontSize: '0.8em',
                                                color: 'var(--text-muted)',
                                                marginTop: 4,
                                                cursor: 'text',
                                            }}
                                            className="hover-border"
                                        />
                                    )}
                                    {c.linkedStandard && (
                                        <div
                                            style={{ marginTop: 6, fontSize: '0.75em', color: 'var(--accent-text)' }}
                                            title={
                                                showStdDesc
                                                    ? (c.linkedStandard.statementNotation ?? '')
                                                    : c.linkedStandard.description
                                            }
                                        >
                                            📌{' '}
                                            {showStdDesc
                                                ? c.linkedStandard.description
                                                : (c.linkedStandard.statementNotation ?? c.linkedStandard.guid)}
                                        </div>
                                    )}
                                    {(c.linkedStandards || []).map((std, idx) => (
                                        <div
                                            key={idx}
                                            style={{ marginTop: 6, fontSize: '0.75em', color: 'var(--accent-text)' }}
                                            title={showStdDesc ? (std.statementNotation ?? '') : std.description}
                                        >
                                            📌 {showStdDesc ? std.description : (std.statementNotation ?? std.guid)}
                                        </div>
                                    ))}
                                </div>
                            </td>
                            {Array.from({ length: columnCount }, (_, i) => c.levels[i]).map((l, i) =>
                                l ? (
                                    <td
                                        key={l.id}
                                        className="level-cell"
                                        style={{
                                            verticalAlign: 'top',
                                            border: format.showBorders ? '1px solid var(--border)' : 'none',
                                        }}
                                    >
                                        <div style={{ padding: '10px 12px' }}>
                                            {editingCell === `${c.id}_${l.id}` ? (
                                                <textarea
                                                    autoFocus
                                                    value={l.description}
                                                    onChange={(e) =>
                                                        updateLevel(c.id, l.id, { description: e.target.value })
                                                    }
                                                    onBlur={() => setEditingCell(null)}
                                                    onInput={handleInput}
                                                    placeholder={t('rubricBuilder.placeholder_level_description')}
                                                    aria-label={t('rubricBuilder.label_level_description')}
                                                    style={{ ...textareaStyle, minHeight: 60 }}
                                                    className="hover-border"
                                                />
                                            ) : (
                                                <MarkdownRender
                                                    text={l.description}
                                                    onClick={() => setEditingCell(`${c.id}_${l.id}`)}
                                                    style={{ cursor: 'text' }}
                                                    className="hover-border"
                                                />
                                            )}
                                            {l.subItems.length > 0 && (
                                                <ul
                                                    style={{
                                                        margin: '6px 0 0',
                                                        padding: '0 0 0 14px',
                                                        fontSize: '0.85em',
                                                        color: 'var(--text-muted)',
                                                    }}
                                                >
                                                    {l.subItems.map((si) => (
                                                        <li key={si.id}>
                                                            {subItemPreview(c, si, t('rubricBuilder.points_unit'))}
                                                            {si.linkedStandards && si.linkedStandards.length > 0 && (
                                                                <div
                                                                    style={{
                                                                        fontSize: '0.85em',
                                                                        color: 'var(--accent-text)',
                                                                        marginTop: 2,
                                                                    }}
                                                                >
                                                                    {si.linkedStandards
                                                                        .map((std) =>
                                                                            showStdDesc
                                                                                ? std.description
                                                                                : `[${std.statementNotation ?? std.guid}]`
                                                                        )
                                                                        .join(' ')}
                                                                </div>
                                                            )}
                                                        </li>
                                                    ))}
                                                </ul>
                                            )}
                                        </div>
                                    </td>
                                ) : (
                                    <td
                                        key={`missing-${i}`}
                                        className="level-cell"
                                        aria-label={t('rubricBuilder.level_missing')}
                                        style={{
                                            verticalAlign: 'middle',
                                            textAlign: 'center',
                                            color: 'var(--text-dim)',
                                            border: format.showBorders ? '1px dashed var(--border)' : 'none',
                                        }}
                                    >
                                        —
                                    </td>
                                )
                            )}
                            {format.showWeights && (
                                <td
                                    style={{
                                        textAlign: 'center',
                                        verticalAlign: 'middle',
                                        border: format.showBorders ? '1px solid var(--border)' : 'none',
                                        padding: '10px 12px',
                                    }}
                                >
                                    <input
                                        type="number"
                                        value={c.weight}
                                        onChange={(e) => updateCriterion(c.id, { weight: Number(e.target.value) })}
                                        aria-label={t('rubricBuilder.label_weight')}
                                        title={
                                            scoringMode === 'total-points'
                                                ? t('rubricBuilder.weights_ignored_total_points')
                                                : undefined
                                        }
                                        style={{ ...inputStyle, width: 44, textAlign: 'center' }}
                                        className="hover-border"
                                    />
                                    %
                                </td>
                            )}
                        </tr>
                    ))}
                    <tr>
                        <td
                            colSpan={(format.showWeights ? 2 : 1) + columnCount}
                            style={{
                                padding: 12,
                                textAlign: 'center',
                                border: '1px dashed var(--border)',
                                background: 'transparent',
                            }}
                        >
                            <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
                                <button className="btn btn-ghost btn-sm" onClick={addCriterion}>
                                    <Plus size={14} /> {t('rubricBuilder.action_add_row')}
                                </button>
                                <select
                                    className="btn btn-ghost btn-sm"
                                    aria-label={t('rubricBuilder.action_insert_from_bank')}
                                    style={{ padding: '0 8px', maxWidth: 160 }}
                                    defaultValue=""
                                    onChange={(e) => {
                                        if (!e.target.value) return;
                                        const item = RUBRIC_BANK.find((i) => i.title === e.target.value);
                                        /* v8 ignore next -- select options always resolve from RUBRIC_BANK */
                                        if (item) insertFromBank(item);
                                        e.target.value = ''; // reset
                                    }}
                                >
                                    <option value="" disabled>
                                        {t('rubricBuilder.action_insert_from_bank')}
                                    </option>
                                    {RUBRIC_BANK.map((item) => (
                                        <option key={item.title} value={item.title}>
                                            {item.title}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </td>
                    </tr>
                </tbody>
            </table>

            <div style={{ display: 'flex', justifyContent: 'center', marginTop: 12 }}>
                <button className="btn btn-ghost btn-sm" onClick={addColumn} disabled={!criteria.length}>
                    <Plus size={14} /> {t('rubricBuilder.action_add_column_level')}
                </button>
            </div>

            <style>{`
                .designer-th:hover .th-actions, .designer-td:hover .td-actions { opacity: 1 !important; }
                .hover-border { padding: 4px; margin: -4px; border-radius: 4px; transition: border-color 0.2s, background 0.2s; }
                .hover-border:hover { border-color: var(--border); background: var(--bg-elevated); }
                .hover-border:focus { border-color: var(--focus-ring); background: var(--bg-elevated); outline: none; }
                .hover-border:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
                .designer-td, .designer-th { transition: opacity 0.2s; }
                .md-hint { position: absolute; right: 8px; bottom: 8px; font-size: 0.7em; color: var(--text-dim); opacity: 0; transition: opacity 0.2s; pointer-events: none; }
                td:focus-within .md-hint { opacity: 1; }
            `}</style>
        </div>
    );
}
