import React from 'react';
import { useTranslation } from 'react-i18next';
import { HEAT_TEXT, pctToHeatTint } from '../../utils/masteryColorScale';

interface Props {
    students: { id: string; name: string }[];
    criteria: { id: string; title: string }[];
    scores: Record<string, Record<string, number>>;
    /** Student id currently expanded inline. */
    expandedId?: string | null;
    /** Called when a student row's name is clicked, to toggle expansion. */
    onToggleExpand?: (studentId: string) => void;
    /** Renders the expanded detail row's content for a given student. */
    renderDetail?: (studentId: string) => React.ReactNode;
}

function truncate(str: string, max = 13): string {
    return str.length > max ? str.slice(0, max) + '…' : str;
}

export default function CriterionHeatmap({
    students,
    criteria,
    scores,
    expandedId,
    onToggleExpand,
    renderDetail,
}: Props) {
    const { t } = useTranslation();
    if (students.length === 0 || criteria.length === 0) {
        return (
            <p className="text-muted text-sm" style={{ textAlign: 'center', padding: '24px 0' }}>
                {t('statistics.no_data')}
            </p>
        );
    }

    // The student-name column stays pinned while the criterion columns scroll horizontally,
    // so rows remain identifiable at tablet width (UX-audit finding: names scrolled out of view).
    const stickyCol: React.CSSProperties = {
        position: 'sticky',
        left: 0,
        zIndex: 1,
        background: 'var(--bg-card)',
        boxShadow: '2px 0 4px -2px rgba(0,0,0,0.12)',
    };

    const colCount = criteria.length + 1; // +1 for student name column

    return (
        <div className="focus-room" style={{ overflowX: 'auto' }}>
            <div
                style={{
                    display: 'grid',
                    gridTemplateColumns: `160px repeat(${criteria.length}, minmax(52px, 1fr))`,
                    gap: 2,
                    minWidth: colCount * 54,
                }}
            >
                {/* Header row */}
                <div style={stickyCol} />
                {criteria.map((c) => (
                    <div
                        key={c.id}
                        title={c.title}
                        style={{
                            fontSize: '0.68rem',
                            fontWeight: 600,
                            color: 'var(--text-muted)',
                            whiteSpace: 'nowrap',
                            height: 32,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            textAlign: 'center',
                        }}
                    >
                        {truncate(c.title)}
                    </div>
                ))}
                {/* Data rows */}
                {students.map((s) => {
                    const expanded = expandedId === s.id;
                    return (
                        <React.Fragment key={s.id}>
                            <div
                                role={onToggleExpand ? 'button' : undefined}
                                tabIndex={onToggleExpand ? 0 : undefined}
                                onClick={onToggleExpand ? () => onToggleExpand(s.id) : undefined}
                                style={{
                                    ...stickyCol,
                                    fontSize: '0.78rem',
                                    color: 'var(--text)',
                                    display: 'flex',
                                    alignItems: 'center',
                                    paddingRight: 8,
                                    whiteSpace: 'nowrap',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    cursor: onToggleExpand ? 'pointer' : undefined,
                                    fontWeight: expanded ? 700 : 400,
                                }}
                                title={s.name}
                            >
                                {s.name}
                            </div>
                            {criteria.map((c) => {
                                const pct: number | undefined = scores[s.id]?.[c.id];
                                // A question this student was never given (another variant) has no score at all.
                                if (pct === undefined) {
                                    return (
                                        <div
                                            key={c.id}
                                            title={`${s.name} — ${c.title}: ${t('statistics.heatmap_not_presented')}`}
                                            style={{
                                                background: 'var(--bg-elevated)',
                                                color: 'var(--text-muted)',
                                                fontSize: '0.7rem',
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                borderRadius: 4,
                                                height: 28,
                                            }}
                                        >
                                            —
                                        </div>
                                    );
                                }
                                return (
                                    <div
                                        key={c.id}
                                        title={`${s.name} — ${c.title}: ${pct}%`}
                                        style={{
                                            background: pctToHeatTint(pct),
                                            color: HEAT_TEXT,
                                            fontSize: '0.7rem',
                                            fontWeight: 600,
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            borderRadius: 4,
                                            height: 28,
                                        }}
                                    >
                                        {pct}%
                                    </div>
                                );
                            })}
                            {expanded && renderDetail && (
                                <div
                                    style={{
                                        gridColumn: '1 / -1',
                                        padding: '8px 4px 12px',
                                        borderBottom: '1px solid var(--border)',
                                    }}
                                >
                                    {renderDetail(s.id)}
                                </div>
                            )}
                        </React.Fragment>
                    );
                })}
            </div>
        </div>
    );
}
