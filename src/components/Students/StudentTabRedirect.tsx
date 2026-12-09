import React from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { studentTabPath, type StudentTab } from '../../utils/studentTabs';

/** Keeps the old per-student URLs (/students/:id/cefr-overview and friends) working. */
export default function StudentTabRedirect({ tab }: { tab: StudentTab }) {
    const { id = '' } = useParams();
    return <Navigate to={studentTabPath(id, tab)} replace />;
}
