import { BookOpen, BarChart3, Download, Languages, ClipboardCheck, TrendingUp, BarChart2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { FeatureList, FeatureSection, InfoBox } from './DocsBlocks';

export default function AnalyticsTab() {
    const { t } = useTranslation();
    return (
        <div>
            <FeatureSection icon={BarChart2} title={t('docs.an_test_quality_title')} color="#8b5cf6">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.an_test_quality_body')}
                </p>
            </FeatureSection>

            <FeatureSection icon={BarChart2} title={t('docs.an_rubric_quality_title')} color="#8b5cf6">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.an_rubric_quality_body')}
                </p>
            </FeatureSection>

            <FeatureSection icon={TrendingUp} title={t('docs.an_trends_title')} color="#8b5cf6">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.an_trends_body')}
                </p>
            </FeatureSection>

            <FeatureSection icon={BookOpen} title={t('docs.an_portfolio_title')} color="#8b5cf6">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.an_portfolio_body_prefix')} <strong>{t('docs.an_portfolio_students_nav')}</strong>{' '}
                    {t('docs.an_portfolio_body_mid')} <strong>{t('docs.an_portfolio_tab_name')}</strong>{' '}
                    {t('docs.an_portfolio_body_suffix')}
                </p>
            </FeatureSection>

            <FeatureSection icon={BookOpen} title={t('docs.an_vocab_analytics_title')} color="#8b5cf6">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.an_vocab_body_prefix')} <strong>{t('docs.an_vocab_nav')}</strong>{' '}
                    {t('docs.an_vocab_body_suffix')}
                </p>
                <FeatureList
                    items={[
                        t('docs.an_vocab_item_distribution'),
                        t('docs.an_vocab_item_academic'),
                        t('docs.an_vocab_item_verdict'),
                        t('docs.an_vocab_item_seed'),
                    ]}
                />
                <InfoBox color="#8b5cf6">{t('docs.an_vocab_analytics_info')}</InfoBox>
            </FeatureSection>

            <FeatureSection icon={BarChart3} title={t('docs.an_stats_title')} color="#3b82f6">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.an_stats_intro_prefix')} <strong>{t('docs.an_stats_nav')}</strong>{' '}
                    {t('docs.an_stats_intro_suffix')}
                </p>
                <FeatureList
                    items={[
                        t('docs.an_stats_item_by_rubric'),
                        t('docs.an_stats_item_by_test'),
                        t('docs.an_stats_item_by_student'),
                        t('docs.an_stats_item_compare'),
                        t('docs.an_stats_item_query'),
                        t('docs.an_stats_item_customize'),
                        t('docs.an_stats_item_filters'),
                        t('docs.an_stats_item_elo_chart'),
                        t('docs.an_stats_item_colleague'),
                    ]}
                />
                <InfoBox color="#3b82f6">{t('docs.an_stats_tests_info')}</InfoBox>
            </FeatureSection>

            <FeatureSection icon={BarChart3} title={t('docs.an_activity_title')} color="#0ea5e9">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.an_activity_intro_prefix')} <strong>{t('docs.an_activity_nav')}</strong>{' '}
                    {t('docs.an_activity_intro_suffix')}
                </p>
                <FeatureList
                    items={[
                        t('docs.an_activity_item_rubrics'),
                        t('docs.an_activity_item_essays'),
                        t('docs.an_activity_item_tests'),
                        t('docs.an_activity_item_filter'),
                        t('docs.an_activity_item_cefr'),
                        t('docs.an_activity_item_summary'),
                        t('docs.an_activity_item_reorder'),
                    ]}
                />
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginTop: 8 }}>
                    {t('docs.an_activity_pending')}
                </p>
            </FeatureSection>

            <FeatureSection icon={Download} title={t('docs.an_export_title')} color="#10b981">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.an_export_intro_prefix')} <strong>{t('docs.an_export_nav')}</strong>{' '}
                    {t('docs.an_export_intro_suffix')}
                </p>
                <FeatureList
                    items={[
                        t('docs.an_export_item_pdf'),
                        t('docs.an_export_item_docx', { interpolation: { prefix: '⟦', suffix: '⟧' } }),
                        t('docs.an_export_item_tiered'),
                        t('docs.an_export_item_csv'),
                        t('docs.an_export_item_csv_presets'),
                        t('docs.an_export_item_period'),
                        t('docs.an_export_item_report_cards'),
                        t('docs.an_export_item_colleague'),
                    ]}
                />
                <InfoBox color="#10b981">{t('docs.an_export_info')}</InfoBox>
            </FeatureSection>

            <FeatureSection icon={ClipboardCheck} title={t('docs.an_report_cards_title')} color="#0ea5e9">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.an_report_cards_intro')}
                </p>
                <FeatureList
                    items={[
                        t('docs.an_report_cards_item_toggle'),
                        t('docs.an_report_cards_item_export'),
                        t('docs.an_report_cards_item_summary'),
                        t('docs.an_report_cards_item_chart'),
                    ]}
                />
            </FeatureSection>

            <FeatureSection icon={Languages} title={t('docs.an_vocab_title')} color="#f59e0b">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.an_vocab_intro_prefix')}
                    <code>/progress?tab=vocabulary</code>
                    {t('docs.an_vocab_intro_suffix')}
                </p>
                <FeatureList
                    items={[
                        t('docs.an_vocab_item_chart'),
                        t('docs.an_vocab_item_drilldown'),
                        t('docs.an_vocab_item_csv'),
                        t('docs.an_vocab_item_flashcards'),
                        t('docs.an_vocab_item_screening'),
                        t('docs.an_vocab_item_lookup'),
                    ]}
                />
                <InfoBox color="#f59e0b">{t('docs.an_vocab_info')}</InfoBox>
            </FeatureSection>
        </div>
    );
}
