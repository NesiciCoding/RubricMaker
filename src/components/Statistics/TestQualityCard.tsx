import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import HelpPopover from '../Tests/HelpPopover';
import QualityStat from '../Tests/ScoreSheet/QualityStat';
import ItemQualityTable from '../Tests/ScoreSheet/ItemQualityTable';
import { alphaBand, calcTestQuality, MIN_STUDENTS_FOR_CORRELATION } from '../../utils/testQualityMetrics';
import { formatPoints } from '../../utils/scoreSheet';
import type { StudentTest, Test } from '../../types';

interface Props {
    test: Test;
    /** The results in scope (latest attempt per student, absentees left out). */
    studentTests: StudentTest[];
    /** Label per question id, matching the rest of the By Test view. */
    questionLabel: (questionId: string, index: number) => string;
}

/** Classical item analysis (P, Rit/Rir, α, SEM) for the test, over the classes in scope. */
export default function TestQualityCard({ test, studentTests, questionLabel }: Props) {
    const { t, i18n } = useTranslation();
    const report = useMemo(() => calcTestQuality(test, studentTests), [test, studentTests]);
    const { summary } = report;
    const band = alphaBand(summary.alpha);

    return (
        <section className="card" style={{ marginBottom: 20 }} aria-labelledby="test-quality-title">
            <h2 className="card-heading" style={{ marginTop: 0, marginBottom: 12 }} id="test-quality-title">
                {t('statistics.tests.quality_title')}
                <HelpPopover title={t('statistics.tests.quality_title')}>
                    {t('statistics.tests.quality_help')}
                </HelpPopover>
            </h2>
            {summary.n === 0 ? (
                <p className="text-muted text-sm">{t('statistics.tests.quality_no_data')}</p>
            ) : (
                <>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
                        <QualityStat
                            label={t('tests.quality.n')}
                            value={String(summary.n)}
                            help={t('tests.quality.n_help')}
                        />
                        <QualityStat
                            label={t('tests.quality.mean')}
                            value={`${formatPoints(Math.round((summary.mean ?? 0) * 10) / 10, i18n.language)} / ${formatPoints(summary.maxPoints, i18n.language)}`}
                        />
                        <QualityStat
                            label={t('tests.quality.sd')}
                            value={summary.sd === null ? '—' : summary.sd.toFixed(1)}
                        />
                        <QualityStat
                            label={t('tests.quality.alpha')}
                            value={
                                summary.alpha === null
                                    ? '—'
                                    : `${summary.alpha.toFixed(2)} · ${t(`tests.quality.alpha_${band}`)}`
                            }
                            help={t('tests.quality.alpha_help')}
                        />
                        <QualityStat
                            label={t('tests.quality.sem')}
                            value={summary.sem === null ? '—' : summary.sem.toFixed(1)}
                            help={t('tests.quality.sem_help')}
                        />
                    </div>
                    <ItemQualityTable
                        report={report}
                        itemLabel={(index) => questionLabel(report.items[index].itemId, index)}
                        firstColumn={t('tests.quality.question')}
                        heading={t('tests.quality.items_title')}
                        help={t('tests.quality.items_help')}
                        footer={
                            summary.n < MIN_STUDENTS_FOR_CORRELATION && (
                                <p className="text-muted text-xs" style={{ marginTop: 8 }}>
                                    {t('statistics.tests.quality_small_sample')}
                                </p>
                            )
                        }
                    />
                </>
            )}
        </section>
    );
}
