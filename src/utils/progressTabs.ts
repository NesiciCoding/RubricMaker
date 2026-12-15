export const PROGRESS_TABS = ['cefr', 'grammar', 'vocabulary'] as const;
export type ProgressTab = (typeof PROGRESS_TABS)[number];

export function progressPath(tab: ProgressTab = 'cefr'): string {
    return tab === 'cefr' ? '/progress' : `/progress?tab=${tab}`;
}
