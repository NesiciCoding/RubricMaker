import React from 'react';
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import type { Class, FlashcardAssignment, FlashcardDeck, FlashcardReview, Student } from '../../types';

const mockDeck: FlashcardDeck = {
    id: 'd1',
    name: 'Vocab Deck',
    description: 'A deck',
    cards: [
        { id: 'c1', front: 'hello', back: 'hallo', example: 'Hello world', phonetic: 'həˈləʊ', partOfSpeech: 'noun' },
        { id: 'c2', front: 'bye', back: 'doei' },
    ],
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
    deckKind: 'vocabulary',
};

const mockClass: Class = { id: 'c1', name: 'Class A' };
const mockClass2: Class = { id: 'c2', name: 'Class B' };
const mockStudent: Student = { id: 's1', name: 'Alice', classId: 'c1' };
const mockStudent2: Student = { id: 's2', name: 'Bob', classId: 'c2' };
const mockAssignment: FlashcardAssignment = {
    deckId: 'd1',
    studentId: 's1',
    deckName: 'Vocab Deck',
    cardCount: 2,
    createdAt: '2024-01-01T00:00:00Z',
};
const mockReview: FlashcardReview = {
    id: 'd1:s1',
    deckId: 'd1',
    studentId: 's1',
    cardStates: {},
    updatedAt: '2024-01-01T00:00:00Z',
};

const mockUpdateFlashcardDeck = vi.fn();
const mockAddFlashcardAssignments = vi.fn();
const mockShowToast = vi.fn();

const mockUseApp: Record<string, unknown> = {
    flashcardDecks: [mockDeck],
    flashcardAssignments: [mockAssignment],
    flashcardReviews: [mockReview],
    students: [mockStudent],
    classes: [mockClass],
    studentRubrics: [],
    settings: { activeClassId: 'c1' } as Record<string, unknown>,
    updateSettings: vi.fn(),
    updateFlashcardDeck: mockUpdateFlashcardDeck,
    addFlashcardAssignments: mockAddFlashcardAssignments,
};

vi.mock('../../context/AppContext', () => ({
    useApp: () => mockUseApp,
    useRoster: () => mockUseApp,
    useStudents: () => mockUseApp,
    useClasses: () => mockUseApp,
    useGrading: () => mockUseApp,
    useAuthoring: () => mockUseApp,
    useAssessment: () => mockUseApp,
    useEssays: () => mockUseApp,
    useFlashcards: () => mockUseApp,
    useSettings: () => mockUseApp,
    usePlatform: () => mockUseApp,
}));

vi.mock('../../hooks/useToast', () => ({
    useToast: () => ({ showToast: mockShowToast }),
}));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, params?: Record<string, unknown>) => {
            if (params) return `${key}:${JSON.stringify(params)}`;
            return key;
        },
        i18n: { language: 'en' },
    }),
}));

vi.mock('../../components/Flashcards/FlashcardImportModal', () => ({
    default: ({
        onImport,
        onClose,
    }: {
        onImport: (parsed: { front: string; back: string }[]) => void;
        onClose: () => void;
    }) => (
        <div data-testid="import-modal">
            <button onClick={() => onImport([{ front: 'imported', back: 'geïmporteerd' }])}>Do Import</button>
            <button onClick={onClose}>Close Import</button>
        </div>
    ),
}));

vi.mock('../../components/Flashcards/FlashcardStudySession', () => ({
    default: ({ onExit }: { onExit: () => void }) => (
        <div data-testid="study-session">
            <button onClick={onExit}>Exit Session</button>
        </div>
    ),
}));

vi.mock('../../components/Flashcards/FlashcardInsightsPanel', () => ({
    default: () => <div data-testid="insights-panel" />,
}));

vi.mock('../../components/CEFR/CefrPickerModal', () => ({
    default: (props: {
        onAdd: (d: unknown) => void;
        onRemove: (id: string) => void;
        onAddFramework: (d: unknown) => void;
        onRemoveFramework: (id: string) => void;
        onClose: () => void;
    }) => (
        <div data-testid="cefr-picker">
            <button
                onClick={() =>
                    props.onAddFramework({
                        descriptorId: 'gr-past-simple-irregular',
                        framework: 'grammar',
                        categoryId: 'tenses',
                        categoryLabelEn: 'Tenses',
                        categoryLabelNl: 'Tijden',
                        categoryColor: '#336699',
                        descriptionEn: 'Past simple irregular',
                        descriptionNl: 'Verleden tijd onregelmatig',
                        level: 'A2',
                    })
                }
            >
                Pick grammar
            </button>
            <button onClick={() => props.onRemoveFramework('gr-past-simple-irregular')}>Unpick grammar</button>
            <button
                onClick={() =>
                    props.onAdd({
                        descriptorId: 'cefr-1',
                        level: 'B1',
                        skill: 'writing',
                        descriptionEn: 'Can write a short story',
                        descriptionNl: 'Kan een kort verhaal schrijven',
                    })
                }
            >
                Pick can-do
            </button>
            <button onClick={() => props.onRemove('cefr-1')}>Unpick can-do</button>
            <button onClick={props.onClose}>Close picker</button>
        </div>
    ),
}));

vi.mock('../../components/Standards/LinkStandardModal', () => ({
    default: ({ onSelect, onClose }: { onSelect: (s: unknown) => void; onClose: () => void }) => (
        <div data-testid="standard-picker">
            <button
                onClick={() =>
                    onSelect({
                        guid: 'std-1',
                        statementNotation: 'CCSS.L.5.1',
                        description: 'Grammar conventions',
                        standardSetTitle: 'Grade 5',
                        jurisdictionTitle: 'CCSS',
                    })
                }
            >
                Pick standard
            </button>
            <button onClick={onClose}>Close standards</button>
        </div>
    ),
}));

function renderPage(deckId = 'd1') {
    return render(
        <MemoryRouter initialEntries={[`/flashcards/${deckId}`]}>
            <Routes>
                <Route path="/flashcards/:id" element={<FlashcardDeckPage />} />
                <Route path="/students/:studentId" element={<div>STUDENT-ROUTE</div>} />
                <Route path="/flashcards" element={<div>DECKS-ROUTE</div>} />
            </Routes>
        </MemoryRouter>
    );
}

const mockFocus = vi.fn();
vi.mock('../../components/Editor/EssayEditor', () => ({
    default: function MockEssayEditor({
        content,
        onChange,
        ariaLabel,
        onEditorReady,
    }: {
        content: string;
        onChange: (html: string) => void;
        ariaLabel: string;
        onEditorReady?: (editor: unknown) => void;
    }) {
        React.useEffect(() => {
            onEditorReady?.({ commands: { focus: mockFocus } });
            // eslint-disable-next-line react-hooks/exhaustive-deps
        }, []);
        return (
            <textarea
                data-testid="rich-editor"
                aria-label={ariaLabel}
                defaultValue={content}
                onChange={(e) => onChange(e.target.value)}
            />
        );
    },
}));

let FlashcardDeckPage: React.ComponentType;

const formattedDeck: FlashcardDeck = {
    ...mockDeck,
    cards: [{ ...mockDeck.cards[0], front: 'hello', frontHtml: '<p><strong>hello</strong></p>' }, mockDeck.cards[1]],
};

const cardGroup = (number: number) =>
    screen.getByRole('group', { name: `flashcards.card_group_label:${JSON.stringify({ number })}` });
const previewHeading = () => within(screen.getByTestId('flashcard-card-preview')).getByRole('heading', { level: 2 });

describe('FlashcardDeckPage rich editor and card preview', () => {
    beforeEach(async () => {
        vi.clearAllMocks();
        mockUseApp.flashcardDecks = [mockDeck];
        mockUseApp.settings = { activeClassId: 'c1' };
        mockUseApp.updateSettings = vi.fn();
        const mod = await import('../FlashcardDeckPage');
        FlashcardDeckPage = mod.default;
    });

    it('remembers both toggles in the settings', () => {
        renderPage();
        const rich = screen.getByRole('checkbox', { name: 'flashcards.rich_editor_toggle' });
        const preview = screen.getByRole('checkbox', { name: 'flashcards.card_preview_toggle' });
        expect(rich).not.toBeChecked();
        expect(preview).toBeChecked();
        fireEvent.click(rich);
        fireEvent.click(preview);
        expect(mockUseApp.updateSettings).toHaveBeenCalledWith({ flashcardRichEditor: true });
        expect(mockUseApp.updateSettings).toHaveBeenCalledWith({ flashcardCardPreview: false });
    });

    it('previews the card being edited, front and back, and hides when turned off', () => {
        const view = renderPage();
        expect(previewHeading()).toHaveTextContent('flashcards.card_preview_heading:{"number":1}');
        const preview = screen.getByTestId('flashcard-card-preview');
        expect(
            within(preview)
                .getAllByTestId('study-card-front')
                .map((el) => el.textContent)
        ).toEqual(['hello', 'hello']);
        expect(within(preview).getByTestId('study-card-back')).toHaveTextContent('hallo');
        expect(within(preview).getByText('Hello world')).toBeInTheDocument();

        fireEvent.focus(within(cardGroup(2)).getByLabelText('flashcards.card_back'));
        expect(previewHeading()).toHaveTextContent('flashcards.card_preview_heading:{"number":2}');
        fireEvent.change(within(cardGroup(2)).getByLabelText('flashcards.card_back'), {
            target: { value: 'tot ziens' },
        });
        expect(within(preview).getByTestId('study-card-back')).toHaveTextContent('tot ziens');

        mockUseApp.settings = { activeClassId: 'c1', flashcardCardPreview: false };
        view.rerender(
            <MemoryRouter initialEntries={['/flashcards/d1']}>
                <Routes>
                    <Route path="/flashcards/:id" element={<FlashcardDeckPage />} />
                </Routes>
            </MemoryRouter>
        );
        expect(screen.queryByTestId('flashcard-card-preview')).not.toBeInTheDocument();
    });

    it('says there is nothing to preview for an empty card or deck', () => {
        mockUseApp.flashcardDecks = [{ ...mockDeck, cards: [{ id: 'x', front: '', back: '' }] }];
        const view = renderPage();
        expect(screen.getByText('flashcards.card_preview_empty')).toBeInTheDocument();
        view.unmount();
        mockUseApp.flashcardDecks = [{ ...mockDeck, cards: [] }];
        renderPage();
        expect(previewHeading()).toHaveTextContent('flashcards.card_preview_heading_none');
    });

    it('edits only the active card in the rich editor, keeping the plain text and the formatting', async () => {
        mockUseApp.settings = { activeClassId: 'c1', flashcardRichEditor: true };
        renderPage();
        expect(screen.getAllByTestId('rich-editor')).toHaveLength(2);
        const front = within(cardGroup(1)).getByLabelText('flashcards.card_front');
        expect(front).toHaveValue('<p>hello</p>');
        fireEvent.change(front, { target: { value: '<p><em>hello</em> there</p>' } });
        await waitFor(() => expect(mockUpdateFlashcardDeck).toHaveBeenCalled(), { timeout: 2000 });
        const saved = mockUpdateFlashcardDeck.mock.calls.at(-1)![0].cards[0];
        expect(saved.front).toBe('hello there');
        expect(saved.frontHtml).toBe('<p><em>hello</em> there</p>');
        expect(within(screen.getByTestId('flashcard-card-preview')).getAllByText('hello').length).toBeGreaterThan(0);
    });

    it('opens another card’s editors when its side is chosen, focusing that side, but not when merely tabbed to', () => {
        mockUseApp.settings = { activeClassId: 'c1', flashcardRichEditor: true };
        renderPage();
        const side = within(cardGroup(2)).getByRole('button', { name: 'flashcards.card_back: doei' });
        fireEvent.focus(side);
        expect(within(cardGroup(2)).queryByTestId('rich-editor')).not.toBeInTheDocument();

        mockFocus.mockClear();
        fireEvent.click(side);
        expect(within(cardGroup(2)).getAllByTestId('rich-editor')).toHaveLength(2);
        expect(within(cardGroup(1)).queryByTestId('rich-editor')).not.toBeInTheDocument();
        expect(mockFocus).toHaveBeenCalledTimes(1);
        expect(mockFocus).toHaveBeenCalledWith('end');
        expect(previewHeading()).toHaveTextContent('flashcards.card_preview_heading:{"number":2}');
    });

    it('labels an empty formatted-mode side as empty', () => {
        mockUseApp.settings = { activeClassId: 'c1', flashcardRichEditor: true };
        mockUseApp.flashcardDecks = [{ ...mockDeck, cards: [mockDeck.cards[0], { id: 'c2', front: '', back: '' }] }];
        renderPage();
        expect(
            within(cardGroup(2)).getByRole('button', { name: 'flashcards.card_front: flashcards.card_side_empty' })
        ).toHaveTextContent('flashcards.card_front');
    });

    it('keeps a formatted side in the rich editor with the option off, and the other side plain', async () => {
        mockUseApp.flashcardDecks = [formattedDeck];
        renderPage();
        const group = cardGroup(1);
        expect(within(group).getByTestId('rich-editor')).toHaveAccessibleName('flashcards.card_front');
        expect(within(group).getByLabelText('flashcards.card_back').tagName).toBe('INPUT');
        expect(
            within(screen.getByTestId('flashcard-card-preview')).getAllByText('hello')[0].closest('strong')
        ).not.toBeNull();

        fireEvent.change(within(group).getByTestId('rich-editor'), { target: { value: '<p>plain again</p>' } });
        await waitFor(() => expect(mockUpdateFlashcardDeck).toHaveBeenCalled(), { timeout: 2000 });
        const saved = mockUpdateFlashcardDeck.mock.calls.at(-1)![0].cards[0];
        expect(saved.front).toBe('plain again');
        expect(saved.frontHtml).toBeUndefined();
    });

    it('styles the preview with the chosen card style and saves it, storing nothing for plain Classic', async () => {
        renderPage();
        const picker = screen.getByTestId('flashcard-style-picker');
        fireEvent.click(within(picker).getByRole('button', { name: 'flashcards.style_preset_night' }));
        const previewCard = within(screen.getByTestId('flashcard-card-preview')).getAllByTestId('study-card-front')[0]
            .parentElement!;
        expect(previewCard).toHaveStyle({ backgroundColor: '#0f172a', color: '#e2e8f0' });
        await waitFor(() => expect(mockUpdateFlashcardDeck).toHaveBeenCalled(), { timeout: 2000 });
        expect(mockUpdateFlashcardDeck.mock.calls.at(-1)![0].cardStyle.presetId).toBe('night');

        mockUpdateFlashcardDeck.mockClear();
        fireEvent.click(within(picker).getByRole('button', { name: 'flashcards.style_preset_classic' }));
        await waitFor(() => expect(mockUpdateFlashcardDeck).toHaveBeenCalled(), { timeout: 2000 });
        expect(mockUpdateFlashcardDeck.mock.calls.at(-1)![0].cardStyle).toBeUndefined();
    });
});
