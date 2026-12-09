export const STUDENT_TABS = ['profile', 'cefr', 'path', 'grammar'] as const;
export type StudentTab = (typeof STUDENT_TABS)[number];

export function parseStudentTab(value: string | null): StudentTab {
    return STUDENT_TABS.find((tab) => tab === value) ?? 'profile';
}

export function studentTabPath(studentId: string, tab: StudentTab = 'profile'): string {
    return tab === 'profile' ? `/students/${studentId}` : `/students/${studentId}?tab=${tab}`;
}
