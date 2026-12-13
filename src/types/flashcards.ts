import type { CefrLevel, LinkedCefrDescriptor, LinkedFrameworkDescriptor } from './cefr';

import type { LinkedStandard } from './rubric';

export interface FlashcardCard {
    id: string;
    /** The front as plain text — always set, also for a formatted card (search, insights and question generation read it). */
    front: string;
    back: string;
    /** The front as sanitised-on-render TipTap HTML, set only when the rich editor added formatting. */
    frontHtml?: string;
    backHtml?: string;
    example?: string;
    /** Pronunciation respelling or IPA, e.g. "/əˈbandən/" — surfaced in the study view (vocabulary decks). */
    phonetic?: string;
    /** Part of speech, e.g. "noun", "verb (irregular)" — surfaced in the study view (vocabulary decks). */
    partOfSpeech?: string;
    cefrLevel?: CefrLevel;
    /** Academic standards linked through the "Link standard" picker. */
    linkedStandards?: LinkedStandard[];
    /** CEFR Can-Do descriptors linked through the "Link CEFR / framework" picker. */
    linkedCefrDescriptors?: LinkedCefrDescriptor[];
    /** Grammar, IB, Bloom's and SLO chips from the same picker; the grammar chips are the source of the grammar ids. */
    frameworkDescriptors?: LinkedFrameworkDescriptor[];
    /** Every GrammarItem.id the card practises, derived from the grammar chips (see `withGrammarIds`). */
    linkedGrammarItemIds?: string[];
    /**
     * The first of `linkedGrammarItemIds`. Cards from before multi-tagging carry only this, set by the
     * old per-card grammar dropdown; `getLinkedGrammarIds` still reads it.
     */
    linkedGrammarItemId?: string;
}

export type FlashcardStylePresetId = 'classic' | 'index-card' | 'chalkboard' | 'bold' | 'storybook' | 'night';

/** A vendored font family (public/fonts) or a system stack; 'theme' follows the app's UI font. */
export type FlashcardStyleFont =
    | 'theme'
    | 'Inter'
    | 'Nunito'
    | 'Lato'
    | 'Bricolage Grotesque'
    | 'Playfair Display'
    | 'Special Elite'
    | 'Courier Prime'
    | 'Georgia';

/** How a deck's cards look in practice mode. Every field is set: a style is a preset, perhaps adjusted. */
export interface FlashcardStyle {
    /** The preset this style started from, kept after adjustments so the picker can mark it as edited. */
    presetId: FlashcardStylePresetId;
    /** Hex colours; absent = the app theme's card colours, so the card follows light and dark mode. */
    colors?: { background: string; text: string; accent: string };
    font: FlashcardStyleFont;
    textSize: 'small' | 'medium' | 'large';
    align: 'center' | 'start';
    corners: 'square' | 'rounded' | 'round';
    border: 'none' | 'thin' | 'thick';
    pattern: 'none' | 'lines' | 'grid' | 'dots';
    /** Set when the style was applied from one of the teacher's saved styles; the deck keeps its own copy. */
    savedStyleId?: string;
}

/** A card style a teacher saved under a name of their own. */
export interface SavedFlashcardStyle {
    id: string;
    name: string;
    style: FlashcardStyle;
}

export interface FlashcardDeck {
    id: string;
    name: string;
    description?: string;
    cards: FlashcardCard[];
    /** Card look in practice mode; absent = the classic preset. */
    cardStyle?: FlashcardStyle;
    createdAt: string;
    updatedAt?: string;
    /** 'vocabulary' (default when unset, for back-compat) or 'grammar' — controls copy framing and grammar-recommendation matching. */
    deckKind?: 'vocabulary' | 'grammar';
    /**
     * Set on a deck a student authored in their portal (Phase 41.4). Teacher decks leave this
     * unset. Private to the student unless `sharedWithTeacher` is true — teacher deck lists filter
     * these out. In Supabase this maps to the `flashcard_decks.student_id` column.
     */
    ownerStudentId?: string;
    /** A student-owned deck the student pushed to their teacher's library (Phase 41.4). */
    sharedWithTeacher?: boolean;
    /** Folder this deck is filed under in the teacher's Flashcards list; undefined = full list. */
    folderId?: string;
}

/** One row per assigned student, keyed `${deckId}:${studentId}` (same composite pattern as EssayAssignment) */
export interface FlashcardAssignment {
    deckId: string;
    studentId: string;
    /** Denormalized from FlashcardDeck.name so the portal list renders without reading `flashcard_decks` */
    deckName: string;
    cardCount: number;
    createdAt: string;
}

/** Serialized ts-fsrs Card — dates as ISO strings so the whole record round-trips through JSON/jsonb */
export interface FlashcardCardState {
    due: string;
    stability: number;
    difficulty: number;
    /** Only on records written before ts-fsrs 6, which dropped the field; never read. */
    elapsed_days?: number;
    scheduled_days: number;
    learning_steps: number;
    reps: number;
    lapses: number;
    state: number;
    last_review?: string;
}

/** A student's spaced-repetition state for one deck: one row per (deck, student) */
export interface FlashcardReview {
    /** `${deckId}:${studentId}` */
    id: string;
    deckId: string;
    studentId: string;
    cardStates: Record<string, FlashcardCardState>;
    updatedAt: string;
}
