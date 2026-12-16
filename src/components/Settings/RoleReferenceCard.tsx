import { User } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { UserRole } from '../../types';
import { ROLE_META, ROLES } from '../../utils/roleMeta';

export function RoleBadge({ role, style }: { role: UserRole; style?: React.CSSProperties }) {
    const { t } = useTranslation();
    const { Icon, badgeClass, labelKey } = ROLE_META[role];
    return (
        <span className={`role-badge ${badgeClass}`} style={style}>
            <Icon size={13} aria-hidden="true" /> {t(labelKey)}
        </span>
    );
}

/** What each role may do, with the current one marked. */
export function RoleReferenceCard({ current }: { current: UserRole }) {
    const { t } = useTranslation();
    return (
        <div className="card">
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 16 }}>
                <User size={20} style={{ color: 'var(--accent-text)' }} aria-hidden="true" />
                <h2 style={{ margin: 0 }}>{t('settings.role_reference')}</h2>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {ROLES.map((r) => (
                    <div
                        key={r}
                        style={{
                            display: 'flex',
                            alignItems: 'flex-start',
                            gap: 12,
                            padding: '12px 14px',
                            background: 'var(--bg-elevated)',
                            borderRadius: 10,
                            border: current === r ? '1.5px solid var(--accent)' : '1px solid var(--border)',
                        }}
                    >
                        <RoleBadge role={r} style={{ flexShrink: 0, marginTop: 1 }} />
                        <p className="text-muted text-sm" style={{ margin: 0 }}>
                            {t(ROLE_META[r].descriptionKey)}
                        </p>
                        {current === r && (
                            <span className="badge badge-blue" style={{ marginLeft: 'auto', flexShrink: 0 }}>
                                {t('settings.role_current')}
                            </span>
                        )}
                    </div>
                ))}
            </div>
        </div>
    );
}
