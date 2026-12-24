import { Database, Settings, Shield } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { FeatureList, FeatureSection } from './DocsBlocks';

export default function DataTab() {
    const { t } = useTranslation();
    return (
        <div>
            <FeatureSection icon={Database} title={t('docs.da_management_title')} color="#6366f1">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 16 }}>
                    {t('docs.da_management_intro')}
                </p>
                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.da_backup_title')}
                </h3>
                <FeatureList
                    items={[
                        t('docs.da_backup_item_export'),
                        t('docs.da_backup_item_restore'),
                        t('docs.da_backup_item_docker'),
                    ]}
                />

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.da_sync_title')}
                </h3>
                <FeatureList
                    items={[
                        t('docs.da_sync_item_env'),
                        t('docs.da_sync_item_source'),
                        t('docs.da_sync_item_collab'),
                        t('docs.da_sync_item_otp'),
                        t('docs.da_sync_item_student_password'),
                        t('docs.da_sync_item_conflict'),
                        t('docs.da_sync_item_loading'),
                        t('docs.da_sync_item_pending'),
                        t('docs.da_sync_item_lost_file'),
                    ]}
                />

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.da_stress_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6 }}>
                    {t('docs.da_stress_body_prefix')} <code>VITE_STRESS_TEST_LOGGING=true</code>{' '}
                    {t('docs.da_stress_body_mid')} <code>client_logs</code> {t('docs.da_stress_body_suffix')}
                </p>

                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.da_highlights_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6 }}>
                    {t('docs.da_highlights_body')}
                </p>
                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', margin: '16px 0 8px' }}>
                    {t('docs.da_errors_title')}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6 }}>
                    {t('docs.da_errors_body_prefix')} <code>VITE_ERROR_REPORTING=true</code>{' '}
                    {t('docs.da_errors_body_suffix')}
                </p>
            </FeatureSection>

            <FeatureSection icon={Shield} title={t('docs.da_admin_title')} color="#ef4444">
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: 8 }}>
                    {t('docs.da_admin_intro_prefix')} <code>/admin</code> {t('docs.da_admin_intro_suffix')}
                </p>
                <FeatureList
                    items={[
                        t('docs.da_admin_item_users'),
                        t('docs.da_admin_item_schools'),
                        t('docs.da_admin_item_database'),
                        t('docs.da_admin_item_data'),
                        t('docs.da_admin_item_backup'),
                        t('docs.da_admin_item_retention'),
                        t('docs.da_admin_item_audit'),
                        t('docs.da_admin_item_archive'),
                        t('docs.da_archive_materials'),
                    ]}
                />
            </FeatureSection>

            <FeatureSection icon={Settings} title={t('docs.da_settings_title')} color="#64748b">
                <FeatureList
                    items={[
                        t('docs.da_settings_item_theme'),
                        t('docs.da_settings_item_portal_scope'),
                        t('docs.da_settings_item_scales'),
                        t('docs.da_settings_item_standards'),
                        t('docs.da_settings_item_lang'),
                        t('docs.da_settings_item_tour'),
                        t('docs.da_settings_item_backup'),
                        t('docs.da_settings_item_device_storage'),
                        t('docs.da_settings_item_sync_tally'),
                        t('docs.da_settings_item_offline_files'),
                        t('docs.da_settings_item_export_templates'),
                    ]}
                />
            </FeatureSection>
        </div>
    );
}
