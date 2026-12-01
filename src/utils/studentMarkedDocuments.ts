import type { DocumentMark, MarkStatus } from '../types';

/** One released document as the student sees it. Nothing here can be written back. */
export interface StudentMarkedDocument {
    attachmentId: string;
    studentId: string;
    name: string;
    storagePath: string;
    sharedAt: string;
    marks: DocumentMark[];
}

const STATUSES: readonly MarkStatus[] = ['noted', 'proposed', 'accepted', 'rejected'];

function isRange(value: unknown): value is { from: number; to: number } {
    if (typeof value !== 'object' || value === null) return false;
    const { from, to } = value as Record<string, unknown>;
    return Number.isInteger(from) && Number.isInteger(to) && (from as number) >= 0 && (to as number) > (from as number);
}

function parseMark(raw: unknown, attachmentId: string): DocumentMark | null {
    if (typeof raw !== 'object' || raw === null) return null;
    const r = raw as Record<string, unknown>;
    if (typeof r.id !== 'string' || typeof r.symbolId !== 'string' || !isRange(r.anchor)) return null;
    const status = STATUSES.includes(r.status as MarkStatus) ? (r.status as MarkStatus) : 'noted';
    if (status === 'rejected') return null;
    return {
        id: r.id,
        attachmentId,
        // The author is not sent to a student; the field is required by the shared type only.
        authorId: '',
        symbolId: r.symbolId,
        anchor: { from: r.anchor.from, to: r.anchor.to },
        ...(isRange(r.extraAnchor) ? { extraAnchor: { from: r.extraAnchor.from, to: r.extraAnchor.to } } : {}),
        status,
        ...(typeof r.note === 'string' && r.note.trim() ? { note: r.note } : {}),
        ...(typeof r.snippetHash === 'string' ? { snippetHash: r.snippetHash } : {}),
        createdAt: typeof r.createdAt === 'string' ? r.createdAt : '',
    };
}

/**
 * Validates the rows `get_my_marked_documents()` returns before anything is drawn from them. The
 * server already decides what a student may see; this only keeps a malformed or future-shaped row
 * from throwing in the portal — a bad mark is dropped, a bad document is skipped.
 */
export function parseMarkedDocuments(rows: unknown): StudentMarkedDocument[] {
    if (!Array.isArray(rows)) return [];
    const documents: StudentMarkedDocument[] = [];
    for (const row of rows) {
        if (typeof row !== 'object' || row === null) continue;
        const r = row as Record<string, unknown>;
        if (
            typeof r.attachment_id !== 'string' ||
            typeof r.student_id !== 'string' ||
            typeof r.storage_path !== 'string' ||
            typeof r.shared_at !== 'string'
        ) {
            continue;
        }
        const marks = (Array.isArray(r.marks) ? r.marks : [])
            .map((m) => parseMark(m, r.attachment_id as string))
            .filter((m): m is DocumentMark => m !== null)
            .sort((a, b) => a.anchor.from - b.anchor.from || a.id.localeCompare(b.id));
        if (marks.length === 0) continue;
        documents.push({
            attachmentId: r.attachment_id,
            studentId: r.student_id,
            name: typeof r.name === 'string' && r.name ? r.name : '',
            storagePath: r.storage_path,
            sharedAt: r.shared_at,
            marks,
        });
    }
    return documents.sort((a, b) => b.sharedAt.localeCompare(a.sharedAt));
}
