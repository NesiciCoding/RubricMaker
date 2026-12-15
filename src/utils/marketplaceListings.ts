import type { CefrLevel, MarketplaceListing, MarketplaceListingKind } from '../types';

export function filterAndSortListings(
    listings: MarketplaceListing[],
    subjectFilter: string,
    sortBy: 'newest' | 'upvotes',
    kindFilter: MarketplaceListingKind | 'all' = 'all',
    cefrFilter: CefrLevel | 'all' = 'all'
): MarketplaceListing[] {
    const filtered = listings
        .filter((l) => kindFilter === 'all' || l.kind === kindFilter)
        .filter((l) => subjectFilter === 'all' || l.subject === subjectFilter)
        .filter((l) => cefrFilter === 'all' || (l.cefrLevels?.includes(cefrFilter) ?? false));
    return [...filtered].sort((a, b) =>
        sortBy === 'upvotes'
            ? b.upvoteCount - a.upvoteCount
            : new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
}
