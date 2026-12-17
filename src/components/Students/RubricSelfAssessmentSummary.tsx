import { useTranslation } from 'react-i18next';
import type { Rubric, StudentRubric } from '../../types';
import { rubricSelfAssessment } from '../../utils/rubricSelfAssessment';
import { formatDate } from '../../utils/dateFormat';

interface Props {
    sr: StudentRubric | undefined;
    rubric: Pick<Rubric, 'criteria'>;
}

export default function RubricSelfAssessmentSummary({ sr, rubric }: Props) {
    const { t, i18n } = useTranslation();
    const { entries, hasAny } = rubricSelfAssessment(sr, rubric);
    if (!hasAny) return null;
    return (
        <>
            <p
                className="text-xs text-muted"
                style={{ margin: '12px 0 8px', fontWeight: 600, textTransform: 'uppercase' }}
            >
                {t('gradeStudent.self_assessment_title')}
                {sr?.selfAssessedAt && (
                    <span style={{ textTransform: 'none', fontWeight: 400 }}>
                        {' '}
                        &middot;{' '}
                        {t('gradeStudent.self_assessed_on', {
                            date: formatDate(sr.selfAssessedAt, i18n.language),
                        })}
                    </span>
                )}
            </p>
            {entries.length > 0 && (
                <ul style={{ margin: '0 0 8px', paddingLeft: 20 }}>
                    {entries.map(({ criterion, level }) => (
                        <li key={criterion.id} style={{ fontSize: '0.85rem' }}>
                            {criterion.title}: {level.label}
                        </li>
                    ))}
                </ul>
            )}
            {sr?.selfAssessmentReflection && (
                <div style={{ marginTop: 4 }}>
                    <p
                        className="text-xs text-muted"
                        style={{ margin: '0 0 4px', fontWeight: 600, textTransform: 'uppercase' }}
                    >
                        {t('gradeStudent.self_assessment_reflection_label')}
                    </p>
                    <p style={{ fontSize: '0.85rem', whiteSpace: 'pre-wrap' }}>{sr.selfAssessmentReflection}</p>
                </div>
            )}
        </>
    );
}
