import { describe, it, expect } from 'vitest';
import { buildIcs, collectAssignmentIcsEvents, dedupeIcsEvents } from './icsExport';

describe('buildIcs', () => {
    it('emits a VCALENDAR with one VEVENT per input event', () => {
        const ics = buildIcs([
            { uid: 'essay-1', title: 'Argumentative Essay', dueDate: '2026-07-01T12:00:00.000Z' },
            { uid: 'essay-2', title: 'Narrative Essay', dueDate: '2026-07-05T12:00:00.000Z' },
        ]);
        expect(ics).toContain('BEGIN:VCALENDAR');
        expect(ics).toContain('END:VCALENDAR');
        expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
        expect(ics).toContain('UID:essay-1');
        expect(ics).toContain('DTSTART:20260701T120000Z');
        expect(ics).toContain('SUMMARY:Argumentative Essay');
    });

    it('strips newlines from titles so they cannot break the SUMMARY line', () => {
        const ics = buildIcs([{ uid: 'x', title: 'Line1\nLine2', dueDate: '2026-07-01T00:00:00.000Z' }]);
        expect(ics).toContain('SUMMARY:Line1 Line2');
    });

    it('escapes commas, semicolons, and backslashes per RFC 5545', () => {
        const ics = buildIcs([
            { uid: 'x', title: 'Essay 1, draft 2; final\\copy', dueDate: '2026-07-01T00:00:00.000Z' },
        ]);
        expect(ics).toContain('SUMMARY:Essay 1\\, draft 2\\; final\\\\copy');
    });

    it('deduplicates events that share a UID', () => {
        const events = dedupeIcsEvents([
            { uid: 'essay-1@rubricmaker', title: 'Essay', dueDate: '2026-07-01T12:00:00.000Z' },
            { uid: 'essay-1@rubricmaker', title: 'Essay duplicate', dueDate: '2026-07-01T12:00:00.000Z' },
            { uid: 'essay-2@rubricmaker', title: 'Other', dueDate: '2026-07-02T12:00:00.000Z' },
        ]);
        expect(events.map((e) => e.uid)).toEqual(['essay-1@rubricmaker', 'essay-2@rubricmaker']);
        expect(buildIcs(events).match(/BEGIN:VEVENT/g)).toHaveLength(2);
    });
});

describe('collectAssignmentIcsEvents', () => {
    it('includes test deadlines and opening events and collapses duplicate student rows', () => {
        const events = collectAssignmentIcsEvents(
            [
                {
                    kind: 'test',
                    key: 'test-1',
                    title: 'Unit Test',
                    opensAt: '2026-06-01T08:00:00.000Z',
                    expiresAt: '2026-06-05T12:00:00.000Z',
                },
                {
                    kind: 'test',
                    key: 'test-1',
                    title: 'Unit Test',
                    opensAt: '2026-06-01T08:00:00.000Z',
                    expiresAt: '2026-06-05T12:00:00.000Z',
                },
                {
                    kind: 'essay',
                    key: 'essay-1',
                    title: 'Argumentative Essay',
                    opensAt: '2026-06-02T08:00:00.000Z',
                    expiresAt: '2026-06-07T12:00:00.000Z',
                },
            ],
            { opens: (title) => `${title} (opens)` }
        );
        expect(events).toHaveLength(4);
        expect(events.map((e) => e.dueDate)).toEqual([
            '2026-06-05T12:00:00.000Z',
            '2026-06-01T08:00:00.000Z',
            '2026-06-07T12:00:00.000Z',
            '2026-06-02T08:00:00.000Z',
        ]);
        const ics = buildIcs(events);
        expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(4);
        expect(ics).toContain('DTSTART:20260601T080000Z');
        expect(ics).toContain('DTSTART:20260605T120000Z');
        expect(ics).toContain('SUMMARY:Unit Test');
        expect(ics).toContain('SUMMARY:Unit Test (opens)');
        expect(ics).toContain('SUMMARY:Argumentative Essay');
    });

    it('keeps distinct windows for the same test and ignores invalid dates', () => {
        const events = collectAssignmentIcsEvents(
            [
                { kind: 'test', key: 't1', title: 'Quiz', expiresAt: '2026-06-05T12:00:00.000Z' },
                { kind: 'test', key: 't1', title: 'Quiz', expiresAt: '2026-06-06T12:00:00.000Z' },
                { kind: 'test', key: 't1', title: 'Quiz', expiresAt: 'not-a-date' },
            ],
            { opens: (title) => title }
        );
        expect(events).toHaveLength(2);
        expect(new Set(events.map((e) => e.uid)).size).toBe(2);
    });
});
