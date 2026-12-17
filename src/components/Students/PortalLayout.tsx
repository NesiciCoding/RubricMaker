import type { ReactNode } from 'react';

// Sections scroll to just below the sticky tab bar, whose height grows when the tabs wrap on phones.
export const SECTION_SCROLL_MARGIN = 'calc(var(--portal-nav-h, 62px) + 8px)';

export function StatCard({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
    return (
        <div
            style={{
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
                borderRadius: 10,
                padding: '14px 16px',
                display: 'flex',
                alignItems: 'center',
                gap: 10,
            }}
        >
            <div style={{ color: 'var(--accent-text)', flexShrink: 0 }}>{icon}</div>
            <div>
                <div style={{ fontSize: '1.1rem', fontWeight: 700 }}>{value}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{label}</div>
            </div>
        </div>
    );
}

export function Section({ title, id, children }: { title: string; id?: string; children: ReactNode }) {
    return (
        <div
            id={id}
            style={{
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
                borderRadius: 12,
                padding: '18px 20px',
                scrollMarginTop: SECTION_SCROLL_MARGIN,
            }}
        >
            <h2
                style={{
                    margin: '0 0 14px',
                    fontSize: '0.9rem',
                    fontWeight: 600,
                    color: 'var(--text-muted)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                }}
            >
                {title}
            </h2>
            {children}
        </div>
    );
}
