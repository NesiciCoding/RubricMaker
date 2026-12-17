import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Filter } from 'lucide-react';
import Papa from 'papaparse';
import type { AuditCategory, AuditRow } from '../../types';
import { CSV_UNPARSE_OPTIONS } from '../../utils/csvOptions';
import { downloadCsv } from '../../utils/csvDownload';
import { auditActorLabel, formatAuditDetails } from '../../utils/auditFormat';
import { formatDateTime } from '../../utils/dateFormat';
import { TableSkeleton } from '../ui/Skeleton';
import { storageSync } from '../../services/database';
import { useDbStatus } from '../../hooks/useDbStatus';

// ─── Audit tab ───────────────────────────────────────────────────────────────

const CATEGORY_COLORS: Record<AuditCategory, string> = {
    admin: '#ef4444',
    grade: '#3b82f6',
    export: '#8b5cf6',
    auth: '#f59e0b',
};

export default function AuditTab() {
    const { t } = useTranslation();
    const dbStatus = useDbStatus();
    const [rows, setRows] = useState<AuditRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [category, setCategory] = useState<AuditCategory | 'all'>('all');
    const [page, setPage] = useState(0);
    const PAGE_SIZE = 50;

    useEffect(() => {
        if (!dbStatus.isConnected) {
            setLoading(false);
            return;
        }
        setLoading(true);
        const client = storageSync.adapter.getClient();
        if (!client) {
            setLoading(false);
            return;
        }
        let cancelled = false;
        const query = (columns: string) => {
            let q = client
                .from('audit_logs')
                .select(columns)
                .order('created_at', { ascending: false })
                .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);
            if (category !== 'all') q = q.eq('category', category);
            return q;
        };
        // Embed the actor's profile; fall back to the bare rows if the embed is unavailable.
        void query('*, actor:profiles!audit_logs_actor_id_fkey(display_name, email)')
            .then((res) => (res.error ? query('*') : res))
            .then(
                ({ data, error }) => {
                    if (cancelled) return;
                    if (error) console.warn('[audit] fetch failed', error.message);
                    setRows((data as unknown as AuditRow[]) ?? []);
                    setLoading(false);
                },
                (err: unknown) => {
                    if (cancelled) return;
                    console.warn('[audit] fetch error', err);
                    setLoading(false);
                }
            );
        return () => {
            cancelled = true;
        };
    }, [dbStatus.isConnected, category, page]);

    function exportCsv() {
        const header = [
            'timestamp',
            'category',
            'action',
            'entity_type',
            'entity_id',
            'actor_id',
            'actor_name',
            'actor_email',
            'details',
        ];
        const csv = Papa.unparse(
            [
                header,
                ...rows.map((r) => [
                    r.created_at,
                    r.category,
                    r.action,
                    r.entity_type ?? '',
                    r.entity_id ?? '',
                    r.actor_id ?? '',
                    r.actor?.display_name ?? '',
                    r.actor?.email ?? '',
                    r.details ? JSON.stringify(r.details) : '',
                ]),
            ],
            CSV_UNPARSE_OPTIONS
        );
        downloadCsv(csv, `audit_log_${new Date().toISOString().slice(0, 10)}.csv`);
    }

    if (!dbStatus.isConnected) {
        return <p style={{ color: 'var(--text-muted)' }}>{t('admin.db_required')}</p>;
    }

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <Filter size={14} style={{ color: 'var(--text-muted)' }} />
                {(['all', 'admin', 'grade', 'export', 'auth'] as const).map((c) => (
                    <button
                        key={c}
                        className={`btn btn-sm ${category === c ? 'btn-primary' : 'btn-ghost'}`}
                        onClick={() => {
                            setCategory(c);
                            setPage(0);
                        }}
                    >
                        {c === 'all' ? t('common.all') : t(`admin.audit_category_${c}`)}
                    </button>
                ))}
                <button className="btn btn-sm btn-ghost" onClick={exportCsv} style={{ marginLeft: 'auto' }}>
                    <Download size={13} /> {t('common.export_csv')}
                </button>
            </div>

            {loading ? (
                <TableSkeleton
                    rows={8}
                    columnWidths={['14%', '12%', '28%', '18%', '16%', '12%']}
                    label={t('admin.audit_loading')}
                />
            ) : rows.length === 0 ? (
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>{t('admin.audit_empty')}</p>
            ) : (
                <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                        <thead>
                            <tr style={{ borderBottom: '1px solid var(--border)', color: 'var(--text-muted)' }}>
                                <th style={{ textAlign: 'left', padding: '6px 8px' }}>{t('admin.audit_col_time')}</th>
                                <th style={{ textAlign: 'left', padding: '6px 8px' }}>
                                    {t('admin.audit_col_category')}
                                </th>
                                <th style={{ textAlign: 'left', padding: '6px 8px' }}>{t('admin.audit_col_action')}</th>
                                <th style={{ textAlign: 'left', padding: '6px 8px' }}>{t('admin.audit_col_entity')}</th>
                                <th style={{ textAlign: 'left', padding: '6px 8px' }}>{t('admin.audit_col_actor')}</th>
                                <th style={{ textAlign: 'left', padding: '6px 8px' }}>
                                    {t('admin.audit_col_details')}
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((r) => (
                                <tr key={r.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                                    <td
                                        style={{ padding: '6px 8px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}
                                    >
                                        {formatDateTime(r.created_at)}
                                    </td>
                                    <td style={{ padding: '6px 8px' }}>
                                        <span
                                            style={{
                                                background: `${CATEGORY_COLORS[r.category]}20`,
                                                color: CATEGORY_COLORS[r.category],
                                                border: `1px solid ${CATEGORY_COLORS[r.category]}40`,
                                                borderRadius: 4,
                                                padding: '1px 6px',
                                                fontSize: '0.78rem',
                                                fontWeight: 600,
                                            }}
                                        >
                                            {t(`admin.audit_category_${r.category}`)}
                                        </span>
                                    </td>
                                    <td style={{ padding: '6px 8px' }}>{r.action}</td>
                                    <td
                                        style={{
                                            padding: '6px 8px',
                                            color: 'var(--text-muted)',
                                            fontSize: '0.8rem',
                                            wordBreak: 'break-all',
                                        }}
                                    >
                                        {r.entity_type && `${r.entity_type}${r.entity_id ? ` / ${r.entity_id}` : ''}`}
                                    </td>
                                    <td
                                        style={{ padding: '6px 8px', fontSize: '0.8rem' }}
                                        title={r.actor_id ?? undefined}
                                    >
                                        {auditActorLabel(r) ??
                                            (r.actor_id ? r.actor_id : t('admin.audit_actor_system'))}
                                    </td>
                                    <td
                                        style={{
                                            padding: '6px 8px',
                                            color: 'var(--text-muted)',
                                            fontSize: '0.8rem',
                                            wordBreak: 'break-word',
                                        }}
                                    >
                                        {formatAuditDetails(r.details)}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            {(page > 0 || rows.length === PAGE_SIZE) && (
                <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
                    {page > 0 && (
                        <button className="btn btn-sm btn-ghost" onClick={() => setPage((p) => p - 1)}>
                            {t('common.prev')}
                        </button>
                    )}
                    {rows.length === PAGE_SIZE && (
                        <button className="btn btn-sm btn-ghost" onClick={() => setPage((p) => p + 1)}>
                            {t('common.next')}
                        </button>
                    )}
                </div>
            )}
        </div>
    );
}
