import { describe, expect, it } from 'vitest';
import type { FlashcardCard, FlashcardDeck, LinkedFrameworkDescriptor } from '../types';
import { grammarItemToFrameworkDescriptor } from '../data/grammarStandards';
import { getLinkedGrammarIds, withLegacyGrammarChips } from './grammarLinks';
import {
    addCardCefrDescriptor,
    addCardFrameworkDescriptor,
    addCardStandard,
    cardTagCount,
    normalizeCardTags,
    normalizeDeckTags,
    removeCardCefrDescriptor,
    removeCardFrameworkDescriptor,
    removeCardStandard,
} from './flashcardTags';

const card = (extra: Partial<FlashcardCard> = {}): FlashcardCard => ({ id: 'c1', front: 'go', back: 'went', ...extra });
const grammar = (id: string) => grammarItemToFrameworkDescriptor(id)!;
const ib: LinkedFrameworkDescriptor = {
    descriptorId: 'ib-thinker',
    framework: 'ib',
    categoryId: 'learner-profile',
    categoryLabelEn: 'IB',
    categoryLabelNl: 'IB',
    categoryColor: '#123456',
    descriptionEn: 'Thinker',
    descriptionNl: 'Denker',
};
const standard = { guid: 's1', description: 'Use verbs', standardSetTitle: 'G5', jurisdictionTitle: 'CCSS' };
const canDo = {
    descriptorId: 'cd1',
    level: 'A2' as const,
    skill: 'writing' as const,
    descriptionEn: 'x',
    descriptionNl: 'y',
};

describe('flashcard tags', () => {
    it('carries a card from the old grammar dropdown over to a grammar chip, keeping the legacy id in step', () => {
        const legacy = card({ linkedGrammarItemId: 'gr-past-simple-irregular' });
        const normalized = normalizeCardTags(legacy);
        expect(normalized.frameworkDescriptors).toEqual([grammar('gr-past-simple-irregular')]);
        expect(normalized.linkedGrammarItemIds).toEqual(['gr-past-simple-irregular']);
        expect(normalized.linkedGrammarItemId).toBe('gr-past-simple-irregular');
        expect(normalizeCardTags(normalized)).toBe(normalized);
    });

    it('resolves a retired grammar id to its current chip', () => {
        const normalized = normalizeCardTags(card({ linkedGrammarItemId: 'gr-past-simple-negative-question' }));
        expect(getLinkedGrammarIds(normalized)).toEqual(['gr-past-simple-negative']);
    });

    it('leaves untagged cards, unknown ids and already-chipped cards untouched', () => {
        const plain = card();
        const unknown = card({ linkedGrammarItemId: 'gr-does-not-exist' });
        const chipped = addCardFrameworkDescriptor(card(), grammar('gr-past-simple-irregular'));
        expect(normalizeCardTags(plain)).toBe(plain);
        expect(normalizeCardTags(unknown)).toBe(unknown);
        expect(normalizeCardTags(chipped)).toBe(chipped);
    });

    it('returns the deck itself when no card needs carrying over, and a new deck otherwise', () => {
        const deck: FlashcardDeck = { id: 'd1', name: 'D', cards: [card()], createdAt: '2026-01-01' };
        expect(normalizeDeckTags(deck)).toBe(deck);
        const legacyDeck = {
            ...deck,
            cards: [card(), card({ id: 'c2', linkedGrammarItemId: 'gr-past-simple-irregular' })],
        };
        const normalized = normalizeDeckTags(legacyDeck);
        expect(normalized).not.toBe(legacyDeck);
        expect(normalized.cards[0]).toBe(legacyDeck.cards[0]);
        expect(normalized.cards[1].frameworkDescriptors).toHaveLength(1);
    });

    it('keeps several grammar points per card, derived from the chips, alongside other frameworks', () => {
        let tagged = addCardFrameworkDescriptor(card(), grammar('gr-past-simple-irregular'));
        tagged = addCardFrameworkDescriptor(tagged, ib);
        tagged = addCardFrameworkDescriptor(tagged, grammar('gr-present-simple-affirmative'));
        expect(addCardFrameworkDescriptor(tagged, ib)).toBe(tagged);
        expect(tagged.linkedGrammarItemIds).toEqual(['gr-past-simple-irregular', 'gr-present-simple-affirmative']);
        expect(tagged.linkedGrammarItemId).toBe('gr-past-simple-irregular');

        const fewer = removeCardFrameworkDescriptor(tagged, 'gr-past-simple-irregular');
        expect(fewer.linkedGrammarItemIds).toEqual(['gr-present-simple-affirmative']);
        expect(fewer.linkedGrammarItemId).toBe('gr-present-simple-affirmative');
        const none = removeCardFrameworkDescriptor(
            removeCardFrameworkDescriptor(fewer, 'ib-thinker'),
            'gr-present-simple-affirmative'
        );
        expect(none.frameworkDescriptors).toBeUndefined();
        expect(getLinkedGrammarIds(none)).toEqual([]);
        expect(withLegacyGrammarChips(none)).toEqual([]);
    });

    it('removing a carried-over legacy chip sticks', () => {
        const legacy = card({ linkedGrammarItemId: 'gr-past-simple-irregular' });
        const removed = removeCardFrameworkDescriptor(legacy, 'gr-past-simple-irregular');
        expect(getLinkedGrammarIds(removed)).toEqual([]);
        expect(cardTagCount(removed)).toBe(0);
    });

    it('adds standards and CEFR Can-Dos once each, and clears the field when the last one goes', () => {
        const tagged = addCardCefrDescriptor(addCardStandard(card(), standard), canDo);
        expect(addCardStandard(tagged, standard)).toBe(tagged);
        expect(addCardCefrDescriptor(tagged, canDo)).toBe(tagged);
        expect(cardTagCount(tagged)).toBe(2);
        const cleared = removeCardCefrDescriptor(removeCardStandard(tagged, 0), 'cd1');
        expect(cleared.linkedStandards).toBeUndefined();
        expect(cleared.linkedCefrDescriptors).toBeUndefined();
        expect(cardTagCount(cleared)).toBe(0);
    });

    it('counts a legacy grammar id as a tag before it is carried over', () => {
        expect(cardTagCount(card({ linkedGrammarItemId: 'gr-past-simple-irregular' }))).toBe(1);
    });
});
