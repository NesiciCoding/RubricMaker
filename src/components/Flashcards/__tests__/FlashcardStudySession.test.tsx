import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import FlashcardStudySession from '../FlashcardStudySession';
import type { FlashcardDeck, FlashcardCardState } from '../../../types';
import { getFlashcardStylePreset } from '../../../data/flashcardStyles';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: Record<string, unknown>) => (opts ? `${key}:${JSON.stringify(opts)}` : key),
    }),
}));

const deck: FlashcardDeck = {
    id: 'd1',
    name: 'Animals',
    createdAt: '2024-01-01T00:00:00Z',
    deckKind: 'vocabulary',
    cards: [
        { id: 'c1', front: 'meadow', back: 'weide', phonetic: '/ˈmɛdəʊ/', partOfSpeech: 'noun' },
        { id: 'c2', front: 'swift', back: 'snel', phonetic: '/swɪft/', partOfSpeech: 'adjective' },
    ],
};

describe('FlashcardStudySession', () => {
    it('renders the progress bar, phonetic/part-of-speech meta, and the deck word list', () => {
        render(<FlashcardStudySession deck={deck} initialStates={{}} />);
        // Progress bar (replaces the old plain "cards remaining" text).
        expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
        // The deck word-list sidebar lists every card front (the current one also
        // appears in the main card, hence getAllByText).
        expect(screen.getAllByText('meadow').length).toBeGreaterThan(0);
        expect(screen.getAllByText('swift').length).toBeGreaterThan(0);
        // Full phonetic · part-of-speech meta line for the first card (meadow).
        expect(screen.getByText('/ˈmɛdəʊ/ · noun')).toBeInTheDocument();
    });

    it('never shows vocabulary metadata for a grammar deck, even when card fields persist', () => {
        const grammarDeck: FlashcardDeck = {
            ...deck,
            deckKind: 'grammar',
            // A card carrying leftover phonetic/POS from before the deck was switched to grammar.
            cards: [{ id: 'g1', front: 'past simple', back: 'walked', phonetic: '/wɔːkt/', partOfSpeech: 'verb' }],
        };
        render(<FlashcardStudySession deck={grammarDeck} initialStates={{}} />);
        expect(screen.queryByText(/·/)).not.toBeInTheDocument();
        expect(screen.queryByText('/wɔːkt/', { exact: false })).not.toBeInTheDocument();
    });

    it('reveals the back and advances the progress bar after a rating', () => {
        render(<FlashcardStudySession deck={deck} initialStates={{}} />);
        fireEvent.click(screen.getByText('flashcards.show_answer'));
        // A rating button (Good) is now shown; click it to complete one review.
        fireEvent.click(screen.getByText('flashcards.rate_good'));
        // 'Good' on a new card is scheduled exactly the 10-minute learning step, which sits
        // inside the session's requeue window, so the card comes back later in the session:
        // 1 review landed, 2 cards still queued → 33%.
        expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '33');
    });

    it('shows the rating hint and wires it to each rating button as an accessible description', () => {
        render(<FlashcardStudySession deck={deck} initialStates={{}} />);
        fireEvent.click(screen.getByText('flashcards.show_answer'));
        expect(screen.getByText('flashcards.rate_hint')).toBeInTheDocument();
        for (const key of [
            'flashcards.rate_again',
            'flashcards.rate_hard',
            'flashcards.rate_good',
            'flashcards.rate_easy',
        ]) {
            expect(screen.getByText(key).closest('button')).toHaveAttribute('aria-describedby', 'flashcard-rate-hint');
        }
    });

    it('lays the four rating buttons out as an even grid, not a flex row that wraps one alone', () => {
        render(<FlashcardStudySession deck={deck} initialStates={{}} />);
        fireEvent.click(screen.getByText('flashcards.show_answer'));
        const easyButton = screen.getByText('flashcards.rate_easy').closest('button');
        const row = easyButton?.parentElement;
        expect(row).toHaveStyle({ display: 'grid' });
    });

    it('re-queues a card rated Good (the 10-minute step) but drops one rated Easy (8 days)', () => {
        const first = render(<FlashcardStudySession deck={deck} initialStates={{}} />);
        fireEvent.click(screen.getByText('flashcards.show_answer'));
        fireEvent.click(screen.getByText('flashcards.rate_good'));
        // The Good card is re-queued behind the untouched second card.
        expect(screen.getByText('flashcards.study_progress_count:{"done":1,"remaining":2}')).toBeInTheDocument();
        first.unmount();

        render(<FlashcardStudySession deck={deck} initialStates={{}} />);
        fireEvent.click(screen.getByText('flashcards.show_answer'));
        fireEvent.click(screen.getByText('flashcards.rate_easy'));
        // Easy pushes the card out to the 8-day step — past the window, so it leaves.
        expect(screen.getByText('flashcards.study_progress_count:{"done":1,"remaining":1}')).toBeInTheDocument();
    });

    it('draws the card in the deck’s card style', () => {
        const styled: FlashcardDeck = { ...deck, cardStyle: getFlashcardStylePreset('chalkboard') };
        render(<FlashcardStudySession deck={styled} initialStates={{}} />);
        const card = screen.getByTestId('study-card-front').parentElement!;
        expect(card).toHaveStyle({ backgroundColor: '#23392d', color: '#f8fafc', borderRadius: '4px' });
        expect(card.style.fontFamily).toContain('Special Elite');
    });
});

describe('FlashcardStudySession', () => {
    const deck: FlashcardDeck = {
        id: 'd1',
        name: 'Animals',
        createdAt: '2024-01-01T00:00:00Z',
        deckKind: 'vocabulary',
        cards: [
            {
                id: 'c1',
                front: 'meadow',
                back: 'weide',
                phonetic: '/ˈmɛdəʊ/',
                partOfSpeech: 'noun',
                example: 'a green meadow',
            },
            { id: 'c2', front: 'swift', back: 'snel', phonetic: '/swɪft/', partOfSpeech: 'adjective' },
        ],
    };

    function cardEl() {
        return screen.getByTestId('study-card-front').closest('[role="button"]') as HTMLElement;
    }

    it('requeues a card rated again and dedupes the reviewed ids', () => {
        const onStatesChange = vi.fn();
        render(<FlashcardStudySession deck={deck} initialStates={{}} onStatesChange={onStatesChange} />);

        // rate "again" → card requeued, same card stays current, count advances
        fireEvent.click(screen.getByText('flashcards.show_answer'));
        fireEvent.click(screen.getByText('flashcards.rate_again'));
        expect(screen.queryByText('weide')).not.toBeInTheDocument(); // revealed state resets
        expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '33'); // 1 reviewed of 3 pending
        expect(onStatesChange).toHaveBeenCalledTimes(1);
        expect(Object.keys(onStatesChange.mock.calls[0][0])).toEqual(['c1']);

        // rate "again" a second time on the same card — dedup arm of reviewedIds
        fireEvent.click(screen.getByText('flashcards.show_answer'));
        fireEvent.click(screen.getByText('flashcards.rate_again'));
        expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50'); // 2 of 4
        expect(screen.getAllByText('meadow').length).toBeGreaterThan(0);

        // rate "hard" → card is dropped from the queue, next card appears
        fireEvent.click(screen.getByText('flashcards.show_answer'));
        fireEvent.click(screen.getByText('flashcards.rate_hard'));
        expect(screen.getAllByText('swift').length).toBeGreaterThan(0);
    });

    it('reaches the done state with a summary and an exit button', () => {
        const onExit = vi.fn();
        render(<FlashcardStudySession deck={deck} initialStates={{}} onExit={onExit} />);

        // 'Again' re-queues c1 behind c2, so the session needs three ratings to drain. 'Easy'
        // schedules 8 days out — past the requeue window — so those cards leave the queue.
        fireEvent.click(screen.getByText('flashcards.show_answer'));
        fireEvent.click(screen.getByText('flashcards.rate_again'));
        for (const rating of ['flashcards.rate_easy', 'flashcards.rate_easy']) {
            fireEvent.click(screen.getByText('flashcards.show_answer'));
            fireEvent.click(screen.getByText(rating));
        }

        expect(screen.getByText('flashcards.session_done_title')).toBeInTheDocument();
        expect(screen.getByText('flashcards.session_done_summary:{"count":3,"again":1}')).toBeInTheDocument();
        fireEvent.click(screen.getByText('common.close'));
        expect(onExit).toHaveBeenCalledTimes(1);
    });

    it('shows the nothing-due state without an exit button', () => {
        const future = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
        const states: Record<string, FlashcardCardState> = {
            c1: {
                due: future,
                stability: 10,
                difficulty: 0.4,
                elapsed_days: 1,
                scheduled_days: 1,
                learning_steps: 0,
                reps: 2,
                lapses: 0,
                state: 2,
                last_review: new Date().toISOString(),
            },
            c2: {
                due: future,
                stability: 10,
                difficulty: 0.4,
                elapsed_days: 1,
                scheduled_days: 1,
                learning_steps: 0,
                reps: 2,
                lapses: 0,
                state: 2,
                last_review: new Date().toISOString(),
            },
        };
        render(<FlashcardStudySession deck={deck} initialStates={states} />);

        expect(screen.getByText('flashcards.session_done_title')).toBeInTheDocument();
        expect(screen.getByText('flashcards.session_nothing_due')).toBeInTheDocument();
        expect(screen.queryByText('common.close')).not.toBeInTheDocument();
    });

    it('reveals via card click and keyboard, and ignores other keys', () => {
        const { unmount } = render(<FlashcardStudySession deck={deck} initialStates={{}} />);

        // non-Enter key does nothing
        fireEvent.keyDown(cardEl(), { key: 'x' });
        expect(screen.queryByText('weide')).not.toBeInTheDocument();

        // Enter reveals, including the example line
        fireEvent.keyDown(cardEl(), { key: 'Enter' });
        expect(screen.getByText('weide')).toBeInTheDocument();
        expect(screen.getByText('a green meadow')).toBeInTheDocument();

        // clicking the revealed card is a no-op (event bubbles to the card div)
        fireEvent.click(screen.getByTestId('study-card-front'));
        expect(screen.getByText('weide')).toBeInTheDocument();

        // space reveals the next card after a rating
        fireEvent.click(screen.getByText('flashcards.rate_good'));
        expect(screen.getAllByText('swift').length).toBeGreaterThan(0);
        fireEvent.keyDown(cardEl(), { key: ' ' });
        expect(screen.getByText('snel')).toBeInTheDocument();
        unmount();

        // plain click on the hidden card also reveals
        render(<FlashcardStudySession deck={deck} initialStates={{}} />);
        fireEvent.click(cardEl());
        expect(screen.getByText('weide')).toBeInTheDocument();
    });
});
