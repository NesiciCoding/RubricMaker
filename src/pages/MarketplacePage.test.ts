import { describe, it, expect } from 'vitest';
import { filterAndSortListings } from '../utils/marketplaceListings';
import type { MarketplaceListing } from '../types';

function listing(overrides: Partial<MarketplaceListing>): MarketplaceListing {
    return {
        id: 'x',
        schoolId: 's',
        publishedBy: 'u',
        kind: 'rubric',
        snapshot: {} as MarketplaceListing['snapshot'],
        name: 'n',
        upvoteCount: 0,
        createdAt: '2024-01-01T00:00:00.000Z',
        updatedAt: '2024-01-01T00:00:00.000Z',
        ...overrides,
    };
}

describe('filterAndSortListings', () => {
    const listings = [
        listing({ id: 'a', subject: 'Math', upvoteCount: 1, createdAt: '2024-01-01T00:00:00.000Z' }),
        listing({ id: 'b', subject: 'Science', upvoteCount: 5, createdAt: '2024-03-01T00:00:00.000Z' }),
        listing({ id: 'c', subject: 'Math', upvoteCount: 2, createdAt: '2024-02-01T00:00:00.000Z' }),
    ];

    it('filters by subject', () => {
        const result = filterAndSortListings(listings, 'Math', 'newest');
        expect(result.map((l) => l.id)).toEqual(['c', 'a']);
    });

    it('sorts by newest when no filter applied', () => {
        const result = filterAndSortListings(listings, 'all', 'newest');
        expect(result.map((l) => l.id)).toEqual(['b', 'c', 'a']);
    });

    it('sorts by upvote count', () => {
        const result = filterAndSortListings(listings, 'all', 'upvotes');
        expect(result.map((l) => l.id)).toEqual(['b', 'c', 'a']);
    });

    it('filters by kind', () => {
        const mixed = [
            listing({ id: 'r1', kind: 'rubric' }),
            listing({ id: 't1', kind: 'test' }),
            listing({ id: 'd1', kind: 'deck' }),
            listing({ id: 'q1', kind: 'questionBankItem' }),
        ];
        expect(filterAndSortListings(mixed, 'all', 'newest', 'test').map((l) => l.id)).toEqual(['t1']);
        expect(filterAndSortListings(mixed, 'all', 'newest', 'questionBankItem').map((l) => l.id)).toEqual(['q1']);
        expect(
            filterAndSortListings(mixed, 'all', 'newest', 'all')
                .map((l) => l.id)
                .sort()
        ).toEqual(['d1', 'q1', 'r1', 't1']);
    });
});
