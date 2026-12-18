import { describe, it, expect } from 'vitest';
import type { Attachment, Class, Rubric, Student } from '../types';
import { attachmentsForActiveClasses } from './offlineFileScope';

const file = (id: string, link: Partial<Attachment>): Attachment => ({
    id,
    name: `${id}.pdf`,
    mimeType: 'application/pdf',
    dataUrl: '',
    size: 1,
    addedAt: '2026-01-01T00:00:00.000Z',
    ...link,
});

const classes: Class[] = [
    { id: 'c1', name: '3A', rubricIds: ['r1'] },
    { id: 'c2', name: '3B', rubricIds: ['r2'] },
];
const students: Student[] = [
    { id: 's1', name: 'Ann', classId: 'c1' },
    { id: 's2', name: 'Bo', classId: 'c2' },
    { id: 's3', name: 'Cy', classId: 'c1', archivedAt: '2026-02-01T00:00:00.000Z' },
    { id: 's4', name: 'Student 4', classId: 'c1', anonymizedAt: '2026-02-01T00:00:00.000Z' },
];
const rubrics = [
    { id: 'r1', name: 'Essay' },
    { id: 'r2', name: 'Talk' },
    { id: 'r3', name: 'Old', archivedAt: '2026-01-01T00:00:00.000Z' },
] as Rubric[];
const attachments = [
    file('s1-work', { studentId: 's1', rubricId: 'r2' }),
    file('s2-work', { studentId: 's2' }),
    file('s3-work', { studentId: 's3' }),
    file('s4-work', { studentId: 's4' }),
    file('r1-model', { rubricId: 'r1' }),
    file('r2-model', { rubricId: 'r2' }),
    file('r3-model', { rubricId: 'r3' }),
    file('library', {}),
];

const ids = (list: Attachment[]) => list.map((a) => a.id);

describe('attachmentsForActiveClasses', () => {
    it("takes the active class's current students and its linked rubrics", () => {
        const scoped = attachmentsForActiveClasses({ attachments, students, classes, rubrics, activeClassId: 'c1' });
        expect(ids(scoped)).toEqual(['s1-work', 'r1-model']);
    });

    it('takes every class when no class is active, or the active one no longer exists', () => {
        const all = ['s1-work', 's2-work', 'r1-model', 'r2-model'];
        expect(ids(attachmentsForActiveClasses({ attachments, students, classes, rubrics }))).toEqual(all);
        expect(
            ids(attachmentsForActiveClasses({ attachments, students, classes, rubrics, activeClassId: 'gone' }))
        ).toEqual(all);
    });

    it('takes every rubric that is not archived when a class links none', () => {
        const open: Class[] = [{ id: 'c1', name: '3A' }];
        const scoped = attachmentsForActiveClasses({ attachments, students, classes: open, rubrics });
        expect(ids(scoped)).toEqual(['s1-work', 'r1-model', 'r2-model']);
    });

    it('finds nothing without classes', () => {
        expect(attachmentsForActiveClasses({ attachments, students, classes: [], rubrics })).toEqual([]);
    });
});
