import { BarChart3, GraduationCap, Layers, Globe, Mic, Award, TrendingUp, Newspaper, ListChecks } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { FeatureList, FeatureSection, InfoBox } from './DocsBlocks';

export default function CefrTab() {
    const { t } = useTranslation();
    return (
        <div>
            <FeatureSection icon={GraduationCap} title={t('docs.ce_overview_title')} color="#f59e0b">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.ce_overview_intro')}
                </p>
                <FeatureList
                    items={[
                        t('docs.ce_overview_item_whole_class'),
                        t('docs.ce_overview_item_summary_cards'),
                        t('docs.ce_overview_item_per_student'),
                        t('docs.ce_overview_item_achieved'),
                        t('docs.ce_overview_item_progress'),
                        t('docs.ce_overview_item_evidence'),
                    ]}
                />
                <InfoBox color="#f59e0b">{t('docs.ce_overview_info')}</InfoBox>
                <InfoBox color="#f59e0b">{t('docs.ce_progress_page_note')}</InfoBox>
            </FeatureSection>

            <FeatureSection icon={ListChecks} title={t('docs.gr_overview_title')} color="#0ea5e9">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.gr_overview_intro')}
                </p>
                <FeatureList
                    items={[
                        t('docs.gr_overview_item_whole_class'),
                        t('docs.gr_overview_item_per_student'),
                        t('docs.gr_overview_item_tests'),
                        t('docs.gr_overview_item_rubrics'),
                    ]}
                />
                <InfoBox color="#0ea5e9">{t('docs.gr_overview_info')}</InfoBox>
            </FeatureSection>

            <FeatureSection icon={Award} title={t('docs.ce_mastery_targets_title')} color="#10b981">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.ce_mastery_targets_intro')}
                </p>
                <FeatureList
                    items={[t('docs.ce_mastery_targets_item_config'), t('docs.ce_mastery_targets_item_status')]}
                />
            </FeatureSection>

            <FeatureSection icon={TrendingUp} title={t('docs.ce_learning_paths_title')} color="#10b981">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.ce_learning_paths_intro')}
                </p>
                <FeatureList
                    items={[
                        t('docs.ce_learning_paths_item_recs'),
                        t('docs.ce_learning_paths_item_flags'),
                        t('docs.ce_learning_paths_item_computed'),
                        t('docs.ce_learning_paths_item_grammar'),
                    ]}
                />
            </FeatureSection>

            <FeatureSection icon={BarChart3} title={t('docs.ce_mastery_profile_title')} color="#10b981">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6 }}>
                    {t('docs.ce_mastery_profile_body')}
                </p>
            </FeatureSection>

            <FeatureSection icon={Mic} title={t('docs.ce_speaking_title')} color="#f59e0b">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.ce_speaking_intro')}
                </p>
                <FeatureList
                    items={[
                        t('docs.ce_speaking_item_profile'),
                        t('docs.ce_speaking_item_rubrics'),
                        t('docs.ce_speaking_item_past'),
                        t('docs.ce_speaking_item_inside'),
                        t('docs.ce_speaking_item_results'),
                        t('docs.ce_speaking_item_recording'),
                        t('docs.ce_speaking_item_practice_mode'),
                    ]}
                />
                <InfoBox color="#f59e0b">{t('docs.ce_speaking_info')}</InfoBox>
            </FeatureSection>

            <FeatureSection icon={Globe} title={t('docs.ce_self_assess_title')} color="#10b981">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6 }}>
                    {t('docs.ce_self_assess_body')}
                </p>
            </FeatureSection>

            <FeatureSection icon={Layers} title={t('docs.ce_flashcards_title')} color="#8b5cf6">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.ce_flashcards_intro')}
                </p>
                <FeatureList
                    items={[
                        t('docs.ce_flashcards_item_create'),
                        t('docs.ce_flashcards_item_import'),
                        t('docs.ce_flashcards_item_fields'),
                        t('docs.ce_flashcards_item_editor'),
                        t('docs.ce_flashcards_item_styles'),
                        t('docs.ce_flashcards_item_my_styles'),
                        t('docs.ce_flashcards_item_assign'),
                        t('docs.ce_flashcards_item_study'),
                        t('docs.ce_flashcards_item_student_decks'),
                        t('docs.ce_flashcards_item_insights'),
                        t('docs.ce_flashcards_item_grammar'),
                        t('docs.ce_flashcards_item_folders'),
                    ]}
                />
                <InfoBox color="#8b5cf6">{t('docs.ce_flashcards_info')}</InfoBox>
            </FeatureSection>

            <FeatureSection icon={Newspaper} title={t('docs.ce_news_flashes_title')} color="#8b5cf6">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.ce_news_flashes_intro')}
                </p>
                <FeatureList
                    items={[
                        t('docs.ce_news_flashes_item_create'),
                        t('docs.ce_news_flashes_item_content'),
                        t('docs.ce_news_flashes_item_link'),
                        t('docs.ce_news_flashes_item_timeline'),
                        t('docs.ce_news_flashes_item_read_receipts'),
                    ]}
                />
                <InfoBox color="#8b5cf6">{t('docs.ce_news_flashes_info')}</InfoBox>
            </FeatureSection>

            <FeatureSection icon={Award} title={t('docs.ce_cambridge_title')} color="#f59e0b">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.ce_cambridge_intro')}
                </p>
                <FeatureList
                    items={[
                        t('docs.ce_cambridge_item_lookup'),
                        t('docs.ce_cambridge_item_fill'),
                        t('docs.ce_cambridge_item_offline'),
                    ]}
                />
            </FeatureSection>
        </div>
    );
}
