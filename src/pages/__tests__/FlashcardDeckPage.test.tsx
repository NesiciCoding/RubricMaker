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
const mockStudent: Student = { id: 's1', name: 'Alice', classId: 'c1' };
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
    settings: { activeClassId: 'c1' },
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
            </Routes>
        </MemoryRouter>
    );
}

let FlashcardDeckPage: React.ComponentType;

describe('FlashcardDeckPage', () => {
    beforeEach(async () => {
        vi.clearAllMocks();
        mockUseApp.flashcardDecks = [mockDeck];
        mockUseApp.flashcardAssignments = [mockAssignment];
        mockUseApp.flashcardReviews = [mockReview];
        const mod = await import('../FlashcardDeckPage');
        FlashcardDeckPage = mod.default;
    });

    it('shows the not-found state for an unknown deck and navigates back', () => {
        renderPage('missing');
        expect(screen.getByText('flashcards.deck_not_found')).toBeInTheDocument();
        fireEvent.click(screen.getByText('common.back'));
    });

    it('renders deck metadata and editable cards', () => {
        renderPage();
        expect(screen.getByLabelText('flashcards.deck_name_label')).toHaveValue('Vocab Deck');
        expect(screen.getByLabelText('flashcards.deck_description_label')).toHaveValue('A deck');
        expect(screen.getAllByLabelText('flashcards.card_front')[0]).toHaveValue('hello');
        expect(screen.getAllByLabelText('flashcards.card_back')[0]).toHaveValue('hallo');
        expect(screen.getAllByLabelText('flashcards.card_example')[0]).toHaveValue('Hello world');
        expect(screen.getAllByLabelText('flashcards.card_phonetic')[0]).toHaveValue('həˈləʊ');
        expect(screen.getAllByLabelText('flashcards.card_part_of_speech')[0]).toHaveValue('noun');
        // Two cards rendered with remove buttons
        expect(screen.getAllByLabelText('flashcards.remove_card')).toHaveLength(2);
    });

    it('adds and removes cards', () => {
        renderPage();
        fireEvent.click(screen.getByText('flashcards.add_card'));
        expect(screen.getAllByLabelText('flashcards.remove_card')).toHaveLength(3);

        fireEvent.click(screen.getAllByLabelText('flashcards.remove_card')[0]);
        expect(screen.getAllByLabelText('flashcards.remove_card')).toHaveLength(2);
    });

    it('autosaves edits after the debounce delay', async () => {
        renderPage();
        fireEvent.change(screen.getByLabelText('flashcards.deck_name_label'), {
            target: { value: 'Renamed Deck' },
        });
        await waitFor(() => expect(mockUpdateFlashcardDeck).toHaveBeenCalled(), { timeout: 2000 });
        expect(mockUpdateFlashcardDeck.mock.calls[0][0].name).toBe('Renamed Deck');
    });

    it('shows the empty-cards hint and disables assign when no card is valid', () => {
        mockUseApp.flashcardDecks = [{ ...mockDeck, cards: [] }];
        renderPage();
        expect(screen.getByText('flashcards.no_cards_hint')).toBeInTheDocument();
        expect(screen.getByText('flashcards.assign_needs_cards')).toBeInTheDocument();
        expect(screen.getByText('flashcards.assign_button').closest('button')).toBeDisabled();
    });

    it('assigns the deck to all students in the selected class', () => {
        renderPage();
        fireEvent.click(screen.getByText('flashcards.assign_button'));
        expect(mockAddFlashcardAssignments).toHaveBeenCalledWith([
            expect.objectContaining({ deckId: 'd1', studentId: 's1', cardCount: 2 }),
        ]);
        expect(mockShowToast).toHaveBeenCalledWith('flashcards.assign_success:{"count":1}', 'success');
    });

    it('imports cards through the import modal and appends them', () => {
        renderPage();
        fireEvent.click(screen.getByText('flashcards.import_button'));
        fireEvent.click(screen.getByText('Do Import'));
        expect(screen.getAllByLabelText('flashcards.remove_card')).toHaveLength(3);
        expect(mockShowToast).toHaveBeenCalledWith('flashcards.import_success:{"count":1}', 'success');
    });

    it('previews the deck in a study session and closes it', () => {
        renderPage();
        fireEvent.click(screen.getByText('flashcards.preview_deck'));
        expect(screen.getByTestId('study-session')).toBeInTheDocument();
        fireEvent.click(screen.getByText('Exit Session'));
        expect(screen.queryByTestId('study-session')).not.toBeInTheDocument();
    });

    it('shows student progress for assigned students', () => {
        renderPage();
        expect(screen.getByText('flashcards.student_progress_heading')).toBeInTheDocument();
        expect(screen.getByText('Alice')).toBeInTheDocument();
        expect(screen.getByTestId('insights-panel')).toBeInTheDocument();
    });

    it('renders grammar-specific fields and a Tags toggle per card for grammar decks', () => {
        mockUseApp.flashcardDecks = [{ ...mockDeck, deckKind: 'grammar' }];
        renderPage();
        expect(screen.getAllByLabelText('flashcards.card_front_grammar')).toHaveLength(2);
        expect(screen.getAllByLabelText('flashcards.card_back_grammar')).toHaveLength(2);
        expect(screen.getAllByRole('button', { name: 'flashcards.card_tags_button' })).toHaveLength(2);
        // phonetic/part-of-speech inputs are hidden for grammar decks
        expect(screen.queryByLabelText('flashcards.card_phonetic')).not.toBeInTheDocument();
    });
});

describe('FlashcardDeckPage', () => {
    const mockClass2: Class = { id: 'c2', name: 'Class B' };

    const mockStudent2: Student = { id: 's2', name: 'Bob', classId: 'c2' };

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

    beforeEach(async () => {
        vi.clearAllMocks();
        mockUseApp.flashcardDecks = [mockDeck];
        mockUseApp.flashcardAssignments = [mockAssignment];
        mockUseApp.flashcardReviews = [mockReview];
        mockUseApp.students = [mockStudent];
        mockUseApp.classes = [mockClass];
        const mod = await import('../FlashcardDeckPage');
        FlashcardDeckPage = mod.default;
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('skips autosave when the draft is reverted before the debounce fires', () => {
        vi.useFakeTimers();
        renderPage();
        const nameInput = screen.getByLabelText('flashcards.deck_name_label');
        fireEvent.change(nameInput, { target: { value: 'Temp' } });
        fireEvent.change(nameInput, { target: { value: 'Vocab Deck' } });
        act(() => {
            vi.advanceTimersByTime(1000);
        });
        expect(mockUpdateFlashcardDeck).not.toHaveBeenCalled();
    });

    it('edits every card field and the deck metadata, patching only the touched card', async () => {
        renderPage();
        fireEvent.change(screen.getByLabelText('flashcards.deck_name_label'), { target: { value: 'Renamed' } });
        fireEvent.change(screen.getByLabelText('flashcards.deck_description_label'), {
            target: { value: 'New description' },
        });
        fireEvent.change(screen.getByLabelText('flashcards.deck_kind_label'), {
            target: { value: 'vocabulary' },
        });
        const fronts = screen.getAllByLabelText('flashcards.card_front');
        const backs = screen.getAllByLabelText('flashcards.card_back');
        const examples = screen.getAllByLabelText('flashcards.card_example');
        const phonetics = screen.getAllByLabelText('flashcards.card_phonetic');
        const parts = screen.getAllByLabelText('flashcards.card_part_of_speech');
        fireEvent.change(fronts[0], { target: { value: 'goodbye' } });
        fireEvent.change(backs[0], { target: { value: 'tot ziens' } });
        fireEvent.change(examples[0], { target: { value: 'Goodbye world' } });
        fireEvent.change(phonetics[0], { target: { value: 'ɡʊdˈbaɪ' } });
        fireEvent.change(parts[0], { target: { value: 'interjection' } });
        await waitFor(() => expect(mockUpdateFlashcardDeck).toHaveBeenCalled(), { timeout: 2000 });
        const saved = mockUpdateFlashcardDeck.mock.calls[0][0];
        expect(saved.name).toBe('Renamed');
        expect(saved.description).toBe('New description');
        expect(saved.cards[0]).toEqual(
            expect.objectContaining({
                front: 'goodbye',
                back: 'tot ziens',
                example: 'Goodbye world',
                phonetic: 'ɡʊdˈbaɪ',
                partOfSpeech: 'interjection',
            })
        );
        // The untouched second card is preserved via the patchCard non-match arm.
        expect(saved.cards[1]).toEqual(expect.objectContaining({ front: 'bye', back: 'doei' }));
    });

    const cardGroup = (number: number) =>
        screen.getByRole('group', { name: `flashcards.card_group_label:${JSON.stringify({ number })}` });

    function openTags(number: number) {
        const toggle = within(cardGroup(number)).getByRole('button', { name: /flashcards\.card_tags_button/ });
        fireEvent.click(toggle);
        expect(toggle).toHaveAttribute('aria-expanded', 'true');
        return toggle;
    }

    it('links a grammar point through Link CEFR / framework, as a chip and as grammar ids', async () => {
        mockUseApp.flashcardDecks = [{ ...mockDeck, deckKind: 'grammar' }];
        renderPage();
        openTags(1);
        expect(within(cardGroup(1)).getByText('flashcards.card_tags_empty')).toBeInTheDocument();
        fireEvent.click(within(cardGroup(1)).getByRole('button', { name: /tests\.link_cefr/ }));
        fireEvent.click(screen.getByText('Pick grammar'));
        fireEvent.click(screen.getByText('Pick grammar'));
        fireEvent.click(screen.getByText('Close picker'));
        expect(within(cardGroup(1)).getByText('Past simple irregular')).toBeInTheDocument();
        expect(
            within(cardGroup(1)).getByRole('button', { name: /flashcards\.card_tags_button\s*1/ })
        ).toBeInTheDocument();

        await waitFor(() => expect(mockUpdateFlashcardDeck).toHaveBeenCalled(), { timeout: 2000 });
        const card = mockUpdateFlashcardDeck.mock.calls.at(-1)![0].cards[0];
        expect(card.frameworkDescriptors).toHaveLength(1);
        expect(card.linkedGrammarItemIds).toEqual(['gr-past-simple-irregular']);
        expect(card.linkedGrammarItemId).toBe('gr-past-simple-irregular');
    });

    it('removes a grammar chip, clearing the grammar ids', async () => {
        mockUseApp.flashcardDecks = [
            { ...mockDeck, cards: [{ ...mockDeck.cards[0], linkedGrammarItemId: 'gr-past-simple-irregular' }] },
        ];
        renderPage();
        openTags(1);
        fireEvent.click(within(cardGroup(1)).getByRole('button', { name: 'rubricBuilder.action_remove_descriptor' }));
        await waitFor(() => expect(mockUpdateFlashcardDeck).toHaveBeenCalled(), { timeout: 2000 });
        const card = mockUpdateFlashcardDeck.mock.calls.at(-1)![0].cards[0];
        expect(card.frameworkDescriptors).toBeUndefined();
        expect(card.linkedGrammarItemIds).toBeUndefined();
        expect(card.linkedGrammarItemId).toBeUndefined();
    });

    it('shows a card tagged with the old grammar dropdown as a chip, saving it only with a real edit', async () => {
        mockUseApp.flashcardDecks = [
            { ...mockDeck, cards: [{ ...mockDeck.cards[0], linkedGrammarItemId: 'gr-past-simple-irregular' }] },
        ];
        renderPage();
        const toggle = openTags(1);
        expect(toggle).toHaveTextContent('1');
        expect(
            within(cardGroup(1)).getAllByRole('button', { name: 'rubricBuilder.action_remove_descriptor' })
        ).toHaveLength(1);
        await new Promise((resolve) => setTimeout(resolve, 900));
        expect(mockUpdateFlashcardDeck).not.toHaveBeenCalled();

        fireEvent.change(within(cardGroup(1)).getByLabelText('flashcards.card_back'), { target: { value: 'hoi' } });
        await waitFor(() => expect(mockUpdateFlashcardDeck).toHaveBeenCalled(), { timeout: 2000 });
        const card = mockUpdateFlashcardDeck.mock.calls.at(-1)![0].cards[0];
        expect(card.frameworkDescriptors.map((d: { descriptorId: string }) => d.descriptorId)).toEqual([
            'gr-past-simple-irregular',
        ]);
        expect(card.linkedGrammarItemIds).toEqual(['gr-past-simple-irregular']);
    });

    it('links and unlinks a standard and a CEFR Can-Do on one card only', async () => {
        renderPage();
        openTags(2);
        fireEvent.click(within(cardGroup(2)).getByRole('button', { name: /tests\.link_standard/ }));
        fireEvent.click(screen.getByText('Pick standard'));
        expect(screen.queryByTestId('standard-picker')).not.toBeInTheDocument();
        expect(within(cardGroup(2)).getByText('CCSS.L.5.1')).toBeInTheDocument();

        fireEvent.click(within(cardGroup(2)).getByRole('button', { name: /tests\.link_standard/ }));
        fireEvent.click(screen.getByText('Close standards'));
        fireEvent.click(within(cardGroup(2)).getByRole('button', { name: /tests\.link_cefr/ }));
        fireEvent.click(screen.getByText('Pick can-do'));
        fireEvent.click(screen.getByText('Pick can-do'));
        fireEvent.click(screen.getByText('Close picker'));
        expect(within(cardGroup(2)).getByText('Can write a short story')).toBeInTheDocument();

        await waitFor(() => expect(mockUpdateFlashcardDeck).toHaveBeenCalled(), { timeout: 2000 });
        let saved = mockUpdateFlashcardDeck.mock.calls.at(-1)![0];
        expect(saved.cards[1].linkedStandards).toHaveLength(1);
        expect(saved.cards[1].linkedCefrDescriptors).toHaveLength(1);
        expect(saved.cards[0].linkedStandards).toBeUndefined();

        mockUpdateFlashcardDeck.mockClear();
        fireEvent.click(within(cardGroup(2)).getByRole('button', { name: 'rubricBuilder.action_unlink_standard' }));
        fireEvent.click(within(cardGroup(2)).getByRole('button', { name: /tests\.link_cefr/ }));
        fireEvent.click(screen.getByText('Unpick can-do'));
        fireEvent.click(screen.getByText('Unpick grammar'));
        fireEvent.click(screen.getByText('Close picker'));
        await waitFor(() => expect(mockUpdateFlashcardDeck).toHaveBeenCalled(), { timeout: 2000 });
        saved = mockUpdateFlashcardDeck.mock.calls.at(-1)![0];
        expect(saved.cards[1].linkedStandards).toBeUndefined();
        expect(saved.cards[1].linkedCefrDescriptors).toBeUndefined();

        fireEvent.click(within(cardGroup(2)).getByRole('button', { name: /flashcards\.card_tags_button/ }));
        expect(within(cardGroup(2)).queryByRole('button', { name: /tests\.link_cefr/ })).not.toBeInTheDocument();
    });

    it('adopts a fresher synced deck when there are no unsaved edits', () => {
        const view = renderPage();
        mockUseApp.flashcardDecks = [{ ...mockDeck, name: 'Synced Deck', updatedAt: '2024-02-01T00:00:00Z' }];
        view.rerender(
            <MemoryRouter initialEntries={['/flashcards/d1']}>
                <Routes>
                    <Route path="/flashcards/:id" element={<FlashcardDeckPage />} />
                    <Route path="/students/:studentId" element={<div>STUDENT-ROUTE</div>} />
                    <Route path="/flashcards" element={<div>DECKS-ROUTE</div>} />
                </Routes>
            </MemoryRouter>
        );
        expect(screen.getByLabelText('flashcards.deck_name_label')).toHaveValue('Synced Deck');
    });

    it('resets the assign class when the current class disappears', () => {
        const view = renderPage();
        mockUseApp.classes = [mockClass2];
        view.rerender(
            <MemoryRouter initialEntries={['/flashcards/d1']}>
                <Routes>
                    <Route path="/flashcards/:id" element={<FlashcardDeckPage />} />
                    <Route path="/students/:studentId" element={<div>STUDENT-ROUTE</div>} />
                    <Route path="/flashcards" element={<div>DECKS-ROUTE</div>} />
                </Routes>
            </MemoryRouter>
        );
        expect(screen.getByLabelText('flashcards.assign_class_label')).toHaveValue('c2');
    });

    it('falls back to an empty assign class when there are no classes at all', () => {
        mockUseApp.classes = [];
        renderPage();
        // With no classes the assign selector renders empty (classes[0]?.id ?? '' arm).
        expect(screen.getByLabelText('flashcards.assign_class_label')).toBeInTheDocument();
    });

    it('assigns to the newly selected class and bails out when it has no students', () => {
        mockUseApp.classes = [mockClass, mockClass2];
        mockUseApp.students = [mockStudent, mockStudent2];
        renderPage();
        fireEvent.change(screen.getByLabelText('flashcards.assign_class_label'), { target: { value: 'c2' } });
        fireEvent.click(screen.getByText('flashcards.assign_button'));
        expect(mockAddFlashcardAssignments).toHaveBeenCalledWith([
            expect.objectContaining({ deckId: 'd1', studentId: 's2' }),
        ]);

        // A class with no students hits the early return.
        mockAddFlashcardAssignments.mockClear();
        mockUseApp.students = [];
        fireEvent.change(screen.getByLabelText('flashcards.assign_class_label'), { target: { value: 'c1' } });
        fireEvent.click(screen.getByText('flashcards.assign_button'));
        expect(mockAddFlashcardAssignments).not.toHaveBeenCalled();
    });

    it('skips the progress row when the assigned student no longer exists', () => {
        mockUseApp.flashcardAssignments = [{ ...mockAssignment, studentId: 'ghost' }];
        renderPage();
        expect(screen.getByText('flashcards.student_progress_heading')).toBeInTheDocument();
        expect(screen.queryByText('Alice')).toBeNull();
    });

    it('renders a progress row for a student without a review via the null fallback', () => {
        mockUseApp.students = [mockStudent, mockStudent2];
        mockUseApp.flashcardAssignments = [mockAssignment, { ...mockAssignment, studentId: 's2' }];
        renderPage();
        // Alice's review exists; Bob's row falls through the `?? null` arm.
        expect(screen.getByText('Alice')).toBeInTheDocument();
        expect(screen.getByText('Bob')).toBeInTheDocument();
        expect(screen.getAllByTestId('insights-panel')).toHaveLength(2);
    });

    it('navigates to the student profile and back to the deck list', () => {
        renderPage();
        fireEvent.click(screen.getByText('Alice'));
        expect(screen.getByText('STUDENT-ROUTE')).toBeInTheDocument();
    });

    it('navigates back to the deck list via the back button', () => {
        renderPage();
        fireEvent.click(screen.getByText('flashcards.back_to_decks'));
        expect(screen.getByText('DECKS-ROUTE')).toBeInTheDocument();
    });

    it('closes the import modal without importing and closes the preview via its chrome', () => {
        renderPage();
        fireEvent.click(screen.getByText('flashcards.import_button'));
        expect(screen.getByTestId('import-modal')).toBeInTheDocument();
        fireEvent.click(screen.getByText('Close Import'));
        expect(screen.queryByTestId('import-modal')).not.toBeInTheDocument();

        fireEvent.click(screen.getByText('flashcards.preview_deck'));
        expect(screen.getByTestId('study-session')).toBeInTheDocument();
        fireEvent.click(screen.getByLabelText('common.close'));
        expect(screen.queryByTestId('study-session')).not.toBeInTheDocument();
    });

    it('closes the preview modal via Escape', () => {
        renderPage();
        fireEvent.click(screen.getByText('flashcards.preview_deck'));
        expect(screen.getByTestId('study-session')).toBeInTheDocument();
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(screen.queryByTestId('study-session')).not.toBeInTheDocument();
    });

    it('falls back to the default title and empty description for a nameless deck', () => {
        mockUseApp.flashcardDecks = [
            { ...mockDeck, name: '', description: undefined as unknown as string, deckKind: undefined as never },
        ];
        renderPage();
        expect(screen.getByLabelText('flashcards.deck_description_label')).toHaveValue('');
        // The deck-kind select falls back to vocabulary when unset.
        expect(screen.getByLabelText('flashcards.deck_kind_label')).toHaveValue('vocabulary');
        // The Topbar title falls back to the deck title key.
        expect(screen.getByText('flashcards.deck_title')).toBeInTheDocument();
    });
});
