import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { getRouteTree, type RouteNode } from '../../data/docsRouteTree';

const BADGE_LABEL_KEYS: Record<NonNullable<RouteNode['badge']>, string> = {
    public: 'docs.badge_public',
    student: 'docs.badge_student',
    admin: 'docs.badge_admin',
};

/** A path with no parameter can be opened as it stands; one with `:id` needs a real record. */
function isOpenable(path: string): boolean {
    return !path.includes(':') && !path.includes('*');
}

function RouteCard({ node, depth = 0 }: { node: RouteNode; depth?: number }) {
    const { t } = useTranslation();
    return (
        <div style={{ marginLeft: depth * 24 }}>
            <div
                style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 10,
                    padding: '10px 14px',
                    borderRadius: 8,
                    background: 'var(--bg-card)',
                    border: `1px solid var(--border)`,
                    borderLeft: `3px solid ${node.color}`,
                    marginBottom: 6,
                    position: 'relative',
                }}
            >
                <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <code
                            style={{
                                fontSize: '0.78rem',
                                background: 'var(--bg-elevated)',
                                padding: '2px 6px',
                                borderRadius: 4,
                                color: node.color,
                                fontWeight: 600,
                                flexShrink: 0,
                            }}
                        >
                            {node.path}
                        </code>
                        {isOpenable(node.path) ? (
                            <Link to={node.path} style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text)' }}>
                                {node.label}
                            </Link>
                        ) : (
                            <span style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text)' }}>
                                {node.label}
                            </span>
                        )}
                        {node.badge && (
                            <span
                                style={{
                                    fontSize: '0.68rem',
                                    padding: '1px 7px',
                                    borderRadius: 20,
                                    background:
                                        node.badge === 'admin'
                                            ? '#fee2e2'
                                            : node.badge === 'student'
                                              ? '#d1fae5'
                                              : '#dbeafe',
                                    color:
                                        node.badge === 'admin'
                                            ? '#dc2626'
                                            : node.badge === 'student'
                                              ? '#065f46'
                                              : '#1d4ed8',
                                    fontWeight: 600,
                                }}
                            >
                                {t(BADGE_LABEL_KEYS[node.badge])}
                            </span>
                        )}
                    </div>
                    <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
                        {node.description}
                    </p>
                </div>
            </div>
            {node.children?.map((child) => (
                <div key={child.path} style={{ display: 'flex', alignItems: 'flex-start', gap: 0 }}>
                    <div
                        style={{
                            width: 20,
                            borderLeft: '2px dashed var(--border)',
                            borderBottom: '2px dashed var(--border)',
                            marginLeft: 16,
                            marginTop: -2,
                            height: 24,
                            flexShrink: 0,
                            marginBottom: 0,
                        }}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                        <RouteCard node={child} depth={0} />
                    </div>
                </div>
            ))}
        </div>
    );
}

export default function RouteMapTab() {
    const { t } = useTranslation();
    const routeTree = getRouteTree(t);
    return (
        <div>
            <p style={{ color: 'var(--text-muted)', marginBottom: 24, fontSize: '0.9rem', lineHeight: 1.6 }}>
                {t('docs.route_map_intro')}{' '}
                <strong style={{ color: '#1d4ed8' }}>{t('docs.route_map_intro_public')}</strong>{' '}
                {t('docs.route_map_intro_middle')}{' '}
                <strong style={{ color: '#dc2626' }}>{t('docs.route_map_intro_admin')}</strong>{' '}
                {t('docs.route_map_intro_suffix')} {t('docs.route_map_click_hint')}
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {routeTree.map((node) => (
                    <RouteCard key={node.path} node={node} />
                ))}
            </div>
        </div>
    );
}
