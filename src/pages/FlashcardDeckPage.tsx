import { useEffect, useMemo, useRef, useState } from 'react';
import PageTour from '../components/Tour/PageTour';
import { usePageTourState } from '../hooks/usePageTourState';
import { useNavigate, useParams } from 'react-router-dom';
import {
    ArrowLeft,
    BookOpen,
    GraduationCap,
    Plus,
    Tags,
    Trash2,
    Upload,
    Play,
    Send,
    X,
    FileQuestion,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Topbar from '../components/Layout/Topbar';
import Modal from '../components/ui/Modal';
import { useAuthoring, useClasses, useFlashcards, useSettings, useStudents } from '../context/AppContext';
import { useToast } from '../hooks/useToast';
import { nanoid } from '../utils/nanoid';
import FlashcardImportModal from '../components/Flashcards/FlashcardImportModal';
import FlashcardStudySession from '../components/Flashcards/FlashcardStudySession';
import FlashcardInsightsPanel from '../components/Flashcards/FlashcardInsightsPanel';
import FlashcardCardPreview from '../components/Flashcards/FlashcardCardPreview';
import FlashcardStylePicker from '../components/Flashcards/FlashcardStylePicker';
import { resolveFlashcardStyle, storedFlashcardStyle } from '../utils/flashcardStyle';
import { savedFlashcardStyles } from '../utils/flashcardSavedStyles';
import EssayEditor from '../components/Editor/EssayEditor';
import CefrPickerModal from '../components/CEFR/CefrPickerModal';
import LinkedTagChips from '../components/CEFR/LinkedTagChips';
import LinkStandardModal from '../components/Standards/LinkStandardModal';
import { computeDeckInsights } from '../utils/flashcardInsights';
import { generateQuestionsFromDeck } from '../utils/deckToQuestions';
import { withLegacyGrammarChips } from '../utils/grammarLinks';
import { hasFormatting, richFieldHtml, richFieldPatch, type FlashcardRichField } from '../utils/flashcardRichText';
import {
    addCardCefrDescriptor,
    addCardFrameworkDescriptor,
    addCardStandard,
    cardTagCount,
    normalizeDeckTags,
    removeCardCefrDescriptor,
    removeCardFrameworkDescriptor,
    removeCardStandard,
} from '../utils/flashcardTags';
import type { FlashcardCard, FlashcardDeck } from '../types';
import type { ParsedFlashcard } from '../utils/flashcardImport';
import { EmptyState } from '../components/ui/EmptyState';
import { libraryPath } from '../utils/libraryTabs';

const AUTOSAVE_DELAY_MS = 700;

const toggleLabel = { display: 'flex', alignItems: 'center', gap: 6, minHeight: 44, cursor: 'pointer' } as const;

export default function FlashcardDeckPage() {
    const { t } = useTranslation();
    const tour = usePageTourState('deck');
    const navigate = useNavigate();
    const { id } = useParams<{ id: string }>();
    const { students } = useStudents();
    const { classes } = useClasses();

    const { flashcardDecks, flashcardAssignments, flashcardReviews, updateFlashcardDeck, addFlashcardAssignments } =
        useFlashcards();
    const { addQuestionBankItems } = useAuthoring();
    const { settings, updateSettings } = useSettings();
    const richEditor = settings.flashcardRichEditor ?? false;
    const showCardPreview = settings.flashcardCardPreview ?? true;

    const { showToast } = useToast();

    const deck = flashcardDecks.find((d) => d.id === id);
    // Cards tagged with the retired grammar dropdown open as grammar chips; that is saved with the
    // first real edit, not on load, so merely viewing a deck writes nothing.
    const [draft, setDraft] = useState<FlashcardDeck | null>(deck ? normalizeDeckTags(deck) : null);
    const [openTagCardIds, setOpenTagCardIds] = useState<ReadonlySet<string>>(new Set());
    const [tagPicker, setTagPicker] = useState<{ cardId: string; kind: 'standard' | 'cefr' } | null>(null);
    // The card being edited: the preview shows it, and in the rich editor only it mounts editors, so
    // a long deck does not start two TipTap instances per card.
    const [activeCardId, setActiveCardId] = useState<string | null>(null);
    const pendingFocus = useRef<{ cardId: string; field: FlashcardRichField } | null>(null);
    const [showImport, setShowImport] = useState(false);
    const [showPreview, setShowPreview] = useState(false);
    const [assignClassId, setAssignClassId] = useState(classes[0]?.id ?? '');

    useEffect(() => {
        if (!classes.some((c) => c.id === assignClassId)) {
            setAssignClassId(classes[0]?.id ?? '');
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [classes]);

    // Autosave the draft after a pause in editing; skip the initial mount echo.
    const lastSavedRef = useRef<string | null>(null);
    const draftRef = useRef(draft);
    useEffect(() => {
        draftRef.current = draft;
    }, [draft]);
    useEffect(() => {
        if (!draft) return;
        const serialized = JSON.stringify(draft);
        if (lastSavedRef.current === null) {
            lastSavedRef.current = serialized;
            return;
        }
        if (lastSavedRef.current === serialized) return;
        const timer = setTimeout(() => {
            lastSavedRef.current = serialized;
            updateFlashcardDeck(draft);
        }, AUTOSAVE_DELAY_MS);
        return () => clearTimeout(timer);
    }, [draft, updateFlashcardDeck]);

    // Flush a pending edit that the debounce above hasn't saved yet if the teacher
    // navigates away mid-keystroke — a plain clearTimeout would silently drop it.
    useEffect(() => {
        return () => {
            const current = draftRef.current;
            if (current && lastSavedRef.current !== JSON.stringify(current)) {
                updateFlashcardDeck(current);
            }
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Adopt a fresher synced deck only when there's no unsaved local edit in flight —
    // otherwise a realtime pull from another device could clobber active typing.
    useEffect(() => {
        if (!deck) return;
        if (lastSavedRef.current === JSON.stringify(draft) && draft?.updatedAt !== deck.updatedAt) {
            const normalized = normalizeDeckTags(deck);
            setDraft(normalized);
            lastSavedRef.current = JSON.stringify(normalized);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [deck?.updatedAt]);

    const assignments = useMemo(() => flashcardAssignments.filter((a) => a.deckId === id), [flashcardAssignments, id]);

    if (!deck || !draft) {
        return (
            <>
                <Topbar title={t('flashcards.deck_title')} />
                <div className="page-content">
                    <EmptyState title={t('flashcards.deck_not_found')} titleLevel={2}>
                        <button className="btn btn-secondary" onClick={() => navigate('/flashcards')}>
                            <ArrowLeft size={15} /> {t('common.back')}
                        </button>
                    </EmptyState>
                </div>
            </>
        );
    }

    function patchDraft(patch: Partial<FlashcardDeck>) {
        /* v8 ignore next -- provably dead: patch handlers only run from a rendered deck */
        setDraft((d) => (d ? { ...d, ...patch } : d));
    }

    function patchCard(cardId: string, patch: Partial<FlashcardCard>) {
        /* v8 ignore next -- provably dead: patch handlers only run from a rendered deck */
        setDraft((d) => (d ? { ...d, cards: d.cards.map((c) => (c.id === cardId ? { ...c, ...patch } : c)) } : d));
    }

    function updateCard(cardId: string, change: (card: FlashcardCard) => FlashcardCard) {
        /* v8 ignore next -- provably dead: tag handlers only run from a rendered deck */
        setDraft((d) => (d ? { ...d, cards: d.cards.map((c) => (c.id === cardId ? change(c) : c)) } : d));
    }

    function toggleTags(cardId: string) {
        setOpenTagCardIds((open) => {
            const next = new Set(open);
            if (!next.delete(cardId)) next.add(cardId);
            return next;
        });
    }

    function addCard() {
        /* v8 ignore next -- provably dead: the add button only renders for an existing deck */
        setDraft((d) => (d ? { ...d, cards: [...d.cards, { id: nanoid(), front: '', back: '' }] } : d));
    }

    function removeCard(cardId: string) {
        /* v8 ignore next -- provably dead: the remove button only renders for an existing deck */
        setDraft((d) => (d ? { ...d, cards: d.cards.filter((c) => c.id !== cardId) } : d));
    }

    function handleImport(parsed: ParsedFlashcard[]) {
        /* v8 ignore next -- provably dead: the import modal only opens from a rendered deck */
        setDraft((d) => (d ? { ...d, cards: [...d.cards, ...parsed.map((p) => ({ id: nanoid(), ...p }))] } : d));
        showToast(t('flashcards.import_success', { count: parsed.length }), 'success');
    }

    function handleAssign() {
        /* v8 ignore next -- provably dead: handleAssign only runs from a rendered deck */
        if (!draft) return;
        const classStudents = students.filter((s) => s.classId === assignClassId);
        if (classStudents.length === 0) return;
        /* v8 ignore next -- provably dead: the assign button is disabled when there are no valid cards */
        if (draft.cards.length === 0) return;
        const now = new Date().toISOString();
        addFlashcardAssignments(
            classStudents.map((s) => ({
                deckId: draft.id,
                studentId: s.id,
                deckName: draft.name,
                cardCount: draft.cards.length,
                createdAt: now,
            }))
        );
        showToast(t('flashcards.assign_success', { count: classStudents.length }), 'success');
    }

    function generateTestQuestions() {
        /* v8 ignore next -- provably dead: generateTestQuestions only runs from a rendered deck */
        if (!draft) return;
        const generated = generateQuestionsFromDeck(draft.name, draft.cards);
        if (generated.length === 0) {
            showToast(t('flashcards.generate_questions_empty'), 'info');
            return;
        }
        addQuestionBankItems(
            generated.map((question) => ({ kind: 'question' as const, question, tags: [draft.name] }))
        );
        showToast(t('flashcards.generate_questions_success', { count: generated.length }), 'success');
        navigate(libraryPath('questions'));
    }

    const activeIndex = Math.max(
        0,
        draft.cards.findIndex((c) => c.id === activeCardId)
    );
    const activeCard = draft.cards[activeIndex];
    const cardStyle = resolveFlashcardStyle(draft.cardStyle);
    const savedStyles = savedFlashcardStyles(settings);

    function renderSide(card: FlashcardCard, field: FlashcardRichField, label: string) {
        if (!richEditor && !hasFormatting(card, field)) {
            return (
                <input
                    className="input"
                    value={card[field]}
                    placeholder={label}
                    aria-label={label}
                    onChange={(e) => patchCard(card.id, { [field]: e.target.value })}
                    style={{ flex: 1, minWidth: 160 }}
                />
            );
        }
        if (card.id === activeCard?.id) {
            return (
                <div style={{ flex: '1 1 280px', minWidth: 0 }}>
                    <EssayEditor
                        content={richFieldHtml(card, field)}
                        onChange={(html) => patchCard(card.id, richFieldPatch(field, html))}
                        minHeight={56}
                        allowPageMode={false}
                        ariaLabel={label}
                        onEditorReady={(editor) => {
                            const wanted = pendingFocus.current;
                            if (editor && wanted?.cardId === card.id && wanted.field === field) {
                                pendingFocus.current = null;
                                editor.commands.focus('end');
                            }
                        }}
                    />
                </div>
            );
        }
        // Another card's formatted side: its text, which opens that card's editors when chosen.
        return (
            <button
                type="button"
                className="input"
                data-rich-side={field}
                aria-label={`${label}: ${card[field] || t('flashcards.card_side_empty')}`}
                onClick={() => {
                    pendingFocus.current = { cardId: card.id, field };
                    setActiveCardId(card.id);
                }}
                style={{
                    flex: 1,
                    minWidth: 160,
                    textAlign: 'start',
                    cursor: 'text',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    color: card[field] ? 'var(--text)' : 'var(--text-muted)',
                }}
            >
                {card[field] || label}
            </button>
        );
    }

    const pickerCard = tagPicker ? draft.cards.find((c) => c.id === tagPicker.cardId) : undefined;
    const validCardCount = draft.cards.filter((c) => c.front.trim() && c.back.trim()).length;
    const frontLabel = t(draft.deckKind === 'grammar' ? 'flashcards.card_front_grammar' : 'flashcards.card_front');
    const backLabel = t(draft.deckKind === 'grammar' ? 'flashcards.card_back_grammar' : 'flashcards.card_back');

    return (
        <>
            <PageTour {...tour.tourProps} />
            <Topbar
                title={draft.name || t('flashcards.deck_title')}
                actions={
                    <div style={{ display: 'flex', gap: 8 }}>
                        <button className="btn btn-ghost btn-sm" onClick={tour.start}>
                            {t('tutorial.page_tour_button')}
                        </button>
                        <div
                            data-tour="fd-tools"
                            style={{ display: 'inline-flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}
                        >
                            <button
                                className="btn btn-secondary btn-sm"
                                disabled={validCardCount === 0}
                                onClick={() => setShowPreview(true)}
                            >
                                <Play size={15} /> {t('flashcards.preview_deck')}
                            </button>
                            <button className="btn btn-secondary btn-sm" onClick={() => setShowImport(true)}>
                                <Upload size={15} /> {t('flashcards.import_button')}
                            </button>
                            <button
                                className="btn btn-secondary btn-sm"
                                disabled={validCardCount === 0}
                                onClick={generateTestQuestions}
                                title={t('flashcards.generate_questions_hint')}
                            >
                                <FileQuestion size={15} /> {t('flashcards.generate_questions_button')}
                            </button>
                        </div>
                    </div>
                }
            />
            <div className="page-content fade-in" style={{ maxWidth: showCardPreview ? 1320 : 900 }}>
                <button
                    className="btn btn-ghost btn-sm"
                    style={{ marginBottom: 16 }}
                    onClick={() => navigate('/flashcards')}
                >
                    <ArrowLeft size={15} /> {t('flashcards.back_to_decks')}
                </button>

                <div data-tour="fd-settings" className="card" style={{ marginBottom: 20 }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                        <div>
                            <label className="text-sm" htmlFor="deck-name" style={{ fontWeight: 600 }}>
                                {t('flashcards.deck_name_label')}
                            </label>
                            <input
                                id="deck-name"
                                className="input"
                                value={draft.name}
                                onChange={(e) => patchDraft({ name: e.target.value })}
                                style={{ width: '100%', marginTop: 4 }}
                            />
                        </div>
                        <div>
                            <label className="text-sm" htmlFor="deck-description" style={{ fontWeight: 600 }}>
                                {t('flashcards.deck_description_label')}
                            </label>
                            <input
                                id="deck-description"
                                className="input"
                                value={draft.description ?? ''}
                                placeholder={t('flashcards.deck_description_placeholder')}
                                onChange={(e) => patchDraft({ description: e.target.value })}
                                style={{ width: '100%', marginTop: 4 }}
                            />
                        </div>
                        <div>
                            <label className="text-sm" htmlFor="deck-kind" style={{ fontWeight: 600 }}>
                                {t('flashcards.deck_kind_label')}
                            </label>
                            <select
                                id="deck-kind"
                                className="input"
                                value={draft.deckKind ?? 'vocabulary'}
                                onChange={(e) => patchDraft({ deckKind: e.target.value as 'vocabulary' | 'grammar' })}
                                style={{ width: '100%', marginTop: 4 }}
                            >
                                <option value="vocabulary">{t('flashcards.deck_kind_vocabulary')}</option>
                                <option value="grammar">{t('flashcards.deck_kind_grammar')}</option>
                            </select>
                        </div>
                    </div>
                </div>

                <div data-tour="fd-style">
                    <FlashcardStylePicker
                        value={cardStyle}
                        onChange={(style) => patchDraft({ cardStyle: storedFlashcardStyle(style) })}
                        savedStyles={savedStyles}
                        defaultStyleId={settings.flashcardDefaultStyleId}
                        onLibraryChange={updateSettings}
                    />
                </div>

                <div
                    style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: 20,
                        alignItems: 'flex-start',
                        marginBottom: 20,
                    }}
                >
                    <div data-tour="fd-cards" className="card" style={{ flex: '999 1 520px', minWidth: 0 }}>
                        <div
                            style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                flexWrap: 'wrap',
                                gap: 8,
                                marginBottom: 12,
                            }}
                        >
                            <h2 className="card-heading" style={{ margin: 0 }}>
                                {t('flashcards.cards_heading', { count: draft.cards.length })}
                            </h2>
                            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0 16px' }}>
                                <label className="text-sm" style={toggleLabel}>
                                    <input
                                        type="checkbox"
                                        checked={richEditor}
                                        onChange={(e) => updateSettings({ flashcardRichEditor: e.target.checked })}
                                    />
                                    {t('flashcards.rich_editor_toggle')}
                                </label>
                                <label className="text-sm" style={toggleLabel}>
                                    <input
                                        type="checkbox"
                                        checked={showCardPreview}
                                        onChange={(e) => updateSettings({ flashcardCardPreview: e.target.checked })}
                                    />
                                    {t('flashcards.card_preview_toggle')}
                                </label>
                                <button className="btn btn-secondary btn-sm" onClick={addCard}>
                                    <Plus size={15} /> {t('flashcards.add_card')}
                                </button>
                            </div>
                        </div>
                        {draft.cards.length === 0 ? (
                            <p className="text-muted text-sm" style={{ margin: 0 }}>
                                {t('flashcards.no_cards_hint')}
                            </p>
                        ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                {draft.cards.map((card, i) => (
                                    <div
                                        key={card.id}
                                        role="group"
                                        aria-label={t('flashcards.card_group_label', { number: i + 1 })}
                                        onFocusCapture={(e) => {
                                            // Tabbing onto a formatted side must not swap it for its editor under the focus.
                                            if (!(e.target as HTMLElement).dataset.richSide) setActiveCardId(card.id);
                                        }}
                                        style={{
                                            display: 'flex',
                                            flexDirection: 'column',
                                            gap: 6,
                                            ...(showCardPreview && card.id === activeCard?.id
                                                ? {
                                                      boxShadow: 'inset 3px 0 0 var(--accent)',
                                                      borderRadius: 4,
                                                  }
                                                : {}),
                                        }}
                                    >
                                        <div className="flex flex-wrap" style={{ gap: 8, alignItems: 'center' }}>
                                            <span
                                                className="text-dim text-xs"
                                                style={{ width: 24, textAlign: 'right', flexShrink: 0 }}
                                            >
                                                {i + 1}
                                            </span>
                                            {renderSide(card, 'front', frontLabel)}
                                            {renderSide(card, 'back', backLabel)}
                                            <input
                                                className="input"
                                                value={card.example ?? ''}
                                                placeholder={t('flashcards.card_example')}
                                                aria-label={t('flashcards.card_example')}
                                                onChange={(e) => patchCard(card.id, { example: e.target.value })}
                                                style={{ flex: 1, minWidth: 160 }}
                                            />
                                            {draft.deckKind !== 'grammar' && (
                                                <>
                                                    <input
                                                        className="input"
                                                        value={card.phonetic ?? ''}
                                                        placeholder={t('flashcards.card_phonetic')}
                                                        aria-label={t('flashcards.card_phonetic')}
                                                        onChange={(e) =>
                                                            patchCard(card.id, { phonetic: e.target.value })
                                                        }
                                                        style={{ width: 120, flexShrink: 0 }}
                                                    />
                                                    <input
                                                        className="input"
                                                        value={card.partOfSpeech ?? ''}
                                                        placeholder={t('flashcards.card_part_of_speech')}
                                                        aria-label={t('flashcards.card_part_of_speech')}
                                                        onChange={(e) =>
                                                            patchCard(card.id, { partOfSpeech: e.target.value })
                                                        }
                                                        style={{ width: 120, flexShrink: 0 }}
                                                    />
                                                </>
                                            )}
                                            <button
                                                type="button"
                                                className="btn btn-ghost btn-sm"
                                                aria-expanded={openTagCardIds.has(card.id)}
                                                aria-controls={
                                                    openTagCardIds.has(card.id) ? `card-tags-${card.id}` : undefined
                                                }
                                                onClick={() => toggleTags(card.id)}
                                                style={{ flexShrink: 0 }}
                                            >
                                                <Tags size={14} aria-hidden="true" /> {t('flashcards.card_tags_button')}
                                                {cardTagCount(card) > 0 && (
                                                    <span className="badge badge-blue" style={{ marginLeft: 2 }}>
                                                        {cardTagCount(card)}
                                                    </span>
                                                )}
                                            </button>
                                            <button
                                                className="btn btn-ghost btn-icon btn-sm"
                                                title={t('flashcards.remove_card')}
                                                aria-label={t('flashcards.remove_card')}
                                                style={{ color: 'var(--red-text)', flexShrink: 0 }}
                                                onClick={() => removeCard(card.id)}
                                            >
                                                <Trash2 size={14} />
                                            </button>
                                        </div>
                                        {openTagCardIds.has(card.id) && (
                                            <div
                                                id={`card-tags-${card.id}`}
                                                style={{
                                                    marginInlineStart: 'min(32px, 4vw)',
                                                    display: 'flex',
                                                    flexDirection: 'column',
                                                    gap: 8,
                                                    padding: 10,
                                                    borderRadius: 8,
                                                    background: 'var(--bg-elevated)',
                                                }}
                                            >
                                                {cardTagCount(card) === 0 && (
                                                    <p className="text-muted text-xs" style={{ margin: 0 }}>
                                                        {t('flashcards.card_tags_empty')}
                                                    </p>
                                                )}
                                                <LinkedTagChips
                                                    standards={card.linkedStandards ?? []}
                                                    cefrDescriptors={card.linkedCefrDescriptors ?? []}
                                                    frameworkDescriptors={withLegacyGrammarChips(card)}
                                                    onRemoveStandard={(index) =>
                                                        updateCard(card.id, (c) => removeCardStandard(c, index))
                                                    }
                                                    onRemoveCefr={(descriptorId) =>
                                                        updateCard(card.id, (c) =>
                                                            removeCardCefrDescriptor(c, descriptorId)
                                                        )
                                                    }
                                                    onRemoveFramework={(descriptorId) =>
                                                        updateCard(card.id, (c) =>
                                                            removeCardFrameworkDescriptor(c, descriptorId)
                                                        )
                                                    }
                                                />
                                                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                                    <button
                                                        type="button"
                                                        className="btn btn-secondary btn-sm"
                                                        onClick={() =>
                                                            setTagPicker({ cardId: card.id, kind: 'standard' })
                                                        }
                                                    >
                                                        <BookOpen size={14} aria-hidden="true" />{' '}
                                                        {t('tests.link_standard')}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="btn btn-secondary btn-sm"
                                                        onClick={() => setTagPicker({ cardId: card.id, kind: 'cefr' })}
                                                    >
                                                        <GraduationCap size={14} aria-hidden="true" />{' '}
                                                        {t('tests.link_cefr')}
                                                    </button>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    {showCardPreview && (
                        <FlashcardCardPreview
                            card={activeCard}
                            number={activeIndex + 1}
                            deckKind={draft.deckKind}
                            cardStyle={cardStyle}
                        />
                    )}
                </div>

                <div className="card" style={{ marginBottom: 20 }}>
                    <h2 className="card-heading" style={{ marginTop: 0 }}>
                        {t('flashcards.assign_heading')}
                    </h2>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                        <select
                            className="input"
                            value={assignClassId}
                            aria-label={t('flashcards.assign_class_label')}
                            onChange={(e) => setAssignClassId(e.target.value)}
                        >
                            {classes.map((c) => (
                                <option key={c.id} value={c.id}>
                                    {c.name}
                                </option>
                            ))}
                        </select>
                        <button
                            className="btn btn-primary btn-sm"
                            disabled={validCardCount === 0}
                            onClick={handleAssign}
                        >
                            <Send size={15} /> {t('flashcards.assign_button')}
                        </button>
                    </div>
                    {validCardCount === 0 && (
                        <p className="text-muted text-xs" style={{ marginBottom: 0, marginTop: 8 }}>
                            {t('flashcards.assign_needs_cards')}
                        </p>
                    )}

                    {assignments.length > 0 && (
                        <div style={{ marginTop: 16 }}>
                            <h3 style={{ marginBottom: 8 }}>{t('flashcards.student_progress_heading')}</h3>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                                {assignments.map((a) => {
                                    const student = students.find((s) => s.id === a.studentId);
                                    if (!student) return null;
                                    const review =
                                        flashcardReviews.find((r) => r.id === `${deck.id}:${a.studentId}`) ?? null;
                                    const insights = computeDeckInsights(deck, review);
                                    return (
                                        <div
                                            key={a.studentId}
                                            style={{
                                                borderTop: '1px solid var(--border)',
                                                paddingTop: 10,
                                            }}
                                        >
                                            <button
                                                type="button"
                                                className="btn btn-ghost btn-sm"
                                                style={{
                                                    fontWeight: 600,
                                                    fontSize: '0.85rem',
                                                    marginBottom: 6,
                                                    padding: 0,
                                                    justifyContent: 'flex-start',
                                                }}
                                                onClick={() => navigate(`/students/${student.id}`)}
                                            >
                                                {student.name}
                                            </button>
                                            <FlashcardInsightsPanel insights={insights} deckKind={draft.deckKind} />
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {tagPicker?.kind === 'standard' && (
                <LinkStandardModal
                    onSelect={(standard) => {
                        updateCard(tagPicker.cardId, (c) => addCardStandard(c, standard));
                        setTagPicker(null);
                    }}
                    onClose={() => setTagPicker(null)}
                />
            )}
            {tagPicker?.kind === 'cefr' && pickerCard && (
                <CefrPickerModal
                    linkedDescriptors={pickerCard.linkedCefrDescriptors ?? []}
                    onAdd={(descriptor) => updateCard(pickerCard.id, (c) => addCardCefrDescriptor(c, descriptor))}
                    onRemove={(descriptorId) =>
                        updateCard(pickerCard.id, (c) => removeCardCefrDescriptor(c, descriptorId))
                    }
                    linkedFrameworkDescriptors={withLegacyGrammarChips(pickerCard)}
                    onAddFramework={(descriptor) =>
                        updateCard(pickerCard.id, (c) => addCardFrameworkDescriptor(c, descriptor))
                    }
                    onRemoveFramework={(descriptorId) =>
                        updateCard(pickerCard.id, (c) => removeCardFrameworkDescriptor(c, descriptorId))
                    }
                    onClose={() => setTagPicker(null)}
                />
            )}
            {showImport && <FlashcardImportModal onImport={handleImport} onClose={() => setShowImport(false)} />}
            {showPreview && (
                <Modal titleId="flashcard-preview-title" onClose={() => setShowPreview(false)} maxWidth={640}>
                    <div
                        style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            marginBottom: 12,
                        }}
                    >
                        <h3 id="flashcard-preview-title" style={{ margin: 0 }}>
                            {t('flashcards.preview_title', { name: draft.name })}
                        </h3>
                        <button
                            className="btn btn-ghost btn-icon btn-sm"
                            aria-label={t('common.close')}
                            onClick={() => setShowPreview(false)}
                        >
                            <X size={16} />
                        </button>
                    </div>
                    <p className="text-muted text-xs" style={{ marginTop: 0 }}>
                        {t('flashcards.preview_hint')}
                    </p>
                    <FlashcardStudySession
                        deck={{ ...draft, cards: draft.cards.filter((c) => c.front.trim() && c.back.trim()) }}
                        initialStates={{}}
                        onExit={() => setShowPreview(false)}
                    />
                </Modal>
            )}
        </>
    );
}
