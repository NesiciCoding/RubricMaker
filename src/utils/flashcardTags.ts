import type {
    FlashcardCard,
    FlashcardDeck,
    LinkedCefrDescriptor,
    LinkedFrameworkDescriptor,
    LinkedStandard,
} from '../types';
import { withGrammarIds, withLegacyGrammarChips } from './grammarLinks';

/**
 * A card tagged with the retired per-card grammar dropdown, carried over to the "Link CEFR /
 * framework" grammar chips. Returns the card itself when there is nothing to carry over.
 */
export function normalizeCardTags(card: FlashcardCard): FlashcardCard {
    const chips = withLegacyGrammarChips(card);
    if (chips.length === (card.frameworkDescriptors?.length ?? 0)) return card;
    return withGrammarIds(card, chips);
}

/** `normalizeCardTags` for every card; the deck itself when no card changed. */
export function normalizeDeckTags(deck: FlashcardDeck): FlashcardDeck {
    let changed = false;
    const cards = deck.cards.map((card) => {
        const next = normalizeCardTags(card);
        if (next !== card) changed = true;
        return next;
    });
    return changed ? { ...deck, cards } : deck;
}

export function cardTagCount(card: FlashcardCard): number {
    return (
        (card.linkedStandards?.length ?? 0) +
        (card.linkedCefrDescriptors?.length ?? 0) +
        withLegacyGrammarChips(card).length
    );
}

export function addCardStandard(card: FlashcardCard, standard: LinkedStandard): FlashcardCard {
    const standards = card.linkedStandards ?? [];
    if (standards.some((s) => s.guid === standard.guid)) return card;
    return { ...card, linkedStandards: [...standards, standard] };
}

export function removeCardStandard(card: FlashcardCard, index: number): FlashcardCard {
    const standards = (card.linkedStandards ?? []).filter((_, i) => i !== index);
    return { ...card, linkedStandards: standards.length > 0 ? standards : undefined };
}

export function addCardCefrDescriptor(card: FlashcardCard, descriptor: LinkedCefrDescriptor): FlashcardCard {
    const descriptors = card.linkedCefrDescriptors ?? [];
    if (descriptors.some((d) => d.descriptorId === descriptor.descriptorId)) return card;
    return { ...card, linkedCefrDescriptors: [...descriptors, descriptor] };
}

export function removeCardCefrDescriptor(card: FlashcardCard, descriptorId: string): FlashcardCard {
    const descriptors = (card.linkedCefrDescriptors ?? []).filter((d) => d.descriptorId !== descriptorId);
    return { ...card, linkedCefrDescriptors: descriptors.length > 0 ? descriptors : undefined };
}

export function addCardFrameworkDescriptor(card: FlashcardCard, descriptor: LinkedFrameworkDescriptor): FlashcardCard {
    const chips = withLegacyGrammarChips(card);
    if (chips.some((d) => d.descriptorId === descriptor.descriptorId)) return card;
    return withGrammarIds(card, [...chips, descriptor]);
}

export function removeCardFrameworkDescriptor(card: FlashcardCard, descriptorId: string): FlashcardCard {
    const chips = withLegacyGrammarChips(card).filter((d) => d.descriptorId !== descriptorId);
    const next = withGrammarIds(card, chips);
    return chips.length > 0 ? next : { ...next, frameworkDescriptors: undefined };
}
