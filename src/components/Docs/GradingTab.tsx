import { MessageSquare, PenLine, LayoutDashboard, ClipboardCheck, Mail, Bell } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { FeatureList, FeatureSection, InfoBox } from './DocsBlocks';

export default function GradingTab() {
    const { t } = useTranslation();
    return (
        <div>
            <FeatureSection icon={PenLine} title={t('docs.gr_interface_title')} color="#8b5cf6">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.gr_interface_intro_prefix')} <strong>{t('docs.gr_interface_save_next')}</strong>{' '}
                    {t('docs.gr_interface_intro_suffix')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.gr_unsaved_note')}
                </p>
                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_queue_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_to_grade')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_queue_body')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_queue_modes')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_queue_group')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_queue_view')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_queue_filters')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_queue_bulk')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_queue_answer_key')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_queue_answer_key_parts')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_queue_resume')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_queue_return')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_scoring_title')}
                </h3>
                <FeatureList
                    items={[
                        t('docs.gr_scoring_item_select'),
                        t('docs.gr_scoring_item_slider'),
                        t('docs.gr_scoring_item_subitems'),
                        t('docs.gr_scoring_item_modifiers'),
                        t('docs.gr_scoring_item_nhi'),
                        t('docs.gr_scoring_item_feedback_only'),
                        t('docs.gr_scoring_item_anchor'),
                        t('docs.gr_scoring_item_nothing_scored'),
                    ]}
                />

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_tiered_title')}
                </h3>
                <FeatureList
                    items={[
                        t('docs.gr_tiered_item_tier'),
                        t('docs.gr_tiered_item_verdict'),
                        t('docs.gr_tiered_item_pairing'),
                        t('docs.gr_tiered_item_feedback'),
                    ]}
                />

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_item_insight_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_item_insight_body')}
                </p>
                <FeatureList items={[t('docs.gr_item_insight_thresholds'), t('docs.gr_item_insight_derived')]} />

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_layout_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_layout_body')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_layout_menu_note')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_keyboard_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_keyboard_body')} {t('docs.gr_nav_scope_note')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_mobile_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_mobile_body_prefix')} <strong>{t('docs.gr_mobile_stepper')}</strong>{' '}
                    {t('docs.gr_mobile_body_suffix')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_mobile_swipe')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_feedback_title')}
                </h3>
                <FeatureList
                    items={[
                        t('docs.gr_feedback_item_comment_bank'),
                        t('docs.gr_feedback_item_voice'),
                        t('docs.gr_feedback_item_audio_record'),
                        t('docs.gr_feedback_item_audio_storage'),
                        t('docs.gr_feedback_item_notes'),
                        t('docs.gr_feedback_item_attachments'),
                    ]}
                />

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_rubric_version_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6 }}>
                    {t('docs.gr_rubric_version_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_scan_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_scan_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_exam_scan_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_exam_scan_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_document_view_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_document_view_body')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_document_comments_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_proof_marks_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_proof_marks_body')}
                </p>
                <FeatureList
                    items={[
                        t('docs.gr_proof_marks_item_picker'),
                        t('docs.gr_proof_marks_item_mark'),
                        t('docs.gr_proof_marks_item_rail'),
                        t('docs.gr_proof_marks_item_panel'),
                        t('docs.gr_proof_marks_item_narrow'),
                        t('docs.gr_proof_marks_item_sync'),
                    ]}
                />

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_document_correction_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_document_correction_body')}
                </p>
                <FeatureList
                    items={[
                        t('docs.gr_document_correction_item_marks'),
                        t('docs.gr_document_correction_item_anchors'),
                        t('docs.gr_document_correction_item_toggle'),
                        t('docs.gr_document_correction_item_revert'),
                    ]}
                />

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_comparative_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_comparative_body_prefix')} <strong>{t('docs.gr_comparative_button')}</strong>{' '}
                    {t('docs.gr_comparative_body_suffix')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_comparative_limit_note')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_comparative_existing_note')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_group_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_group_body_prefix')} <strong>{t('docs.gr_group_button')}</strong>{' '}
                    {t('docs.gr_group_body_suffix')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_delete_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_delete_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_peer_title')}
                </h3>
                <FeatureList
                    items={[
                        t('docs.gr_peer_item_peer_review'),
                        t('docs.gr_peer_item_portal'),
                        t('docs.gr_peer_item_self_assess'),
                        t('docs.gr_peer_item_analytics'),
                    ]}
                />

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_cograding_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_cograding_body_prefix')} <strong>{t('docs.gr_cograding_button')}</strong>{' '}
                    {t('docs.gr_cograding_body_mid')} <strong>{t('docs.gr_cograding_moderation')}</strong>{' '}
                    {t('docs.gr_cograding_body_suffix')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6 }}>
                    {t('docs.gr_cograding_reconcile_body_prefix')}{' '}
                    <strong>{t('docs.gr_cograding_reconcile_button')}</strong>{' '}
                    {t('docs.gr_cograding_reconcile_body_suffix')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginTop: 8 }}>
                    {t('docs.gr_cograding_pending_note')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginTop: 8 }}>
                    {t('docs.gr_cograding_digest_note')}
                </p>
            </FeatureSection>

            <FeatureSection icon={Mail} title={t('docs.gr_messages_title')} color="#f59e0b">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_messages_body_prefix')} <code>/messages</code> {t('docs.gr_messages_body_suffix')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6 }}>
                    {t('docs.gr_messages_scope_note')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6 }}>
                    {t('docs.gr_messages_search_note')}
                </p>
            </FeatureSection>

            <FeatureSection icon={Bell} title={t('docs.gr_notifications_title')} color="#f59e0b">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_notifications_body')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6 }}>
                    {t('docs.gr_notifications_dismiss_note')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginTop: 8 }}>
                    {t('docs.gr_notifications_email_note')}
                </p>
            </FeatureSection>

            <FeatureSection icon={MessageSquare} title={t('docs.gr_comment_bank_title')} color="#06b6d4">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_comment_bank_body_prefix')} <strong>{t('docs.gr_comment_bank_nav')}</strong>{' '}
                    {t('docs.gr_comment_bank_body')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_comment_bank_suggested_note')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_prior_comments_note')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6 }}>
                    {t('docs.gr_comment_bank_io_note')}
                </p>
                <InfoBox color="#06b6d4">{t('docs.gr_library_note')}</InfoBox>
            </FeatureSection>

            <FeatureSection icon={ClipboardCheck} title={t('docs.gr_test_results_title')} color="#3b82f6">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.gr_test_results_intro_prefix')} <strong>{t('docs.gr_test_results_intro_tests')}</strong>{' '}
                    {t('docs.gr_test_results_intro_mid')} <strong>{t('docs.gr_test_results_intro_button')}</strong>{' '}
                    {t('docs.gr_test_results_intro_suffix')} <code>/tests/:testId/results/:studentTestId</code>.
                </p>
                <FeatureList
                    items={[
                        t('docs.gr_test_results_item_completeness'),
                        t('docs.gr_test_results_item_autoscore'),
                        t('docs.gr_test_results_item_autoconfirm'),
                        t('docs.gr_test_results_item_queue_matrix_columns'),
                        t('docs.gr_test_results_item_open'),
                        t('docs.gr_test_results_item_grade'),
                        t('docs.gr_test_results_item_comment_bank'),
                        t('docs.gr_test_results_item_standards'),
                        t('docs.gr_test_results_item_integrity'),
                        t('docs.gr_test_results_item_audio_response'),
                        t('docs.gr_test_results_item_export_summary'),
                        t('docs.gr_test_results_item_placement_analysis'),
                    ]}
                />

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_question_bank_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_question_bank_body_prefix')} <code>/library?tab=questions</code>{' '}
                    {t('docs.gr_question_bank_body_suffix')}
                </p>
                <FeatureList
                    items={[
                        t('docs.gr_question_bank_item_cefr'),
                        t('docs.gr_question_bank_item_author'),
                        t('docs.gr_question_bank_item_filter'),
                        t('docs.gr_question_bank_item_bundle_save'),
                        t('docs.gr_question_bank_item_bundle_insert'),
                    ]}
                />
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginTop: 8 }}>
                    {t('docs.gr_question_bank_import_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_generate_test_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_generate_test_body')}
                </p>
                <FeatureList
                    items={[
                        t('docs.gr_generate_test_item_criteria'),
                        t('docs.gr_generate_test_item_organize'),
                        t('docs.gr_generate_test_item_review'),
                    ]}
                />

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_test_mode_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_test_mode_body')}
                </p>
                <FeatureList
                    items={[
                        t('docs.gr_test_mode_item_practice'),
                        t('docs.gr_test_mode_item_cefr'),
                        t('docs.gr_test_mode_item_audio'),
                        t('docs.gr_test_mode_item_retake'),
                        t('docs.gr_test_mode_item_grammar'),
                    ]}
                />

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_test_rich_authoring_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_test_rich_authoring_body')}
                </p>
                <FeatureList
                    items={[
                        t('docs.gr_test_rich_authoring_item_prompt'),
                        t('docs.gr_test_rich_authoring_item_passage'),
                        t('docs.gr_test_rich_authoring_item_option_image'),
                        t('docs.gr_test_rich_authoring_item_cloze_gap'),
                        t('docs.gr_test_rich_authoring_item_duplicate_undo'),
                        t('docs.gr_test_rich_authoring_item_change_type'),
                        t('docs.gr_test_rich_authoring_item_paste_list'),
                        t('docs.gr_test_rich_authoring_item_collapse_issues'),
                        t('docs.gr_test_rich_authoring_item_cloze_formatting', {
                            gapExample: `{{${t('docs.gr_test_rich_authoring_item_cloze_formatting_example')}}}`,
                        }),
                        t('docs.gr_test_answer_options_item_scripts'),
                        t('docs.gr_test_rich_authoring_item_rich_notes'),
                        t('docs.gr_test_rich_authoring_item_pill_keyboard'),
                        t('docs.gr_test_rich_authoring_item_typed_gap_chips'),
                        t('docs.gr_test_rich_authoring_item_cloze_intro'),
                        t('docs.gr_test_rich_authoring_item_item_images'),
                        t('docs.gr_test_rich_authoring_item_option_feedback'),
                        t('docs.gr_test_rich_authoring_item_gap_weights'),
                    ]}
                />

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_test_answer_options_title')}
                </h3>
                <FeatureList
                    items={[
                        t('docs.gr_test_answer_options_item_cloze_select'),
                        t('docs.gr_test_answer_options_item_cloze_paste'),
                        t('docs.gr_test_answer_options_item_shuffle'),
                        t('docs.gr_test_answer_options_item_true_false'),
                        t('docs.gr_test_answer_options_item_numeric'),
                        t('docs.gr_test_answer_options_item_matching'),
                    ]}
                />

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_cloze_generators_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_cloze_generators_body')}
                </p>
                <FeatureList
                    items={[
                        t('docs.gr_cloze_generators_item_fixed_ratio'),
                        t('docs.gr_cloze_generators_item_c_test'),
                        t('docs.gr_cloze_generators_item_pos'),
                        t('docs.gr_cloze_generators_item_level'),
                    ]}
                />

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_cloze_variant_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_cloze_variant_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_review_deck_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_review_deck_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_context_menus_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_context_menus_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_test_versions_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_test_versions_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_answer_tolerance_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_answer_tolerance_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_matrix_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_matrix_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_matrix_multi_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_matrix_multi_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_part_grammar_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_part_grammar_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_vocab_checklist_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_vocab_checklist_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_read_aloud_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_read_aloud_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_dictogloss_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_dictogloss_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_ipa_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_ipa_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_image_label_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_image_label_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_ei_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_ei_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_dialogue_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_dialogue_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_rate_sample_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_rate_sample_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_number_line_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_number_line_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_gjt_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_gjt_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_gap_word_limit_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_gap_word_limit_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_paradigm_table_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_paradigm_table_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_cloze_bank_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_cloze_bank_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_listening_controls_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_listening_controls_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_dictation_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_dictation_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_speaking_prep_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_speaking_prep_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_kwt_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_kwt_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_combine_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_combine_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_rating_scale_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_rating_scale_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_translation_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_translation_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_marking_points_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_marking_points_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_unscored_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_unscored_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_can_do_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_can_do_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_confidence_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_confidence_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_two_part_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_two_part_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_word_formation_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_word_formation_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_error_correction_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_error_correction_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_proofread_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_proofread_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_sentence_builder_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_sentence_builder_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_rubric_tasks_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_rubric_tasks_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_open_insights_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_open_insights_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_distractor_suggestions_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_distractor_suggestions_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_passage_level_check_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_passage_level_check_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_deck_to_questions_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_deck_to_questions_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_read_aloud_accommodation_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_read_aloud_accommodation_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_time_accommodation_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_time_accommodation_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_placement_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_placement_body')}
                </p>
                <FeatureList
                    items={[
                        t('docs.gr_placement_item_routing'),
                        t('docs.gr_placement_item_staircase'),
                        t('docs.gr_placement_item_taking'),
                        t('docs.gr_placement_item_results'),
                        t('docs.gr_placement_item_provisional'),
                        t('docs.gr_placement_item_elo'),
                        t('docs.gr_placement_item_generator'),
                        t('docs.gr_placement_item_generator_live'),
                        t('docs.gr_placement_item_recover'),
                    ]}
                />

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_class_avg_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6 }}>
                    {t('docs.gr_class_avg_body_prefix')} <strong>{t('docs.gr_class_avg_body_results')}</strong>{' '}
                    {t('docs.gr_class_avg_body_suffix')} <strong>{t('docs.gr_class_avg_apply')}</strong>
                    {t('docs.gr_class_avg_body2')} <strong>{t('docs.gr_class_avg_revert')}</strong>
                    {t('docs.gr_class_avg_body3')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_item_analysis_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6 }}>
                    {t('docs.gr_item_analysis_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_score_sheet_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6 }}>
                    {t('docs.gr_score_sheet_body')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6 }}>
                    {t('docs.gr_score_only_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_norms_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6 }}>
                    {t('docs.gr_norms_body')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_import_offline_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.gr_import_offline_body_prefix')} <strong>{t('docs.gr_import_offline_button')}</strong>{' '}
                    {t('docs.gr_import_offline_body_suffix')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_test_summary_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_test_summary_body_prefix')} <strong>{t('docs.gr_test_summary_body_results')}</strong>{' '}
                    {t('docs.gr_test_summary_body_suffix')} <strong>{t('docs.gr_test_summary_export_panel')}</strong>{' '}
                    {t('docs.gr_test_summary_body2')}
                </p>
            </FeatureSection>

            <FeatureSection icon={LayoutDashboard} title={t('docs.gr_portal_title')} color="#f59e0b">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.gr_portal_intro_prefix')} <strong>{t('docs.gr_portal_intro_button')}</strong>{' '}
                    {t('docs.gr_portal_intro_suffix')} <code>/portal/:studentId</code>.
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.gr_portal_tabs_body')}
                </p>
                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_portal_work_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_portal_work_body')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_portal_upcoming_body')}
                </p>
                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_portal_read_aloud_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_portal_read_aloud_body')}
                </p>
                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_portal_sub_items_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_portal_sub_items_body')}
                </p>
                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_portal_progress_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_portal_progress_body')}
                </p>
                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_portal_messages_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_portal_messages_body')}
                </p>
                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_portal_peer_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.gr_portal_peer_body')}
                </p>
                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.gr_portal_language_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6 }}>
                    {t('docs.gr_portal_language_body')}
                </p>
            </FeatureSection>
        </div>
    );
}
