/** Ids of the Settings → Teaching cards that other pages link straight to. */
export const SETTINGS_SECTION_IDS = {
    standards: 'settings-standards',
    gradeScales: 'settings-grade-scales',
    exportTemplates: 'settings-export-templates',
} as const;

/** Settings → Teaching, scrolled to one of its cards. */
export function teachingSettingsPath(section: keyof typeof SETTINGS_SECTION_IDS): string {
    return `/settings?tab=teaching#${SETTINGS_SECTION_IDS[section]}`;
}

/** Where every "add a Common Standards Project key" prompt sends the teacher. */
export const STANDARDS_KEY_SETTINGS_PATH = teachingSettingsPath('standards');
