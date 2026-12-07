import RichContent from '../Editor/RichContent';
import type { FlashcardCard, FlashcardDeck, FlashcardStyle } from '../../types';
import { DEFAULT_FLASHCARD_STYLE } from '../../data/flashcardStyles';
import { flashcardFaceStyles } from '../../utils/flashcardStyle';

export interface FlashcardFaceProps {
    card: FlashcardCard;
    deckKind: FlashcardDeck['deckKind'];
    /** Show the back and example under the front, as after "Show answer". */
    revealed: boolean;
    /** The deck's resolved card style; the card frame around the face applies its surface. */
    cardStyle?: FlashcardStyle;
}

// A formatted side keeps its own left alignment (lists, several paragraphs) inside the centred card.
const richBlock = { display: 'inline-block', maxWidth: '100%', textAlign: 'start' } as const;

/** What a card shows in practice mode: the front and, once revealed, the back and example. */
export default function FlashcardFace({
    card,
    deckKind,
    revealed,
    cardStyle = DEFAULT_FLASHCARD_STYLE,
}: FlashcardFaceProps) {
    const styles = flashcardFaceStyles(cardStyle);
    // Phonetic / part of speech are vocabulary concepts; grammar decks never show them,
    // even if a card retains the fields from before its deck was switched to grammar.
    const meta = deckKind !== 'grammar' ? [card.phonetic, card.partOfSpeech].filter(Boolean).join(' · ') : '';
    return (
        <>
            <div data-testid="study-card-front" style={{ ...styles.front, fontWeight: 700, overflowWrap: 'anywhere' }}>
                {card.frontHtml ? (
                    <div style={richBlock}>
                        <RichContent html={card.frontHtml} />
                    </div>
                ) : (
                    card.front
                )}
            </div>
            {meta && <div style={{ marginTop: 6, fontSize: '0.9rem', ...styles.muted }}>{meta}</div>}
            {revealed && (
                <>
                    <hr style={{ border: 'none', borderTop: '1px solid', ...styles.divider, margin: '20px 0' }} />
                    <div data-testid="study-card-back" style={{ ...styles.back, overflowWrap: 'anywhere' }}>
                        {card.backHtml ? (
                            <div style={richBlock}>
                                <RichContent html={card.backHtml} />
                            </div>
                        ) : (
                            card.back
                        )}
                    </div>
                    {card.example && (
                        <div
                            style={{
                                marginTop: 12,
                                fontSize: '0.85rem',
                                ...styles.muted,
                                fontStyle: 'italic',
                            }}
                        >
                            {card.example}
                        </div>
                    )}
                </>
            )}
        </>
    );
}
