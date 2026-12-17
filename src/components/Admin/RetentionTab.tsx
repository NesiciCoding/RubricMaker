import { useTranslation } from 'react-i18next';
import { AlertTriangle } from 'lucide-react';
import { useDbStatus } from '../../hooks/useDbStatus';

// ─── Retention tab ────────────────────────────────────────────────────────────

export default function RetentionTab() {
    const { t } = useTranslation();
    const dbStatus = useDbStatus();
    return (
        <div style={{ maxWidth: 560, display: 'flex', flexDirection: 'column', gap: 24 }}>
            <div>
                <p style={{ color: 'var(--text)', lineHeight: 1.6 }}>
                    {dbStatus.isConnected ? t('admin.retention_desc') : t('admin.retention_desc_local')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem', marginTop: 8 }}>
                    {t('admin.retention_per_school')}
                </p>
            </div>

            <div
                className="card"
                style={{
                    borderLeft: '3px solid #f59e0b',
                    display: 'flex',
                    gap: 12,
                    alignItems: 'flex-start',
                }}
            >
                <AlertTriangle size={18} style={{ color: '#f59e0b', flexShrink: 0, marginTop: 2 }} />
                <div>
                    <p style={{ margin: '0 0 4px', fontWeight: 600, color: 'var(--text)', fontSize: '0.9rem' }}>
                        {t('admin.anon_auth_title')}
                    </p>
                    <p style={{ margin: '0 0 8px', color: 'var(--text-muted)', fontSize: '0.85rem', lineHeight: 1.5 }}>
                        {t('admin.anon_auth_desc')}
                    </p>
                    <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.82rem', lineHeight: 1.5 }}>
                        {t('admin.anon_auth_hint')}
                    </p>
                </div>
            </div>
        </div>
    );
}
