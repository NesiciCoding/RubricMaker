import React, { useState, useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import { useNavigate, useParams, useLocation, useSearchParams } from 'react-router-dom';
import {
    Plus,
    Save,
    ArrowLeft,
    AlertCircle,
    ChevronDown,
    ChevronUp,
    Trash2,
    FileText,
    BookMarked,
    Eye,
    Settings2,
    Timer,
    Calculator,
    Compass,
    ClipboardCheck,
    Undo2,
    Redo2,
    Keyboard,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import PageTour from '../components/Tour/PageTour';
import { getTestBuilderTourSteps } from '../data/TutorialSteps';
import Topbar from '../components/Layout/Topbar';
import { useAssessment, useRoster } from '../context/AppContext';
import { useStoreActions, useStoreSelector } from '../context/useStore';
import { htmlToPlainText } from '../hooks/useTTS';
import { useToast } from '../hooks/useToast';
import { useUnsavedChangesGuard } from '../hooks/useUnsavedChangesGuard';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { nanoid } from '../utils/nanoid';
import { toLocalDatetimeInput } from '../utils/dateInput';
import QuestionEditor from '../components/Tests/QuestionEditor';
import { type PrintTextFields } from '../components/Tests/TestA4Preview';
import TestInspector from '../components/Tests/TestInspector';
import TestSectionWorkspace from '../components/Tests/TestSectionWorkspace';
import QuestionBankModal from '../components/Tests/QuestionBankModal';
import TagFilterChips from '../components/Tests/TagFilterChips';
import { cloneBankItemIntoTest, duplicateQuestion, newQuestion } from '../utils/testQuestionClone';
import {
    bulkCopyMeta,
    bulkDuplicate,
    bulkMoveToSection,
    bulkRemove,
    bulkSetLanguage,
    bulkSetPoints,
    describeSelection,
    pruneSelection,
    rangeBetween,
    type BulkMetaField,
} from '../utils/testBulkOps';
import TestBulkBar from '../components/Tests/TestBulkBar';
import { buildEasierClozeVariant, type ClozeVariantKind } from '../utils/clozeVariant';
import { testAssignBlockers, type TestQuestionIssue } from '../utils/testQuestionIssues';
import type {
    Class,
    Student,
    Test,
    TestQuestion,
    TestQuestionType,
    TestSection,
    CefrLevel,
    CefrSkill,
    QuestionBankSkill,
    QuestionBankItem,
    ConfidenceMode,
} from '../types';
import { CEFR_LEVELS, QUESTION_BANK_SKILLS, QUESTION_BANK_SKILL_LABELS } from '../data/cefrDescriptors';
import { sectionQuestions, isAutoScorable, hasRoutingCycle } from '../utils/placementRouting';
import { clamp } from '../utils/clamp';
import { plainQuestionPromptText } from '../utils/clozeParse';
import { EmptyState } from '../components/ui/EmptyState';
import QuestionTypePicker from '../components/Tests/QuestionTypePicker';
import { convertQuestionType } from '../utils/questionTypeConvert';
import TestOutlineRail from '../components/Tests/TestOutlineRail';
import { builderItemInsights } from '../utils/builderItemAnalysis';
import { questionOutlineMenuItems } from '../components/Tests/questionOutlineMenuItems';
import QuestionSwitcher from '../components/Tests/QuestionSwitcher';
import ColumnResizer from '../components/Tests/ColumnResizer';
import TestSettingsDrawer, { type TestSettingsValues } from '../components/Tests/TestSettingsDrawer';
import { TEST_SETTINGS_TABS, type TestSettingsTab } from '../components/Tests/testSettingsTabs';
import TestChecksPanel, {
    type TestCheckFix,
    type TestCheckRow,
    type TestQualityRow,
    type VerifiedCheck,
} from '../components/Tests/TestChecksPanel';
import { attemptDurationsMinutes, testQualityChecks, type TestQualityFinding } from '../utils/testQualityChecks';
import { questionTypeLabelKey } from '../utils/questionTypeKey';
import { SkeletonRow } from '../components/ui/Skeleton';
import { useSharedMaterials } from '../hooks/useSharedMaterials';
import type { SharedEntry } from '../utils/materialSharing';
import { cloneTestForCopy } from '../utils/testClone';
import SharedMaterialBanner from '../components/Sharing/SharedMaterialBanner';
import BuilderShortcutsOverlay from '../components/Tests/BuilderShortcutsOverlay';
import BuilderQuickJump from '../components/Tests/BuilderQuickJump';
import { builderCommandFor, isTypingTarget, type BuilderCommand } from '../utils/builderShortcuts';
import { blockedCharacterShortcut } from '../utils/characterKeyShortcuts';
import BuilderDraftBanner from '../components/Tests/BuilderDraftBanner';
import { useBuilderHistory } from '../hooks/useBuilderHistory';
import {
    BUILDER_DRAFT_MAX_AGE_MS,
    builderDraftKey,
    builderFormSignature,
    newBuilderDraftKey,
    shouldOfferBuilderDraft,
    type BuilderDraft,
    type TestBuilderForm,
} from '../utils/testBuilderDraft';
import { clearBuilderDraft, loadBuilderDraft, pruneBuilderDrafts, saveBuilderDraft } from '../store/storage';

/** Soft heuristic for a staircase level pool's builder warning — enough headroom for a couple of up/down moves without exhausting the pool. */
const MIN_QUESTIONS_PER_LEVEL = 3;

/** Quiet period before an edit is written to the device-local draft. */
const DRAFT_AUTOSAVE_MS = 700;

function clampThresholdPct(value: number): number {
    /* v8 ignore next 2 -- number inputs sanitise to '' so NaN is unreachable */
    if (!Number.isFinite(value)) return 0;
    return clamp(value, 0, 100);
}

export default function TestBuilderPage() {
    const { testId: id } = useParams();
    const { t } = useTranslation();
    const { tests } = useAssessment();
    // Read here rather than in the editor: the editor already subscribes to four domains, and the
    // roster is only needed to name the classes a test's results came from.
    const { students, classes } = useRoster();
    const found = !id || tests.some((tst) => tst.id === id);
    // A colleague's test is never in our own state; look it up among the shared ones instead.
    const shared = useSharedMaterials('test', !found);
    if (found) return <TestBuilderEditor students={students} classes={classes} />;
    const sharedEntry = shared.items.find((e) => e.item.id === id);
    if (sharedEntry) {
        return (
            <TestBuilderEditor key={sharedEntry.item.id} shared={sharedEntry} students={students} classes={classes} />
        );
    }
    if (shared.connected && (shared.status === 'idle' || shared.status === 'loading')) {
        return (
            <>
                <Topbar title={t('tests.edit_test_title')} />
                <div className="page-content fade-in" aria-busy="true">
                    <SkeletonRow />
                    <SkeletonRow />
                </div>
            </>
        );
    }
    return <TestBuilderEditor students={students} classes={classes} />;
}

function TestBuilderEditor({
    shared,
    students = [],
    classes = [],
}: {
    shared?: SharedEntry<Test>;
    students?: Student[];
    classes?: Class[];
}) {
    const navigate = useNavigate();
    const { testId: id } = useParams();
    const location = useLocation();
    const { t, i18n } = useTranslation();
    const { showToast } = useToast();
    const { gradeScales, questionBank, tests, studentTests, settings } = useStoreSelector((s) => ({
        gradeScales: s.gradeScales,
        questionBank: s.questionBank,
        tests: s.tests,
        studentTests: s.studentTests,
        settings: s.settings,
    }));
    const { addSectionBankItem, addTest, updateTest, addFlashcardDeck } = useStoreActions();
    const settingsRef = useRef(settings);
    useEffect(() => {
        settingsRef.current = settings;
    });

    const { save: saveSharedTest } = useSharedMaterials('test', false);
    const existing = shared ? shared.item : id ? tests.find((tst) => tst.id === id) : undefined;
    const readOnly = shared?.access === 'view';
    const notFound = !!id && !existing;
    const generatedState = !existing
        ? (location.state as {
              generated?: {
                  name?: string;
                  mode?: Test['mode'];
                  questions?: TestQuestion[];
                  sections?: TestSection[];
              };
              generatedShortfalls?: string[];
          })
        : undefined;
    const generated = generatedState?.generated;

    const [name, setName] = useState(existing?.name ?? generated?.name ?? '');
    const [nameError, setNameError] = useState('');
    const [durationError, setDurationError] = useState('');
    const [description, setDescription] = useState(existing?.description ?? '');
    const [questions, setQuestions] = useState<TestQuestion[]>(existing?.questions ?? generated?.questions ?? []);
    const [showBankModal, setShowBankModal] = useState(false);
    const [bankInsertAfterId, setBankInsertAfterId] = useState<string | null>(null);
    /** Section the question being created belongs to; null while the type picker is closed. */
    const [newQuestionFor, setNewQuestionFor] = useState<{ sectionId?: string } | null>(null);
    /** Question whose type is being changed from the outline/⋯ menu, and the conversion awaiting confirmation. */
    const [changeTypeFor, setChangeTypeFor] = useState<TestQuestion | null>(null);
    const [pendingTypeChange, setPendingTypeChange] = useState<TestQuestion | null>(null);
    /** Question open in the focus pane. At rail widths this is the only editor on screen. */
    const [selectedQuestionId, setSelectedQuestionId] = useState<string | null>(null);
    useEffect(() => {
        if (selectedQuestionId && questions.some((q) => q.id === selectedQuestionId)) return;
        setSelectedQuestionId(questions[0]?.id ?? null);
    }, [questions, selectedQuestionId]);
    const [sections, setSections] = useState<TestSection[]>(existing?.sections ?? generated?.sections ?? []);
    /** Section workspace open in the focus pane at rail widths; null means a question is showing. */
    const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);
    const selectedSection = sections.find((s) => s.id === selectedSectionId) ?? null;
    const [collapsedQuestions, setCollapsedQuestions] = useState<Set<string>>(new Set());
    const [newSectionTitle, setNewSectionTitle] = useState('');
    const [durationMinutes, setDurationMinutes] = useState(
        existing?.durationMinutes ? String(existing.durationMinutes) : ''
    );
    const [dueDate, setDueDate] = useState(existing?.dueDate ? toLocalDatetimeInput(existing.dueDate) : '');
    const [shuffleQuestions, setShuffleQuestions] = useState(existing?.shuffleQuestions ?? false);
    const [requireSEB, setRequireSEB] = useState(existing?.requireSEB ?? false);
    const [autoConfirmScores, setAutoConfirmScores] = useState(existing?.autoConfirmScores !== false);
    const [confidenceMode, setConfidenceMode] = useState<ConfidenceMode>(existing?.confidenceMode ?? 'off');
    const [normSettings, setNormSettings] = useState<Pick<Test, 'gradingNorm' | 'gradeDecimals' | 'passGrade'>>({
        gradingNorm: existing?.gradingNorm,
        gradeDecimals: existing?.gradeDecimals,
        passGrade: existing?.passGrade,
    });
    const [gradeScaleId, setGradeScaleId] = useState<string | undefined>(
        existing?.gradeScaleId ?? settings.defaultGradeScaleId
    );
    const [mode, setMode] = useState<NonNullable<Test['mode']>>(existing?.mode ?? generated?.mode ?? 'assessment');
    const [placementEngine, setPlacementEngine] = useState<NonNullable<Test['placementEngine']>>(
        existing?.placementEngine ?? 'mst'
    );
    const [generatorMinLevel, setGeneratorMinLevel] = useState<CefrLevel>(
        existing?.generatorConfig?.minCefrLevel ?? 'A1'
    );
    const [generatorMaxLevel, setGeneratorMaxLevel] = useState<CefrLevel>(
        existing?.generatorConfig?.maxCefrLevel ?? 'C2'
    );
    const [generatorSkills, setGeneratorSkills] = useState<QuestionBankSkill[]>(
        existing?.generatorConfig?.skills ?? []
    );
    const [generatorTags, setGeneratorTags] = useState<string[]>(existing?.generatorConfig?.tags ?? []);
    const [generatorMinQuestions, setGeneratorMinQuestions] = useState(existing?.generatorConfig?.minQuestions ?? 5);
    const [generatorMaxQuestions, setGeneratorMaxQuestions] = useState(existing?.generatorConfig?.maxQuestions ?? 12);
    const [generatorStarterBankItemId, setGeneratorStarterBankItemId] = useState<string | undefined>(
        existing?.generatorConfig?.starterBankItemId
    );
    const [showGeneratorStarterModal, setShowGeneratorStarterModal] = useState(false);
    const [allowMultipleAttempts, setAllowMultipleAttempts] = useState(existing?.allowMultipleAttempts ?? false);
    const [cefrTargetLevel, setCefrTargetLevel] = useState<CefrLevel | ''>(existing?.cefrTargetLevel ?? '');
    const [cefrSkill, setCefrSkill] = useState<CefrSkill | ''>(existing?.cefrSkill ?? '');
    const [contentArea, setContentArea] = useState<'listening' | 'reading' | 'grammar' | ''>(
        existing?.contentArea ?? ''
    );
    // BCP-47 base code; '' means the default (English). Written through on save (#956).
    const [contentLanguage, setContentLanguage] = useState<string>(existing?.contentLanguage ?? '');
    const [printText, setPrintText] = useState<PrintTextFields>({
        printHeader: existing?.printHeader,
        printIntro: existing?.printIntro,
        printFooter: existing?.printFooter,
    });
    /** Settings drawer: which tab is open, and whether it is open at all. */
    const [settingsTab, setSettingsTab] = useState<TestSettingsTab>('basics');
    const [settingsOpen, setSettingsOpen] = useState(false);
    const openSettings = (tab: TestSettingsTab = 'basics') => {
        rememberOpener();
        setSettingsTab(tab);
        setSettingsOpen(true);
    };
    /** The checks screen is a panel too: remember what opened it so Escape can go back there. */
    const toggleChecks = (next?: boolean) => {
        setChecksOpen((open) => {
            const target = next ?? !open;
            if (target) rememberOpener();
            return target;
        });
    };
    /** The checks screen replaces the question pane until the teacher jumps back into a question. */
    const [checksOpen, setChecksOpen] = useState(false);
    const [showPreview, setShowPreview] = useState(() => window.innerWidth >= 1400);
    // The outline rail costs 248px of width, so it only appears where the editor still has room.
    const [isRailWide, setIsRailWide] = useState(() => window.innerWidth >= 1400);
    useEffect(() => {
        const onResize = () => {
            setIsRailWide(window.innerWidth >= 1400);
        };
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
    }, []);
    const [quickJumpOpen, setQuickJumpOpen] = useState(false);
    const [shortcutsOpen, setShortcutsOpen] = useState(false);
    /** Whatever opened the drawer, the checks screen or a focused pane, so Escape can hand focus back. */
    const panelOpenerRef = useRef<HTMLElement | null>(null);
    const rememberOpener = () => {
        const active = document.activeElement;
        panelOpenerRef.current = active instanceof HTMLElement && active !== document.body ? active : null;
    };
    const selectedQuestionIdRef = useRef<string | null>(null);
    useEffect(() => {
        selectedQuestionIdRef.current = selectedQuestionId;
    }, [selectedQuestionId]);
    const restoreOpener = () => {
        const opener = panelOpenerRef.current;
        panelOpenerRef.current = null;
        if (opener?.isConnected) {
            opener.focus();
            return;
        }
        // Opened by a keyboard command with nothing focused: land on the open question instead of <body>.
        if (selectedQuestionIdRef.current) {
            document
                .getElementById(`question-heading-${selectedQuestionIdRef.current}`)
                ?.focus({ preventScroll: true });
        }
    };
    /**
     * Column widths and the one-pane "focus" mode for the wide layout. Session-only on purpose: the
     * project keeps UI preferences in settings, and a column width is not worth a stored setting.
     */
    const [railWidth, setRailWidth] = useState(240);
    const [inspectorWidth, setInspectorWidth] = useState(400);
    const [wideExpandedPane, setExpandedPane] = useState<'rail' | 'inspector' | null>(null);
    const expandedPane = isRailWide ? wideExpandedPane : null;
    // Escape closes the topmost panel and returns focus to what opened it: the drawer, then the
    // checks screen, then a focused pane, then the narrow sheet.
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Escape') return;
            if (settingsOpen) {
                setSettingsOpen(false);
                return;
            }
            if (checksOpen) {
                setChecksOpen(false);
                return;
            }
            if (expandedPane) {
                setExpandedPane(null);
                return;
            }
            if (!isRailWide && showPreview) setShowPreview(false);
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [settingsOpen, checksOpen, expandedPane, isRailWide, showPreview]);

    // The narrow sheet takes focus when it opens, keeps Tab inside it, and hands focus back to the
    // preview toggle however it closes (button, Escape or toggle).
    useEffect(() => {
        if (isRailWide || !showPreview) return;
        const sheet = () => document.querySelector<HTMLElement>('[data-testid="inspector-sheet"]');
        document.querySelector<HTMLElement>('[data-testid="inspector-sheet-close"]')?.focus();
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Tab') return;
            const focusable = Array.from(
                sheet()?.querySelectorAll<HTMLElement>(
                    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
                ) ?? []
            );
            if (focusable.length === 0) return;
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            const active = document.activeElement;
            if (!sheet()?.contains(active)) {
                event.preventDefault();
                first.focus();
            } else if (event.shiftKey && active === first) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && active === last) {
                event.preventDefault();
                first.focus();
            }
        };
        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('keydown', onKeyDown);
            document.querySelector<HTMLElement>('[data-testid="a4-preview-toggle"]')?.focus();
        };
    }, [isRailWide, showPreview]);

    // Panels hand focus back after they close: a dialog's own close focus runs during the commit, so
    // focusing from an effect is the only way to land on the opener every time.
    const panelOpen = Boolean(settingsOpen || checksOpen || expandedPane);
    const wasPanelOpen = useRef(false);
    useEffect(() => {
        if (wasPanelOpen.current && !panelOpen) restoreOpener();
        wasPanelOpen.current = panelOpen;
    }, [panelOpen]);
    const [tourRun, setTourRun] = useState(false);
    const testTourSteps = React.useMemo(() => getTestBuilderTourSteps(t), [t]);

    const [isDirty, setIsDirty] = useState(false);
    const mountedRef = useRef(false);
    // Counts edits so an async save can tell whether the form changed while it was in flight.
    const editCountRef = useRef(0);
    useEffect(() => {
        if (!mountedRef.current) {
            mountedRef.current = true;
            return;
        }
        editCountRef.current += 1;
        setIsDirty(true);
    }, [
        name,
        description,
        questions,
        sections,
        durationMinutes,
        dueDate,
        shuffleQuestions,
        requireSEB,
        autoConfirmScores,
        confidenceMode,
        gradeScaleId,
        normSettings,
        mode,
        placementEngine,
        allowMultipleAttempts,
        cefrTargetLevel,
        cefrSkill,
        contentArea,
        printText,
        generatorMinLevel,
        generatorMaxLevel,
        generatorSkills,
        generatorTags,
        generatorMinQuestions,
        generatorMaxQuestions,
        generatorStarterBankItemId,
        contentLanguage,
    ]);
    const { dialogProps: unsavedDialogProps } = useUnsavedChangesGuard(isDirty && !readOnly);

    /** The form as one value: undo snapshots it and autosave writes it to this device. */
    const form: TestBuilderForm = React.useMemo(
        () => ({
            name,
            description,
            questions,
            sections,
            durationMinutes,
            dueDate,
            shuffleQuestions,
            requireSEB,
            autoConfirmScores,
            confidenceMode,
            gradeScaleId,
            normSettings,
            mode,
            placementEngine,
            generatorMinLevel,
            generatorMaxLevel,
            generatorSkills,
            generatorTags,
            generatorMinQuestions,
            generatorMaxQuestions,
            generatorStarterBankItemId,
            allowMultipleAttempts,
            cefrTargetLevel,
            cefrSkill,
            contentArea,
            contentLanguage,
            printText,
        }),
        [
            name,
            description,
            questions,
            sections,
            durationMinutes,
            dueDate,
            shuffleQuestions,
            requireSEB,
            autoConfirmScores,
            confidenceMode,
            gradeScaleId,
            normSettings,
            mode,
            placementEngine,
            generatorMinLevel,
            generatorMaxLevel,
            generatorSkills,
            generatorTags,
            generatorMinQuestions,
            generatorMaxQuestions,
            generatorStarterBankItemId,
            allowMultipleAttempts,
            cefrTargetLevel,
            cefrSkill,
            contentArea,
            contentLanguage,
            printText,
        ]
    );

    const questionsRef = useRef<TestQuestion[]>(questions);
    useEffect(() => {
        questionsRef.current = questions;
    });

    // EssayEditor reads its content only at mount, so a restored snapshot has to remount the editor.
    const [editorRevision, setEditorRevision] = useState(0);

    /** Puts a form snapshot back; undo, redo and a restored draft all land here. */
    const applyForm = React.useCallback(
        (next: TestBuilderForm) => {
            setName(next.name);
            setDescription(next.description ?? '');
            setQuestions(next.questions);
            setSections(next.sections);
            setDurationMinutes(next.durationMinutes);
            setDueDate(next.dueDate);
            setShuffleQuestions(next.shuffleQuestions);
            setRequireSEB(next.requireSEB);
            setAutoConfirmScores(next.autoConfirmScores);
            setConfidenceMode(next.confidenceMode ?? 'off');
            setGradeScaleId(next.gradeScaleId);
            setNormSettings(next.normSettings);
            setMode(next.mode);
            setPlacementEngine(next.placementEngine);
            setGeneratorMinLevel(next.generatorMinLevel);
            setGeneratorMaxLevel(next.generatorMaxLevel);
            setGeneratorSkills(next.generatorSkills);
            setGeneratorTags(next.generatorTags);
            setGeneratorMinQuestions(next.generatorMinQuestions);
            setGeneratorMaxQuestions(next.generatorMaxQuestions);
            setGeneratorStarterBankItemId(next.generatorStarterBankItemId);
            setAllowMultipleAttempts(next.allowMultipleAttempts);
            setCefrTargetLevel(next.cefrTargetLevel);
            setCefrSkill(next.cefrSkill);
            setContentArea(next.contentArea);
            setContentLanguage(next.contentLanguage);
            setPrintText(next.printText);
            // An undo that brings a question back opens it, so the restored work is what the teacher sees.
            const presentIds = new Set(questionsRef.current.map((q) => q.id));
            const restored = next.questions.find((q) => !presentIds.has(q.id));
            setSelectedQuestionId((current) =>
                restored
                    ? restored.id
                    : current && next.questions.some((q) => q.id === current)
                      ? current
                      : (next.questions[0]?.id ?? null)
            );
            setEditorRevision((revision) => revision + 1);
            if (restored) {
                setChecksOpen(false);
                setSelectedSectionId(null);
                setCollapsedQuestions((prev) => {
                    if (!prev.has(restored.id)) return prev;
                    const nextCollapsed = new Set(prev);
                    nextCollapsed.delete(restored.id);
                    return nextCollapsed;
                });
            }
        },
        [setChecksOpen]
    );

    const { canUndo, canRedo, undo, redo, breakStep } = useBuilderHistory({
        snapshot: form,
        signature: builderFormSignature(form),
        onRestore: applyForm,
    });

    // A saved test's draft is keyed by its id; an unsaved one by an id this session mints and puts
    // in the URL, so two new tests never see each other's draft while a reload keeps its own.
    const [searchParams, setSearchParams] = useSearchParams();
    const [newDraftId] = useState(() => searchParams.get('draft') ?? nanoid());
    const draftKey = existing?.id ? builderDraftKey(existing.id) : newBuilderDraftKey(newDraftId);
    const draftEnabled = !shared && !readOnly && !notFound;
    const [draftStatus, setDraftStatus] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle');
    const [draftOffer, setDraftOffer] = useState<BuilderDraft | null>(null);
    const draftBaseRef = useRef(existing?.updatedAt ?? null);
    // The offered draft stays on disk until the teacher decides; autosaving the untouched form over it would destroy it.
    const draftOfferRef = useRef<BuilderDraft | null>(null);
    useEffect(() => {
        draftOfferRef.current = draftOffer;
    }, [draftOffer]);
    // A newer stored version arriving while the banner is open makes the draft stale.
    useEffect(() => {
        if (!draftOffer) return;
        if (!shouldOfferBuilderDraft(draftOffer, existing?.updatedAt)) {
            clearBuilderDraft(draftKey);
            setDraftOffer(null);
        }
    }, [draftOffer, existing?.updatedAt, draftKey]);

    const writeDraft = React.useCallback(
        (next: TestBuilderForm) => {
            const saved = saveBuilderDraft(draftKey, {
                baseUpdatedAt: draftBaseRef.current,
                savedAt: new Date().toISOString(),
                form: next,
            });
            // A refused write must never read as "saved": the teacher would close the tab believing
            // the draft is on the device when it is not.
            setDraftStatus(saved ? 'saved' : 'failed');
        },
        [draftKey]
    );

    useEffect(() => {
        if (!draftEnabled || !isDirty || draftOfferRef.current) return;
        setDraftStatus('saving');
        const timer = setTimeout(() => writeDraft(form), DRAFT_AUTOSAVE_MS);
        return () => clearTimeout(timer);
    }, [form, isDirty, draftEnabled, writeDraft, draftOffer]);

    // A closed tab, a hidden tab or a route change must keep the last edit even when it lands inside
    // the autosave's quiet period.
    const flushDraftRef = useRef<() => void>(() => {});
    useEffect(() => {
        flushDraftRef.current = () => {
            if (draftEnabled && isDirty && !draftOfferRef.current) writeDraft(form);
        };
    });
    useEffect(() => {
        const flush = () => flushDraftRef.current();
        const onVisibilityChange = () => {
            if (document.visibilityState === 'hidden') flush();
        };
        window.addEventListener('pagehide', flush);
        document.addEventListener('visibilitychange', onVisibilityChange);
        return () => {
            window.removeEventListener('pagehide', flush);
            document.removeEventListener('visibilitychange', onVisibilityChange);
            flush();
        };
    }, []);

    // Offer a draft from this device unless the stored test moved on since it was written. Drafts
    // nothing can offer again (an abandoned new test, a deleted test) are pruned in the same pass so
    // they cannot take the space this test's autosave needs.
    useEffect(() => {
        if (!draftEnabled) return;
        pruneBuilderDrafts(draftKey, BUILDER_DRAFT_MAX_AGE_MS);
        const stored = loadBuilderDraft(draftKey);
        if (shouldOfferBuilderDraft(stored, existing?.updatedAt)) setDraftOffer(stored);
        else if (stored) clearBuilderDraft(draftKey);
        // Mount only: the offer is about what was on disk when the page opened.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Keep the new test's draft id in the URL, so a reload comes back to the same draft.
    useEffect(() => {
        if (!draftEnabled || existing || searchParams.get('draft')) return;
        const next = new URLSearchParams(searchParams);
        next.set('draft', newDraftId);
        setSearchParams(next, { replace: true });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        const shortfalls = generatedState?.generatedShortfalls;
        if (shortfalls?.length) showToast(shortfalls.join(' '), 'info');
        // Only ever relevant right after a generator navigation lands on this fresh page.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const validSectionIds = React.useMemo(() => new Set(sections.map((s) => s.id)), [sections]);
    const routingCycleWarning = React.useMemo(
        () => mode === 'placement' && placementEngine === 'mst' && hasRoutingCycle({ sections }),
        [mode, placementEngine, sections]
    );
    // Builder-time advisory (mirrors the staircase engine's MIN_QUESTIONS_PER_LEVEL warning): for
    // each level in the configured range, how many bank questions would actually be pickable.
    const generatorLevelPoolWarnings = React.useMemo(() => {
        if (!(mode === 'placement' && placementEngine === 'generator')) return [];
        const minIdx = CEFR_LEVELS.indexOf(generatorMinLevel);
        const maxIdx = CEFR_LEVELS.indexOf(generatorMaxLevel);
        if (minIdx < 0 || maxIdx < 0 || minIdx > maxIdx) return [];
        const wantedTags = generatorTags.map((tag) => tag.toLowerCase());
        return CEFR_LEVELS.slice(minIdx, maxIdx + 1)
            .map((lvl) => {
                const matching = questionBank.filter(
                    (item) =>
                        item.cefrLevel === lvl &&
                        (generatorSkills.length === 0 ||
                            (item.cefrSkill && generatorSkills.includes(item.cefrSkill))) &&
                        (wantedTags.length === 0 || item.tags.some((tag) => wantedTags.includes(tag.toLowerCase())))
                );
                // Count actual pickable questions, not matching bank items — a 'section' bundle
                // contributes each of its own auto-scorable questions, not just one.
                const count = matching.reduce((sum, item) => {
                    if (item.kind === 'section') {
                        /* v8 ignore next 1 -- section payload is required (see cloneBankItemIntoTest) */
                        return sum + (item.section?.questions.filter(isAutoScorable).length ?? 0);
                    }
                    return sum + (item.question && isAutoScorable(item.question) ? 1 : 0);
                }, 0);
                return { level: lvl, count };
            })
            .filter((entry) => entry.count < MIN_QUESTIONS_PER_LEVEL);
    }, [mode, placementEngine, generatorMinLevel, generatorMaxLevel, generatorSkills, generatorTags, questionBank]);

    // Distinct tags across the whole bank, for the generator's tag-filter chips.
    const bankTags = React.useMemo(() => {
        const seen = new Map<string, string>();
        for (const item of questionBank) {
            for (const tag of item.tags) {
                const key = tag.toLowerCase();
                if (!seen.has(key)) seen.set(key, tag);
            }
        }
        return [...seen.values()].sort((a, b) => a.localeCompare(b));
    }, [questionBank]);

    // Derived (not separate state) so reopening a saved generator test shows the starter item's
    // real title immediately, instead of its raw id until the teacher re-picks it.
    const generatorStarterItem = React.useMemo(
        () => questionBank.find((item) => item.id === generatorStarterBankItemId),
        [questionBank, generatorStarterBankItemId]
    );
    const generatorStarterLabel = generatorStarterItem
        ? generatorStarterItem.kind === 'section'
            ? (generatorStarterItem.section?.title ?? '')
            : generatorStarterItem.question
              ? plainQuestionPromptText(generatorStarterItem.question)
              : ''
        : '';

    // Group questions by section for rendering; normalize stale sectionIds to null
    function questionsFor(sectionId: string | null): TestQuestion[] {
        return questions.filter((q) => {
            const normalized = q.sectionId && validSectionIds.has(q.sectionId) ? q.sectionId : null;
            return normalized === sectionId;
        });
    }

    // Reconstruct flat array from grouped order (uncategorised → section order)
    function flattenGroups(
        uncategorised: TestQuestion[],
        sectionGroups: Record<string, TestQuestion[]>
    ): TestQuestion[] {
        // v8 ignore next 1 -- sectionGroups has an entry for every section
        return [...uncategorised, ...sections.flatMap((s) => sectionGroups[s.id] ?? [])];
    }

    useEffect(() => {
        setPickedIds(new Set());
        setPickAnchor(null);
    }, [id]);

    useEffect(() => {
        setPickedIds((prev) => pruneSelection(prev, questions));
    }, [questions]);

    const displayOrderedQuestions = flattenGroups(
        questionsFor(null),
        Object.fromEntries(sections.map((s) => [s.id, questionsFor(s.id)]))
    );
    // Built from the unsaved draft so problems show before the first save; "no questions" only
    // matters once the test exists, otherwise a blank builder would open with a warning. Numbered in
    // display order (sections grouped), the same numbers the question cards show and saving uses.
    const draftBlockers = React.useMemo(() => {
        const blockers = testAssignBlockers({ questions: displayOrderedQuestions, mode, placementEngine, sections });
        const noQuestions = blockers.noQuestions && !!existing;
        return noQuestions || blockers.entries.length > 0 ? { noQuestions, entries: blockers.entries } : null;
    }, [displayOrderedQuestions, mode, placementEngine, sections, existing]);
    const issuesByQuestion = React.useMemo(
        () => new Map((draftBlockers?.entries ?? []).map((entry) => [entry.questionId, entry.issues])),
        [draftBlockers]
    );
    /** Read-only derivation from the results of the saved test; nothing here is stored. */
    const itemInsights = React.useMemo(
        () =>
            existing
                ? builderItemInsights({ test: existing, studentTests: studentTests ?? [], students, classes })
                : undefined,
        [existing, studentTests, students, classes]
    );

    const previewTest: Test = {
        id: existing?.id ?? 'preview',
        name,
        description,
        questions: displayOrderedQuestions,
        sections: sections.length > 0 ? sections : undefined,
        durationMinutes: Number(durationMinutes) > 0 ? Number(durationMinutes) : undefined,
        requireSEB,
        shuffleQuestions,
        createdAt: existing?.createdAt ?? '',
        ...printText,
    };

    /**
     * Adding a question starts with its type. The picker from #1210 decides which answer control
     * the student gets, and the new question opens holding that type's first options/rows, so the
     * choice is applied rather than merely recorded.
     */
    function openTypePicker(sectionId?: string) {
        setNewQuestionFor({ sectionId });
    }

    function createQuestionOfType(type: TestQuestionType) {
        const sectionId = newQuestionFor?.sectionId;
        const question = newQuestion(sectionId, type);
        setNewQuestionFor(null);
        setQuestions((prev) => [...prev, question]);
        setSelectedSectionId(null);
        setSelectedQuestionId(question.id);
        // The new question is what the teacher wants to see, even from the checks screen.
        setChecksOpen(false);
    }

    /**
     * Changing a question's type from the outline or its row menu reuses the add flow's picker, so both
     * routes show the same previews. The conversion is the shared helper the editor's own type switch
     * uses; authored content the new type cannot hold asks before it is discarded.
     */
    function beginTypeChange(question: TestQuestion) {
        setChangeTypeFor(question);
    }

    function applyTypeChange(type: TestQuestionType) {
        const current = changeTypeFor;
        if (!current) return;
        const conversion = convertQuestionType(current, type);
        setChangeTypeFor(null);
        if (conversion.dropped.length > 0) {
            setPendingTypeChange(conversion.question);
            return;
        }
        updateQuestion(conversion.question.id, conversion.question);
    }

    function commitTypeChange() {
        if (pendingTypeChange) updateQuestion(pendingTypeChange.id, pendingTypeChange);
        setPendingTypeChange(null);
    }

    /** Reorders inside the question's own part; moving between parts is a section change. */
    function moveQuestion(qid: string, delta: -1 | 1) {
        const question = questions.find((q) => q.id === qid);
        /* v8 ignore next -- the move buttons only render for a selected question */
        if (!question) return;
        const siblings = questionsFor(question.sectionId ?? null);
        const from = siblings.findIndex((q) => q.id === qid);
        const to = from + delta;
        if (to < 0 || to >= siblings.length) return;
        const target = siblings[to];
        setQuestions((prev) => {
            const next = [...prev];
            const a = next.findIndex((q) => q.id === qid);
            const b = next.findIndex((q) => q.id === target.id);
            [next[a], next[b]] = [next[b], next[a]];
            return next;
        });
    }

    function insertFromBank(item: QuestionBankItem) {
        const { questions: cloned, section } = cloneBankItemIntoTest(item);
        if (section) setSections((prev) => [...prev, section]);
        // Chosen from a question's outline menu: land right after it, in its section unless the bank
        // item brings a section of its own.
        const anchor = bankInsertAfterId ? questions.find((q) => q.id === bankInsertAfterId) : undefined;
        if (anchor) {
            const placed = section ? cloned : cloned.map((q) => ({ ...q, sectionId: anchor.sectionId }));
            setQuestions((prev) => {
                const at = prev.findIndex((q) => q.id === anchor.id);
                return at < 0 ? [...prev, ...placed] : [...prev.slice(0, at + 1), ...placed, ...prev.slice(at + 1)];
            });
        } else {
            setQuestions((prev) => [...prev, ...cloned]);
        }
        setBankInsertAfterId(null);
        setShowBankModal(false);
    }

    function moveQuestionToSection(qid: string, sectionId: string | undefined) {
        setQuestions((prev) => prev.map((q) => (q.id === qid ? { ...q, sectionId } : q)));
    }

    function saveSectionToBank(section: TestSection) {
        const sectionQs = questionsFor(section.id).map(({ sectionId: _sectionId, ...q }) => q);
        addSectionBankItem(
            {
                title: section.title,
                content: section.content,
                audioUrl: section.audioUrl,
                maxPlays: section.maxPlays,
                spokenText: section.spokenText,
                transcript: section.transcript,
            },
            sectionQs,
            [],
            section.cefrLevel
        );
        showToast(t('questionBank.saved_toast'), 'success');
    }

    function seedDeckFromAboveLevelWords(section: TestSection, words: { word: string; level: CefrLevel }[]) {
        if (words.length === 0) return;
        const deck = addFlashcardDeck({
            name: t('tests.section_seed_deck_name', { section: section.title }),
            deckKind: 'vocabulary',
            cards: words.map((w) => ({ id: nanoid(), front: w.word, back: '', cefrLevel: w.level })),
        });
        showToast(t('vocabProfile.seed_deck_created', { name: deck.name, count: words.length }), 'success');
        navigate(`/flashcards/${deck.id}`);
    }

    function updateQuestion(qid: string, question: TestQuestion) {
        setQuestions((prev) => prev.map((q) => (q.id === qid ? question : q)));
    }

    /**
     * Change fields of one question against the latest state. The checks screen's inline fixes use
     * this instead of rebuilding the whole question from their render, so a fix applied to a field
     * cannot undo an edit that landed on another field in the meantime.
     */
    function patchQuestion(
        qid: string,
        patch: Partial<TestQuestion> | ((current: TestQuestion) => Partial<TestQuestion>)
    ) {
        setQuestions((prev) =>
            prev.map((q) => (q.id === qid ? { ...q, ...(typeof patch === 'function' ? patch(q) : patch) } : q))
        );
    }

    function toggleQuestionCollapsed(qid: string) {
        setCollapsedQuestions((prev) => {
            const next = new Set(prev);
            if (!next.delete(qid)) next.add(qid);
            return next;
        });
    }

    /** Opens the question (and its section) and moves focus to it, from the issue list. */
    function jumpToQuestion(qid: string) {
        setChecksOpen(false);
        setSelectedSectionId(null);
        flushSync(() => {
            setSelectedQuestionId(qid);
            setCollapsedQuestions((prev) => {
                const next = new Set(prev);
                next.delete(qid);
                return next;
            });
        });
        // Land on the question's heading, so the jump is announced instead of silently swapping panes.
        const heading = document.getElementById(`question-heading-${qid}`);
        const card = document.getElementById(`question-card-${qid}`);
        (card ?? heading)?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
        heading?.focus({ preventScroll: true });
    }

    // ── Bulk selection (outline rail) ───────────────────────────────────────────
    // Lives here, not in the rail, so the sticky bar and the focus pane act on the same set. It is
    // deliberately not persisted: a reload, another test or a plain click starts from nothing.
    const [pickedIds, setPickedIds] = useState<ReadonlySet<string>>(new Set());
    const [pickAnchor, setPickAnchor] = useState<string | null>(null);
    const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);

    function clearPicks() {
        setPickedIds(new Set());
        setPickAnchor(null);
    }

    function pickQuestion(qid: string, mode: 'toggle' | 'range') {
        setPickedIds((prev) => {
            const next = new Set(prev);
            if (mode === 'range') {
                for (const rangeId of rangeBetween(
                    displayOrderedQuestions.map((q) => q.id),
                    pickAnchor ?? selectedQuestionId,
                    qid
                )) {
                    next.add(rangeId);
                }
            } else if (next.has(qid)) {
                next.delete(qid);
            } else {
                next.add(qid);
            }
            return next;
        });
        if (mode === 'toggle') setPickAnchor(qid);
    }

    function pickGroup(ids: string[]) {
        setPickedIds((prev) => new Set([...prev, ...ids]));
        setPickAnchor(ids[ids.length - 1] ?? null);
    }

    /** One state change, one autosave; the toast's undo only applies while nothing else has edited since. */
    function applyBulk(next: TestQuestion[], messageKey: string, count: number, extra = '') {
        const before = questions;
        if (next !== before) breakStep();
        setQuestions(next);
        showToast(`${t(messageKey, { count })}${extra}`, 'success', {
            action: {
                label: t('common.undo'),
                onClick: () => setQuestions((current) => (current === next ? before : current)),
            },
        });
    }

    function bulkIssueNote() {
        const { withIssues } = describeSelection(pickedIds, new Set(), issuesByQuestion);
        return withIssues > 0 ? ` ${t('tests.bulk_issues', { count: withIssues })}` : '';
    }

    function bulkDuplicateSelected() {
        const { questions: next, copyIds } = bulkDuplicate(questions, pickedIds);
        applyBulk(next, 'tests.bulk_done_duplicate', copyIds.length);
        setPickedIds(new Set(copyIds));
        setPickAnchor(copyIds[copyIds.length - 1] ?? null);
    }

    function bulkRemoveSelected() {
        const count = pickedIds.size;
        const next = bulkRemove(questions, pickedIds);
        if (selectedQuestionId && pickedIds.has(selectedQuestionId)) {
            setSelectedQuestionId(next[0]?.id ?? null);
        }
        applyBulk(next, 'tests.bulk_done_delete', count);
        clearPicks();
        setBulkDeleteOpen(false);
    }

    function copyQuestion(qid: string) {
        const index = questions.findIndex((q) => q.id === qid);
        /* v8 ignore next -- the duplicate button only renders for existing questions */
        if (index < 0) return;
        const copy = duplicateQuestion(questions[index]);
        setQuestions((prev) => [...prev.slice(0, index + 1), copy, ...prev.slice(index + 1)]);
        setSelectedQuestionId(copy.id);
    }

    function createClozeVariant(qid: string, kind: ClozeVariantKind) {
        const index = questions.findIndex((q) => q.id === qid);
        /* v8 ignore next -- variant buttons only render for existing questions */
        if (index < 0) return;
        const variant = buildEasierClozeVariant(questions[index], kind);
        if (!variant) {
            showToast(t('tests.cloze_variant_none'), 'info');
            return;
        }
        setQuestions((prev) => [...prev.slice(0, index + 1), variant, ...prev.slice(index + 1)]);
        setSelectedQuestionId(variant.id);
        showToast(t('tests.cloze_variant_created'), 'success');
    }

    function removeQuestion(qid: string) {
        const index = questions.findIndex((q) => q.id === qid);
        /* v8 ignore next -- remove buttons only render for existing questions */
        if (index < 0) return;
        const removed = questions[index];
        if (selectedQuestionId === qid) {
            const neighbour = questions[index + 1] ?? questions[index - 1];
            setSelectedQuestionId(neighbour?.id ?? null);
        }
        setQuestions((prev) => prev.filter((q) => q.id !== qid));
        showToast(t('tests.question_removed', { number: index + 1 }), 'info', {
            action: {
                label: t('common.undo'),
                onClick: () =>
                    setQuestions((prev) => {
                        if (prev.some((q) => q.id === removed.id)) return prev;
                        const next = [...prev];
                        next.splice(Math.min(index, next.length), 0, removed);
                        return next;
                    }),
            },
        });
    }

    function addSection() {
        const title = newSectionTitle.trim();
        if (!title) return;
        setSections((prev) => [...prev, { id: nanoid(), title }]);
        setNewSectionTitle('');
    }

    function removeSection(sectionId: string) {
        if (sectionId === selectedSectionId) setSelectedSectionId(null);
        setSections((prev) =>
            prev
                .filter((s) => s.id !== sectionId)
                .map((s) => {
                    if (!s.routing) return s;
                    const { passSectionId, failSectionId } = s.routing;
                    if (passSectionId !== sectionId && failSectionId !== sectionId) return s;
                    return {
                        ...s,
                        routing: {
                            ...s.routing,
                            passSectionId: passSectionId === sectionId ? '' : passSectionId,
                            failSectionId: failSectionId === sectionId ? '' : failSectionId,
                        },
                    };
                })
        );
        setQuestions((prev) => prev.map((q) => (q.sectionId === sectionId ? { ...q, sectionId: undefined } : q)));
    }

    function renameSection(sectionId: string, title: string) {
        setSections((prev) => prev.map((s) => (s.id === sectionId ? { ...s, title } : s)));
    }

    function updateSection(sectionId: string, patch: Partial<TestSection>) {
        setSections((prev) => prev.map((s) => (s.id === sectionId ? { ...s, ...patch } : s)));
    }

    function updateSectionContent(sectionId: string, content: string) {
        updateSection(sectionId, { content });
    }

    function toggleSectionRouting(sectionId: string, enabled: boolean) {
        if (!enabled) {
            updateSection(sectionId, { routing: undefined });
            return;
        }
        const otherSectionId = sections.find((s) => s.id !== sectionId)?.id ?? '';
        updateSection(sectionId, {
            routing: { thresholdPct: 60, passSectionId: otherSectionId, failSectionId: otherSectionId },
        });
    }

    // The test as the form shows it now, shared by Save and by duplicating a colleague's test.
    function buildPayload(parsedDuration: number | undefined) {
        const sanitizedSections = sections.map((s) =>
            s.routing ? { ...s, routing: { ...s.routing, thresholdPct: clampThresholdPct(s.routing.thresholdPct) } } : s
        );

        return {
            name: name.trim(),
            description: description.trim() || undefined,
            questions: displayOrderedQuestions,
            sections: sanitizedSections.length > 0 ? sanitizedSections : undefined,
            durationMinutes: parsedDuration,
            dueDate: dueDate ? new Date(dueDate).toISOString() : undefined,
            shuffleQuestions,
            requireSEB,
            autoConfirmScores: autoConfirmScores ? undefined : false,
            confidenceMode: mode !== 'placement' && confidenceMode !== 'off' ? confidenceMode : undefined,
            gradeScaleId,
            ...(mode === 'placement' ? { gradingNorm: undefined } : normSettings),
            mode,
            placementEngine: mode === 'placement' ? placementEngine : undefined,
            generatorConfig:
                mode === 'placement' && placementEngine === 'generator'
                    ? {
                          minCefrLevel: generatorMinLevel,
                          maxCefrLevel: generatorMaxLevel,
                          skills: generatorSkills.length > 0 ? generatorSkills : undefined,
                          tags: generatorTags.length > 0 ? generatorTags : undefined,
                          minQuestions: generatorMinQuestions,
                          maxQuestions: generatorMaxQuestions,
                          starterBankItemId: generatorStarterBankItemId,
                      }
                    : undefined,
            allowMultipleAttempts: mode === 'practice' ? allowMultipleAttempts : undefined,
            cefrTargetLevel: cefrTargetLevel || undefined,
            cefrSkill: cefrSkill || undefined,
            contentArea: mode === 'practice' ? contentArea || undefined : undefined,
            contentLanguage: contentLanguage || undefined,
            printHeader: printText.printHeader,
            printIntro: printText.printIntro,
            printFooter: printText.printFooter,
        };
    }

    /**
     * Validates and persists, reporting whether anything was saved. A shared test saves asynchronously,
     * so its result is a promise; everything else resolves by the time handleSave returns.
     */
    function handleSave(): boolean | Promise<boolean> {
        /* v8 ignore next 1 -- the not-found view renders no save button */
        if (notFound) return false;
        if (!name.trim()) {
            setNameError(t('tests.name_required'));
            return false;
        }
        setNameError('');

        const trimmedDuration = durationMinutes.trim();
        const parsedDuration = trimmedDuration === '' ? undefined : Number(trimmedDuration);
        if (parsedDuration !== undefined && !(Number.isFinite(parsedDuration) && parsedDuration > 0)) {
            // The field lives in the drawer's Delivery tab: open it, or the error is invisible.
            openSettings('delivery');
            setDurationError(t('tests.duration_invalid'));
            return false;
        }
        setDurationError('');

        const payload = buildPayload(parsedDuration);

        // Incomplete questions don't block saving a draft, only assigning it (TestListPage).
        const blockers = testAssignBlockers(payload);
        const hasBlockers = blockers.noQuestions || blockers.entries.length > 0;
        const notifySaved = () =>
            hasBlockers
                ? showToast(t('tests.saved_with_issues', { count: blockers.entries.length || 1 }), 'warning')
                : showToast(t('tests.save_success'), 'success');

        if (shared) {
            /* v8 ignore next -- the Save button is disabled for a view-only share */
            if (readOnly) return false;
            const submittedAtEdit = editCountRef.current;
            return saveSharedTest({
                ...shared.item,
                ...payload,
                updatedAt: new Date().toISOString(),
            }).then((result) => {
                if (!result.success) {
                    showToast(t('sharing.save_failed'), 'error');
                    return false;
                }
                if (editCountRef.current === submittedAtEdit) setIsDirty(false);
                showToast(t('sharing.saved_to_owner', { name: shared.ownerName }), 'success');
                return true;
            });
        }
        if (existing) {
            const savedAt = new Date().toISOString();
            updateTest({ ...existing, ...payload, updatedAt: savedAt });
            // The draft exists only to outlive an unsaved session; a save supersedes it.
            draftBaseRef.current = savedAt;
            clearBuilderDraft(draftKey);
            setDraftStatus('idle');
            notifySaved();
            flushSync(() => setIsDirty(false));
        } else {
            const created = addTest(payload);
            clearBuilderDraft(draftKey);
            setDraftStatus('idle');
            // Flush only after the create succeeds, and before navigate so
            // useBlocker doesn't see stale isDirty=true.
            flushSync(() => setIsDirty(false));
            notifySaved();
            navigate(`/tests/${created.id}`, { replace: true });
        }
        return true;
    }

    // Ctrl/Cmd+S saves from anywhere in the builder, inputs included, as in the Rubric Builder.
    // A view-only share has its Save button disabled, so the shortcut must not run validation or save either.
    const saveFromShortcut = () => {
        if (!readOnly) void handleSave();
    };
    const saveRef = useRef(saveFromShortcut);
    useEffect(() => {
        saveRef.current = saveFromShortcut;
    });
    // Undo/redo share the shortcut, but only outside fields and rich-text editors, where the browser's
    // own undo must keep working.
    const undoRef = useRef(undo);
    const redoRef = useRef(redo);
    // Confirming a type change writes the snapshot taken before the dialog opened, so an undo or
    // redo that landed meanwhile would be silently overwritten. History is blocked until it closes.
    const typeChangePendingRef = useRef(false);
    useEffect(() => {
        undoRef.current = undo;
        redoRef.current = redo;
        typeChangePendingRef.current = pendingTypeChange !== null;
    });
    useEffect(() => {
        function handleKeyDown(e: KeyboardEvent) {
            if (!(e.ctrlKey || e.metaKey)) return;
            const key = e.key.toLowerCase();
            if (key === 's') {
                e.preventDefault();
                saveRef.current();
                return;
            }
            if (key !== 'z' || readOnly || typeChangePendingRef.current || isTypingTarget(e.target)) return;
            e.preventDefault();
            if (e.shiftKey) redoRef.current();
            else undoRef.current();
        }
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [readOnly]);

    // Keyboard authoring: navigation, new/duplicate/delete, reorder and the quick jump. None of it
    // fires while a field or a rich-text editor has focus, so typing stays typing.
    const commandRef = useRef<(command: BuilderCommand) => void>(() => {});
    useEffect(() => {
        commandRef.current = (command) => {
            if (readOnly) return;
            // A panel, the checks screen or a picker owns the page while it is open.
            if (
                settingsOpen ||
                checksOpen ||
                quickJumpOpen ||
                shortcutsOpen ||
                newQuestionFor ||
                showBankModal ||
                showGeneratorStarterModal
            ) {
                return;
            }
            // With a section workspace open the pane shows the section, so the question commands would
            // change a question the teacher cannot see.
            const questionCommand = [
                'duplicate-question',
                'remove-question',
                'move-question-up',
                'move-question-down',
            ].includes(command);
            if (selectedSectionId && questionCommand) return;
            const openIndex = selectedQuestionId
                ? displayOrderedQuestions.findIndex((q) => q.id === selectedQuestionId)
                : -1;
            switch (command) {
                case 'next-question': {
                    const next = displayOrderedQuestions[openIndex + 1];
                    if (next) jumpToQuestion(next.id);
                    break;
                }
                case 'prev-question': {
                    const prev = displayOrderedQuestions[openIndex - 1];
                    if (prev) jumpToQuestion(prev.id);
                    break;
                }
                case 'new-question':
                    openTypePicker();
                    break;
                case 'duplicate-question':
                    if (selectedQuestionId) copyQuestion(selectedQuestionId);
                    break;
                case 'remove-question':
                    if (selectedQuestionId) removeQuestion(selectedQuestionId);
                    break;
                case 'move-question-up':
                    if (selectedQuestionId) moveQuestion(selectedQuestionId, -1);
                    break;
                case 'move-question-down':
                    if (selectedQuestionId) moveQuestion(selectedQuestionId, 1);
                    break;
                case 'quick-jump':
                    setQuickJumpOpen(true);
                    break;
                case 'shortcuts':
                    setShortcutsOpen(true);
                    break;
            }
        };
    });
    useEffect(() => {
        function handleKeyDown(event: KeyboardEvent) {
            if (isTypingTarget(event.target)) return;
            if (blockedCharacterShortcut(event, settingsRef.current)) return;
            const command = builderCommandFor(event);
            if (!command) return;
            event.preventDefault();
            // The topbar search also claims Ctrl+K; inside the builder the question jump goes first.
            if (command === 'quick-jump') event.stopPropagation();
            commandRef.current(command);
        }
        window.addEventListener('keydown', handleKeyDown, true);
        return () => window.removeEventListener('keydown', handleKeyDown, true);
    }, []);

    const totalPoints = questions.reduce((sum, q) => sum + (q.points || 0), 0);
    const allQuestionsCollapsed = questions.length > 0 && questions.every((q) => collapsedQuestions.has(q.id));
    const focusQuestion = questions.find((q) => q.id === selectedQuestionId) ?? null;

    // Quality hints read the unsaved draft too, so they answer "is this a good test?" while writing;
    // the time hint compares against how long the saved test's sittings actually took.
    const qualityFindings = React.useMemo(
        () =>
            testQualityChecks({
                questions: displayOrderedQuestions,
                sections,
                durationMinutes: Number(durationMinutes) > 0 ? Number(durationMinutes) : undefined,
                cefrTargetLevel: cefrTargetLevel || undefined,
                attemptMinutes: existing ? attemptDurationsMinutes(studentTests ?? [], existing.id) : [],
            }),
        [displayOrderedQuestions, sections, durationMinutes, cefrTargetLevel, existing, studentTests]
    );

    /** The mechanical gaps the checks screen fixes in place instead of only linking to the question. */
    function blockerFixes(question: TestQuestion, issues: TestQuestionIssue[]): TestCheckFix[] {
        const patch = (next: Partial<TestQuestion>) => patchQuestion(question.id, next);
        const fixes: TestCheckFix[] = [];

        if (issues.includes('no_correct_option')) {
            const options = (question.options ?? []).filter(
                (option) => option.text.trim() !== '' || option.imageUrl || option.audioUrl
            );
            if (options.length > 0) {
                fixes.push({
                    control: 'select',
                    labelKey: 'tests.fix_correct_option',
                    value: options[0].id,
                    options: options.map((option, index) => ({
                        value: option.id,
                        label: option.text.trim() || t('tests.fix_option_number', { number: index + 1 }),
                    })),
                    // The options are read from the latest state, not from this render: another
                    // edit may have added or renamed one since.
                    apply: (optionId) =>
                        patchQuestion(question.id, (current) => ({
                            options: (current.options ?? []).map((option) =>
                                option.id === optionId ? { ...option, isCorrect: true } : option
                            ),
                        })),
                });
            }
        }
        if (issues.includes('no_key_word')) {
            fixes.push({
                control: 'text',
                labelKey: 'tests.fix_key_word',
                value: question.keyWord ?? '',
                apply: (value) => patch({ keyWord: value }),
            });
        }
        if (issues.includes('no_translation_source')) {
            fixes.push({
                control: 'text',
                labelKey: 'tests.fix_translation_source',
                value: question.translationSource ?? '',
                apply: (value) => patch({ translationSource: value }),
            });
        }
        if (
            issues.includes('no_model_answer') &&
            (question.type === 'short-answer' ||
                question.type === 'key-word-transformation' ||
                question.type === 'translation')
        ) {
            fixes.push({
                control: 'text',
                labelKey: 'tests.fix_model_answer',
                value: question.expectedAnswer ?? '',
                apply: (value) => patch({ expectedAnswer: value }),
            });
        }
        if (issues.includes('no_numeric_answer')) {
            fixes.push({
                control: 'number',
                labelKey: 'tests.fix_numeric_answer',
                value: typeof question.expectedNumericValue === 'number' ? String(question.expectedNumericValue) : '',
                apply: (value) => patch({ expectedNumericValue: Number(value) }),
            });
        }
        return fixes;
    }

    /** A quality hint's own fix: the points of the question, or the setting that produced the hint. */
    function qualityFixes(finding: TestQualityFinding): TestCheckFix[] {
        const question = finding.questionIds[0]
            ? displayOrderedQuestions.find((q) => q.id === finding.questionIds[0])
            : undefined;
        if (finding.id === 'no_points' && question) {
            return [
                {
                    control: 'number',
                    labelKey: 'tests.fix_points',
                    value: question.points > 0 ? String(question.points) : '1',
                    apply: (value) => patchQuestion(question.id, { points: Number(value) }),
                },
            ];
        }
        // The limit and the target each need more than one value, so open the tab that holds them.
        if (finding.id.startsWith('time_')) {
            return [
                {
                    control: 'action',
                    labelKey: 'tests.fix_change_time_limit',
                    value: '',
                    apply: () => {
                        setChecksOpen(false);
                        openSettings('delivery');
                    },
                },
            ];
        }
        if (finding.id === 'cefr_off_target') {
            return [
                {
                    control: 'action',
                    labelKey: 'tests.fix_change_cefr_target',
                    value: '',
                    apply: () => {
                        setChecksOpen(false);
                        openSettings('basics');
                    },
                },
            ];
        }
        return [];
    }

    const checkRows: TestCheckRow[] = (draftBlockers?.entries ?? []).map((entry) => {
        const question = displayOrderedQuestions.find((q) => q.id === entry.questionId);
        const label = question ? htmlToPlainText(plainQuestionPromptText(question)).trim() : '';
        return {
            questionId: entry.questionId,
            number: entry.number,
            label: label || (question ? t(questionTypeLabelKey(question.type)) : ''),
            issues: entry.issues,
            fixes: question ? blockerFixes(question, entry.issues) : [],
        };
    });

    const qualityRows: TestQualityRow[] = qualityFindings.map((finding) => ({
        ...finding,
        fixes: qualityFixes(finding),
    }));

    const verifiedChecks: VerifiedCheck[] = [];
    if (displayOrderedQuestions.length > 0 && checkRows.length === 0) {
        verifiedChecks.push({ id: 'answers', labelKey: 'tests.checks_ok_answers' });
    }
    if (totalPoints > 0) {
        verifiedChecks.push({ id: 'points', labelKey: 'tests.checks_ok_points', values: { points: totalPoints } });
    }
    if (
        mode === 'placement' &&
        placementEngine !== 'generator' &&
        sections.length > 0 &&
        !hasRoutingCycle({ sections })
    ) {
        verifiedChecks.push({ id: 'routing', labelKey: 'tests.checks_ok_routing' });
    }

    const checksPanel = (
        <TestChecksPanel
            rows={checkRows}
            noQuestions={!!draftBlockers?.noQuestions}
            questionCount={displayOrderedQuestions.length}
            totalPoints={totalPoints}
            verified={verifiedChecks}
            quality={qualityRows}
            onJump={jumpToQuestion}
            onBack={() => setChecksOpen(false)}
            onSave={() => void handleSave()}
            onAssign={() => {
                const saved = handleSave();
                // Leave the draft only once it is actually saved: a failed name or duration check
                // keeps the teacher on the page that holds the error.
                if (saved === true) navigate('/tests');
                else if (saved instanceof Promise) {
                    void saved.then((ok) => {
                        if (ok) navigate('/tests');
                    });
                }
            }}
            readOnly={readOnly}
        />
    );

    const settingsValue: TestSettingsValues = {
        mode,
        placementEngine,
        contentArea,
        contentLanguage,
        durationMinutes,
        dueDate,
        shuffleQuestions,
        autoConfirmScores,
        confidenceMode,
        requireSEB,
        allowMultipleAttempts,
        gradeScaleId,
        norm: normSettings,
        cefrTargetLevel,
        cefrSkill,
        printHeader: printText.printHeader,
        printIntro: printText.printIntro,
        printFooter: printText.printFooter,
    };

    const updateSettingsValue = (patch: Partial<TestSettingsValues>) => {
        if (patch.mode !== undefined) setMode(patch.mode);
        if (patch.placementEngine !== undefined) setPlacementEngine(patch.placementEngine);
        if (patch.contentArea !== undefined) setContentArea(patch.contentArea);
        if (patch.contentLanguage !== undefined) setContentLanguage(patch.contentLanguage);
        if (patch.durationMinutes !== undefined) {
            setDurationMinutes(patch.durationMinutes);
            if (durationError) setDurationError('');
        }
        if (patch.dueDate !== undefined) setDueDate(patch.dueDate);
        if (patch.shuffleQuestions !== undefined) setShuffleQuestions(patch.shuffleQuestions);
        if (patch.autoConfirmScores !== undefined) setAutoConfirmScores(patch.autoConfirmScores);
        if (patch.confidenceMode !== undefined) setConfidenceMode(patch.confidenceMode);
        if (patch.requireSEB !== undefined) setRequireSEB(patch.requireSEB);
        if (patch.allowMultipleAttempts !== undefined) setAllowMultipleAttempts(patch.allowMultipleAttempts);
        if ('gradeScaleId' in patch) setGradeScaleId(patch.gradeScaleId);
        if (patch.cefrTargetLevel !== undefined) setCefrTargetLevel(patch.cefrTargetLevel);
        if (patch.cefrSkill !== undefined) setCefrSkill(patch.cefrSkill);
        if ('printHeader' in patch || 'printIntro' in patch || 'printFooter' in patch) {
            setPrintText((prev) => ({
                printHeader: 'printHeader' in patch ? patch.printHeader : prev.printHeader,
                printIntro: 'printIntro' in patch ? patch.printIntro : prev.printIntro,
                printFooter: 'printFooter' in patch ? patch.printFooter : prev.printFooter,
            }));
        }
    };

    const updateSettingsNorm = (patch: Partial<TestSettingsValues['norm']>) =>
        setNormSettings((prev) => ({ ...prev, ...patch }));

    const settingsTiles: { tab: TestSettingsTab; labelKey: string; Icon: typeof Settings2; valueText: string }[] = [
        {
            tab: 'basics',
            labelKey: 'tests.settings_tile_mode',
            Icon: Settings2,
            valueText: t(`tests.mode_${mode}`),
        },
        {
            tab: 'delivery',
            labelKey: 'tests.settings_tile_delivery',
            Icon: Timer,
            valueText: durationMinutes
                ? t('tests.settings_summary_minutes', { minutes: durationMinutes })
                : t('tests.settings_summary_no_limit'),
        },
        {
            tab: 'scoring',
            labelKey: 'tests.settings_tile_scoring',
            Icon: Calculator,
            valueText: t('tests.settings_summary_points', { points: totalPoints }),
        },
        {
            tab: 'placement',
            labelKey: 'tests.settings_tile_placement',
            Icon: Compass,
            valueText: t(`tests.placement_engine_${placementEngine}`),
        },
        {
            tab: 'print',
            labelKey: 'tests.settings_tile_paper',
            Icon: FileText,
            valueText: printText.printHeader
                ? t('tests.settings_summary_paper_set')
                : t('tests.settings_summary_paper_empty'),
        },
    ];

    if (notFound) {
        return (
            <>
                <Topbar title={t('tests.edit_test_title')} />
                <div className="page-content fade-in">
                    <EmptyState icon={FileText} title={t('tests.not_found')}>
                        <button className="btn btn-secondary" onClick={() => navigate('/tests')}>
                            <ArrowLeft size={15} /> {t('tests.back_to_list')}
                        </button>
                    </EmptyState>
                </div>
            </>
        );
    }

    // The same element serves the rail column and the narrow slide-over, so the two cannot drift.
    const inspector = (
        <TestInspector
            test={previewTest}
            onPrintTextChange={(patch) => setPrintText((prev) => ({ ...prev, ...patch }))}
            question={selectedSection ? null : focusQuestion}
            questionNumber={
                focusQuestion && !selectedSection ? displayOrderedQuestions.indexOf(focusQuestion) + 1 : undefined
            }
            questionCount={questions.length}
            lang={contentLanguage || undefined}
            expanded={isRailWide ? expandedPane === 'inspector' : undefined}
            onToggleExpand={
                isRailWide ? () => setExpandedPane((pane) => (pane === 'inspector' ? null : 'inspector')) : undefined
            }
        />
    );

    return (
        <>
            <PageTour
                steps={testTourSteps}
                run={tourRun}
                onFinish={() => setTourRun(false)}
                onStartRequest={() => setTourRun(true)}
                tourId="testbuilder"
            />
            <Topbar
                title={existing ? t('tests.edit_test_title') : t('tests.new_test_title')}
                actions={
                    <>
                        {!readOnly && (
                            <div style={{ display: 'flex', gap: 4 }}>
                                <button
                                    type="button"
                                    className="btn btn-ghost btn-icon btn-sm"
                                    onClick={undo}
                                    disabled={!canUndo}
                                    aria-label={t('common.undo')}
                                    title={`${t('common.undo')} (Ctrl+Z)`}
                                    data-testid="builder_undo"
                                >
                                    <Undo2 size={15} />
                                </button>
                                <button
                                    type="button"
                                    className="btn btn-ghost btn-icon btn-sm"
                                    onClick={redo}
                                    disabled={!canRedo}
                                    aria-label={t('common.redo')}
                                    title={`${t('common.redo')} (Ctrl+Shift+Z)`}
                                    data-testid="builder_redo"
                                >
                                    <Redo2 size={15} />
                                </button>
                                <button
                                    type="button"
                                    className="btn btn-ghost btn-icon btn-sm"
                                    onClick={() => setShortcutsOpen(true)}
                                    aria-label={t('tests.shortcuts_title')}
                                    title={t('tests.shortcuts_title')}
                                    data-testid="builder_shortcuts"
                                >
                                    <Keyboard size={15} />
                                </button>
                            </div>
                        )}
                        {!readOnly && draftStatus !== 'idle' && (
                            <span
                                role="status"
                                aria-live="polite"
                                data-testid="draft_status"
                                style={{
                                    fontSize: '0.75rem',
                                    color: draftStatus === 'failed' ? 'var(--red-text)' : 'var(--text-muted)',
                                }}
                            >
                                {draftStatus === 'saving'
                                    ? t('tests.draft_saving')
                                    : draftStatus === 'failed'
                                      ? t('tests.draft_failed')
                                      : t('tests.draft_saved')}
                            </span>
                        )}
                        <button className="btn btn-ghost btn-sm" onClick={() => setTourRun(true)}>
                            {t('tutorial.tb_tour_button')}
                        </button>
                        {!isRailWide && (
                            <button
                                className={`btn btn-sm ${showPreview ? 'btn-primary' : 'btn-secondary'}`}
                                data-testid="a4-preview-toggle"
                                aria-pressed={showPreview}
                                onClick={() => setShowPreview((v) => !v)}
                            >
                                <Eye size={15} /> {t('tests.a4_preview_toggle')}
                            </button>
                        )}
                        <button className="btn btn-secondary btn-sm" onClick={() => navigate('/tests')}>
                            <ArrowLeft size={15} /> {t('tests.back_to_list')}
                        </button>
                        <button
                            className="btn btn-primary btn-sm"
                            onClick={() => void handleSave()}
                            disabled={readOnly}
                            title={readOnly ? t('sharing.view_only') : undefined}
                        >
                            <Save size={15} /> {t('common.save')}
                        </button>
                    </>
                }
            />
            <div
                className="page-content fade-in"
                style={
                    // Only the rail layout has in-flow side columns; below 1400px the inspector is a
                    // sheet, so a grid would just reserve an empty track. The 10px tracks are the
                    // drag seams that resize the rail and the inspector, and a focused pane owns the
                    // whole grid.
                    isRailWide
                        ? {
                              display: 'grid',
                              gridTemplateColumns: expandedPane
                                  ? 'minmax(0, 1fr)'
                                  : `${railWidth}px 10px minmax(0, 1fr) 10px ${inspectorWidth}px`,
                              gap: expandedPane ? 20 : 6,
                              alignItems: 'start',
                          }
                        : undefined
                }
            >
                {isRailWide && expandedPane !== 'inspector' && (
                    <TestOutlineRail
                        sections={sections}
                        questions={displayOrderedQuestions}
                        totalPoints={totalPoints}
                        issuesByQuestion={issuesByQuestion}
                        insights={itemInsights}
                        activeId={selectedQuestionId}
                        activeSectionId={selectedSectionId}
                        onSelect={(qid) => {
                            clearPicks();
                            jumpToQuestion(qid);
                        }}
                        pickedIds={readOnly ? undefined : pickedIds}
                        onPick={readOnly ? undefined : pickQuestion}
                        onPickGroup={readOnly ? undefined : pickGroup}
                        bulkBar={
                            readOnly
                                ? undefined
                                : (visibleIds) => {
                                      const summary = describeSelection(pickedIds, visibleIds, issuesByQuestion);
                                      const source = questions.find((q) => q.id === selectedQuestionId);
                                      // The open question is the source, never a target: copying onto itself
                                      // changes nothing and must not be counted or offered.
                                      const copyTargets = new Set([...pickedIds].filter((qid) => qid !== source?.id));
                                      return (
                                          <TestBulkBar
                                              count={summary.total}
                                              hidden={summary.hidden}
                                              withIssues={summary.withIssues}
                                              sections={sections}
                                              sourceLabel={
                                                  source && copyTargets.size > 0
                                                      ? t('tests.bulk_source_label', {
                                                            number: displayOrderedQuestions.indexOf(source) + 1,
                                                        })
                                                      : null
                                              }
                                              onDuplicate={bulkDuplicateSelected}
                                              onMoveTo={(sectionId) =>
                                                  applyBulk(
                                                      bulkMoveToSection(questions, pickedIds, sectionId),
                                                      'tests.bulk_done_move',
                                                      pickedIds.size,
                                                      bulkIssueNote()
                                                  )
                                              }
                                              onRemove={() => setBulkDeleteOpen(true)}
                                              onSetPoints={(points) =>
                                                  applyBulk(
                                                      bulkSetPoints(questions, pickedIds, points),
                                                      'tests.bulk_done_points',
                                                      pickedIds.size,
                                                      bulkIssueNote()
                                                  )
                                              }
                                              onSetLanguage={(language) =>
                                                  applyBulk(
                                                      bulkSetLanguage(questions, pickedIds, language),
                                                      'tests.bulk_done_language',
                                                      pickedIds.size,
                                                      bulkIssueNote()
                                                  )
                                              }
                                              onCopyFromOpen={(fields: BulkMetaField[]) =>
                                                  source &&
                                                  applyBulk(
                                                      bulkCopyMeta(questions, pickedIds, source, fields),
                                                      'tests.bulk_done_copy',
                                                      copyTargets.size,
                                                      bulkIssueNote()
                                                  )
                                              }
                                              onClear={clearPicks}
                                          />
                                      );
                                  }
                        }
                        questionMenu={
                            readOnly
                                ? undefined
                                : (question) =>
                                      questionOutlineMenuItems({
                                          question,
                                          sections,
                                          labels: {
                                              duplicate: t('tests.menu_duplicate_question'),
                                              insertFromBank: t('tests.menu_insert_from_bank'),
                                              moveTo: (title) => t('tests.menu_move_to_section', { section: title }),
                                              noSection: t('tests.no_section'),
                                              remove: t('tests.menu_delete_question'),
                                              changeType: t('tests.menu_change_type'),
                                          },
                                          duplicate: () => {
                                              setChecksOpen(false);
                                              setSelectedSectionId(null);
                                              copyQuestion(question.id);
                                          },
                                          insertFromBankAfter: () => {
                                              setBankInsertAfterId(question.id);
                                              setShowBankModal(true);
                                          },
                                          moveToSection: (sectionId) => moveQuestionToSection(question.id, sectionId),
                                          remove: () => removeQuestion(question.id),
                                          onChangeType: () => beginTypeChange(question),
                                      })
                        }
                        onSelectSection={(sectionId) => {
                            setChecksOpen(false);
                            setSelectedSectionId(sectionId);
                        }}
                        onAdd={() => openTypePicker()}
                        onOpenSettings={() => openSettings('basics')}
                        expanded={expandedPane === 'rail'}
                        onToggleExpand={() => setExpandedPane((pane) => (pane === 'rail' ? null : 'rail'))}
                    />
                )}
                {isRailWide && !expandedPane && (
                    <ColumnResizer
                        testId="rail-resizer"
                        label={t('tests.rail_resize')}
                        side="end"
                        value={railWidth}
                        min={180}
                        max={360}
                        defaultValue={240}
                        onChange={setRailWidth}
                    />
                )}
                <div
                    style={
                        // Focused on the outline or the paper, the editor keeps its state but leaves the page
                        // instead of sharing it with the focused pane.
                        expandedPane
                            ? { display: 'none' }
                            : isRailWide
                              ? { minWidth: 0, display: 'flex', flexDirection: 'column' }
                              : { minWidth: 0 }
                    }
                >
                    {draftOffer && (
                        <BuilderDraftBanner
                            savedAt={draftOffer.savedAt}
                            onRestore={() => {
                                applyForm(draftOffer.form);
                                setDraftOffer(null);
                            }}
                            onDiscard={() => {
                                clearBuilderDraft(draftKey);
                                setDraftOffer(null);
                            }}
                        />
                    )}
                    {shared && (
                        <SharedMaterialBanner
                            ownerName={shared.ownerName}
                            access={shared.access}
                            onDuplicate={() => {
                                // Copy what is on screen, edits included, not the stored original.
                                const duration = Number(durationMinutes.trim());
                                const draft = buildPayload(
                                    Number.isFinite(duration) && duration > 0 ? duration : undefined
                                );
                                const copy = addTest(
                                    cloneTestForCopy(
                                        { ...shared.item, ...draft },
                                        {
                                            name: `${(draft.name || shared.item.name).trim()} ${t('tests.copy_suffix')}`,
                                            folderId: undefined,
                                        }
                                    )
                                );
                                showToast(t('sharing.duplicated_toast', { name: copy.name }), 'success');
                                navigate(`/tests/${copy.id}`);
                            }}
                        />
                    )}
                    {draftBlockers && !checksOpen && (
                        <div
                            role="status"
                            data-testid="checks-strip"
                            className="card"
                            style={{
                                marginBottom: 20,
                                borderColor: 'var(--yellow)',
                                background: 'var(--bg-elevated)',
                                display: 'flex',
                                alignItems: 'center',
                                gap: 8,
                                flexWrap: 'wrap',
                                // Above the open question: it is what stops the test being assigned.
                                order: isRailWide ? -2 : undefined,
                            }}
                        >
                            <AlertCircle size={15} style={{ color: 'var(--yellow-text)' }} aria-hidden="true" />
                            <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>{t('tests.issues_title')}</span>
                            <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                data-testid="checks_review"
                                onClick={() => toggleChecks(true)}
                                style={{ marginLeft: 'auto' }}
                            >
                                {t('tests.checks_review')}
                            </button>
                        </div>
                    )}
                    <div
                        className="card"
                        data-tour="tb-details"
                        style={{ marginBottom: 20, display: 'flex', flexDirection: 'column', gap: 14 }}
                    >
                        <div className="form-group" style={{ marginBottom: 0 }}>
                            <label htmlFor="test-name">{t('tests.name_label')}</label>
                            <input
                                id="test-name"
                                aria-invalid={nameError ? true : undefined}
                                aria-describedby={nameError ? 'test-name-error' : undefined}
                                value={name}
                                onChange={(e) => {
                                    setName(e.target.value);
                                    if (nameError) setNameError('');
                                }}
                                placeholder={t('tests.name_placeholder')}
                            />
                            {nameError && (
                                <p
                                    id="test-name-error"
                                    style={{ color: 'var(--red-text)', fontSize: '0.8rem', marginTop: 4 }}
                                >
                                    <AlertCircle size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                                    {nameError}
                                </p>
                            )}
                        </div>
                        <div className="form-group" style={{ marginBottom: 0 }}>
                            <label htmlFor="test-description">
                                {t('tests.description_label')}{' '}
                                <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>
                                    ({t('essay_assignment.optional')})
                                </span>
                            </label>
                            <textarea
                                id="test-description"
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                                rows={2}
                                placeholder={t('tests.description_placeholder')}
                                style={{ resize: 'vertical' }}
                            />
                        </div>
                    </div>

                    {/* Settings entry points — the fields themselves live in the drawer. */}
                    <div className="card" data-tour="tb-settings" style={{ marginBottom: 20 }}>
                        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 10 }}>
                            <h2 className="card-heading" style={{ margin: 0, fontSize: '0.95rem' }}>
                                {t('tests.settings_title')}
                            </h2>
                            <span className="text-muted text-xs">{t('tests.settings_strip_note')}</span>
                        </div>
                        <div
                            style={{
                                display: 'grid',
                                gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
                                gap: 8,
                            }}
                        >
                            {settingsTiles.map(({ tab, labelKey, Icon, valueText }) => (
                                <button
                                    key={tab}
                                    type="button"
                                    data-testid={`settings-tile-${tab}`}
                                    onClick={() => openSettings(tab)}
                                    style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: 8,
                                        padding: '9px 10px',
                                        border: '1px solid var(--border)',
                                        borderRadius: 8,
                                        background: 'var(--bg-elevated)',
                                        color: 'var(--text)',
                                        font: 'inherit',
                                        textAlign: 'left',
                                        cursor: 'pointer',
                                        minWidth: 0,
                                    }}
                                >
                                    <Icon size={15} style={{ color: 'var(--accent-text)', flexShrink: 0 }} />
                                    <span style={{ display: 'grid', gap: 2, minWidth: 0 }}>
                                        <span className="text-xs" style={{ fontWeight: 600 }}>
                                            {t(labelKey)}
                                        </span>
                                        <span
                                            className="text-muted text-xs"
                                            style={{
                                                overflow: 'hidden',
                                                textOverflow: 'ellipsis',
                                                whiteSpace: 'nowrap',
                                            }}
                                        >
                                            {valueText}
                                        </span>
                                    </span>
                                    <span
                                        className="text-xs"
                                        style={{ marginLeft: 'auto', color: 'var(--accent-text)', flexShrink: 0 }}
                                    >
                                        {t('tests.settings_edit')}
                                    </span>
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Generator config panel (roadmap 27.1) — replaces manual sections/routing for this
                    engine, since questions are pulled live from the bank rather than authored. */}
                    {mode === 'placement' && placementEngine === 'generator' && (
                        <div className="card" data-tour="tb-sections" style={{ marginBottom: 20 }}>
                            <h2 className="card-heading" style={{ marginTop: 0, marginBottom: 4, fontSize: '0.95rem' }}>
                                {t('tests.generator_config_title')}
                            </h2>
                            <p className="text-muted text-sm" style={{ marginTop: 0, marginBottom: 14 }}>
                                {t('tests.generator_config_hint')}
                            </p>
                            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 14 }}>
                                <div className="form-group" style={{ marginBottom: 0, flex: '1 1 140px' }}>
                                    <label htmlFor="generator-min-level">{t('tests.generator_min_level_label')}</label>
                                    <select
                                        id="generator-min-level"
                                        value={generatorMinLevel}
                                        onChange={(e) => {
                                            const next = e.target.value as CefrLevel;
                                            setGeneratorMinLevel(next);
                                            setGeneratorMaxLevel((prev) =>
                                                CEFR_LEVELS.indexOf(prev) < CEFR_LEVELS.indexOf(next) ? next : prev
                                            );
                                        }}
                                    >
                                        {CEFR_LEVELS.map((lvl) => (
                                            <option key={lvl} value={lvl}>
                                                {lvl}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div className="form-group" style={{ marginBottom: 0, flex: '1 1 140px' }}>
                                    <label htmlFor="generator-max-level">{t('tests.generator_max_level_label')}</label>
                                    <select
                                        id="generator-max-level"
                                        value={generatorMaxLevel}
                                        onChange={(e) => {
                                            const next = e.target.value as CefrLevel;
                                            setGeneratorMaxLevel(next);
                                            setGeneratorMinLevel((prev) =>
                                                CEFR_LEVELS.indexOf(prev) > CEFR_LEVELS.indexOf(next) ? next : prev
                                            );
                                        }}
                                    >
                                        {CEFR_LEVELS.map((lvl) => (
                                            <option key={lvl} value={lvl}>
                                                {lvl}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div className="form-group" style={{ marginBottom: 0, flex: '1 1 140px' }}>
                                    <label htmlFor="generator-min-questions">
                                        {t('tests.generator_min_questions_label')}
                                    </label>
                                    <input
                                        id="generator-min-questions"
                                        type="number"
                                        min={1}
                                        value={generatorMinQuestions}
                                        onChange={(e) => {
                                            const next = Math.max(1, Number(e.target.value) || 1);
                                            setGeneratorMinQuestions(next);
                                            setGeneratorMaxQuestions((prev) => Math.max(prev, next));
                                        }}
                                    />
                                </div>
                                <div className="form-group" style={{ marginBottom: 0, flex: '1 1 140px' }}>
                                    <label htmlFor="generator-max-questions">
                                        {t('tests.generator_max_questions_label')}
                                    </label>
                                    <input
                                        id="generator-max-questions"
                                        type="number"
                                        min={generatorMinQuestions}
                                        value={generatorMaxQuestions}
                                        onChange={(e) =>
                                            setGeneratorMaxQuestions(
                                                Math.max(
                                                    generatorMinQuestions,
                                                    Number(e.target.value) || generatorMinQuestions
                                                )
                                            )
                                        }
                                    />
                                </div>
                            </div>
                            <div className="form-group" style={{ marginBottom: 14 }}>
                                <span className="text-xs" style={{ display: 'block', marginBottom: 6 }}>
                                    {t('tests.generator_skills_label')}
                                </span>
                                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                                    {QUESTION_BANK_SKILLS.map((skill) => (
                                        <label
                                            key={skill}
                                            style={{
                                                display: 'flex',
                                                alignItems: 'center',
                                                gap: 6,
                                                fontSize: '0.875rem',
                                            }}
                                        >
                                            <input
                                                type="checkbox"
                                                checked={generatorSkills.includes(skill)}
                                                onChange={(e) =>
                                                    setGeneratorSkills((prev) =>
                                                        e.target.checked
                                                            ? [...prev, skill]
                                                            : prev.filter((s) => s !== skill)
                                                    )
                                                }
                                            />
                                            {
                                                QUESTION_BANK_SKILL_LABELS[skill][
                                                    i18n.language.startsWith('nl') ? 'nl' : 'en'
                                                ]
                                            }
                                        </label>
                                    ))}
                                </div>
                            </div>
                            <div className="form-group" style={{ marginBottom: 14 }}>
                                <span className="text-xs" style={{ display: 'block', marginBottom: 6 }}>
                                    {t('tests.generator_tags_label')}
                                </span>
                                {bankTags.length === 0 ? (
                                    <p className="text-muted text-sm" style={{ margin: 0 }}>
                                        {t('tests.generator_tags_none')}
                                    </p>
                                ) : (
                                    <TagFilterChips
                                        tags={bankTags}
                                        isSelected={(tag) =>
                                            generatorTags.some((g) => g.toLowerCase() === tag.toLowerCase())
                                        }
                                        onToggle={(tag) =>
                                            setGeneratorTags((prev) =>
                                                prev.some((g) => g.toLowerCase() === tag.toLowerCase())
                                                    ? prev.filter((g) => g.toLowerCase() !== tag.toLowerCase())
                                                    : [...prev, tag]
                                            )
                                        }
                                    />
                                )}
                            </div>
                            {generatorLevelPoolWarnings.length > 0 && (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 14 }}>
                                    {generatorLevelPoolWarnings.map(({ level, count }) => (
                                        <p
                                            key={level}
                                            style={{
                                                color: 'var(--yellow-text)',
                                                fontSize: '0.8125rem',
                                                margin: 0,
                                            }}
                                        >
                                            <AlertCircle
                                                size={13}
                                                style={{ verticalAlign: 'middle', marginRight: 4 }}
                                            />
                                            {t('tests.generator_pool_warning', { level, count })}
                                        </p>
                                    ))}
                                </div>
                            )}
                            <div className="form-group" style={{ marginBottom: 0 }}>
                                <span className="text-xs" style={{ display: 'block', marginBottom: 6 }}>
                                    {t('tests.generator_starter_item_label')}
                                </span>
                                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                                    <span className="text-muted text-sm">
                                        {generatorStarterBankItemId
                                            ? generatorStarterLabel || generatorStarterBankItemId
                                            : t('tests.generator_starter_item_none')}
                                    </span>
                                    <button
                                        type="button"
                                        className="btn btn-secondary btn-sm"
                                        onClick={() => setShowGeneratorStarterModal(true)}
                                    >
                                        <BookMarked size={14} /> {t('tests.generator_pick_starter_button')}
                                    </button>
                                    {generatorStarterBankItemId && (
                                        <button
                                            type="button"
                                            className="btn btn-ghost btn-sm"
                                            onClick={() => setGeneratorStarterBankItemId(undefined)}
                                        >
                                            {t('common.clear')}
                                        </button>
                                    )}
                                </div>
                            </div>
                            {showGeneratorStarterModal && (
                                <QuestionBankModal
                                    onClose={() => setShowGeneratorStarterModal(false)}
                                    onSelect={(item) => {
                                        setGeneratorStarterBankItemId(item.id);
                                        setShowGeneratorStarterModal(false);
                                    }}
                                />
                            )}
                        </div>
                    )}

                    {/* Sections panel */}
                    {!(mode === 'placement' && placementEngine === 'generator') && (
                        <div className="card" data-tour="tb-sections" style={{ marginBottom: 20 }}>
                            <h2
                                className="card-heading"
                                style={{ marginTop: 0, marginBottom: 14, fontSize: '0.95rem' }}
                            >
                                {t('tests.sections_title')}
                            </h2>
                            {sections.length === 0 ? (
                                <p className="text-muted text-sm" style={{ marginBottom: 12 }}>
                                    {t('tests.sections_none_hint')}
                                </p>
                            ) : (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
                                    {routingCycleWarning && (
                                        <p
                                            style={{
                                                color: 'var(--yellow-text)',
                                                fontSize: '0.8125rem',
                                                margin: 0,
                                            }}
                                        >
                                            <AlertCircle
                                                size={13}
                                                style={{ verticalAlign: 'middle', marginRight: 4 }}
                                            />
                                            {t('tests.section_routing_warning_cycle')}
                                        </p>
                                    )}
                                    {sections.map((s) => {
                                        const routingEnabled = !!s.routing;
                                        const autoScorableCount = sectionQuestions(
                                            { questions, sections },
                                            s.id
                                        ).filter(isAutoScorable).length;
                                        const sectionHasAutoScorable = autoScorableCount > 0;
                                        return (
                                            <div
                                                key={s.id}
                                                style={{
                                                    display: 'flex',
                                                    flexDirection: 'column',
                                                    gap: 8,
                                                    padding: mode === 'placement' ? 10 : 0,
                                                    border: mode === 'placement' ? '1px solid var(--border)' : 'none',
                                                    borderRadius: mode === 'placement' ? 8 : 0,
                                                }}
                                            >
                                                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                                                    <input
                                                        value={s.title}
                                                        onChange={(e) => renameSection(s.id, e.target.value)}
                                                        style={{ flex: 1, fontSize: '0.875rem' }}
                                                        aria-label={t('tests.section_name_label')}
                                                    />
                                                    <select
                                                        value={s.contentLanguage ?? ''}
                                                        onChange={(e) =>
                                                            updateSection(s.id, {
                                                                contentLanguage: e.target.value || undefined,
                                                            })
                                                        }
                                                        aria-label={t('tests.section_content_language_label')}
                                                        title={t('tests.section_content_language_label')}
                                                        style={{
                                                            fontSize: '0.78rem',
                                                            padding: '2px 4px',
                                                            maxWidth: 150,
                                                            flexShrink: 0,
                                                        }}
                                                    >
                                                        <option value="">{t('tests.content_language_inherit')}</option>
                                                        <option value="en">{t('settings.language_en')}</option>
                                                        <option value="nl">{t('settings.language_nl')}</option>
                                                        <option value="fr">{t('settings.language_fr')}</option>
                                                        <option value="de">{t('settings.language_de')}</option>
                                                        <option value="es">{t('settings.language_es')}</option>
                                                    </select>
                                                    <button
                                                        type="button"
                                                        className="btn btn-ghost btn-icon btn-sm"
                                                        aria-label={t('tests.remove_section')}
                                                        style={{ color: 'var(--red-text)', flexShrink: 0 }}
                                                        onClick={() => removeSection(s.id)}
                                                    >
                                                        <Trash2 size={14} />
                                                    </button>
                                                </div>

                                                {mode === 'placement' && (
                                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                                        <div
                                                            className="form-group"
                                                            style={{ marginBottom: 0, maxWidth: 260 }}
                                                        >
                                                            <label
                                                                htmlFor={`section-cefr-${s.id}`}
                                                                className="text-muted text-xs"
                                                            >
                                                                {t('tests.section_cefr_level_label')}
                                                            </label>
                                                            <select
                                                                id={`section-cefr-${s.id}`}
                                                                value={s.cefrLevel ?? ''}
                                                                onChange={(e) =>
                                                                    updateSection(s.id, {
                                                                        cefrLevel:
                                                                            (e.target.value as CefrLevel | '') ||
                                                                            undefined,
                                                                    })
                                                                }
                                                            >
                                                                <option value="">
                                                                    {t('tests.section_cefr_level_none')}
                                                                </option>
                                                                {CEFR_LEVELS.map((lvl) => (
                                                                    <option key={lvl} value={lvl}>
                                                                        {lvl} – {t(`cefr.level_${lvl}`)}
                                                                    </option>
                                                                ))}
                                                            </select>
                                                        </div>

                                                        {placementEngine === 'staircase' ? (
                                                            <p
                                                                className="text-muted text-xs"
                                                                style={{
                                                                    margin: 0,
                                                                    color:
                                                                        !s.cefrLevel ||
                                                                        autoScorableCount < MIN_QUESTIONS_PER_LEVEL
                                                                            ? 'var(--yellow)'
                                                                            : undefined,
                                                                }}
                                                            >
                                                                {(!s.cefrLevel ||
                                                                    autoScorableCount < MIN_QUESTIONS_PER_LEVEL) && (
                                                                    <AlertCircle
                                                                        size={12}
                                                                        style={{
                                                                            verticalAlign: 'middle',
                                                                            marginRight: 4,
                                                                        }}
                                                                    />
                                                                )}
                                                                {!s.cefrLevel
                                                                    ? t('tests.section_level_pool_untagged')
                                                                    : t('tests.section_level_pool_count', {
                                                                          count: autoScorableCount,
                                                                      })}
                                                            </p>
                                                        ) : (
                                                            <>
                                                                <label
                                                                    style={{
                                                                        display: 'flex',
                                                                        alignItems: 'center',
                                                                        gap: 8,
                                                                        cursor: 'pointer',
                                                                        fontSize: '0.8125rem',
                                                                    }}
                                                                >
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={routingEnabled}
                                                                        onChange={(e) =>
                                                                            toggleSectionRouting(s.id, e.target.checked)
                                                                        }
                                                                        style={{ accentColor: 'var(--accent)' }}
                                                                    />
                                                                    {t('tests.section_routing_toggle')}
                                                                </label>

                                                                {routingEnabled && s.routing && (
                                                                    <div
                                                                        style={{
                                                                            display: 'flex',
                                                                            gap: 8,
                                                                            flexWrap: 'wrap',
                                                                            alignItems: 'flex-end',
                                                                        }}
                                                                    >
                                                                        <div
                                                                            className="form-group"
                                                                            style={{ marginBottom: 0, width: 120 }}
                                                                        >
                                                                            <label
                                                                                htmlFor={`routing-threshold-${s.id}`}
                                                                                className="text-muted text-xs"
                                                                            >
                                                                                {t(
                                                                                    'tests.section_routing_threshold_label'
                                                                                )}
                                                                            </label>
                                                                            <input
                                                                                id={`routing-threshold-${s.id}`}
                                                                                type="number"
                                                                                min={0}
                                                                                max={100}
                                                                                value={s.routing.thresholdPct}
                                                                                onChange={(e) =>
                                                                                    updateSection(s.id, {
                                                                                        routing: {
                                                                                            ...s.routing!,
                                                                                            thresholdPct:
                                                                                                clampThresholdPct(
                                                                                                    Number(
                                                                                                        e.target.value
                                                                                                    )
                                                                                                ),
                                                                                        },
                                                                                    })
                                                                                }
                                                                            />
                                                                        </div>
                                                                        <div
                                                                            className="form-group"
                                                                            style={{
                                                                                marginBottom: 0,
                                                                                flex: '1 1 160px',
                                                                            }}
                                                                        >
                                                                            <label
                                                                                htmlFor={`routing-pass-${s.id}`}
                                                                                className="text-muted text-xs"
                                                                            >
                                                                                {t('tests.section_routing_pass_label')}
                                                                            </label>
                                                                            <select
                                                                                id={`routing-pass-${s.id}`}
                                                                                value={s.routing.passSectionId}
                                                                                onChange={(e) =>
                                                                                    updateSection(s.id, {
                                                                                        routing: {
                                                                                            ...s.routing!,
                                                                                            passSectionId:
                                                                                                e.target.value,
                                                                                        },
                                                                                    })
                                                                                }
                                                                            >
                                                                                <option value="">
                                                                                    {t(
                                                                                        'tests.section_routing_end_test'
                                                                                    )}
                                                                                </option>
                                                                                {sections
                                                                                    .filter(
                                                                                        (other) => other.id !== s.id
                                                                                    )
                                                                                    .map((other) => (
                                                                                        <option
                                                                                            key={other.id}
                                                                                            value={other.id}
                                                                                        >
                                                                                            {other.title}
                                                                                        </option>
                                                                                    ))}
                                                                            </select>
                                                                        </div>
                                                                        <div
                                                                            className="form-group"
                                                                            style={{
                                                                                marginBottom: 0,
                                                                                flex: '1 1 160px',
                                                                            }}
                                                                        >
                                                                            <label
                                                                                htmlFor={`routing-fail-${s.id}`}
                                                                                className="text-muted text-xs"
                                                                            >
                                                                                {t('tests.section_routing_fail_label')}
                                                                            </label>
                                                                            <select
                                                                                id={`routing-fail-${s.id}`}
                                                                                value={s.routing.failSectionId}
                                                                                onChange={(e) =>
                                                                                    updateSection(s.id, {
                                                                                        routing: {
                                                                                            ...s.routing!,
                                                                                            failSectionId:
                                                                                                e.target.value,
                                                                                        },
                                                                                    })
                                                                                }
                                                                            >
                                                                                <option value="">
                                                                                    {t(
                                                                                        'tests.section_routing_end_test'
                                                                                    )}
                                                                                </option>
                                                                                {sections
                                                                                    .filter(
                                                                                        (other) => other.id !== s.id
                                                                                    )
                                                                                    .map((other) => (
                                                                                        <option
                                                                                            key={other.id}
                                                                                            value={other.id}
                                                                                        >
                                                                                            {other.title}
                                                                                        </option>
                                                                                    ))}
                                                                            </select>
                                                                        </div>
                                                                    </div>
                                                                )}

                                                                {routingEnabled && !sectionHasAutoScorable && (
                                                                    <p
                                                                        style={{
                                                                            color: 'var(--yellow-text)',
                                                                            fontSize: '0.75rem',
                                                                            margin: 0,
                                                                        }}
                                                                    >
                                                                        <AlertCircle
                                                                            size={12}
                                                                            style={{
                                                                                verticalAlign: 'middle',
                                                                                marginRight: 4,
                                                                            }}
                                                                        />
                                                                        {t(
                                                                            'tests.section_routing_warning_no_autoscore'
                                                                        )}
                                                                    </p>
                                                                )}
                                                            </>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                            <div style={{ display: 'flex', gap: 8 }}>
                                <input
                                    value={newSectionTitle}
                                    onChange={(e) => setNewSectionTitle(e.target.value)}
                                    placeholder={t('tests.new_section_placeholder')}
                                    onKeyDown={(e) => e.key === 'Enter' && addSection()}
                                    style={{ flex: 1, fontSize: '0.875rem' }}
                                />
                                <button
                                    className="btn btn-secondary btn-sm"
                                    onClick={addSection}
                                    disabled={!newSectionTitle.trim()}
                                >
                                    <Plus size={14} /> {t('tests.add_section')}
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Questions */}
                    <div
                        data-tour="tb-add-question"
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            marginBottom: 14,
                            // With the rail open the question being edited is the point of the pane,
                            // so it moves above the test-wide setup cards.
                            order: isRailWide ? -1 : undefined,
                        }}
                    >
                        <h2 style={{ margin: 0, fontSize: '0.95rem' }}>
                            {t('tests.questions_title')}{' '}
                            <span className="text-muted text-sm">
                                {t('tests.questions_summary', {
                                    count: questions.length,
                                    points: t('tests.points_total', { count: totalPoints }),
                                })}
                            </span>
                        </h2>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                            {questions.length > 1 && (
                                <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    onClick={() =>
                                        setCollapsedQuestions(
                                            allQuestionsCollapsed ? new Set() : new Set(questions.map((q) => q.id))
                                        )
                                    }
                                >
                                    {allQuestionsCollapsed
                                        ? t('tests.expand_all_questions')
                                        : t('tests.collapse_all_questions')}
                                </button>
                            )}
                            <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                data-testid="checks_open"
                                aria-pressed={checksOpen}
                                onClick={() => toggleChecks()}
                            >
                                <ClipboardCheck size={14} /> {t('tests.checks_title')}
                                {(draftBlockers?.entries.length ?? 0) > 0 && (
                                    <span
                                        className="text-xs"
                                        style={{
                                            minWidth: 16,
                                            padding: '0 4px',
                                            borderRadius: 999,
                                            background: 'var(--yellow)',
                                            color: 'var(--yellow-fg)',
                                            fontVariantNumeric: 'tabular-nums',
                                        }}
                                    >
                                        {draftBlockers?.entries.length}
                                    </span>
                                )}
                            </button>
                            <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => setShowBankModal(true)}
                            >
                                <Plus size={14} /> {t('questionBank.insert_button')}
                            </button>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => openTypePicker()}>
                                <Plus size={14} /> {t('tests.add_question')}
                            </button>
                        </div>
                    </div>

                    {!isRailWide && (questions.length > 0 || sections.length > 0) && (
                        <QuestionSwitcher
                            questions={displayOrderedQuestions}
                            sections={sections}
                            activeQuestionId={selectedQuestionId}
                            activeSectionId={selectedSectionId}
                            placeholderLabel={
                                checksOpen
                                    ? t('tests.checks_title')
                                    : selectedSectionId
                                      ? t('tests.switcher_section_open')
                                      : undefined
                            }
                            onSelectQuestion={jumpToQuestion}
                            onSelectSection={(sectionId) => {
                                setChecksOpen(false);
                                setSelectedSectionId(sectionId);
                            }}
                            onAdd={() => openTypePicker()}
                        />
                    )}

                    {checksOpen ? (
                        <div style={{ order: -1 }}>{checksPanel}</div>
                    ) : selectedSection ? (
                        <div style={{ order: -1, marginBottom: 20 }}>
                            <TestSectionWorkspace
                                key={selectedSection.id}
                                section={selectedSection}
                                targetLevel={(cefrTargetLevel || selectedSection.cefrLevel) as CefrLevel | ''}
                                questionCount={questionsFor(selectedSection.id).length}
                                onPatch={(patch) => updateSection(selectedSection.id, patch)}
                                onContentChange={(html) => updateSectionContent(selectedSection.id, html)}
                                onSaveToBank={() => saveSectionToBank(selectedSection)}
                                onSeedDeck={(words) => seedDeckFromAboveLevelWords(selectedSection, words)}
                                onAddQuestion={() => openTypePicker(selectedSection.id)}
                                onClose={() => setSelectedSectionId(null)}
                                defaultPassageOpen
                            />
                        </div>
                    ) : focusQuestion ? (
                        <div data-testid="question-focus" style={{ order: -1, marginBottom: 20 }}>
                            <div
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: 8,
                                    marginBottom: 10,
                                }}
                            >
                                <span className="text-muted text-sm">
                                    {t('tests.question_number', {
                                        number: displayOrderedQuestions.indexOf(focusQuestion) + 1,
                                    })}{' '}
                                    / {questions.length}
                                </span>
                                <div style={{ display: 'flex', gap: 4 }}>
                                    <button
                                        type="button"
                                        className="btn btn-ghost btn-icon btn-sm"
                                        aria-label={t('tests.move_question_up')}
                                        onClick={() => moveQuestion(focusQuestion.id, -1)}
                                    >
                                        <ChevronUp size={15} />
                                    </button>
                                    <button
                                        type="button"
                                        className="btn btn-ghost btn-icon btn-sm"
                                        aria-label={t('tests.move_question_down')}
                                        onClick={() => moveQuestion(focusQuestion.id, 1)}
                                    >
                                        <ChevronDown size={15} />
                                    </button>
                                </div>
                            </div>
                            <QuestionEditor
                                // The focus pane reuses one editor for every question; EssayEditor only
                                // reads `content` at mount, so without a key the previous question's
                                // prompt stays on screen after a switcher or rail jump.
                                key={`${focusQuestion.id}:${editorRevision}`}
                                question={focusQuestion}
                                index={displayOrderedQuestions.indexOf(focusQuestion)}
                                sections={sections}
                                onChange={(q) => updateQuestion(focusQuestion.id, q)}
                                onRemove={() => removeQuestion(focusQuestion.id)}
                                onDuplicate={() => copyQuestion(focusQuestion.id)}
                                onCreateVariant={(kind) => createClozeVariant(focusQuestion.id, kind)}
                                collapsed={collapsedQuestions.has(focusQuestion.id)}
                                onToggleCollapsed={() => toggleQuestionCollapsed(focusQuestion.id)}
                                issues={issuesByQuestion.get(focusQuestion.id)}
                                showGrip={false}
                            />
                        </div>
                    ) : (
                        <div style={{ order: -1, marginBottom: 20 }}>
                            <EmptyState
                                title={t('tests.no_questions')}
                                description={t('tests.no_questions_instruction')}
                                action={{
                                    label: t('tests.add_question'),
                                    icon: Plus,
                                    onClick: () => openTypePicker(),
                                }}
                            />
                        </div>
                    )}
                </div>
                {isRailWide && !expandedPane && (
                    <ColumnResizer
                        testId="inspector-resizer"
                        label={t('tests.inspector_resize')}
                        side="start"
                        value={inspectorWidth}
                        min={320}
                        max={760}
                        defaultValue={400}
                        onChange={setInspectorWidth}
                    />
                )}
                {isRailWide
                    ? expandedPane !== 'rail' && (
                          <aside style={{ position: 'sticky', top: 12, minWidth: 0 }} data-testid="inspector-column">
                              {inspector}
                          </aside>
                      )
                    : showPreview && (
                          <section
                              data-testid="inspector-sheet"
                              role="region"
                              aria-label={t('tests.inspector_sheet_title')}
                              style={{
                                  position: 'fixed',
                                  left: 0,
                                  right: 0,
                                  bottom: 0,
                                  maxHeight: '85vh',
                                  zIndex: 60,
                                  display: 'flex',
                                  flexDirection: 'column',
                                  overflow: 'hidden',
                                  background: 'var(--bg-elevated)',
                                  borderTop: '1px solid var(--border)',
                                  borderRadius: '14px 14px 0 0',
                                  boxShadow: '0 -10px 30px rgba(0, 0, 0, 0.28)',
                              }}
                          >
                              <div
                                  style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: 8,
                                      padding: '8px 12px',
                                      borderBottom: '1px solid var(--border)',
                                  }}
                              >
                                  <span style={{ fontWeight: 600, fontSize: '0.85rem' }}>
                                      {t('tests.inspector_sheet_title')}
                                  </span>
                                  <span
                                      aria-hidden="true"
                                      style={{
                                          width: 36,
                                          height: 4,
                                          borderRadius: 999,
                                          background: 'var(--border)',
                                          margin: '0 auto',
                                      }}
                                  />
                                  <button
                                      type="button"
                                      className="btn btn-secondary btn-sm"
                                      data-testid="inspector-sheet-close"
                                      onClick={() => setShowPreview(false)}
                                  >
                                      {t('tests.inspector_sheet_close')}
                                  </button>
                              </div>
                              <div style={{ padding: 12, overflow: 'auto' }}>{inspector}</div>
                          </section>
                      )}
            </div>
            <TestSettingsDrawer
                open={settingsOpen}
                tab={settingsTab}
                onTabChange={setSettingsTab}
                onClose={() => setSettingsOpen(false)}
                value={settingsValue}
                onChange={updateSettingsValue}
                onNormChange={updateSettingsNorm}
                gradeScales={gradeScales}
                maxPoints={totalPoints}
                durationError={durationError}
                readOnly={readOnly}
            />
            {showBankModal && (
                <QuestionBankModal
                    onClose={() => {
                        setShowBankModal(false);
                        setBankInsertAfterId(null);
                    }}
                    onSelect={insertFromBank}
                />
            )}
            {newQuestionFor && (
                <QuestionTypePicker onSelect={createQuestionOfType} onClose={() => setNewQuestionFor(null)} />
            )}
            {changeTypeFor && (
                <QuestionTypePicker
                    selected={changeTypeFor.type}
                    onSelect={applyTypeChange}
                    onClose={() => setChangeTypeFor(null)}
                />
            )}
            <ConfirmDialog
                open={bulkDeleteOpen}
                title={t('tests.bulk_delete_confirm_title', { count: pickedIds.size })}
                message={t('tests.bulk_delete_confirm_body')}
                confirmLabel={t('tests.bulk_delete')}
                onConfirm={bulkRemoveSelected}
                onCancel={() => setBulkDeleteOpen(false)}
            />
            <ConfirmDialog
                open={pendingTypeChange !== null}
                danger={false}
                title={t('tests.change_type_confirm_title')}
                message={t('tests.change_type_confirm_body')}
                confirmLabel={t('tests.change_type_confirm_action')}
                onConfirm={commitTypeChange}
                onCancel={() => setPendingTypeChange(null)}
            />
            {quickJumpOpen && (
                <BuilderQuickJump
                    questions={displayOrderedQuestions.map((question) => ({
                        id: question.id,
                        number: displayOrderedQuestions.indexOf(question) + 1,
                        label:
                            htmlToPlainText(plainQuestionPromptText(question)).trim() ||
                            t(questionTypeLabelKey(question.type)),
                        sectionTitle: sections.find((section) => section.id === question.sectionId)?.title,
                    }))}
                    settingsTabs={TEST_SETTINGS_TABS.map(({ id, labelKey }) => ({ tab: id, label: t(labelKey) }))}
                    sections={sections.map((section) => ({ id: section.id, title: section.title }))}
                    // The dialog hands focus back to its opener as it unmounts, so close it first and move
                    // focus afterwards or the jump's focus is immediately overwritten.
                    onPickQuestion={(questionId) => {
                        flushSync(() => setQuickJumpOpen(false));
                        jumpToQuestion(questionId);
                    }}
                    onPickSection={(sectionId) => {
                        flushSync(() => setQuickJumpOpen(false));
                        setChecksOpen(false);
                        setSelectedSectionId(sectionId);
                    }}
                    onPickSettings={(tab) => {
                        flushSync(() => setQuickJumpOpen(false));
                        openSettings(tab);
                    }}
                    onClose={() => setQuickJumpOpen(false)}
                />
            )}
            {shortcutsOpen && <BuilderShortcutsOverlay open onClose={() => setShortcutsOpen(false)} />}
            <ConfirmDialog {...unsavedDialogProps} />
        </>
    );
}
