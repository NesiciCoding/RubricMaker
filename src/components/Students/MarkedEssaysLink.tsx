import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { loadDb } from '../../services/database/lazyDb';

/** Renders nothing unless the student has at least one essay a teacher marked up. */
export default function MarkedEssaysLink({ studentId }: { studentId: string }) {
    const { t } = useTranslation();
    const [count, setCount] = useState(0);

    useEffect(() => {
        let cancelled = false;
        loadDb()
            .then(({ storageSync }) => storageSync.fetchMyMarkedDocuments())
            .then((rows) => !cancelled && setCount(rows.filter((row) => row.studentId === studentId).length))
            .catch(() => undefined);
        return () => {
            cancelled = true;
        };
    }, [studentId]);

    if (count === 0) return null;
    return (
        <div className="card" style={{ marginBottom: 16 }}>
            <Link to={`/portal/${studentId}/marks`} style={{ fontWeight: 600 }}>
                {t('studentMarks.link', { count })}
            </Link>
        </div>
    );
}
