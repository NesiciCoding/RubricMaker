import { getSymbol, type ProofMarkFamily } from '../data/proofMarks';
import type { Attachment, DocumentMark, EssaySubmission, MarkStatus } from '../types';

export interface SymbolCount {
    symbolId: string;
    family: ProofMarkFamily;
    /** Every counted mark with this symbol. */
    count: number;
    /** How many of them the teacher accepted (their correction was applied to the copy). */
    accepted: number;
}

export interface MarkSummary {
    total: number;
    byStatus: Record<MarkStatus, number>;
    /** Most frequent first; ties break on the symbol id so the order is stable between renders. */
    bySymbol: SymbolCount[];
}

const EMPTY_STATUS = (): Record<MarkStatus, number> => ({ noted: 0, proposed: 0, accepted: 0, rejected: 0 });

/**
 * Plain counts, nothing inferred. A rejected mark is the teacher withdrawing it, so it is reported
 * under `byStatus` but never counted as feedback the student received.
 */
export function summarizeMarks(marks: readonly DocumentMark[]): MarkSummary {
    const byStatus = EMPTY_STATUS();
    const bySymbol = new Map<string, SymbolCount>();
    let total = 0;

    for (const mark of marks) {
        byStatus[mark.status] += 1;
        if (mark.status === 'rejected') continue;
        total += 1;
        const existing = bySymbol.get(mark.symbolId);
        if (existing) {
            existing.count += 1;
            if (mark.status === 'accepted') existing.accepted += 1;
        } else {
            bySymbol.set(mark.symbolId, {
                symbolId: mark.symbolId,
                family: getSymbol(mark.symbolId).family,
                count: 1,
                accepted: mark.status === 'accepted' ? 1 : 0,
            });
        }
    }

    return {
        total,
        byStatus,
        bySymbol: [...bySymbol.values()].sort((a, b) => b.count - a.count || a.symbolId.localeCompare(b.symbolId)),
    };
}

/**
 * The student a mark is about: through its attachment, or through the essay submission it was
 * placed on. A mark whose document is gone has no student and is left out rather than guessed at.
 */
export function studentIdForMark(
    mark: DocumentMark,
    attachments: readonly Pick<Attachment, 'id' | 'studentId'>[],
    submissions: readonly Pick<EssaySubmission, 'id' | 'assignmentStudentId'>[] = []
): string | undefined {
    if (mark.essayId) return submissions.find((s) => s.id === mark.essayId)?.assignmentStudentId;
    return attachments.find((a) => a.id === mark.attachmentId)?.studentId;
}

export function marksForStudent(
    marks: readonly DocumentMark[],
    studentId: string,
    attachments: readonly Pick<Attachment, 'id' | 'studentId'>[],
    submissions: readonly Pick<EssaySubmission, 'id' | 'assignmentStudentId'>[] = []
): DocumentMark[] {
    return marks.filter((m) => studentIdForMark(m, attachments, submissions) === studentId);
}

/** One summary over every student in `studentIds` — the class view reuses the per-student rules. */
export function summarizeMarksForStudents(
    marks: readonly DocumentMark[],
    studentIds: ReadonlySet<string>,
    attachments: readonly Pick<Attachment, 'id' | 'studentId'>[],
    submissions: readonly Pick<EssaySubmission, 'id' | 'assignmentStudentId'>[] = []
): MarkSummary {
    return summarizeMarks(
        marks.filter((m) => {
            const id = studentIdForMark(m, attachments, submissions);
            return id !== undefined && studentIds.has(id);
        })
    );
}
