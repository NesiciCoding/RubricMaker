import {
    Download,
    GraduationCap,
    CheckCircle,
    Layers,
    Settings,
    LayoutDashboard,
    Search,
    PlayCircle,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { TOUR_CATALOG } from '../../data/PageTourSteps';
import { usePageTourRegistry } from '../../context/TourContext';
import { FeatureList, FeatureSection, InfoBox, Step } from './DocsBlocks';

export default function GettingStartedTab() {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const { requestTour } = usePageTourRegistry();
    return (
        <div>
            <FeatureSection icon={CheckCircle} title={t('docs.gs_quick_start_title')} color="#10b981">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 20 }}>
                    {t('docs.gs_quick_start_intro')}
                </p>
                <Step number={1} title={t('docs.gs_step1_title')}>
                    {t('docs.gs_step1_body_prefix')} <strong>{t('docs.gs_step1_body_continue_offline')}</strong>{' '}
                    {t('docs.gs_step1_body_middle')} <strong>{t('docs.gs_step1_body_teacher_login')}</strong>{' '}
                    {t('docs.gs_step1_body_suffix')}
                </Step>
                <Step number={2} title={t('docs.gs_step2_title')}>
                    {t('docs.gs_step2_body_prefix')} <strong>{t('docs.gs_step2_body_nav')}</strong>.{' '}
                    {t('docs.gs_step2_body_suffix')} <strong>{t('docs.gs_step2_body_save')}</strong>
                    {t('docs.gs_step2_body_end')}
                </Step>
                <Step number={3} title={t('docs.gs_step3_title')}>
                    {t('docs.gs_step3_body_prefix')} <strong>{t('docs.gs_step3_body_students')}</strong>.{' '}
                    <strong>{t('docs.gs_step3_body_add')}</strong> {t('docs.gs_step3_body_rest')}
                </Step>
                <Step number={4} title={t('docs.gs_step4_title')}>
                    {t('docs.gs_step4_body_prefix')} <strong>{t('docs.gs_step4_body_save_next')}</strong>
                    {t('docs.gs_step4_body_end')}
                </Step>
                <Step number={5} title={t('docs.gs_step5_title')}>
                    {t('docs.gs_step5_body')}
                </Step>

                <InfoBox>
                    <strong>{t('docs.gs_guided_tour_label')}</strong> {t('docs.gs_guided_tour_body')}{' '}
                    <strong>{t('docs.gs_guided_tour_settings_path')}</strong>
                    {t('docs.gs_guided_tour_end')} {t('docs.guided_tour_page_tours_prefix')}{' '}
                    <strong>&ldquo;{t('tutorial.page_tour_button')}&rdquo;</strong>{' '}
                    {t('docs.guided_tour_page_tours_suffix')}
                </InfoBox>
                <InfoBox>
                    <strong>{t('docs.gs_finding_help_label')}</strong> {t('docs.gs_finding_help_body')}
                </InfoBox>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginTop: 12 }}>
                    {t('docs.gs_palette_body')}
                </p>
            </FeatureSection>

            <FeatureSection icon={PlayCircle} title={t('tutorial.tour_directory_title')} color="#8b5cf6">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('tutorial.tour_directory_intro')}
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
                    {TOUR_CATALOG.map((entry) => (
                        <div
                            key={entry.id}
                            style={{
                                background: 'var(--bg-card)',
                                border: '1px solid var(--border)',
                                borderRadius: 8,
                                padding: '12px 14px',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 6,
                            }}
                        >
                            <div style={{ fontWeight: 600, color: 'var(--text)' }}>{t(entry.titleKey)}</div>
                            <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', lineHeight: 1.5, flex: 1 }}>
                                {t(entry.descKey)}
                            </div>
                            {entry.path ? (
                                <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    style={{ alignSelf: 'flex-start' }}
                                    onClick={() => {
                                        requestTour(entry.id);
                                        navigate(entry.path!);
                                    }}
                                >
                                    <PlayCircle size={14} aria-hidden="true" /> {t('tutorial.tour_directory_start')}
                                </button>
                            ) : (
                                <span className="text-muted text-xs">{t('tutorial.tour_directory_detail_only')}</span>
                            )}
                        </div>
                    ))}
                </div>
            </FeatureSection>

            <FeatureSection icon={LayoutDashboard} title={t('docs.gs_snapshot_title')} color="#0ea5e9">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 12 }}>
                    {t('docs.gs_snapshot_intro')}
                </p>
                <FeatureList
                    items={[
                        t('docs.gs_snapshot_item_columns'),
                        t('docs.gs_snapshot_item_colors'),
                        t('docs.gs_snapshot_item_filter'),
                        t('docs.gs_snapshot_item_drilldown'),
                        t('docs.gs_dashboard_quick_actions'),
                    ]}
                />
            </FeatureSection>

            <FeatureSection icon={Layers} title={t('docs.gs_modes_title')} color="#6366f1">
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                    {[
                        {
                            title: t('docs.gs_mode_offline_title'),
                            desc: t('docs.gs_mode_offline_desc'),
                            color: '#64748b',
                        },
                        {
                            title: t('docs.gs_mode_cloud_title'),
                            desc: t('docs.gs_mode_cloud_desc'),
                            color: '#6366f1',
                        },
                        {
                            title: t('docs.gs_mode_docker_title'),
                            desc: t('docs.gs_mode_docker_desc'),
                            color: '#0891b2',
                        },
                    ].map((m) => (
                        <div
                            key={m.title}
                            style={{
                                background: 'var(--bg-card)',
                                border: '1px solid var(--border)',
                                borderLeft: `3px solid ${m.color}`,
                                borderRadius: 8,
                                padding: '12px 14px',
                            }}
                        >
                            <div style={{ fontWeight: 700, marginBottom: 4, fontSize: '0.9rem', color: 'var(--text)' }}>
                                {m.title}
                            </div>
                            <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
                                {m.desc}
                            </div>
                        </div>
                    ))}
                </div>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginTop: 12 }}>
                    {t('docs.gs_mode_cloud_marker')}
                </p>
            </FeatureSection>

            <FeatureSection icon={Settings} title={t('docs.gs_themes_title')} color="#ec4899">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 12 }}>
                    {t('docs.gs_themes_intro_prefix')} <strong>{t('docs.gs_themes_intro_path')}</strong>
                    {t('docs.gs_themes_intro_end')}
                </p>
                <FeatureList
                    items={[
                        t('docs.gs_themes_item_accent'),
                        t('docs.gs_themes_item_font'),
                        t('docs.gs_themes_item_bundles'),
                        t('docs.gs_themes_item_export_font'),
                        t('docs.gs_themes_item_dyslexia'),
                        t('docs.gs_themes_item_character_shortcuts'),
                    ]}
                />
            </FeatureSection>

            <FeatureSection icon={GraduationCap} title={t('docs.gs_classes_title')} color="#14b8a6">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 12 }}>
                    {t('docs.gs_classes_intro')}
                </p>
                <FeatureList
                    items={[
                        t('docs.gs_classes_item_cohorts'),
                        t('docs.gs_classes_item_year'),
                        t('docs.gs_classes_item_track'),
                        t('docs.gs_classes_item_student_track'),
                        t('docs.gs_classes_item_menu'),
                        t('docs.gs_classes_item_color'),
                        t('docs.gs_classes_item_scope'),
                        t('docs.gs_classes_item_share'),
                    ]}
                />
            </FeatureSection>

            <FeatureSection icon={Download} title={t('docs.gs_install_title')} color="#0ea5e9">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6 }}>
                    {t('docs.gs_install_body')}
                </p>
            </FeatureSection>

            <FeatureSection icon={Search} title={t('docs.gs_search_title')} color="#f59e0b">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 12 }}>
                    {t('docs.gs_search_intro_prefix')} <strong>{t('docs.gs_search_intro_hotkey')}</strong>{' '}
                    {t('docs.gs_search_intro_suffix')}
                </p>
                <FeatureList
                    items={[
                        t('docs.gs_search_item_types'),
                        t('docs.gs_palette_pages'),
                        t('docs.gs_tab_links'),
                        t('docs.gs_shortcuts_between_pages'),
                        t('docs.gs_more_shortcuts'),
                        t('docs.gs_search_item_filters'),
                        t('docs.gs_search_item_year_track'),
                        t('docs.gs_search_item_grade_shortcut'),
                        t('docs.gs_search_item_active_class'),
                        t('docs.gs_search_item_portal'),
                    ]}
                />
            </FeatureSection>
        </div>
    );
}
