import { describe, it, expect } from 'vitest';
import { isNewsFlashVisibleToStudent } from '../newsFlashVisibility';
import type { NewsFlash } from '../../types';

const NOW = Date.parse('2026-12-17T12:00:00.000Z');

const flash = (overrides: Partial<NewsFlash> = {}): NewsFlash => ({
    id: 'f1',
    title: 'Flash',
    summary: '',
    kind: 'article',
    tags: [],
    createdAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
});

const student = { classId: 'c1' };

describe('isNewsFlashVisibleToStudent', () => {
    it('shows an unscheduled, unexpired, untargeted flash', () => {
        expect(isNewsFlashVisibleToStudent(flash(), student, NOW)).toBe(true);
    });

    it('hides a flash before publishAt and shows it at and after publishAt', () => {
        expect(isNewsFlashVisibleToStudent(flash({ publishAt: '2026-12-18T00:00:00.000Z' }), student, NOW)).toBe(false);
        expect(isNewsFlashVisibleToStudent(flash({ publishAt: '2026-12-17T12:00:00.000Z' }), student, NOW)).toBe(true);
        expect(isNewsFlashVisibleToStudent(flash({ publishAt: '2026-12-16T00:00:00.000Z' }), student, NOW)).toBe(true);
    });

    it('hides a flash at and after expiresAt and keeps it before', () => {
        expect(isNewsFlashVisibleToStudent(flash({ expiresAt: '2026-12-17T12:00:00.000Z' }), student, NOW)).toBe(false);
        expect(isNewsFlashVisibleToStudent(flash({ expiresAt: '2026-12-17T11:59:59.000Z' }), student, NOW)).toBe(false);
        expect(isNewsFlashVisibleToStudent(flash({ expiresAt: '2026-12-17T12:00:01.000Z' }), student, NOW)).toBe(true);
    });

    it('shows targeted flashes only to students in one of the targeted classes', () => {
        expect(isNewsFlashVisibleToStudent(flash({ classIds: ['c1', 'c2'] }), student, NOW)).toBe(true);
        expect(isNewsFlashVisibleToStudent(flash({ classIds: ['c2'] }), student, NOW)).toBe(false);
        expect(isNewsFlashVisibleToStudent(flash({ classIds: [] }), student, NOW)).toBe(true);
        expect(isNewsFlashVisibleToStudent(flash({ classIds: ['c1'] }), { classId: '' }, NOW)).toBe(false);
    });

    it('ignores malformed schedule timestamps', () => {
        expect(
            isNewsFlashVisibleToStudent(flash({ publishAt: 'not-a-date', expiresAt: 'also-bad' }), student, NOW)
        ).toBe(true);
    });
});
