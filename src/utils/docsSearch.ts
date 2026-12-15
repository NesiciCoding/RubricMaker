const COMBINING_MARKS = /\p{M}/gu;

interface Folded {
    text: string;
    /** offsets[i] is the index in the original string of the character that produced folded character i. */
    offsets: number[];
}

/** Lower-cases and strips accents so "resultats" finds "Résultats", keeping a map back to the original offsets. */
function fold(text: string): Folded {
    let folded = '';
    const offsets: number[] = [];
    let index = 0;
    for (const char of text) {
        const replacement = char.normalize('NFD').replace(COMBINING_MARKS, '').toLowerCase();
        for (const unit of replacement) {
            folded += unit;
            for (let i = 0; i < unit.length; i++) offsets.push(index);
        }
        index += char.length;
    }
    offsets.push(index);
    return { text: folded, offsets };
}

export function normalizeDocsQuery(query: string): string {
    return fold(query.trim().replace(/\s+/g, ' ')).text;
}

export function countDocsMatches(text: string, normalizedQuery: string): number {
    return findDocsMatchRanges(text, normalizedQuery).length;
}

/** Non-overlapping [start, end) ranges of the query in `text`, in original-string offsets. */
export function findDocsMatchRanges(text: string, normalizedQuery: string): [number, number][] {
    if (!normalizedQuery) return [];
    const { text: haystack, offsets } = fold(text);
    const ranges: [number, number][] = [];
    let at = haystack.indexOf(normalizedQuery);
    while (at !== -1) {
        const end = at + normalizedQuery.length;
        ranges.push([offsets[at], offsets[end]]);
        at = haystack.indexOf(normalizedQuery, end);
    }
    return ranges;
}
