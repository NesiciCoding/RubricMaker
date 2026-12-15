import { BookOpen, ClipboardCheck, Radio } from 'lucide-react';
import ShortcutList from '../ui/ShortcutList';
import { BUILDER_SHORTCUTS } from '../../utils/builderShortcuts';
import { useTranslation } from 'react-i18next';
import { FeatureList, FeatureSection, InfoBox } from './DocsBlocks';

export default function RubricsTab() {
    const { t } = useTranslation();
    return (
        <div>
            <FeatureSection icon={BookOpen} title={t('docs.rb_builder_title')} color="#3b82f6">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.rb_builder_intro')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.rb_duplicate_body')} {t('docs.rb_delete_body')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.rb_folders_body')}
                </p>
                <InfoBox>
                    {t('docs.rb_builder_views_prefix')} <strong>{t('docs.rb_builder_views_form')}</strong>{' '}
                    {t('docs.rb_builder_views_form_desc')} {t('docs.rb_builder_views_and')}{' '}
                    <strong>{t('docs.rb_builder_views_designer')}</strong> {t('docs.rb_builder_views_designer_desc')}{' '}
                    {t('docs.rb_builder_views_suffix')}
                </InfoBox>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginTop: 12 }}>
                    {t('docs.rb_builder_undo_delete')} {t('docs.rb_builder_save_shortcut')}{' '}
                    {t('docs.rb_builder_designer_columns')} {t('docs.rb_builder_unsaved_note')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.rb_scoring_modes_title')}
                </h3>
                <FeatureList
                    items={[
                        t('docs.rb_scoring_modes_item_total'),
                        t('docs.rb_scoring_modes_item_weighted'),
                        t('docs.rb_scoring_modes_item_single'),
                    ]}
                />

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.rb_level_options_title')}
                </h3>
                <FeatureList
                    items={[
                        t('docs.rb_level_options_item_checklist'),
                        t('docs.rb_level_options_item_sub_item_editing'),
                        t('docs.rb_level_options_item_ranges'),
                        t('docs.rb_level_options_item_modifiers'),
                    ]}
                />

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.rb_tiered_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 12 }}>
                    {t('docs.rb_tiered_intro')}
                </p>
                <FeatureList
                    items={[
                        t('docs.rb_tiered_item_tiers'),
                        t('docs.rb_tiered_item_bands'),
                        t('docs.rb_tiered_item_grid'),
                        t('docs.rb_tiered_item_requirements'),
                    ]}
                />
                <InfoBox>{t('docs.rb_tiered_note')}</InfoBox>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.rb_standards_title')}
                </h3>
                <FeatureList
                    items={[
                        t('docs.rb_standards_item_cefr'),
                        t('docs.rb_standards_item_ib'),
                        t('docs.rb_standards_item_slo'),
                        t('docs.rb_standards_item_ccss'),
                        t('docs.rb_standards_item_grammar'),
                        t('docs.rb_standards_item_subitem'),
                    ]}
                />

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.rb_version_history_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6 }}>
                    {t('docs.rb_version_history_body_prefix')}{' '}
                    <strong>{t('docs.rb_version_history_body_button')}</strong> {t('docs.rb_version_history_body_mid')}{' '}
                    <strong>{t('docs.rb_version_history_body_compare')}</strong>{' '}
                    {t('docs.rb_version_history_body_suffix')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.rb_new_rubric_chooser_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6 }}>
                    {t('docs.rb_new_rubric_chooser_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.rb_save_template_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6 }}>
                    {t('docs.rb_save_template_body_prefix')} <strong>{t('docs.rb_save_template_body_button')}</strong>{' '}
                    {t('docs.rb_save_template_body_mid')} <em>{t('docs.rb_save_template_body_my_templates')}</em>{' '}
                    {t('docs.rb_save_template_body_suffix')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.rb_import_export_title')}
                </h3>
                <FeatureList
                    items={[
                        t('docs.rb_import_export_item_import'),
                        t('docs.rb_import_export_item_docx'),
                        t('docs.rb_import_export_item_tiered'),
                        t('docs.rb_import_export_item_export'),
                        t('docs.rb_import_export_item_share_code'),
                        t('docs.rb_import_export_item_preview_import'),
                    ]}
                />

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.rb_marketplace_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6 }}>
                    {t('docs.rb_marketplace_body_prefix')} <strong>{t('docs.rb_marketplace_body_name')}</strong>{' '}
                    {t('docs.rb_marketplace_body_suffix')} {t('docs.rb_marketplace_cefr_tags_body')}{' '}
                    {t('docs.rb_marketplace_kinds_note')} {t('docs.rb_marketplace_live_prompt_note')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.rb_material_sharing_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6 }}>
                    {t('docs.rb_material_sharing_intro')}
                </p>
                <ul style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, paddingLeft: 20 }}>
                    <li>{t('docs.rb_material_sharing_levels')}</li>
                    <li>{t('docs.rb_material_sharing_default')}</li>
                    <li>{t('docs.rb_material_sharing_folders')}</li>
                    <li>{t('docs.rb_material_sharing_access')}</li>
                    <li>{t('docs.rb_material_sharing_shared_view')}</li>
                    <li>{t('docs.rb_material_sharing_admin')}</li>
                    <li>{t('docs.rb_material_sharing_coteaching')}</li>
                </ul>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.rb_reorder_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6 }}>
                    {t('docs.rb_reorder_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.rb_view_toggle_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6 }}>
                    {t('docs.rb_view_toggle_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.rb_cohort_filtering_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6 }}>
                    {t('docs.rb_cohort_filtering_body')}
                </p>
            </FeatureSection>

            <FeatureSection icon={ClipboardCheck} title={t('docs.rb_tests_title')} color="#3b82f6">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.rb_tests_intro')} <strong>{t('docs.rb_tests_intro_page')}</strong>{' '}
                    {t('docs.rb_tests_intro_body')} <strong>{t('docs.rb_tests_intro_help_icon')}</strong>{' '}
                    {t('docs.rb_tests_intro_suffix')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.rb_tests_view_toggle_body')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.rb_tests_type_picker')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.rb_tests_outline')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.rb_tests_bulk')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.rb_tests_undo')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.rb_tests_shortcuts')}
                </p>
                <ShortcutList shortcuts={BUILDER_SHORTCUTS} testId="docs-shortcuts" />
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.rb_tests_more_options')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.rb_tests_assign_classes')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.rb_tests_opens_at')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.rb_tests_settings')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.rb_tests_checks')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.rb_tests_quality')} {t('docs.rb_tests_quality_fixes')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.rb_tests_inspector')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.rb_tests_inspector_answers')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    <strong>{t('docs.rb_tests_fillgap_label')}</strong> {t('docs.rb_tests_fillgap_uses')}{' '}
                    <code>{'{{...}}'}</code> {t('docs.rb_tests_fillgap_markers')} <code>{'{{Paris}}'}</code>{' '}
                    {t('docs.rb_tests_fillgap_blank')} <code>{'{{Paris|City of Paris}}'}</code>.{' '}
                    {t('docs.rb_tests_fillgap_dropdown_intro')}{' '}
                    <strong>{t('docs.rb_tests_fillgap_dropdown_type')}</strong>{' '}
                    {t('docs.rb_tests_fillgap_dropdown_list')} <code>{'{{Paris|London|Berlin}}'}</code>{' '}
                    {t('docs.rb_tests_fillgap_body_suffix')} {t('docs.rb_tests_fillgap_gap_list')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    <strong>{t('docs.rb_tests_matching_label')}</strong> {t('docs.rb_tests_matching_body')}{' '}
                    <strong>{t('docs.rb_tests_matching_word')}</strong>
                    {t('docs.rb_tests_matching_body2')} <strong>{t('docs.rb_tests_ordering_word')}</strong>
                    {t('docs.rb_tests_ordering_body')} <strong>{t('docs.rb_tests_categorize_word')}</strong>
                    {t('docs.rb_tests_categorize_body')} <strong>{t('docs.rb_tests_partial_credit_label')}</strong>{' '}
                    {t('docs.rb_tests_partial_credit_body')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    <strong>{t('docs.rb_tests_hottext_label')}</strong> {t('docs.rb_tests_hottext_body')}{' '}
                    <code>{t('docs.rb_tests_hottext_example')}</code> {t('docs.rb_tests_hottext_body2')}
                    <strong> {t('docs.rb_tests_hottext_body3')}</strong> {t('docs.rb_tests_hottext_body4')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    <strong>{t('docs.rb_tests_visual_editors_label')}</strong> {t('docs.rb_tests_visual_editors_body')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    <strong>{t('docs.rb_tests_a4_preview_label')}</strong> {t('docs.rb_tests_a4_preview_body')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.rb_tests_due_date_body')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.rb_tests_passage_editor_body')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.rb_tests_distribute_body')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    <strong>{t('docs.rb_tests_exam_export_label')}</strong> {t('docs.rb_tests_exam_export_body')}
                </p>
                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.rb_tests_student_view_title')}
                </h3>
                <FeatureList
                    items={[
                        t('docs.rb_tests_student_view_item_seb'),
                        t('docs.rb_tests_student_view_item_timer'),
                        t('docs.rb_tests_student_view_item_autosave'),
                        t('docs.rb_tests_student_view_item_submit'),
                    ]}
                />
            </FeatureSection>

            <FeatureSection icon={Radio} title={t('docs.rb_live_monitor_title')} color="#ef4444">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.rb_live_monitor_intro_prefix')} <strong>{t('docs.rb_live_monitor_button')}</strong>{' '}
                    {t('docs.rb_live_monitor_intro_suffix')}
                </p>
                <FeatureList
                    items={[
                        t('docs.rb_live_monitor_item_presence'),
                        t('docs.rb_live_monitor_item_grid'),
                        t('docs.rb_live_monitor_item_sort'),
                        t('docs.rb_live_monitor_item_column_groups'),
                        t('docs.rb_live_monitor_item_placement'),
                        t('docs.rb_live_monitor_item_confidence'),
                        t('docs.rb_live_monitor_item_progress'),
                        t('docs.rb_live_monitor_item_signals'),
                        t('docs.rb_live_monitor_item_draft'),
                        t('docs.rb_live_monitor_item_writing_pace'),
                        t('docs.rb_live_monitor_item_hide_names'),
                        t('docs.rb_live_monitor_item_proctoring'),
                        t('docs.rb_live_monitor_item_nudge'),
                        t('docs.rb_live_monitor_item_session_export'),
                        t('docs.rb_live_monitor_item_shortcuts'),
                    ]}
                />
            </FeatureSection>
        </div>
    );
}
