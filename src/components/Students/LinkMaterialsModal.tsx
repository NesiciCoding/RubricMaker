import { BookOpen } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Modal from '../ui/Modal';
import { EmptyState } from '../ui/EmptyState';

export default function LinkMaterialsModal({
    titleId,
    title,
    intro,
    emptyLabel,
    items,
    linkedIds,
    onToggle,
    onClear,
    onClose,
    returnFocusTo,
}: {
    titleId: string;
    title: string;
    intro: string;
    emptyLabel: string;
    items: { id: string; name: string; subtitle?: string }[];
    linkedIds: string[];
    onToggle: (id: string) => void;
    onClear: () => void;
    onClose: () => void;
    returnFocusTo?: HTMLElement | null;
}) {
    const { t } = useTranslation();
    return (
        <Modal titleId={titleId} onClose={onClose} returnFocusTo={returnFocusTo}>
            <div className="modal-header">
                <h3 id={titleId}>{title}</h3>
                <button className="btn btn-ghost btn-icon" onClick={onClose} aria-label={t('common.close')}>
                    ✕
                </button>
            </div>
            <div className="modal-body">
                <p style={{ marginBottom: 16, color: 'var(--text-muted)', fontSize: '0.9rem' }}>{intro}</p>
                {items.length === 0 ? (
                    <EmptyState icon={BookOpen} iconSize={28} description={emptyLabel} />
                ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {items.map((item) => {
                            const linked = linkedIds.includes(item.id);
                            return (
                                <label
                                    key={item.id}
                                    style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: 10,
                                        padding: '10px 12px',
                                        borderRadius: 8,
                                        cursor: 'pointer',
                                        background: linked ? 'var(--accent-soft)' : 'var(--bg-2)',
                                        border: `1px solid ${linked ? 'var(--accent)' : 'var(--border)'}`,
                                    }}
                                >
                                    <input
                                        type="checkbox"
                                        checked={linked}
                                        onChange={() => onToggle(item.id)}
                                        style={{
                                            width: 16,
                                            height: 16,
                                            accentColor: 'var(--accent)',
                                            flexShrink: 0,
                                        }}
                                    />
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                        <div style={{ fontWeight: 500, fontSize: '0.92rem' }}>{item.name}</div>
                                        {item.subtitle && (
                                            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                                {item.subtitle}
                                            </div>
                                        )}
                                    </div>
                                </label>
                            );
                        })}
                    </div>
                )}
            </div>
            <div className="modal-footer">
                <button className="btn btn-secondary" onClick={onClear}>
                    {t('studentsPage.link_materials_clear')}
                </button>
                <button className="btn btn-primary" onClick={onClose}>
                    {t('common.close')}
                </button>
            </div>
        </Modal>
    );
}
