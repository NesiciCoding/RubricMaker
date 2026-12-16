import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { isLocalMode } from '../store/storage';
import { flushSync } from 'react-dom';
import PageTour from '../components/Tour/PageTour';
import { usePageTourState } from '../hooks/usePageTourState';
import { useNavigate } from 'react-router-dom';
import {
    Plus,
    Search,
    Edit2,
    Trash2,
    Archive,
    Copy,
    BookOpen,
    Users,
    Upload,
    GitCompare,
    ClipboardPaste,
    Check,
    Layers,
    Users2,
    X,
    LayoutGrid,
    List,
} from 'lucide-react';
import { DragDropContext, Droppable, type DropResult } from '@hello-pangea/dnd';
import Topbar from '../components/Layout/Topbar';
import { useTranslation } from 'react-i18next';
import { useAssessment, useAuthoring, useClasses, useGrading, useSettings, useStudents } from '../context/AppContext';
import { useDbStatus } from '../hooks/useDbStatus';
import { useToast } from '../hooks/useToast';
import { storageSync } from '../services/database';
import { addToPendingQueue } from '../store/storage';
import type { Folder, MaterialSharing, Rubric } from '../types';
import type { VoTrack, CefrLevel, CohortFilter as CohortFilterValue } from '../types';
import { VO_TRACKS, VO_TRACK_LABELS, VO_TRACK_COLORS, VO_TRACK_DEFAULT_CEFR } from '../data/voTracks';
import { CEFR_LEVEL_COLORS } from '../data/cefrDescriptors';
import CefrBadge from '../components/CEFR/CefrBadge';
import ImportRubricModal from '../components/Rubric/ImportRubricModal';
import GroupGradeModal from '../components/Rubric/GroupGradeModal';
import NewRubricChooserModal from '../components/Rubric/NewRubricChooserModal';
import RubricCard, { type RubricCardActions } from '../components/Rubric/RubricCard';
import FolderBar from '../components/Folders/FolderBar';
import MoveToMenu from '../components/Folders/MoveToMenu';
import DraggableRow from '../components/ui/DraggableRow';
import { resolveListDrop } from '../utils/folderDrop';
import FolderNameModal from '../components/Folders/FolderNameModal';
import Modal from '../components/ui/Modal';
import SegmentedToggle from '../components/ui/SegmentedToggle';
import type { ParsedRubric } from '../utils/rubricImport';
import { encodeRubricShareCode, decodeRubricShareCode } from '../utils/rubricImport';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import CardGrid from '../components/ui/CardGrid';
import { EmptyState } from '../components/ui/EmptyState';
import { useConfirm } from '../hooks/useConfirm';
import { useFolderDropTarget } from '../hooks/useFolderDropTarget';
import { sortByDisplayOrder, reorderWithin, displayOrderAfter } from '../utils/displayOrder';
import { ALL_FOLDERS, filterByFolder, folderPathLabel, foldersForKind, nextFolderOrder } from '../utils/folders';
import { cloneRubricForCopy, type RubricInput } from '../utils/rubricClone';
import { rubricInputFromParsed } from '../utils/rubricShareImport';
import {
    inheritedSharing,
    isShared,
    resolveFolderSharing,
    resolveSharing,
    type SharedEntry,
} from '../utils/materialSharing';
import SharingControl from '../components/Sharing/SharingControl';
import SharingModal from '../components/Sharing/SharingModal';
import SharedMaterialsSection from '../components/Sharing/SharedMaterialsSection';
import { getCohortStudentIds, isAllCohorts, ALL_COHORTS } from '../utils/cohortAggregator';
import CohortFilter from '../components/CohortFilter';
import { textOnTheme } from '../utils/contrastCheck';
import { useHerePath } from '../hooks/useHerePath';
import { gradeStudentPath } from '../utils/gradingQueue';
import { comparePath, speakingPath } from '../utils/rubricPaths';

const UNDO_DELETE_MS = 8000;

export default function RubricList() {
    const { t } = useTranslation();
    const tour = usePageTourState('rubrics');
    const navigate = useNavigate();
    const herePath = useHerePath();
    const { showToast, dismissToast } = useToast();
    const { students } = useStudents();
    const { classes } = useClasses();
    const { studentRubrics, createGroupStudentRubrics } = useGrading();
    const { peerReviews } = useAssessment();

    const {
        rubrics,
        // `= []` guards page tests and older local snapshots that predate the collection.
        folders = [],
        gradeScales = [],
        addRubric,
        updateRubric,
        deleteRubric,
        addFolder,
        updateFolder,
        deleteFolder,
        userTemplates,
    } = useAuthoring();
    const { settings } = useSettings();

    const [search, setSearch] = useState('');
    const [view, setView] = useState<'cards' | 'list'>('cards');
    const [subjectFilter, setSubjectFilter] = useState<string>('all');
    const [cohortFilter, setCohortFilter] = useState<CohortFilterValue>(ALL_COHORTS);
    const [activeFolder, setActiveFolder] = useState<string>(ALL_FOLDERS);
    // `parentId` is where a new folder is created: the folder you are inside of, if any.
    const [folderModal, setFolderModal] = useState<{ folder?: Folder; parentId?: string } | null>(null);
    const { confirm, dialogProps: confirmDialogProps } = useConfirm();
    const [showImport, setShowImport] = useState(false);
    const [showNewChooser, setShowNewChooser] = useState(false);
    const [copiedId, setCopiedId] = useState<string | null>(null);
    const [showCodeImport, setShowCodeImport] = useState(false);
    const [pastedCode, setPastedCode] = useState('');
    const [codeImportError, setCodeImportError] = useState<string | null>(null);
    const [differentiateId, setDifferentiateId] = useState<string | null>(null);
    const [diffTrack, setDiffTrack] = useState<VoTrack>('havo');
    const [diffCefr, setDiffCefr] = useState<CefrLevel>('B1');
    const [folderShare, setFolderShare] = useState<Folder | null>(null);
    const dbStatus = useDbStatus();

    // Group grading (phase 1): pick students to share one grade, then jump into the normal
    // single-student grading UI — saving any member duplicates scores to the rest of the group.
    const [groupModalRubric, setGroupModalRubric] = useState<Rubric | null>(null);

    function startGroupGrading(studentIds: string[], groupName: string) {
        /* v8 ignore next -- provably dead: the start button is disabled below 2 selections and only renders with a modal rubric */
        if (!groupModalRubric || studentIds.length < 2) return;
        const srs = createGroupStudentRubrics(
            groupModalRubric.id,
            studentIds,
            groupName.trim() || undefined,
            groupModalRubric.criteria
        );
        setGroupModalRubric(null);
        navigate(gradeStudentPath(groupModalRubric.id, srs[0].studentId, herePath));
    }

    // Rubric sharing flow (Supabase mode only)
    const [shareModal, setShareModal] = useState<{ rubricId: string; rubricName: string } | null>(null);
    const [shareEmail, setShareEmail] = useState('');
    const [shareMode, setShareMode] = useState<'read' | 'edit'>('read');
    const [shareStatus, setShareStatus] = useState<'idle' | 'loading' | 'success' | 'error' | 'notfound'>('idle');
    const [shareErrorMsg, setShareErrorMsg] = useState('');
    const [shareList, setShareList] = useState<
        { userId: string; email?: string; displayName?: string; mode: 'read' | 'edit' }[]
    >([]);
    const [shareListLoading, setShareListLoading] = useState(false);

    const openShareModal = useCallback(
        async (rubricId: string, rubricName: string) => {
            setShareModal({ rubricId, rubricName });
            setShareEmail('');
            setShareStatus('idle');
            setShareList([]);
            /* v8 ignore next -- provably dead: the share button only renders when dbStatus.isConnected */
            if (!dbStatus.isConnected) return;
            setShareListLoading(true);
            try {
                const list = await storageSync.adapter.fetchRubricShares(rubricId);
                setShareList(list);
            } catch {
                /* ignore */
            }
            setShareListLoading(false);
        },
        [dbStatus.isConnected]
    );

    async function handleShare() {
        if (!shareModal || !shareEmail.trim()) return;
        setShareStatus('loading');
        try {
            const result = await storageSync.adapter.shareRubricWithEmail(
                shareModal.rubricId,
                shareEmail.trim(),
                shareMode
            );
            if (result.success) {
                setShareStatus('success');
                setShareEmail('');
                // Refresh list
                const list = await storageSync.adapter.fetchRubricShares(shareModal.rubricId);
                setShareList(list);
            } else if ((result as { notFound?: boolean }).notFound) {
                setShareStatus('notfound');
                setShareErrorMsg(shareEmail.trim());
            } else {
                setShareStatus('error');
                setShareErrorMsg(result.error ?? 'Unknown error');
            }
        } catch (e) {
            setShareStatus('error');
            setShareErrorMsg(String(e));
        }
    }

    async function handleUnshare(userId: string) {
        /* v8 ignore next -- provably dead: unshare rows only render inside the share modal */
        if (!shareModal) return;
        await storageSync.adapter.unshareRubric(shareModal.rubricId, userId);
        setShareList((prev) => prev.filter((s) => s.userId !== userId));
    }

    function setRubricSharing(rubricId: string, sharing: MaterialSharing | undefined) {
        const r = rubrics.find((x) => x.id === rubricId);
        /* v8 ignore next -- provably dead: the sharing control only renders for live rubrics in the share modal */
        if (r) updateRubric({ ...r, sharing });
    }

    const duplicateShared = useCallback(
        (entry: SharedEntry<Rubric>) => {
            const copy = addRubric(
                cloneRubricForCopy(entry.item, {
                    name: t('rubricList.copy_name', { name: entry.item.name }),
                    folderId: undefined,
                })
            );
            showToast(t('rubricList.duplicated_toast', { name: copy.name }), 'success', {
                action: { label: t('rubricList.open_copy'), onClick: () => navigate(`/rubrics/${copy.id}`) },
            });
        },
        [addRubric, t, showToast, navigate]
    );

    const handleCopyShareCode = useCallback(
        (rubricId: string) => {
            const rubric = rubrics.find((r) => r.id === rubricId);
            /* v8 ignore next -- provably dead: the copy button only renders for live rubrics */
            if (!rubric) return;
            navigator.clipboard.writeText(encodeRubricShareCode(rubric));
            setCopiedId(rubricId);
            setTimeout(() => setCopiedId(null), 2000);
        },
        [rubrics]
    );

    const handleSharePreview = useCallback(
        (rubricId: string) => {
            const rubric = rubrics.find((r) => r.id === rubricId);
            /* v8 ignore next -- provably dead: the preview button only renders for live rubrics */
            if (!rubric) return;
            const url = `${window.location.origin}${window.location.pathname}#/preview/${encodeRubricShareCode(rubric)}`;
            navigator.clipboard.writeText(url);
            setCopiedId('preview-' + rubricId);
            setTimeout(() => setCopiedId(null), 2000);
        },
        [rubrics]
    );

    function rubricFromImport(parsed: ParsedRubric): RubricInput {
        return rubricInputFromParsed(parsed, {
            gradeScaleIds: gradeScales.map((scale) => scale.id),
            defaultGradeScaleId: settings.defaultGradeScaleId,
            fallbackName: t('rubricList.imported_rubric_name'),
        });
    }

    function handleImportFromCode() {
        try {
            const newR = addRubric(rubricFromImport(decodeRubricShareCode(pastedCode)));
            setShowCodeImport(false);
            setPastedCode('');
            setCodeImportError(null);
            navigate(`/rubrics/${newR.id}`);
        } catch {
            setCodeImportError(t('rubricList.share_code_invalid'));
        }
    }

    // The delete is held back for as long as its Undo toast shows, so undoing needs no way to
    // rebuild the rubric, its grades or its version history; leaving the page (or closing/reloading the
    // tab) commits it at once.
    const [pendingDeleteIds, setPendingDeleteIds] = useState<ReadonlySet<string>>(new Set());
    const pendingDeletes = useRef(new Map<string, { timer: ReturnType<typeof setTimeout>; toastId: number }>());
    const latest = useRef({ deleteRubric, dismissToast, studentRubrics, peerReviews });
    useEffect(() => {
        latest.current = { deleteRubric, dismissToast, studentRubrics, peerReviews };
    }, [deleteRubric, dismissToast, studentRubrics, peerReviews]);
    useEffect(() => {
        const pending = pendingDeletes.current;
        const commitPendingDeletes = () => {
            for (const [id, { timer, toastId }] of pending) {
                clearTimeout(timer);
                latest.current.dismissToast(toastId);
                latest.current.deleteRubric(id);
            }
            pending.clear();
        };
        // pagehide can be the last thing this tab runs, and React would only process the dispatch
        // (and the effect that pushes it to Supabase) afterwards. flushSync applies it, and the
        // offline localStorage write, right now; when connected the deletes are also queued so the
        // next session sends them even if this tab's requests never complete.
        const commitBeforePageExit = () => {
            if (pending.size === 0) return;
            if (storageSync.isConnected()) {
                const { studentRubrics, peerReviews } = latest.current;
                const queueDelete = (entity: string, entityId: string) =>
                    addToPendingQueue({ entity, action: 'delete', payload: null, entityId });
                for (const id of pending.keys()) {
                    queueDelete('rubric', id);
                    for (const sr of studentRubrics) if (sr.rubricId === id) queueDelete('studentRubric', sr.id);
                    for (const pr of peerReviews) if (pr.rubricId === id) queueDelete('peerReview', pr.id);
                }
            }
            flushSync(commitPendingDeletes);
        };
        window.addEventListener('pagehide', commitBeforePageExit);
        return () => {
            window.removeEventListener('pagehide', commitBeforePageExit);
            commitPendingDeletes();
        };
    }, []);

    const settlePendingDelete = useCallback((id: string) => {
        clearTimeout(pendingDeletes.current.get(id)?.timer);
        pendingDeletes.current.delete(id);
        setPendingDeleteIds((prev) => new Set([...prev].filter((x) => x !== id)));
    }, []);

    const requestDelete = useCallback(
        async (r: Rubric) => {
            const gradeCount = latest.current.studentRubrics.filter(
                (sr) => sr.rubricId === r.id && !sr.deletedAt
            ).length;
            const ok = await confirm({
                title: t('rubricList.delete_rubric_title'),
                message: t('rubricList.delete_rubric_warning', { count: gradeCount }),
                confirmLabel: t('common.delete'),
            });
            if (!ok) return;
            const toastId = showToast(t('rubricList.deleted_toast', { name: r.name }), 'info', {
                durationMs: UNDO_DELETE_MS,
                action: { label: t('common.undo'), onClick: () => settlePendingDelete(r.id) },
            });
            const timer = setTimeout(() => {
                settlePendingDelete(r.id);
                latest.current.deleteRubric(r.id);
            }, UNDO_DELETE_MS);
            pendingDeletes.current.set(r.id, { timer, toastId });
            setPendingDeleteIds((prev) => new Set(prev).add(r.id));
        },
        [confirm, t, showToast, settlePendingDelete]
    );

    const { archiveRubric, restoreRubric } = useAuthoring();
    const handleArchive = useCallback(
        (r: Rubric) => {
            archiveRubric(r.id);
            showToast(t('rubricList.archived_toast', { name: r.name }), 'info', {
                action: { label: t('common.undo'), onClick: () => restoreRubric(r.id) },
            });
        },
        [archiveRubric, restoreRubric, showToast, t]
    );

    const uniqueSubjects = Array.from(new Set(rubrics.map((r) => r.subject).filter(Boolean))).sort();

    const cohortStudentIds = getCohortStudentIds(students, classes, cohortFilter);
    const rubricFolders = foldersForKind(folders, 'rubric');
    const activeRubrics = sortByDisplayOrder(rubrics.filter((r) => !r.archivedAt));
    const filtered = filterByFolder(activeRubrics, activeFolder).filter((r) => {
        if (pendingDeleteIds.has(r.id)) return false;
        const matchesSearch =
            r.name.toLowerCase().includes(search.toLowerCase()) ||
            r.subject.toLowerCase().includes(search.toLowerCase());
        const matchesSubject = subjectFilter === 'all' || r.subject === subjectFilter;
        const matchesCohort =
            isAllCohorts(cohortFilter) ||
            studentRubrics.some((sr) => sr.rubricId === r.id && cohortStudentIds.has(sr.studentId));
        return matchesSearch && matchesSubject && matchesCohort;
    });
    const { dropFolderId, draggingRow, startFolderDrop, endFolderDrop } = useFolderDropTarget();

    function handleDragEnd(result: DropResult) {
        const drop = resolveListDrop(result, endFolderDrop(), 'rubric-list');
        if (drop?.kind === 'file') {
            const rubric = filtered[drop.index];
            if (rubric) moveRubric(rubric, drop.folderId);
        } else if (drop?.kind === 'reorder') {
            // Only the rubrics on screen trade places, so this works inside a folder or a search too.
            for (const [rubric, order] of reorderWithin(activeRubrics, filtered, drop.from, drop.to)) {
                if (rubric.displayOrder !== order) updateRubric({ ...rubric, displayOrder: order });
            }
        }
    }

    function moveFolder(folder: Folder, parentId: string | undefined) {
        if (folder.parentId === parentId) return;
        updateFolder({
            ...folder,
            parentId,
            displayOrder: nextFolderOrder(folders, 'rubric', parentId),
        });
        const target = parentId ? rubricFolders.find((f) => f.id === parentId) : undefined;
        showToast(
            target
                ? t('folders.moved_toast', { name: target.name })
                : t('folders.moved_toast', { name: t('folders.move_to_root') }),
            'success'
        );
    }

    function moveRubric(rubric: Rubric, folderId: string | undefined) {
        if ((rubric.folderId ?? undefined) === folderId) return;
        updateRubric({ ...rubric, folderId });
        const target = folderId ? rubricFolders.find((f) => f.id === folderId) : undefined;
        showToast(
            target
                ? t('folders.moved_toast', { name: target.name })
                : t('folders.moved_toast', { name: t('folders.move_to_unfiled') }),
            'success'
        );
    }

    function submitFolderName(name: string) {
        const editing = folderModal?.folder;
        if (editing) {
            updateFolder({ ...editing, name });
            showToast(t('folders.renamed_toast'), 'success');
        } else {
            const parentId = folderModal?.parentId;
            const folder = addFolder({
                name,
                kind: 'rubric',
                parentId,
                displayOrder: nextFolderOrder(folders, 'rubric', parentId),
            });
            setActiveFolder(folder.id);
            showToast(t('folders.created_toast', { name }), 'success');
        }
        setFolderModal(null);
    }

    async function handleDeleteFolder(folder: Folder) {
        const ok = await confirm({
            title: t('folders.delete_title'),
            message: t('folders.delete_warning', { name: folder.name }),
            confirmLabel: t('common.delete'),
            danger: true,
        });
        if (!ok) return;
        deleteFolder(folder.id, 'rubric');
        if (activeFolder === folder.id) setActiveFolder(ALL_FOLDERS);
        showToast(t('folders.deleted_toast', { name: folder.name }), 'success');
    }

    const openDifferentiate = useCallback((rubricId: string) => {
        const defaultTrack: VoTrack = 'havo';
        setDifferentiateId(rubricId);
        setDiffTrack(defaultTrack);
        setDiffCefr(VO_TRACK_DEFAULT_CEFR[defaultTrack]);
    }, []);

    function handleDifferentiate() {
        const r = rubrics.find((x) => x.id === differentiateId);
        /* v8 ignore next -- provably dead: differentiateId is only set from a rendered rubric */
        if (!r) return;
        const newR = addRubric(
            cloneRubricForCopy(r, { name: `${r.name} (${VO_TRACK_LABELS[diffTrack]})`, cefrTargetLevel: diffCefr })
        );
        setDifferentiateId(null);
        navigate(`/rubrics/${newR.id}`);
    }

    const handleDuplicate = useCallback(
        (rubricId: string) => {
            const sorted = sortByDisplayOrder(rubrics);
            const index = sorted.findIndex((x) => x.id === rubricId);
            /* v8 ignore next -- provably dead: the duplicate button only renders for live rubrics */
            if (index < 0) return;
            const r = sorted[index];
            const { order, updates } = displayOrderAfter(sorted, index);
            for (const [rubric, displayOrder] of updates) updateRubric({ ...rubric, displayOrder });
            const copy = addRubric(
                cloneRubricForCopy(r, { name: t('rubricList.copy_name', { name: r.name }), displayOrder: order })
            );
            showToast(t('rubricList.duplicated_toast', { name: copy.name }), 'success', {
                action: { label: t('rubricList.open_copy'), onClick: () => navigate(`/rubrics/${copy.id}`) },
            });
        },
        [rubrics, updateRubric, addRubric, t, showToast, navigate]
    );

    // Hoisted so every card reads a cheap lookup instead of each one filtering/deduping the full
    // studentRubrics array itself — O(rubrics × studentRubrics) turns into O(studentRubrics) once
    // per render instead of once per card (#670).
    const gradedCountByRubric = useMemo(() => {
        const studentIdsByRubric = new Map<string, Set<string>>();
        for (const sr of studentRubrics) {
            let ids = studentIdsByRubric.get(sr.rubricId);
            if (!ids) {
                ids = new Set();
                studentIdsByRubric.set(sr.rubricId, ids);
            }
            ids.add(sr.studentId);
        }
        const counts = new Map<string, number>();
        for (const [rubricId, ids] of studentIdsByRubric) counts.set(rubricId, ids.size);
        return counts;
    }, [studentRubrics]);

    // Also hoisted above the card loop: every card showed the same speaking-session roster, so
    // this was being recomputed (and its options re-rendered) once per card rather than once
    // for the whole page (#670).
    const classStudents = useMemo(
        () => (settings.activeClassId ? students.filter((s) => s.classId === settings.activeClassId) : students),
        [students, settings.activeClassId]
    );

    const goToRubric = useCallback((rubricId: string) => navigate(`/rubrics/${rubricId}`), [navigate]);
    const goToGradeQueue = useCallback((rubricId: string) => navigate(`/rubrics/${rubricId}/grade`), [navigate]);
    const goToPeerReview = useCallback((rubricId: string) => navigate(`/rubrics/${rubricId}/peer-review`), [navigate]);
    // Statistics and export both read ?rubric= so the card's rubric survives the jump instead of
    // the page defaulting to whichever rubric happens to be first in the library.
    const goToStatistics = useCallback(
        (rubricId: string) =>
            navigate(
                `/statistics?rubric=${rubricId}${settings.activeClassId ? `&class=${settings.activeClassId}` : ''}`
            ),
        [navigate, settings.activeClassId]
    );
    const goToExport = useCallback(
        (rubricId: string) =>
            navigate(`/export?rubric=${rubricId}${settings.activeClassId ? `&class=${settings.activeClassId}` : ''}`),
        [navigate, settings.activeClassId]
    );
    const goToCompare = useCallback(
        (rubricId: string) => {
            const activeClass = classes.find((c) => c.id === settings.activeClassId);
            navigate(comparePath(rubricId, activeClass?.id, herePath));
        },
        [classes, settings.activeClassId, navigate, herePath]
    );
    const goToSpeaking = useCallback(
        (rubricId: string, studentId: string) => navigate(speakingPath(rubricId, studentId, herePath)),
        [navigate, herePath]
    );
    const openGroupGradeModal = useCallback((rubric: Rubric) => {
        setGroupModalRubric(rubric);
    }, []);

    const cardActions: RubricCardActions = useMemo(
        () => ({
            onEdit: goToRubric,
            onDuplicate: handleDuplicate,
            onDelete: requestDelete,
            onArchive: handleArchive,
            onDifferentiate: openDifferentiate,
            onCopyShareCode: handleCopyShareCode,
            onSharePreview: handleSharePreview,
            onOpenShareModal: openShareModal,
            onGradeStudents: goToGradeQueue,
            onCompare: goToCompare,
            onGroupGrade: openGroupGradeModal,
            onPeerReview: goToPeerReview,
            onStatistics: goToStatistics,
            onExport: goToExport,
            onSpeakingSelect: goToSpeaking,
        }),
        [
            goToRubric,
            handleDuplicate,
            requestDelete,
            handleArchive,
            openDifferentiate,
            handleCopyShareCode,
            handleSharePreview,
            openShareModal,
            goToGradeQueue,
            goToCompare,
            openGroupGradeModal,
            goToPeerReview,
            goToStatistics,
            goToExport,
            goToSpeaking,
        ]
    );

    function handleImport(parsed: ParsedRubric & { name: string; subject: string }) {
        const newR = addRubric(rubricFromImport(parsed));
        setShowImport(false);
        navigate(`/rubrics/${newR.id}`);
    }

    return (
        <>
            <PageTour {...tour.tourProps} />
            <Topbar
                classSelector
                title={t('rubricList.title')}
                actions={
                    <>
                        <button className="btn btn-ghost btn-sm" onClick={tour.start}>
                            {t('tutorial.page_tour_button')}
                        </button>
                        <button
                            data-tour="rl-import"
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                                setShowCodeImport(true);
                                setPastedCode('');
                                setCodeImportError(null);
                            }}
                        >
                            <ClipboardPaste size={15} /> {t('rubricList.code_import_button')}
                        </button>
                        <button className="btn btn-secondary btn-sm" onClick={() => setShowImport(true)}>
                            <Upload size={15} /> {t('rubricList.import_rubric')}
                        </button>
                        <button
                            data-tour="rl-new"
                            className="btn btn-primary btn-sm"
                            onClick={() => setShowNewChooser(true)}
                        >
                            <Plus size={15} /> {t('rubricList.new_rubric')}
                        </button>
                    </>
                }
            />
            <div className="page-content fade-in">
                <div data-tour="rl-filters" style={{ display: 'flex', gap: 12, marginBottom: 20, flexWrap: 'wrap' }}>
                    <div style={{ position: 'relative', flex: 1, minWidth: 200, maxWidth: 400 }}>
                        <Search
                            size={15}
                            style={{
                                position: 'absolute',
                                left: 12,
                                top: '50%',
                                transform: 'translateY(-50%)',
                                color: 'var(--text-dim)',
                            }}
                        />
                        <input
                            type="text"
                            placeholder={t('rubricList.search_rubrics')}
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            style={{ paddingLeft: 36, width: '100%' }}
                        />
                    </div>
                    {uniqueSubjects.length > 0 && (
                        <select
                            value={subjectFilter}
                            onChange={(e) => setSubjectFilter(e.target.value)}
                            style={{ minWidth: 150, width: 'auto' }}
                            aria-label={t('rubricList.all_subjects')}
                        >
                            <option value="all">{t('rubricList.all_subjects')}</option>
                            {uniqueSubjects.map((subj) => (
                                <option key={subj} value={subj}>
                                    {subj}
                                </option>
                            ))}
                        </select>
                    )}
                    <CohortFilter classes={classes} value={cohortFilter} onChange={setCohortFilter} />
                    <div style={{ marginLeft: 'auto' }}>
                        <SegmentedToggle
                            ariaLabel={t('common.view')}
                            value={view}
                            onChange={setView}
                            options={[
                                {
                                    value: 'cards',
                                    label: t('common.view_cards'),
                                    icon: <LayoutGrid size={14} />,
                                },
                                { value: 'list', label: t('common.view_list'), icon: <List size={14} /> },
                            ]}
                        />
                    </div>
                </div>

                <DragDropContext onBeforeCapture={startFolderDrop} onDragEnd={handleDragEnd}>
                    <div data-tour="rl-folders">
                        <FolderBar
                            folders={folders}
                            kind="rubric"
                            activeFolderId={activeFolder}
                            items={rubrics.filter((r) => !r.archivedAt)}
                            onSelect={setActiveFolder}
                            onCreate={(parentId) => setFolderModal({ parentId })}
                            onRename={(f) => setFolderModal({ folder: f })}
                            onDelete={handleDeleteFolder}
                            onMoveFolder={moveFolder}
                            dropFolderId={dropFolderId}
                            draggingRow={draggingRow}
                            onShare={setFolderShare}
                            isFolderShared={(f) =>
                                isShared(resolveFolderSharing(f, rubricFolders, settings.materialSharing).sharing)
                            }
                        />
                    </div>
                    {filtered.length === 0 ? (
                        <EmptyState
                            icon={BookOpen}
                            title={activeFolder === ALL_FOLDERS ? t('rubricList.no_rubrics') : t('folders.empty')}
                            description={
                                activeFolder === ALL_FOLDERS
                                    ? t('rubricList.create_first_instruction')
                                    : t('folders.empty_hint')
                            }
                            action={{
                                label: t('rubricList.create_rubric'),
                                icon: Plus,
                                onClick: () => setShowNewChooser(true),
                            }}
                        />
                    ) : view === 'list' ? (
                        <div style={{ overflowX: 'auto' }}>
                            <table className="data-table">
                                <thead>
                                    <tr>
                                        <th>{t('rubricList.col_name')}</th>
                                        <th>{t('rubricList.col_subject')}</th>
                                        <th>{t('rubricList.col_criteria')}</th>
                                        <th>{t('rubricList.col_levels')}</th>
                                        <th>{t('rubricList.col_graded')}</th>
                                        <th>{t('rubricList.col_cefr')}</th>
                                        <th>{t('common.actions')}</th>
                                    </tr>
                                </thead>
                                <Droppable droppableId="rubric-list">
                                    {(droppableProvided) => (
                                        <tbody ref={droppableProvided.innerRef} {...droppableProvided.droppableProps}>
                                            {filtered.map((r, idx) => {
                                                const gradedCount = gradedCountByRubric.get(r.id) ?? 0;
                                                return (
                                                    <DraggableRow
                                                        key={r.id}
                                                        draggableId={r.id}
                                                        index={idx}
                                                        gripLabel={t('folders.drag_handle')}
                                                        onClick={() => navigate(`/rubrics/${r.id}`)}
                                                    >
                                                        {(grip) => (
                                                            <>
                                                                <td style={{ fontWeight: 500 }}>
                                                                    <div
                                                                        style={{
                                                                            display: 'flex',
                                                                            alignItems: 'center',
                                                                            gap: 6,
                                                                        }}
                                                                    >
                                                                        {grip}
                                                                        <span id={`rubric-row-name-${r.id}`}>
                                                                            {r.name}
                                                                        </span>
                                                                    </div>
                                                                </td>
                                                                <td className="text-muted text-sm">
                                                                    {r.subject || '—'}
                                                                </td>
                                                                <td>{r.criteria.length}</td>
                                                                <td>{r.criteria[0]?.levels.length ?? 0}</td>
                                                                <td>{gradedCount}</td>
                                                                <td>
                                                                    {r.cefrTargetLevel ? (
                                                                        <CefrBadge
                                                                            level={r.cefrTargetLevel}
                                                                            size="sm"
                                                                        />
                                                                    ) : (
                                                                        '—'
                                                                    )}
                                                                </td>
                                                                <td onClick={(e) => e.stopPropagation()}>
                                                                    <div style={{ display: 'flex', gap: 4 }}>
                                                                        <button
                                                                            className="btn btn-ghost btn-icon btn-sm"
                                                                            title={t('rubricList.action_edit')}
                                                                            aria-label={t('rubricList.action_edit')}
                                                                            aria-describedby={`rubric-row-name-${r.id}`}
                                                                            onClick={() => navigate(`/rubrics/${r.id}`)}
                                                                        >
                                                                            <Edit2 size={14} />
                                                                        </button>
                                                                        <button
                                                                            className="btn btn-ghost btn-icon btn-sm"
                                                                            title={t('rubricList.grade_students')}
                                                                            aria-label={t('rubricList.grade_students')}
                                                                            aria-describedby={`rubric-row-name-${r.id}`}
                                                                            onClick={() =>
                                                                                navigate(`/rubrics/${r.id}/grade`)
                                                                            }
                                                                        >
                                                                            <Users size={14} />
                                                                        </button>
                                                                        <button
                                                                            className="btn btn-ghost btn-icon btn-sm"
                                                                            title={t('rubricList.action_compare')}
                                                                            aria-label={t('rubricList.action_compare')}
                                                                            aria-describedby={`rubric-row-name-${r.id}`}
                                                                            onClick={() => {
                                                                                const activeClass = classes.find(
                                                                                    (c) =>
                                                                                        c.id === settings.activeClassId
                                                                                );
                                                                                navigate(
                                                                                    comparePath(
                                                                                        r.id,
                                                                                        activeClass?.id,
                                                                                        herePath
                                                                                    )
                                                                                );
                                                                            }}
                                                                        >
                                                                            <GitCompare size={14} />
                                                                        </button>
                                                                        <button
                                                                            className="btn btn-ghost btn-icon btn-sm"
                                                                            title={t('rubricList.action_duplicate')}
                                                                            aria-label={t(
                                                                                'rubricList.action_duplicate'
                                                                            )}
                                                                            aria-describedby={`rubric-row-name-${r.id}`}
                                                                            onClick={() => handleDuplicate(r.id)}
                                                                        >
                                                                            <Copy size={14} />
                                                                        </button>
                                                                        <MoveToMenu
                                                                            folders={rubricFolders}
                                                                            kind="rubric"
                                                                            currentFolderId={r.folderId}
                                                                            rootLabel={t('folders.move_to_unfiled')}
                                                                            onMove={(folderId) =>
                                                                                moveRubric(r, folderId)
                                                                            }
                                                                        />
                                                                        <button
                                                                            className="btn btn-ghost btn-icon btn-sm"
                                                                            title={t('rubricList.archive')}
                                                                            aria-label={t('rubricList.archive')}
                                                                            aria-describedby={`rubric-row-name-${r.id}`}
                                                                            onClick={() => handleArchive(r)}
                                                                        >
                                                                            <Archive size={14} />
                                                                        </button>
                                                                        <button
                                                                            className="btn btn-ghost btn-icon btn-sm"
                                                                            title={t('rubricList.action_delete')}
                                                                            aria-label={t('rubricList.action_delete')}
                                                                            aria-describedby={`rubric-row-name-${r.id}`}
                                                                            style={{ color: 'var(--red-text)' }}
                                                                            onClick={() => requestDelete(r)}
                                                                        >
                                                                            <Trash2 size={14} />
                                                                        </button>
                                                                    </div>
                                                                </td>
                                                            </>
                                                        )}
                                                    </DraggableRow>
                                                );
                                            })}
                                            {droppableProvided.placeholder}
                                        </tbody>
                                    )}
                                </Droppable>
                            </table>
                        </div>
                    ) : (
                        <Droppable droppableId="rubric-list">
                            {(droppableProvided) => (
                                <CardGrid ref={droppableProvided.innerRef} {...droppableProvided.droppableProps}>
                                    {filtered.map((r, idx) => (
                                        <RubricCard
                                            key={r.id}
                                            rubric={r}
                                            index={idx}
                                            reorderable
                                            gradedCount={gradedCountByRubric.get(r.id) ?? 0}
                                            dbConnected={dbStatus.isConnected}
                                            isCopied={copiedId === r.id}
                                            isPreviewCopied={copiedId === 'preview-' + r.id}
                                            classStudents={classStudents}
                                            hasActiveClass={!!settings.activeClassId}
                                            actions={cardActions}
                                            folderLabel={folderPathLabel(rubricFolders, r.folderId)}
                                            sharing={
                                                resolveSharing(
                                                    r.sharing,
                                                    r.folderId,
                                                    rubricFolders,
                                                    settings.materialSharing
                                                ).sharing
                                            }
                                            moveMenuFor={(rubric) => (
                                                <MoveToMenu
                                                    folders={rubricFolders}
                                                    kind="rubric"
                                                    currentFolderId={rubric.folderId}
                                                    rootLabel={t('folders.move_to_unfiled')}
                                                    onMove={(folderId) => moveRubric(rubric, folderId)}
                                                />
                                            )}
                                        />
                                    ))}
                                    {droppableProvided.placeholder}
                                </CardGrid>
                            )}
                        </Droppable>
                    )}
                </DragDropContext>

                <SharedMaterialsSection
                    kind="rubric"
                    onOpen={(id) => navigate(`/rubrics/${id}`)}
                    onDuplicate={duplicateShared}
                    subtitle={(r) => r.subject || undefined}
                />

                <ConfirmDialog {...confirmDialogProps} />

                {showNewChooser && (
                    <NewRubricChooserModal
                        userTemplates={userTemplates}
                        onClose={() => setShowNewChooser(false)}
                        onBlank={() => {
                            setShowNewChooser(false);
                            navigate('/rubrics/new');
                        }}
                        onImport={() => {
                            setShowNewChooser(false);
                            setShowImport(true);
                        }}
                        onMarketplace={isLocalMode() ? undefined : () => navigate('/marketplace?kind=rubric')}
                        onPickTemplate={(template) => {
                            setShowNewChooser(false);
                            navigate('/rubrics/new', { state: { template } });
                        }}
                    />
                )}

                {showImport && <ImportRubricModal onClose={() => setShowImport(false)} onImport={handleImport} />}

                {folderModal && (
                    <FolderNameModal
                        title={
                            folderModal.folder
                                ? t('folders.rename_title')
                                : folderModal.parentId
                                  ? t('folders.new_subfolder')
                                  : t('folders.new_folder')
                        }
                        submitLabel={folderModal.folder ? t('folders.rename') : t('folders.create')}
                        initialName={folderModal.folder?.name}
                        onSubmit={submitFolderName}
                        onClose={() => setFolderModal(null)}
                    />
                )}

                {groupModalRubric && (
                    <GroupGradeModal
                        rubric={groupModalRubric}
                        students={
                            settings.activeClassId
                                ? students.filter((s) => s.classId === settings.activeClassId)
                                : students
                        }
                        classes={classes}
                        studentRubrics={studentRubrics}
                        showClassNames={!settings.activeClassId}
                        onClose={() => setGroupModalRubric(null)}
                        onStart={startGroupGrading}
                    />
                )}

                {differentiateId && (
                    <Modal titleId="rubric-differentiate-title" onClose={() => setDifferentiateId(null)} maxWidth={480}>
                        <div className="modal-header">
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                <Layers size={18} style={{ color: 'var(--accent-text)' }} />
                                <div>
                                    <h3 id="rubric-differentiate-title" style={{ fontWeight: 600, fontSize: 15 }}>
                                        {t('voTrack.differentiate_title')}
                                    </h3>
                                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                                        {t('voTrack.differentiate_subtitle')}
                                    </div>
                                </div>
                            </div>
                            <button
                                className="btn btn-ghost btn-icon"
                                aria-label={t('common.close')}
                                onClick={() => setDifferentiateId(null)}
                            >
                                ✕
                            </button>
                        </div>
                        <div className="modal-body">
                            <div
                                style={{
                                    background: 'var(--bg-elevated)',
                                    borderRadius: 8,
                                    padding: '10px 14px',
                                    marginBottom: 18,
                                    fontSize: 13,
                                    color: 'var(--text-muted)',
                                }}
                            >
                                <strong style={{ color: 'var(--text)' }}>
                                    {rubrics.find((r) => r.id === differentiateId)?.name}
                                </strong>
                            </div>

                            <div className="form-group" style={{ marginBottom: 18 }}>
                                <label>{t('voTrack.target_track')}</label>
                                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
                                    {VO_TRACKS.map((track) => (
                                        <button
                                            key={track}
                                            className={`btn btn-sm ${diffTrack === track ? 'btn-primary' : 'btn-ghost'}`}
                                            style={
                                                diffTrack !== track
                                                    ? {
                                                          borderColor: VO_TRACK_COLORS[track],
                                                          color: VO_TRACK_COLORS[track],
                                                      }
                                                    : {}
                                            }
                                            onClick={() => {
                                                setDiffTrack(track);
                                                setDiffCefr(VO_TRACK_DEFAULT_CEFR[track]);
                                            }}
                                        >
                                            {VO_TRACK_LABELS[track]}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div className="form-group">
                                <label>{t('voTrack.suggested_cefr')}</label>
                                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                                    {(['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as CefrLevel[]).map((level) => (
                                        <button
                                            key={level}
                                            className={`btn btn-sm ${diffCefr === level ? 'btn-primary' : 'btn-ghost'}`}
                                            style={
                                                diffCefr !== level
                                                    ? {
                                                          borderColor: CEFR_LEVEL_COLORS[level],
                                                          color: textOnTheme(CEFR_LEVEL_COLORS[level]),
                                                      }
                                                    : {}
                                            }
                                            onClick={() => setDiffCefr(level)}
                                        >
                                            {level}
                                        </button>
                                    ))}
                                </div>
                                <div style={{ marginTop: 10, fontSize: 12, color: 'var(--text-muted)' }}>
                                    {t('rubricList.variant_name_label')}{' '}
                                    <strong style={{ color: 'var(--text)' }}>
                                        {rubrics.find((r) => r.id === differentiateId)?.name} (
                                        {VO_TRACK_LABELS[diffTrack]})
                                    </strong>
                                </div>
                            </div>
                        </div>
                        <div className="modal-footer">
                            <button className="btn btn-secondary" onClick={() => setDifferentiateId(null)}>
                                {t('common.cancel')}
                            </button>
                            <button className="btn btn-primary" onClick={handleDifferentiate}>
                                <Layers size={14} /> {t('voTrack.action_create')}
                            </button>
                        </div>
                    </Modal>
                )}

                {showCodeImport && (
                    <Modal titleId="share-code-import-title" onClose={() => setShowCodeImport(false)} maxWidth={560}>
                        <div className="modal-header">
                            <h3 id="share-code-import-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <ClipboardPaste size={18} aria-hidden="true" /> {t('rubricList.code_import_title')}
                            </h3>
                            <button
                                className="btn btn-ghost btn-icon"
                                aria-label={t('common.close')}
                                onClick={() => setShowCodeImport(false)}
                            >
                                <X size={16} />
                            </button>
                        </div>
                        <div className="modal-body">
                            <p
                                id="share-code-import-desc"
                                style={{ marginBottom: 14, color: 'var(--text-muted)', fontSize: '0.9rem' }}
                            >
                                {t('rubricList.code_import_desc')}
                            </p>
                            <textarea
                                autoFocus
                                value={pastedCode}
                                onChange={(e) => {
                                    setPastedCode(e.target.value);
                                    setCodeImportError(null);
                                }}
                                aria-label={t('rubricList.code_import_title')}
                                aria-describedby={
                                    codeImportError
                                        ? 'share-code-import-desc share-code-import-error'
                                        : 'share-code-import-desc'
                                }
                                aria-invalid={!!codeImportError || undefined}
                                placeholder={t('tooltips.paste_share_code')}
                                style={{
                                    width: '100%',
                                    minHeight: 120,
                                    fontFamily: 'monospace',
                                    fontSize: '0.8rem',
                                    resize: 'vertical',
                                }}
                            />
                            {codeImportError && (
                                <div
                                    id="share-code-import-error"
                                    role="alert"
                                    style={{
                                        marginTop: 10,
                                        color: 'var(--red-text)',
                                        fontSize: '0.875rem',
                                        background: 'var(--red-soft)',
                                        padding: '8px 12px',
                                        borderRadius: 6,
                                    }}
                                >
                                    {codeImportError}
                                </div>
                            )}
                        </div>
                        <div className="modal-footer">
                            <button className="btn btn-secondary" onClick={() => setShowCodeImport(false)}>
                                {t('common.cancel')}
                            </button>
                            <button
                                className="btn btn-primary"
                                disabled={!pastedCode.trim()}
                                onClick={handleImportFromCode}
                            >
                                <Check size={15} /> {t('rubricList.code_import_submit')}
                            </button>
                        </div>
                    </Modal>
                )}
            </div>

            {folderShare && (
                <SharingModal
                    name={folderShare.name}
                    isFolder
                    connected={dbStatus.isConnected}
                    value={folders.find((f) => f.id === folderShare.id)?.sharing}
                    inherited={inheritedSharing(folderShare.parentId, rubricFolders, settings.materialSharing)}
                    onChange={(sharing) => {
                        const current = folders.find((f) => f.id === folderShare.id);
                        /* v8 ignore next -- provably dead: the modal closes with its folder */
                        if (current) updateFolder({ ...current, sharing, updatedAt: new Date().toISOString() });
                    }}
                    onClose={() => setFolderShare(null)}
                />
            )}

            {/* ── Share with colleague modal ── */}
            {shareModal && (
                <Modal
                    titleId="rubric-share-title"
                    onClose={() => {
                        setShareModal(null);
                        setShareStatus('idle');
                    }}
                    maxWidth={480}
                >
                    <div className="modal-header">
                        <h3 id="rubric-share-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <Users2 size={16} /> {t('rubricList.share_modal_title')}
                        </h3>
                        <button
                            className="btn btn-ghost btn-icon"
                            aria-label={t('common.close')}
                            onClick={() => {
                                setShareModal(null);
                                setShareStatus('idle');
                            }}
                        >
                            <X size={16} />
                        </button>
                    </div>
                    <div className="modal-body">
                        <p className="text-muted text-sm" style={{ marginBottom: 16 }}>
                            {t('rubricList.share_modal_desc', { rubric: shareModal.rubricName })}
                        </p>

                        {(() => {
                            const r = rubrics.find((x) => x.id === shareModal.rubricId);
                            /* v8 ignore next -- provably dead: the share modal only opens for live rubrics */
                            if (!r) return null;
                            return (
                                <div
                                    style={{
                                        marginBottom: 16,
                                        padding: '10px 12px',
                                        background: 'var(--bg-elevated)',
                                        borderRadius: 8,
                                    }}
                                >
                                    <SharingControl
                                        value={r.sharing}
                                        inherited={inheritedSharing(
                                            r.folderId,
                                            rubricFolders,
                                            settings.materialSharing
                                        )}
                                        onChange={(next) => setRubricSharing(r.id, next)}
                                    />
                                </div>
                            );
                        })()}
                        <p className="text-sm" style={{ fontWeight: 600, margin: '0 0 8px' }}>
                            {t('sharing.specific_people')}
                        </p>
                        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                            <input
                                type="email"
                                placeholder={t('rubricList.share_email_placeholder')}
                                value={shareEmail}
                                onChange={(e) => {
                                    setShareEmail(e.target.value);
                                    setShareStatus('idle');
                                }}
                                onKeyDown={(e) => e.key === 'Enter' && handleShare()}
                                style={{ flex: 1 }}
                                autoFocus
                            />
                            <select
                                value={shareMode}
                                onChange={(e) => setShareMode(e.target.value as 'read' | 'edit')}
                                style={{ width: 100 }}
                            >
                                <option value="read">{t('rubricList.share_mode_read')}</option>
                                <option value="edit">{t('rubricList.share_mode_edit')}</option>
                            </select>
                        </div>
                        {shareStatus === 'success' && (
                            <p style={{ color: 'var(--green-text)', fontSize: '0.85rem', marginBottom: 8 }}>
                                {t('rubricList.share_success')}
                            </p>
                        )}
                        {shareStatus === 'notfound' && (
                            <p style={{ color: 'var(--red-text)', fontSize: '0.85rem', marginBottom: 8 }}>
                                {t('rubricList.share_notfound', { email: shareErrorMsg })}
                            </p>
                        )}
                        {shareStatus === 'error' && (
                            <p style={{ color: 'var(--red-text)', fontSize: '0.85rem', marginBottom: 8 }}>
                                {shareErrorMsg}
                            </p>
                        )}

                        {/* Current shares */}
                        {shareListLoading && <p className="text-muted text-sm">{t('admin.users_loading')}</p>}
                        {shareList.length > 0 && (
                            <div style={{ marginBottom: 16 }}>
                                <p
                                    className="text-xs text-muted"
                                    style={{ marginBottom: 8, textTransform: 'uppercase', fontWeight: 600 }}
                                >
                                    {t('rubricList.share_shared_with')}
                                </p>
                                {shareList.map((s) => (
                                    <div
                                        key={s.userId}
                                        style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: 8,
                                            padding: '6px 0',
                                            borderBottom: '1px solid var(--border)',
                                        }}
                                    >
                                        <div style={{ flex: 1, fontSize: '0.875rem' }}>
                                            {s.email ?? s.displayName ?? s.userId}
                                        </div>
                                        <span className="badge">{s.mode}</span>
                                        <button
                                            className="btn btn-ghost btn-icon btn-sm"
                                            aria-label={t('rubricList.action_unshare')}
                                            style={{ color: 'var(--red-text)' }}
                                            onClick={() => handleUnshare(s.userId)}
                                        >
                                            <Trash2 size={13} />
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                    <div className="modal-footer">
                        <button
                            className="btn btn-secondary"
                            onClick={() => {
                                setShareModal(null);
                                setShareStatus('idle');
                            }}
                        >
                            {t('common.close')}
                        </button>
                        <button
                            className="btn btn-primary"
                            disabled={!shareEmail.trim() || shareStatus === 'loading'}
                            onClick={handleShare}
                        >
                            <Users2 size={14} /> {shareStatus === 'loading' ? '…' : t('rubricList.share_btn')}
                        </button>
                    </div>
                </Modal>
            )}
        </>
    );
}
