import { useEffect, useState } from 'react';
import { loadDb } from '../services/database/lazyDb';
import { parseMarkedDocuments, type StudentMarkedDocument } from '../utils/studentMarkedDocuments';

/**
 * The documents a teacher released to this student, with their marks. Empty offline or when the
 * portal has no live session: marks live only in the database, and the server decides what a
 * student may read, so there is no local copy to fall back on.
 */
export function useMyMarkedDocuments(studentId: string | undefined): StudentMarkedDocument[] {
    const [documents, setDocuments] = useState<StudentMarkedDocument[]>([]);

    useEffect(() => {
        if (!studentId) return;
        let cancelled = false;
        loadDb()
            .then(async ({ storageSync }) => {
                if (!storageSync.isConnected()) return;
                const rows = await storageSync.fetchMyMarkedDocuments();
                if (!cancelled) setDocuments(parseMarkedDocuments(rows).filter((d) => d.studentId === studentId));
            })
            .catch(() => {
                /* feedback marks are an extra; the rest of the portal works without them */
            });
        return () => {
            cancelled = true;
        };
    }, [studentId]);

    return documents;
}
