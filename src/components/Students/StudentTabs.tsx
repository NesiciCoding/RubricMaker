import React, { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import SegmentedToggle from '../ui/SegmentedToggle';
import { studentTabPath, type StudentTab } from '../../utils/studentTabs';

let restoreFocus = false;

export default function StudentTabs({ studentId, active }: { studentId: string; active: StudentTab }) {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!restoreFocus) return;
        restoreFocus = false;
        ref.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus();
    }, []);

    return (
        <div ref={ref} className="no-print" style={{ marginBottom: 16 }}>
            <SegmentedToggle<StudentTab>
                ariaLabel={t('studentTabs.label')}
                value={active}
                onChange={(tab) => {
                    if (tab === active) return;
                    restoreFocus = true;
                    navigate(studentTabPath(studentId, tab));
                }}
                wrap
                options={[
                    { value: 'profile', label: t('tooltips.student_profile') },
                    { value: 'cefr', label: t('cefrOverview.page_title') },
                    { value: 'path', label: t('learningPath.nav_label') },
                    { value: 'grammar', label: t('navigation.grammar_overview') },
                ]}
            />
        </div>
    );
}
