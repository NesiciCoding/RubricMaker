export const DOCS_SECTION_IDS = [
    'route-map',
    'getting-started',
    'rubrics',
    'grading',
    'cefr',
    'essays',
    'live-writing',
    'analytics',
    'data',
] as const;

export type DocsSectionId = (typeof DOCS_SECTION_IDS)[number];

export const DEFAULT_DOCS_SECTION: DocsSectionId = 'getting-started';

export function isDocsSectionId(value: string | null | undefined): value is DocsSectionId {
    return !!value && (DOCS_SECTION_IDS as readonly string[]).includes(value);
}

// First match wins, so a page nested under a broader prefix (a test's grading queue under /tests) comes first.
const SECTION_BY_PATH: [RegExp, DocsSectionId][] = [
    [/^\/rubrics\/[^/]+\/(self-assess|speaking)\//, 'cefr'],
    [/^\/rubrics\/[^/]+\/peer-analytics$/, 'analytics'],
    [/^\/rubrics\/[^/]+\/(grade|peer-review|compare)(\/|$)/, 'grading'],
    [/^\/(to-grade|grade-comparative)(\/|$)/, 'grading'],
    [/^\/tests\/[^/]+\/(grade|results|scores)(\/|$)/, 'grading'],
    [/^\/(rubrics|tests|marketplace)(\/|$)/, 'rubrics'],
    [/^\/(comments|question-bank|messages|notifications|moderation|portal|attachments)(\/|$)/, 'grading'],
    [/^\/students\/[^/]+\/(cefr-overview|learning-path|grammar-overview)$/, 'cefr'],
    [/^\/(cefr-overview|grammar-overview|speaking|flashcards|news-flashes)(\/|$)/, 'cefr'],
    [/^\/(students)?(\/|$)/, 'getting-started'],
    [/^\/essays(\/|$)/, 'essays'],
    [/^\/live(\/|$)/, 'live-writing'],
    [/^\/(statistics|activity-dashboard|export|vocabulary|peer-analytics)(\/|$)/, 'analytics'],
    [/^\/(settings|admin)(\/|$)/, 'data'],
];

/** The docs section that explains the page at `pathname`, or null when none does (the docs page itself, privacy, unknown routes). */
export function docsSectionForPath(pathname: string): DocsSectionId | null {
    return SECTION_BY_PATH.find(([pattern]) => pattern.test(pathname))?.[1] ?? null;
}

export function docsHref(section: DocsSectionId | null): string {
    return section && section !== DEFAULT_DOCS_SECTION ? `/docs?section=${section}` : '/docs';
}
