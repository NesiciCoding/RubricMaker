import { describe, it, expect } from 'vitest';
import { parseStudentTab, studentTabPath } from './studentTabs';

describe('studentTabs', () => {
    it('falls back to the profile tab for a missing or unknown value', () => {
        expect(parseStudentTab(null)).toBe('profile');
        expect(parseStudentTab('nonsense')).toBe('profile');
    });

    it('parses every known tab', () => {
        expect(parseStudentTab('cefr')).toBe('cefr');
        expect(parseStudentTab('path')).toBe('path');
        expect(parseStudentTab('grammar')).toBe('grammar');
    });

    it('builds a clean profile path and tab paths with ?tab=', () => {
        expect(studentTabPath('s1')).toBe('/students/s1');
        expect(studentTabPath('s1', 'profile')).toBe('/students/s1');
        expect(studentTabPath('s1', 'cefr')).toBe('/students/s1?tab=cefr');
        expect(studentTabPath('s1', 'path')).toBe('/students/s1?tab=path');
        expect(studentTabPath('s1', 'grammar')).toBe('/students/s1?tab=grammar');
    });
});
