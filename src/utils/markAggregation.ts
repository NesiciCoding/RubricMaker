import type { Attachment, DocumentMark } from '../types';

export interface SymbolCount {
    symbolId: string;
    count: number;
}

export interface MarkSummary {
    total: number;
    /** Marks the teacher accepted — a correction the app applied or the teacher confirmed. */
    accepted: number;
    bySymbol: SymbolCount[];
}

const EMPTY: MarkSummary = { total: 0, accepted: 0, bySymbol: [] };

/**
 * Counts by symbol and accepted corrections for any set of marks. Rejected marks are withdrawn
 * judgements and count towards nothing. Ordered most frequent first, then by symbol id, so the
 * output is stable and a recurring correction reads as the top line.
 */
export function summarizeMarks(marks: readonly Pick<DocumentMark, 'symbolId' | 'status'>[]): MarkSummary {
    const counts = new Map<string, number>();
    let total = 0;
    let accepted = 0;
    for (const mark of marks) {
        if (mark.status === 'rejected') continue;
        total += 1;
        if (mark.status === 'accepted') accepted += 1;
        counts.set(mark.symbolId, (counts.get(mark.symbolId) ?? 0) + 1);
    }
    if (total === 0) return EMPTY;
    const bySymbol = [...counts.entries()]
        .map(([symbolId, count]) => ({ symbolId, count }))
        .sort((a, b) => b.count - a.count || a.symbolId.localeCompare(b.symbolId));
    return { total, accepted, bySymbol };
}

type MarkOwner = Pick<Attachment, 'id' | 'studentId'>;

/** The marks drawn on documents that belong to one student. */
export function marksForStudent(
    marks: readonly DocumentMark[],
    attachments: readonly MarkOwner[],
    studentId: string
): DocumentMark[] {
    const ids = new Set(attachments.filter((a) => a.studentId === studentId).map((a) => a.id));
    return marks.filter((m) => ids.has(m.attachmentId));
}

/** One summary per student that has at least one mark. */
export function summarizeByStudent(
    marks: readonly DocumentMark[],
    attachments: readonly MarkOwner[]
): Map<string, MarkSummary> {
    const owner = new Map(attachments.filter((a) => a.studentId).map((a) => [a.id, a.studentId as string]));
    const grouped = new Map<string, DocumentMark[]>();
    for (const mark of marks) {
        const studentId = owner.get(mark.attachmentId);
        if (!studentId) continue;
        const list = grouped.get(studentId);
        if (list) list.push(mark);
        else grouped.set(studentId, [mark]);
    }
    const result = new Map<string, MarkSummary>();
    for (const [studentId, list] of grouped) {
        const summary = summarizeMarks(list);
        if (summary.total > 0) result.set(studentId, summary);
    }
    return result;
}

/** The class-wide picture: which corrections recur across these students. */
export function summarizeClass(
    marks: readonly DocumentMark[],
    attachments: readonly MarkOwner[],
    studentIds: readonly string[]
): MarkSummary {
    const members = new Set(studentIds);
    const ids = new Set(attachments.filter((a) => a.studentId && members.has(a.studentId)).map((a) => a.id));
    return summarizeMarks(marks.filter((m) => ids.has(m.attachmentId)));
}
