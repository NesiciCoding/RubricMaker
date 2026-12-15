import React from 'react';

interface StepProps {
    number: number;
    title: string;
    children: React.ReactNode;
}

export function Step({ number, title, children }: StepProps) {
    return (
        <div style={{ display: 'flex', gap: 16, marginBottom: 24 }}>
            <div
                style={{
                    width: 32,
                    height: 32,
                    borderRadius: '50%',
                    background: 'var(--accent)',
                    color: '#fff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 700,
                    fontSize: '0.9rem',
                    flexShrink: 0,
                    marginTop: 2,
                }}
            >
                {number}
            </div>
            <div style={{ flex: 1 }}>
                <h3 style={{ margin: '0 0 6px', fontSize: '1rem', fontWeight: 700, color: 'var(--text)' }}>{title}</h3>
                <div style={{ color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.6 }}>{children}</div>
            </div>
        </div>
    );
}

interface FeatureSectionProps {
    icon: React.ElementType;
    title: string;
    color: string;
    children: React.ReactNode;
}

export function FeatureSection({ icon: Icon, title, color, children }: FeatureSectionProps) {
    return (
        <div style={{ marginBottom: 32 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
                <div
                    style={{
                        width: 36,
                        height: 36,
                        borderRadius: 10,
                        background: `${color}18`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                    }}
                >
                    <Icon size={18} style={{ color }} />
                </div>
                <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700, color: 'var(--text)' }}>{title}</h2>
            </div>
            {children}
        </div>
    );
}

export function FeatureList({ items }: { items: string[] }) {
    return (
        <ul style={{ margin: '0 0 16px', paddingLeft: 20 }}>
            {items.map((item, i) => (
                <li
                    key={i}
                    style={{ marginBottom: 6, color: 'var(--text-muted)', fontSize: '0.9rem', lineHeight: 1.5 }}
                >
                    {item}
                </li>
            ))}
        </ul>
    );
}

export function InfoBox({ children, color = 'var(--accent-text)' }: { children: React.ReactNode; color?: string }) {
    return (
        <div
            style={{
                background: `${color}12`,
                borderLeft: `3px solid ${color}`,
                borderRadius: 6,
                padding: '10px 14px',
                marginBottom: 16,
                fontSize: '0.88rem',
                color: 'var(--text-muted)',
                lineHeight: 1.6,
            }}
        >
            {children}
        </div>
    );
}
