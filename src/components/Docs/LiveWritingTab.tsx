import { Shield, Globe, PenLine, Award, Radio } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { FeatureList, FeatureSection, InfoBox } from './DocsBlocks';

export default function LiveWritingTab() {
    const { t } = useTranslation();
    return (
        <div>
            <FeatureSection icon={Radio} title={t('docs.lw_intro_title')} color="#ec4899">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.lw_intro_body')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.lw_where_body')}
                </p>
                <InfoBox color="#ec4899">{t('docs.es_writing_note')}</InfoBox>
            </FeatureSection>

            <FeatureSection icon={PenLine} title={t('docs.lw_teacher_title')} color="#ec4899">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.lw_teacher_body')}
                </p>
                <FeatureList
                    items={[
                        t('docs.lw_teacher_item_setup'),
                        t('docs.lw_teacher_item_portal'),
                        t('docs.lw_teacher_item_projector'),
                        t('docs.lw_teacher_item_timer'),
                        t('docs.lw_teacher_item_progress'),
                        t('docs.lw_teacher_item_reconnect'),
                        t('docs.lw_teacher_item_manage'),
                    ]}
                />
            </FeatureSection>

            <FeatureSection icon={Globe} title={t('docs.lw_student_title')} color="#ec4899">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.lw_student_body')}
                </p>
                <FeatureList
                    items={[
                        t('docs.lw_student_item_join'),
                        t('docs.lw_student_item_editor'),
                        t('docs.lw_student_item_selfcheck'),
                        t('docs.lw_student_item_vote'),
                    ]}
                />
            </FeatureSection>

            <FeatureSection icon={Award} title={t('docs.lw_finals_title')} color="#ec4899">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.lw_finals_body')}
                </p>
                <FeatureList
                    items={[
                        t('docs.lw_finals_item_anonymous'),
                        t('docs.lw_finals_item_spotlight'),
                        t('docs.lw_finals_item_moderate'),
                        t('docs.lw_finals_item_grading'),
                        t('docs.lw_finals_item_unsend'),
                        t('docs.lw_finals_item_insights'),
                    ]}
                />
                <InfoBox color="#ec4899">{t('docs.lw_finals_info')}</InfoBox>
            </FeatureSection>

            <FeatureSection icon={Globe} title={t('docs.lw_share_title')} color="#ec4899">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.lw_share_body')}
                </p>
                <FeatureList
                    items={[
                        t('docs.lw_share_item_tags'),
                        t('docs.lw_share_item_clone'),
                        t('docs.lw_share_item_privacy'),
                        t('docs.lw_share_item_unpublish'),
                    ]}
                />
            </FeatureSection>

            <FeatureSection icon={Shield} title={t('docs.lw_privacy_title')} color="#ec4899">
                <FeatureList
                    items={[
                        t('docs.lw_privacy_item_roster'),
                        t('docs.lw_privacy_item_broadcast'),
                        t('docs.lw_privacy_item_cloud'),
                        t('docs.lw_privacy_item_no_ai'),
                    ]}
                />
                <InfoBox color="#ec4899">{t('docs.lw_local_mode_info')}</InfoBox>
            </FeatureSection>
        </div>
    );
}
