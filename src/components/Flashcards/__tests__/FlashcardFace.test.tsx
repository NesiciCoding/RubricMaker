import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import FlashcardFace from '../FlashcardFace';
import type { FlashcardCard } from '../../../types';

const card: FlashcardCard = {
    id: 'c1',
    front: 'go',
    back: 'went',
    frontHtml: '<p><strong>go</strong><img src=x onerror="window.__pwned=1"></p><script>window.__pwned=1</script>',
    example: 'I went home.',
    phonetic: '/ɡəʊ/',
    partOfSpeech: 'verb',
};

describe('FlashcardFace', () => {
    it('renders a formatted front sanitised, and a plain back only once revealed', () => {
        const { rerender, container } = render(<FlashcardFace card={card} deckKind="vocabulary" revealed={false} />);
        expect(screen.getByTestId('study-card-front').querySelector('strong')).toHaveTextContent('go');
        expect(container.querySelector('script')).toBeNull();
        expect(container.querySelector('img')).not.toHaveAttribute('onerror');
        expect(screen.getByText('/ɡəʊ/ · verb')).toBeInTheDocument();
        expect(screen.queryByTestId('study-card-back')).not.toBeInTheDocument();

        rerender(<FlashcardFace card={card} deckKind="vocabulary" revealed />);
        expect(screen.getByTestId('study-card-back')).toHaveTextContent('went');
        expect(screen.getByText('I went home.')).toBeInTheDocument();
    });

    it('renders a formatted back and leaves vocabulary details off grammar decks', () => {
        render(
            <FlashcardFace
                card={{ ...card, frontHtml: undefined, backHtml: '<ul><li>went</li></ul>' }}
                deckKind="grammar"
                revealed
            />
        );
        expect(screen.getByTestId('study-card-front')).toHaveTextContent('go');
        expect(screen.getByTestId('study-card-back').querySelector('li')).toHaveTextContent('went');
        expect(screen.queryByText('/ɡəʊ/ · verb')).not.toBeInTheDocument();
    });
});
