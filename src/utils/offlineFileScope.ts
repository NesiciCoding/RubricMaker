import type { Attachment, Class, Rubric, Student } from '../types';

interface Roster {
    attachments: Attachment[];
    students: Student[];
    classes: Class[];
    rubrics: Rubric[];
    /** The topbar class selector: one class, or unset for all classes. */
    activeClassId?: string;
}

/**
 * The attachments that belong to the teacher's current classes: those of their students who are
 * not archived, and those attached to a rubric the classes use that is not archived. Library files
 * with neither a student nor a rubric are left out.
 */
export function attachmentsForActiveClasses({
    attachments,
    students,
    classes,
    rubrics,
    activeClassId,
}: Roster): Attachment[] {
    const scoped = activeClassId ? classes.filter((c) => c.id === activeClassId) : [];
    const inScope = scoped.length > 0 ? scoped : classes;
    const classIds = new Set(inScope.map((c) => c.id));

    const studentIds = new Set(
        students.filter((s) => classIds.has(s.classId) && !s.archivedAt && !s.anonymizedAt).map((s) => s.id)
    );

    // A class with no linked rubrics shows every rubric (Class.rubricIds).
    const usesEveryRubric = inScope.some((c) => !c.rubricIds?.length);
    const linked = new Set(inScope.flatMap((c) => c.rubricIds ?? []));
    const rubricIds = new Set(
        rubrics.filter((r) => !r.archivedAt && (usesEveryRubric || linked.has(r.id))).map((r) => r.id)
    );

    return attachments.filter((a) =>
        a.studentId ? studentIds.has(a.studentId) : a.rubricId ? rubricIds.has(a.rubricId) : false
    );
}
