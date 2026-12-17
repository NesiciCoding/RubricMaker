import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BookOpen, ChevronDown, ChevronUp, Files, MoveLeft, MoveRight, Plus, Trash2, Wand2 } from 'lucide-react';
import type { RubricCriterion, RubricFormat, RubricLevel, ScoringMode } from '../../types';
import { nanoid } from '../../utils/nanoid';
import { distributeWeights, remainingWeight } from '../../utils/rubricWeights';
import { newCriterion, newLevel, sharedColumns, subItemPreview } from '../../utils/rubricBuilderHelpers';

// WYSIWYG Editor
interface WYSIWYGProps {
    name: string;
    setName: (n: string) => void;
    criteria: RubricCriterion[];
    format: RubricFormat;
    updateCriterion: (cid: string, patch: Partial<RubricCriterion>) => void;
    updateLevel: (cid: string, lid: string, patch: Partial<RubricLevel>) => void;
    addCriterion: () => void;
    criteriaSetter: React.Dispatch<React.SetStateAction<RubricCriterion[]>>;
    deleteCriterion: (cid: string) => void;
    totalMaxPoints: number;
    scoringMode: ScoringMode;
    onShowMarkdownHint: () => void;
}

// Very basic Markdown parser
function MarkdownRender({
    text,
    style,
    className,
    onClick,
}: {
    text: string;
    style?: React.CSSProperties;
    className?: string;
    onClick?: () => void;
}) {
    const { t } = useTranslation();
    if (!text)
        return (
            <div style={style} className={className} onClick={onClick}>
                <span style={{ opacity: 0.5 }}>{t('rubricBuilder.placeholder_click_to_edit')}</span>
            </div>
        );

    // Very naive markdown parsing for bold and italics
    const parts = text.split(/(\*\*.*?\*\*|\*.*?\*)/g);

    return (
        <div style={{ ...style, whiteSpace: 'pre-wrap', minHeight: 18 }} className={className} onClick={onClick}>
            {parts.map((part, i) => {
                if (part.startsWith('**') && part.endsWith('**')) {
                    return <strong key={i}>{part.slice(2, -2)}</strong>;
                }
                if (part.startsWith('*') && part.endsWith('*')) {
                    return <em key={i}>{part.slice(1, -1)}</em>;
                }
                return <span key={i}>{part}</span>;
            })}
        </div>
    );
}

const RUBRIC_BANK = [
    { title: 'Grammar & Spelling', desc: 'Correct usage of punctuation, spelling, and grammar.' },
    { title: 'Formatting & Layout', desc: 'Document follows required formatting rules and spacing.' },
    { title: 'Clarity of Expression', desc: 'Ideas are expressed clearly and logically.' },
    { title: 'Evidence & Support', desc: 'Claims are backed by solid evidence or citations.' },
    { title: 'Creativity & Originality', desc: 'Work shows unique thought and goes beyond basics.' },
];

export default function RubricWysiwygEditor({
    name,
    setName,
    criteria,
    format,
    updateCriterion,
    updateLevel,
    addCriterion,
    criteriaSetter,
    deleteCriterion,
    scoringMode,
    totalMaxPoints,
    onShowMarkdownHint,
}: WYSIWYGProps) {
    const { t } = useTranslation();
    const headers = criteria[0]?.levels ?? [];
    const { columnCount, headerLevels } = sharedColumns(criteria);
    const [editingCell, setEditingCell] = useState<string | null>(null);
    const [showStdDesc, setShowStdDesc] = useState(false);

    function updateLevelColumn(i: number, patch: Partial<RubricLevel>) {
        criteria.forEach((c) => {
            if (c.levels[i]) updateLevel(c.id, c.levels[i].id, patch);
        });
    }

    // Decided per level, so a single-point header never collapses another criterion's range.
    function setColumnPoints(i: number, field: 'minPoints' | 'maxPoints', value: number) {
        criteria.forEach((c) => {
            const l = c.levels[i];
            if (!l) return;
            updateLevel(
                c.id,
                l.id,
                l.minPoints === l.maxPoints ? { minPoints: value, maxPoints: value } : { [field]: value }
            );
        });
    }

    // Swapping on blur (not per keystroke) lets a teacher retype a bound without the other one
    // jumping, while still never leaving an inverted range behind.
    function normaliseColumnRange(i: number) {
        criteria.forEach((c) => {
            const l = c.levels[i];
            if (l && l.minPoints > l.maxPoints) {
                updateLevel(c.id, l.id, { minPoints: l.maxPoints, maxPoints: l.minPoints });
            }
        });
    }

    // Auto-resize textarea
    const handleInput = (e: React.FormEvent<HTMLTextAreaElement>) => {
        const target = e.target as HTMLTextAreaElement;
        target.style.height = 'auto';
        target.style.height = `${target.scrollHeight}px`;
    };

    const textareaStyle: React.CSSProperties = {
        width: '100%',
        background: 'transparent',
        border: '1px solid transparent',
        resize: 'none',
        overflow: 'hidden',
        fontFamily: 'inherit',
        fontSize: 'inherit',
        color: 'inherit',
        padding: 4,
        margin: -4,
        borderRadius: 4,
        fontWeight: 'inherit',
        textAlign: 'inherit',
    };

    const inputStyle: React.CSSProperties = {
        ...textareaStyle,
        display: 'inline-block',
        width: 'auto',
    };
    const pointInputStyle: React.CSSProperties = {
        ...inputStyle,
        width: '6ch',
        textAlign: 'center',
        padding: 0,
        margin: 0,
    };

    function addColumn() {
        criteriaSetter((prev) => {
            const { columnCount, headerLevels } = sharedColumns(prev);
            // Gaps in shorter criteria take over the existing column's label and points; only the
            // genuinely new column gets a fresh level.
            const fill = (j: number) => {
                const h = headerLevels[j];
                return h ? newLevel(h.minPoints, h.maxPoints, h.label) : newLevel(0, 0, 'New Level');
            };
            return prev.map((c) => ({
                ...c,
                levels: [
                    ...c.levels,
                    ...Array.from({ length: columnCount + 1 - c.levels.length }, (_, k) => fill(c.levels.length + k)),
                ],
            }));
        });
    }

    function moveLevel(lIdx: number, dir: -1 | 1) {
        criteriaSetter((prev) =>
            prev.map((c) => {
                const nextL = [...c.levels];
                const swap = lIdx + dir;
                if (swap < 0 || swap >= nextL.length) return c;
                [nextL[lIdx], nextL[swap]] = [nextL[swap], nextL[lIdx]];
                return { ...c, levels: nextL };
            })
        );
    }

    function moveCriterion(cIdx: number, dir: -1 | 1) {
        criteriaSetter((prev) => {
            const next = [...prev];
            const swap = cIdx + dir;
            /* v8 ignore next -- the up/down buttons are disabled at the boundaries */
            if (swap < 0 || swap >= next.length) return prev;
            [next[cIdx], next[swap]] = [next[swap], next[cIdx]];
            return next;
        });
    }

    function duplicateCriterionWysiwyg(cIdx: number) {
        criteriaSetter((prev) => {
            const source = prev[cIdx];
            const clone: RubricCriterion = {
                ...source,
                id: nanoid(),
                title: `${source.title} (Copy)`,
                levels: source.levels.map((l) => ({
                    ...l,
                    id: nanoid(),
                    subItems: l.subItems.map((si) => ({ ...si, id: nanoid() })),
                })),
            };
            const next = [...prev];
            next.splice(cIdx + 1, 0, clone);
            return next;
        });
    }

    function balanceWeights() {
        if (!criteria.length) return;
        criteriaSetter(distributeWeights);
    }

    function smartAllocatePoints() {
        if (!criteria.length || headers.length < 2) return;

        criteriaSetter((prev) =>
            prev.map((c) => {
                const nextLevels = [...c.levels];
                // Find max and min points from first and last level (assuming order)
                const pts1 = nextLevels[0].maxPoints;
                const pts2 = nextLevels[nextLevels.length - 1].maxPoints;

                const maxPts = Math.max(pts1, pts2);
                const minPts = Math.min(pts1, pts2);

                // Distribute evenly
                const step = (maxPts - minPts) / (nextLevels.length - 1);

                // Re-apply to all levels linearly
                return {
                    ...c,
                    levels: nextLevels.map((l, i) => {
                        // if it's highest to lowest
                        const rawScore = pts1 > pts2 ? pts1 - step * i : pts1 + step * i;
                        const roundedScore = Math.round(rawScore * 10) / 10;
                        return { ...l, minPoints: roundedScore, maxPoints: roundedScore };
                    }),
                };
            })
        );
    }

    function insertFromBank(item: { title: string; desc: string }) {
        criteriaSetter((c) => {
            const nc = newCriterion(remainingWeight(c));
            nc.title = item.title;
            nc.description = item.desc;
            // Match the level headers of the active rubric if they exist
            if (c.length > 0 && c[0].levels.length > 0) {
                nc.levels = c[0].levels.map((l) => ({
                    id: nanoid(),
                    label: l.label,
                    minPoints: l.minPoints,
                    maxPoints: l.maxPoints,
                    description: '',
                    subItems: [],
                }));
            }
            return [...c, nc];
        });
    }

    return (
        <div
            style={{
                fontFamily: format.fontFamily,
                fontSize: format.fontSize,
                background: 'var(--bg-card)',
                padding: 24,
                borderRadius: 12,
                border: '1px solid var(--border)',
                minHeight: 400,
            }}
        >
            {/* Toolbar */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginBottom: 16 }}>
                <button
                    className="btn btn-ghost btn-sm"
                    onClick={onShowMarkdownHint}
                    title={t('rubricBuilder.action_formatting_help')}
                    style={{ marginRight: 'auto', color: 'var(--text-muted)' }}
                >
                    <BookOpen size={13} style={{ marginRight: 4 }} /> {t('rubricBuilder.action_formatting_help')}
                </button>
                {criteria.some((c) => c.linkedStandard || (c.linkedStandards && c.linkedStandards.length > 0)) && (
                    <div
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 4,
                            fontSize: '0.75rem',
                            color: 'var(--text-muted)',
                        }}
                    >
                        {t('rubricBuilder.preview_standards_label')}
                        <div
                            style={{
                                display: 'flex',
                                background: 'var(--bg-elevated)',
                                borderRadius: 6,
                                padding: 2,
                                marginLeft: 4,
                            }}
                        >
                            <button
                                className={`btn btn-sm ${!showStdDesc ? 'btn-white shadow-sm' : 'btn-ghost'}`}
                                onClick={() => setShowStdDesc(false)}
                                style={{ fontSize: '0.72rem', padding: '2px 8px' }}
                            >
                                {t('rubricBuilder.preview_standards_code')}
                            </button>
                            <button
                                className={`btn btn-sm ${showStdDesc ? 'btn-white shadow-sm' : 'btn-ghost'}`}
                                onClick={() => setShowStdDesc(true)}
                                style={{ fontSize: '0.72rem', padding: '2px 8px' }}
                            >
                                {t('rubricBuilder.preview_standards_description')}
                            </button>
                        </div>
                    </div>
                )}
                <button
                    className="btn btn-secondary btn-sm"
                    onClick={smartAllocatePoints}
                    title={t('rubricBuilder.action_smart_allocate')}
                >
                    <Wand2 size={13} /> {t('rubricBuilder.action_smart_allocate')}
                    {scoringMode === 'total-points' && (
                        <span style={{ opacity: 0.5, fontSize: '0.9em' }}>
                            ({totalMaxPoints} {t('rubricBuilder.label_max')})
                        </span>
                    )}
                </button>
                {format.showWeights && (
                    <button
                        className="btn btn-secondary btn-sm"
                        onClick={balanceWeights}
                        title={t('rubricBuilder.action_balance_weights')}
                    >
                        <Wand2 size={13} /> {t('rubricBuilder.action_balance_weights')}
                    </button>
                )}
            </div>

            <textarea
                value={name}
                onChange={(e) => setName(e.target.value)}
                onInput={handleInput}
                placeholder={t('rubricBuilder.placeholder_name')}
                aria-label={t('rubricBuilder.name_label')}
                style={{ ...textareaStyle, fontSize: '1.8em', fontWeight: 700, marginBottom: 16, width: '100%' }}
                className="hover-border"
            />
            <table className="rubric-grid" style={{ tableLayout: 'fixed', width: '100%' }}>
                <thead>
                    <tr style={{ background: format.headerColor, color: format.headerTextColor }}>
                        <th
                            style={{
                                width: format.criterionColWidth,
                                textAlign: 'left',
                                border: format.showBorders ? '1px solid var(--border)' : 'none',
                            }}
                        >
                            <div style={{ padding: '12px 14px' }}>{t('rubricBuilder.label_criterion')}</div>
                        </th>
                        {headerLevels.map((h, i) => (
                            <th
                                key={h.id}
                                style={{
                                    width: format.levelColWidth,
                                    border: format.showBorders ? '1px solid var(--border)' : 'none',
                                    position: 'relative',
                                }}
                                className="designer-th"
                            >
                                <div
                                    style={{
                                        display: 'flex',
                                        gap: 4,
                                        position: 'absolute',
                                        top: 4,
                                        right: 4,
                                        opacity: 0,
                                    }}
                                    className="th-actions"
                                >
                                    <button
                                        className="btn btn-ghost btn-icon btn-sm"
                                        aria-label={t('rubricBuilder.action_move_level_left')}
                                        onClick={() => moveLevel(i, -1)}
                                        disabled={i === 0}
                                        style={{ padding: 2, height: 20, width: 20, color: 'inherit' }}
                                    >
                                        <MoveLeft size={12} />
                                    </button>
                                    <button
                                        className="btn btn-ghost btn-icon btn-sm"
                                        aria-label={t('rubricBuilder.action_move_level_right')}
                                        onClick={() => moveLevel(i, 1)}
                                        disabled={i === columnCount - 1}
                                        style={{ padding: 2, height: 20, width: 20, color: 'inherit' }}
                                    >
                                        <MoveRight size={12} />
                                    </button>
                                </div>
                                <div
                                    style={{
                                        display: 'flex',
                                        flexDirection: 'column',
                                        alignItems:
                                            format.headerTextAlign === 'left'
                                                ? 'flex-start'
                                                : format.headerTextAlign === 'right'
                                                  ? 'flex-end'
                                                  : 'center',
                                        padding: '12px 14px',
                                    }}
                                >
                                    <textarea
                                        value={h.label}
                                        onChange={(e) => updateLevelColumn(i, { label: e.target.value })}
                                        onInput={handleInput}
                                        placeholder={t('rubricBuilder.placeholder_level_name')}
                                        aria-label={t('rubricBuilder.placeholder_level_name')}
                                        style={{ ...textareaStyle, textAlign: 'center', fontWeight: 'bold' }}
                                        className="hover-border"
                                    />
                                    {/* CEFR badge — shown if any criterion has this level tagged */}
                                    {(() => {
                                        const tagged = criteria.map((c) => c.levels[i]?.cefrLevel).find(Boolean);
                                        if (!tagged) return null;
                                        const allSame = criteria.every((c) => c.levels[i]?.cefrLevel === tagged);
                                        return (
                                            <div
                                                style={{
                                                    marginTop: 4,
                                                    fontSize: '0.7rem',
                                                    fontWeight: 700,
                                                    padding: '1px 7px',
                                                    borderRadius: 4,
                                                    background: 'var(--accent)',
                                                    color: '#fff',
                                                    display: 'inline-block',
                                                }}
                                            >
                                                {allSame ? tagged : '~'}
                                            </div>
                                        );
                                    })()}
                                    {format.showPoints && (
                                        <div
                                            style={{
                                                fontSize: '0.85em',
                                                opacity: 0.8,
                                                marginTop: 4,
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                gap: 2,
                                            }}
                                        >
                                            (
                                            <input
                                                type="number"
                                                aria-label={
                                                    h.minPoints === h.maxPoints
                                                        ? t('rubricBuilder.label_level_points')
                                                        : t('rubricBuilder.label_min_pts')
                                                }
                                                value={h.minPoints}
                                                onChange={(e) =>
                                                    setColumnPoints(i, 'minPoints', Number(e.target.value))
                                                }
                                                onBlur={() => normaliseColumnRange(i)}
                                                style={pointInputStyle}
                                                className="hover-border"
                                            />
                                            {h.minPoints !== h.maxPoints && (
                                                <>
                                                    -
                                                    <input
                                                        type="number"
                                                        aria-label={t('rubricBuilder.label_max_pts')}
                                                        value={h.maxPoints}
                                                        onChange={(e) =>
                                                            setColumnPoints(i, 'maxPoints', Number(e.target.value))
                                                        }
                                                        onBlur={() => normaliseColumnRange(i)}
                                                        style={pointInputStyle}
                                                        className="hover-border"
                                                    />
                                                </>
                                            )}
                                            {t('rubricBuilder.points_unit')})
                                        </div>
                                    )}
                                </div>
                            </th>
                        ))}
                        {format.showWeights && (
                            <th
                                style={{
                                    width: 80,
                                    textAlign: 'center',
                                    border: format.showBorders ? '1px solid var(--border)' : 'none',
                                    padding: '12px 14px',
                                }}
                            >
                                {t('rubricBuilder.label_weight_th')}
                            </th>
                        )}
                    </tr>
                </thead>
                <tbody>
                    {criteria.map((c, cIdx) => (
                        <tr
                            key={c.id}
                            style={{
                                background: format.rowStriping && cIdx % 2 !== 0 ? 'var(--bg-elevated)' : 'transparent',
                            }}
                        >
                            <td
                                className="criterion-cell designer-td"
                                style={{
                                    position: 'relative',
                                    border: format.showBorders ? '1px solid var(--border)' : 'none',
                                }}
                            >
                                <div
                                    style={{
                                        display: 'flex',
                                        flexDirection: 'column',
                                        gap: 2,
                                        position: 'absolute',
                                        top: 4,
                                        right: 4,
                                        opacity: 0,
                                    }}
                                    className="td-actions"
                                >
                                    <button
                                        className="btn btn-ghost btn-icon btn-sm"
                                        aria-label={t('rubricBuilder.action_move_criterion_up')}
                                        onClick={() => moveCriterion(cIdx, -1)}
                                        disabled={cIdx === 0}
                                        style={{ padding: 2, height: 20, width: 20 }}
                                    >
                                        <ChevronUp size={14} />
                                    </button>
                                    <button
                                        className="btn btn-ghost btn-icon btn-sm"
                                        onClick={() => duplicateCriterionWysiwyg(cIdx)}
                                        title={t('rubricBuilder.action_duplicate_criterion')}
                                        aria-label={t('rubricBuilder.action_duplicate_criterion')}
                                        style={{ padding: 2, height: 20, width: 20, color: 'var(--text-muted)' }}
                                    >
                                        <Files size={13} />
                                    </button>
                                    <button
                                        className="btn btn-ghost btn-icon btn-sm"
                                        aria-label={t('rubricBuilder.action_delete_criterion')}
                                        onClick={() => deleteCriterion(c.id)}
                                        style={{ padding: 2, height: 20, width: 20, color: 'var(--red-text)' }}
                                    >
                                        <Trash2 size={13} />
                                    </button>
                                    <button
                                        className="btn btn-ghost btn-icon btn-sm"
                                        aria-label={t('rubricBuilder.action_move_criterion_down')}
                                        onClick={() => moveCriterion(cIdx, 1)}
                                        disabled={cIdx === criteria.length - 1}
                                        style={{ padding: 2, height: 20, width: 20 }}
                                    >
                                        <ChevronDown size={14} />
                                    </button>
                                </div>
                                <div style={{ padding: '10px 12px', paddingRight: 30 }}>
                                    <textarea
                                        value={c.title}
                                        onChange={(e) => updateCriterion(c.id, { title: e.target.value })}
                                        onInput={handleInput}
                                        placeholder={t('rubricBuilder.placeholder_criterion_name')}
                                        aria-label={t('rubricBuilder.label_criterion')}
                                        style={{ ...textareaStyle, fontWeight: 600 }}
                                        className="hover-border"
                                    />
                                    {editingCell === `${c.id}_desc` ? (
                                        <textarea
                                            autoFocus
                                            value={c.description}
                                            onChange={(e) => updateCriterion(c.id, { description: e.target.value })}
                                            onBlur={() => setEditingCell(null)}
                                            onInput={handleInput}
                                            placeholder={t('rubricBuilder.placeholder_criterion_description')}
                                            aria-label={t('rubricBuilder.placeholder_criterion_description')}
                                            style={{
                                                ...textareaStyle,
                                                fontSize: '0.8em',
                                                color: 'var(--text-muted)',
                                                marginTop: 4,
                                                minHeight: 40,
                                            }}
                                            className="hover-border"
                                        />
                                    ) : (
                                        <MarkdownRender
                                            text={c.description}
                                            onClick={() => setEditingCell(`${c.id}_desc`)}
                                            style={{
                                                fontSize: '0.8em',
                                                color: 'var(--text-muted)',
                                                marginTop: 4,
                                                cursor: 'text',
                                            }}
                                            className="hover-border"
                                        />
                                    )}
                                    {c.linkedStandard && (
                                        <div
                                            style={{ marginTop: 6, fontSize: '0.75em', color: 'var(--accent-text)' }}
                                            title={
                                                showStdDesc
                                                    ? (c.linkedStandard.statementNotation ?? '')
                                                    : c.linkedStandard.description
                                            }
                                        >
                                            📌{' '}
                                            {showStdDesc
                                                ? c.linkedStandard.description
                                                : (c.linkedStandard.statementNotation ?? c.linkedStandard.guid)}
                                        </div>
                                    )}
                                    {(c.linkedStandards || []).map((std, idx) => (
                                        <div
                                            key={idx}
                                            style={{ marginTop: 6, fontSize: '0.75em', color: 'var(--accent-text)' }}
                                            title={showStdDesc ? (std.statementNotation ?? '') : std.description}
                                        >
                                            📌 {showStdDesc ? std.description : (std.statementNotation ?? std.guid)}
                                        </div>
                                    ))}
                                </div>
                            </td>
                            {Array.from({ length: columnCount }, (_, i) => c.levels[i]).map((l, i) =>
                                l ? (
                                    <td
                                        key={l.id}
                                        className="level-cell"
                                        style={{
                                            verticalAlign: 'top',
                                            border: format.showBorders ? '1px solid var(--border)' : 'none',
                                        }}
                                    >
                                        <div style={{ padding: '10px 12px' }}>
                                            {editingCell === `${c.id}_${l.id}` ? (
                                                <textarea
                                                    autoFocus
                                                    value={l.description}
                                                    onChange={(e) =>
                                                        updateLevel(c.id, l.id, { description: e.target.value })
                                                    }
                                                    onBlur={() => setEditingCell(null)}
                                                    onInput={handleInput}
                                                    placeholder={t('rubricBuilder.placeholder_level_description')}
                                                    aria-label={t('rubricBuilder.label_level_description')}
                                                    style={{ ...textareaStyle, minHeight: 60 }}
                                                    className="hover-border"
                                                />
                                            ) : (
                                                <MarkdownRender
                                                    text={l.description}
                                                    onClick={() => setEditingCell(`${c.id}_${l.id}`)}
                                                    style={{ cursor: 'text' }}
                                                    className="hover-border"
                                                />
                                            )}
                                            {l.subItems.length > 0 && (
                                                <ul
                                                    style={{
                                                        margin: '6px 0 0',
                                                        padding: '0 0 0 14px',
                                                        fontSize: '0.85em',
                                                        color: 'var(--text-muted)',
                                                    }}
                                                >
                                                    {l.subItems.map((si) => (
                                                        <li key={si.id}>
                                                            {subItemPreview(c, si, t('rubricBuilder.points_unit'))}
                                                            {si.linkedStandards && si.linkedStandards.length > 0 && (
                                                                <div
                                                                    style={{
                                                                        fontSize: '0.85em',
                                                                        color: 'var(--accent-text)',
                                                                        marginTop: 2,
                                                                    }}
                                                                >
                                                                    {si.linkedStandards
                                                                        .map((std) =>
                                                                            showStdDesc
                                                                                ? std.description
                                                                                : `[${std.statementNotation ?? std.guid}]`
                                                                        )
                                                                        .join(' ')}
                                                                </div>
                                                            )}
                                                        </li>
                                                    ))}
                                                </ul>
                                            )}
                                        </div>
                                    </td>
                                ) : (
                                    <td
                                        key={`missing-${i}`}
                                        className="level-cell"
                                        aria-label={t('rubricBuilder.level_missing')}
                                        style={{
                                            verticalAlign: 'middle',
                                            textAlign: 'center',
                                            color: 'var(--text-dim)',
                                            border: format.showBorders ? '1px dashed var(--border)' : 'none',
                                        }}
                                    >
                                        —
                                    </td>
                                )
                            )}
                            {format.showWeights && (
                                <td
                                    style={{
                                        textAlign: 'center',
                                        verticalAlign: 'middle',
                                        border: format.showBorders ? '1px solid var(--border)' : 'none',
                                        padding: '10px 12px',
                                    }}
                                >
                                    <input
                                        type="number"
                                        value={c.weight}
                                        onChange={(e) => updateCriterion(c.id, { weight: Number(e.target.value) })}
                                        aria-label={t('rubricBuilder.label_weight')}
                                        title={
                                            scoringMode === 'total-points'
                                                ? t('rubricBuilder.weights_ignored_total_points')
                                                : undefined
                                        }
                                        style={{ ...inputStyle, width: 44, textAlign: 'center' }}
                                        className="hover-border"
                                    />
                                    %
                                </td>
                            )}
                        </tr>
                    ))}
                    <tr>
                        <td
                            colSpan={(format.showWeights ? 2 : 1) + columnCount}
                            style={{
                                padding: 12,
                                textAlign: 'center',
                                border: '1px dashed var(--border)',
                                background: 'transparent',
                            }}
                        >
                            <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
                                <button className="btn btn-ghost btn-sm" onClick={addCriterion}>
                                    <Plus size={14} /> {t('rubricBuilder.action_add_row')}
                                </button>
                                <select
                                    className="btn btn-ghost btn-sm"
                                    aria-label={t('rubricBuilder.action_insert_from_bank')}
                                    style={{ padding: '0 8px', maxWidth: 160 }}
                                    defaultValue=""
                                    onChange={(e) => {
                                        if (!e.target.value) return;
                                        const item = RUBRIC_BANK.find((i) => i.title === e.target.value);
                                        /* v8 ignore next -- select options always resolve from RUBRIC_BANK */
                                        if (item) insertFromBank(item);
                                        e.target.value = ''; // reset
                                    }}
                                >
                                    <option value="" disabled>
                                        {t('rubricBuilder.action_insert_from_bank')}
                                    </option>
                                    {RUBRIC_BANK.map((item) => (
                                        <option key={item.title} value={item.title}>
                                            {item.title}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </td>
                    </tr>
                </tbody>
            </table>

            <div style={{ display: 'flex', justifyContent: 'center', marginTop: 12 }}>
                <button className="btn btn-ghost btn-sm" onClick={addColumn} disabled={!criteria.length}>
                    <Plus size={14} /> {t('rubricBuilder.action_add_column_level')}
                </button>
            </div>

            <style>{`
                .designer-th:hover .th-actions, .designer-td:hover .td-actions { opacity: 1 !important; }
                .hover-border { padding: 4px; margin: -4px; border-radius: 4px; transition: border-color 0.2s, background 0.2s; }
                .hover-border:hover { border-color: var(--border); background: var(--bg-elevated); }
                .hover-border:focus { border-color: var(--focus-ring); background: var(--bg-elevated); outline: none; }
                .hover-border:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
                .designer-td, .designer-th { transition: opacity 0.2s; }
                .md-hint { position: absolute; right: 8px; bottom: 8px; font-size: 0.7em; color: var(--text-dim); opacity: 0; transition: opacity 0.2s; pointer-events: none; }
                td:focus-within .md-hint { opacity: 1; }
            `}</style>
        </div>
    );
}
