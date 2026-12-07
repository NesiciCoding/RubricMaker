import { describe, expect, it } from 'vitest';
import { isAssignmentNotYetOpen, isAssignmentWindowInvalid } from './assignmentWindow';

const now = new Date('2026-03-02T08:00:00.000Z');

describe('isAssignmentNotYetOpen', () => {
    it('treats a missing start time as open', () => {
        expect(isAssignmentNotYetOpen(undefined, now)).toBe(false);
        expect(isAssignmentNotYetOpen(null, now)).toBe(false);
        expect(isAssignmentNotYetOpen('', now)).toBe(false);
    });

    it('is locked before the start time and open from it onwards', () => {
        expect(isAssignmentNotYetOpen('2026-03-02T08:00:00.001Z', now)).toBe(true);
        expect(isAssignmentNotYetOpen('2026-03-02T08:00:00.000Z', now)).toBe(false);
        expect(isAssignmentNotYetOpen('2026-03-01T08:00:00.000Z', now)).toBe(false);
    });

    it('does not lock an assignment on an unreadable start time', () => {
        expect(isAssignmentNotYetOpen('not a date', now)).toBe(false);
    });
});

describe('isAssignmentWindowInvalid', () => {
    it('accepts a window with either end missing', () => {
        expect(isAssignmentWindowInvalid(undefined, '2026-03-02T09:00:00Z')).toBe(false);
        expect(isAssignmentWindowInvalid('2026-03-02T09:00:00Z', undefined)).toBe(false);
    });

    it('rejects a deadline at or before the start time', () => {
        expect(isAssignmentWindowInvalid('2026-03-02T09:00:00Z', '2026-03-02T09:00:00Z')).toBe(true);
        expect(isAssignmentWindowInvalid('2026-03-02T09:00:00Z', '2026-03-02T08:00:00Z')).toBe(true);
        expect(isAssignmentWindowInvalid('2026-03-02T09:00:00Z', '2026-03-02T10:00:00Z')).toBe(false);
    });
});
