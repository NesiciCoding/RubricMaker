import { FileText, Download, MessageSquare, FileSearch } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { FeatureList, FeatureSection, InfoBox } from './DocsBlocks';

export default function EssaysTab() {
    const { t } = useTranslation();
    return (
        <div>
            <FeatureSection icon={FileText} title={t('docs.es_live_title')} color="#ec4899">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6 }}>
                    {t('docs.es_live_body')}
                </p>
                <InfoBox color="#ec4899">{t('docs.es_writing_note')}</InfoBox>
            </FeatureSection>

            <FeatureSection icon={FileText} title={t('docs.es_stats_title')} color="#6366f1">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.es_stats_body')}
                </p>
                <FeatureList
                    items={[
                        t('docs.es_stats_item_counts'),
                        t('docs.es_stats_item_transitions'),
                        t('docs.es_stats_item_readability'),
                        t('docs.es_stats_item_grammar'),
                        t('docs.es_stats_item_linker'),
                    ]}
                />
                <InfoBox color="#6366f1">{t('docs.es_stats_info')}</InfoBox>
            </FeatureSection>

            <FeatureSection icon={FileText} title={t('docs.es_workspace_title')} color="#6366f1">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.es_workspace_intro_prefix')} <strong>{t('docs.es_workspace_intro_name')}</strong>{' '}
                    {t('docs.es_workspace_intro_suffix')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.es_folders_body')}
                </p>
                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.es_creating_title')}
                </h3>
                <FeatureList
                    items={[
                        t('docs.es_creating_item_new'),
                        t('docs.es_creating_item_rubric'),
                        t('docs.es_creating_item_readonly'),
                        t('docs.es_creating_item_seb'),
                        t('docs.es_creating_item_assign'),
                        t('docs.es_creating_item_opens_at'),
                        t('docs.es_creating_item_status'),
                        t('docs.es_creating_item_import'),
                        t('docs.es_creating_item_monitor'),
                        t('docs.es_creating_item_projector'),
                    ]}
                />

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.es_editor_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.es_editor_body_prefix')} <strong>{t('docs.es_editor_page_view')}</strong>{' '}
                    {t('docs.es_editor_body_suffix')}
                </p>
                <FeatureList
                    items={[
                        t('docs.es_editor_item_placeholder'),
                        t('docs.es_editor_item_drag'),
                        t('docs.es_editor_item_toc'),
                        t('docs.es_editor_item_emoji'),
                        t('docs.es_editor_item_invisibles'),
                        t('docs.es_editor_item_image'),
                    ]}
                />

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.es_focus_title')}
                </h3>
                <FeatureList
                    items={[
                        t('docs.es_focus_item_essay'),
                        t('docs.es_focus_item_test'),
                        t('docs.es_focus_item_submit_review'),
                    ]}
                />

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.es_doc_analysis_title')}
                </h3>
                <FeatureList
                    items={[
                        t('docs.es_doc_analysis_item_upload'),
                        t('docs.es_doc_analysis_item_ocr'),
                        t('docs.es_doc_analysis_item_grammar_check'),
                        t('docs.es_doc_analysis_item_grammar_qual'),
                    ]}
                />
            </FeatureSection>

            <FeatureSection icon={MessageSquare} title={t('docs.es_marks_title')} color="#991b1b">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6 }}>
                    {t('docs.es_marks_body')}
                </p>
            </FeatureSection>

            <FeatureSection icon={FileSearch} title={t('docs.es_submission_title')} color="#3b82f6">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.es_submission_body1')} <strong>{t('docs.es_submission_import_button')}</strong>{' '}
                    {t('docs.es_submission_body2')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6 }}>
                    {t('docs.es_submission_body3_prefix')} <strong>{t('docs.es_submission_download_button')}</strong>{' '}
                    {t('docs.es_submission_body3_suffix')}
                </p>
            </FeatureSection>

            <FeatureSection icon={FileText} title={t('docs.es_marks_title')} color="#ef4444">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6 }}>
                    {t('docs.es_marks_body')}
                </p>
            </FeatureSection>

            <FeatureSection icon={Download} title={t('docs.es_export_title')} color="#10b981">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.es_export_intro_prefix')} <strong>{t('docs.es_export_nav')}</strong>{' '}
                    {t('docs.es_export_intro_suffix')}
                </p>
                <FeatureList
                    items={[
                        t('docs.es_export_item_formats'),
                        t('docs.es_export_item_batch'),
                        t('docs.es_export_item_combined'),
                        t('docs.es_export_item_ics'),
                        t('docs.es_export_item_styling'),
                        t('docs.es_export_item_marks'),
                    ]}
                />
            </FeatureSection>
        </div>
    );
}
