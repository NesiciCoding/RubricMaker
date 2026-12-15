export const LIBRARY_TABS = ['comments', 'questions', 'attachments'] as const;
export type LibraryTab = (typeof LIBRARY_TABS)[number];

export function libraryPath(tab: LibraryTab = 'comments', query: Record<string, string> = {}): string {
    const params = new URLSearchParams(tab === 'comments' ? {} : { tab });
    for (const [key, value] of Object.entries(query)) if (value) params.set(key, value);
    const search = params.toString();
    return search ? `/library?${search}` : '/library';
}
