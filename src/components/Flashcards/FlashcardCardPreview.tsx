import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import FlashcardFace from './FlashcardFace';
import type { FlashcardCard, FlashcardDeck, FlashcardStyle } from '../../types';
import { flashcardSurfaceStyle } from '../../utils/flashcardStyle';

export interface FlashcardCardPreviewProps {
    /** The card being edited; undefined when the deck has no cards yet. */
    card: FlashcardCard | undefined;
    number: number;
    deckKind: FlashcardDeck['deckKind'];
    /** The deck's resolved card style. */
    cardStyle: FlashcardStyle;
}

/** Both sides of the card being edited, drawn the way practice mode draws them. */
export default function FlashcardCardPreview({ card, number, deckKind, cardStyle }: FlashcardCardPreviewProps) {
    const { t } = useTranslation();
    const headingId = useId();
    const empty = !card || (!card.front.trim() && !card.back.trim());
    const face = { ...flashcardSurfaceStyle(cardStyle), padding: '24px 16px', margin: 0 };
    return (
        <aside
            aria-labelledby={headingId}
            data-testid="flashcard-card-preview"
            style={{
                flex: '1 1 300px',
                maxWidth: 440,
                minWidth: 0,
                position: 'sticky',
                top: 16,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
            }}
        >
            <h2 id={headingId} className="card-heading" style={{ margin: 0 }}>
                {card ? t('flashcards.card_preview_heading', { number }) : t('flashcards.card_preview_heading_none')}
            </h2>
            {empty ? (
                <p className="text-muted text-sm" style={{ margin: 0 }}>
                    {t('flashcards.card_preview_empty')}
                </p>
            ) : (
                <>
                    <h3 className="text-muted text-xs" style={{ margin: 0, textTransform: 'uppercase' }}>
                        {t('flashcards.card_preview_front')}
                    </h3>
                    <div className="card" style={face}>
                        <FlashcardFace card={card} deckKind={deckKind} revealed={false} cardStyle={cardStyle} />
                    </div>
                    <h3 className="text-muted text-xs" style={{ margin: 0, textTransform: 'uppercase' }}>
                        {t('flashcards.card_preview_back')}
                    </h3>
                    <div className="card" style={face}>
                        <FlashcardFace card={card} deckKind={deckKind} revealed cardStyle={cardStyle} />
                    </div>
                </>
            )}
            <p className="text-muted text-xs" style={{ margin: 0 }}>
                {t('flashcards.card_preview_hint')}
            </p>
        </aside>
    );
}
