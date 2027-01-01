import { useState } from 'react';
import { SETTINGS_SECTION_IDS } from '../../utils/settingsLinks';
import { useTranslation } from 'react-i18next';
import { Plus, Trash2, AlertCircle, Users2, School } from 'lucide-react';
import Modal from '../ui/Modal';
import { useStoreActions, useStoreSelector } from '../../context/useStore';
import { useToast } from '../../hooks/useToast';
import type { GradeScale, GradeRange } from '../../types';
import { hasFloorRange } from '../../utils/gradeCalc';
import { gradeRangeWarnings } from '../../utils/gradeRangeWarnings';

/** Range-problem notes for one grade scale; renders nothing while the scale is well-formed. */
function GradeRangeWarnings({ ranges }: { ranges: GradeRange[] }) {
    const { t } = useTranslation();
    const warnings = gradeRangeWarnings(ranges);
    if (warnings.length === 0) return null;
    return (
        <div
            role="status"
            className="text-xs"
            style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 4, color: 'var(--yellow-text)' }}
        >
            {warnings.map((key) => (
                <span key={key}>
                    <AlertCircle size={12} aria-hidden="true" style={{ verticalAlign: '-2px', marginRight: 4 }} />
                    {t(key)}
                </span>
            ))}
        </div>
    );
}

export default function GradeScalesCard() {
    const { t } = useTranslation();
    const { showToast } = useToast();
    const { gradeScales, settings } = useStoreSelector((s) => ({ gradeScales: s.gradeScales, settings: s.settings }));
    const { addGradeScale, updateGradeScale, deleteGradeScale, updateSettings } = useStoreActions();
    const [editingScaleId, setEditingScaleId] = useState<string | null>(null);
    const [deleteScaleId, setDeleteScaleId] = useState<string | null>(null);
    const ownScales = gradeScales.filter((gs) => !gs.schoolShared);
    const schoolShared = gradeScales.filter((gs) => gs.schoolShared);

    function toggleShared(scale: GradeScale) {
        const shared = !scale.sharedWithSchool;
        updateGradeScale({
            ...scale,
            sharedWithSchool: shared || undefined,
            schoolDefault: shared ? scale.schoolDefault : undefined,
        });
    }

    function toggleSchoolDefault(scale: GradeScale) {
        updateGradeScale({ ...scale, schoolDefault: scale.schoolDefault ? undefined : true });
    }

    function applySharedScale(shared: GradeScale) {
        updateSettings({ defaultGradeScaleId: shared.id });
        showToast(t('settings.school_default_applied'), 'success');
    }

    function confirmDeleteScale() {
        /* v8 ignore next -- the delete button only renders inside the modal */
        if (!deleteScaleId) return;
        deleteGradeScale(deleteScaleId);
        setDeleteScaleId(null);
        if (editingScaleId === deleteScaleId) setEditingScaleId(null);
    }

    function updateRange(scaleId: string, idx: number, patch: Partial<GradeRange>) {
        const scale = gradeScales.find((g) => g.id === scaleId && !g.schoolShared);
        /* v8 ignore next -- the editor only renders for scales present in gradeScales */
        if (!scale) return;
        updateGradeScale({
            ...scale,
            ranges: scale.ranges.map((r, i) => {
                if (i !== idx) return r;
                const next = { ...r, ...patch };
                // Ranges are percentages: clamp a bound the teacher just typed so a typo (e.g. 800)
                // can't leave a scale that no score ever reaches. Only the bounds this edit actually
                // carries are touched — an imported scale can hold a fractional bound, and renaming
                // or recolouring a row must not quietly round 89.5 up to 90.
                const clampPercent = (n: number) => Math.min(100, Math.max(0, Math.round(n)));
                if (patch.min !== undefined) next.min = clampPercent(patch.min);
                if (patch.max !== undefined) next.max = clampPercent(patch.max);
                return next;
            }),
        });
    }

    function addRange(scaleId: string) {
        const scale = gradeScales.find((g) => g.id === scaleId && !g.schoolShared);
        /* v8 ignore next -- the editor only renders for scales present in gradeScales */
        if (!scale) return;
        updateGradeScale({
            ...scale,
            ranges: [...scale.ranges, { min: 0, max: 0, label: t('settings.grade_range_new'), color: '#6b7280' }],
        });
    }

    function removeRange(scaleId: string, idx: number) {
        const scale = gradeScales.find((g) => g.id === scaleId && !g.schoolShared);
        /* v8 ignore next -- the editor only renders for scales present in gradeScales */
        if (!scale) return;
        const ranges = scale.ranges.filter((_, i) => i !== idx);
        if (hasFloorRange(scale.ranges) && !hasFloorRange(ranges)) {
            showToast(t('settings.alert_scale_needs_floor'), 'error');
            return;
        }
        updateGradeScale({ ...scale, ranges });
    }

    function fixScaleFloor(scale: GradeScale) {
        if (scale.ranges.length === 0) {
            updateGradeScale({
                ...scale,
                ranges: [{ min: 0, max: 100, label: t('settings.scale_default_range_label'), color: '#22c55e' }],
            });
            return;
        }
        const lowest = scale.ranges.reduce((lo, r, i) => (r.min < scale.ranges[lo].min ? i : lo), 0);
        updateGradeScale({ ...scale, ranges: scale.ranges.map((r, i) => (i === lowest ? { ...r, min: 0 } : r)) });
    }

    return (
        <>
            {/* Grade Scales */}
            <div id={SETTINGS_SECTION_IDS.gradeScales} className="card" style={{ marginBottom: 24 }}>
                <div className="card-header">
                    <h2>{t('settings.grade_scales')}</h2>
                    <button
                        className="btn btn-primary btn-sm"
                        onClick={() => {
                            const gs = addGradeScale({
                                name: t('settings.scale_new_name'),
                                type: 'custom',
                                ranges: [
                                    {
                                        min: 0,
                                        max: 100,
                                        label: t('settings.scale_default_range_label'),
                                        color: '#22c55e',
                                    },
                                ],
                            });
                            setEditingScaleId(gs.id);
                        }}
                    >
                        <Plus size={15} aria-hidden="true" /> {t('settings.action_new_scale')}
                    </button>
                </div>

                {ownScales.map((gs) => (
                    <div
                        key={gs.id}
                        style={{
                            marginBottom: 12,
                            background: 'var(--bg-elevated)',
                            borderRadius: 10,
                            overflow: 'hidden',
                            border: '1px solid var(--border)',
                        }}
                    >
                        <div
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 10,
                                padding: '12px 16px',
                            }}
                        >
                            <input
                                type="text"
                                value={gs.name}
                                onChange={(e) => updateGradeScale({ ...gs, name: e.target.value })}
                                style={{
                                    flex: 1,
                                    fontWeight: 600,
                                    background: 'transparent',
                                    border: 'none',
                                    color: 'var(--text)',
                                    fontSize: '0.9rem',
                                }}
                            />
                            {gs.sharedWithSchool && (
                                <span className="badge" style={{ fontSize: '0.68rem' }}>
                                    {gs.schoolDefault ? t('settings.school_default_badge') : t('settings.shared_badge')}
                                </span>
                            )}
                            <div style={{ display: 'flex', gap: 4 }}>
                                {gs.ranges.map((r, i) => (
                                    <div
                                        key={i}
                                        title={`${r.label}: ${r.min}–${r.max}%`}
                                        style={{
                                            width: 14,
                                            height: 14,
                                            borderRadius: 3,
                                            background: r.color,
                                        }}
                                    />
                                ))}
                            </div>
                            <button
                                className="btn btn-ghost btn-sm"
                                onClick={() => setEditingScaleId(editingScaleId === gs.id ? null : gs.id)}
                            >
                                {editingScaleId === gs.id ? t('settings.action_collapse') : t('settings.action_edit')}
                            </button>
                            <button
                                type="button"
                                className="btn btn-ghost btn-icon btn-sm"
                                aria-label={t('settings.share_with_school')}
                                title={t('settings.share_with_school')}
                                style={{ color: gs.sharedWithSchool ? 'var(--accent-text)' : undefined }}
                                onClick={() => toggleShared(gs)}
                            >
                                <Users2 size={14} aria-hidden="true" />
                            </button>
                            {gs.sharedWithSchool && (
                                <button
                                    type="button"
                                    className="btn btn-ghost btn-icon btn-sm"
                                    aria-label={t('settings.school_default')}
                                    title={t('settings.school_default')}
                                    style={{ color: gs.schoolDefault ? 'var(--accent-text)' : undefined }}
                                    onClick={() => toggleSchoolDefault(gs)}
                                >
                                    <School size={14} aria-hidden="true" />
                                </button>
                            )}
                            <button
                                className="btn btn-ghost btn-icon btn-sm"
                                aria-label={t('common.delete')}
                                style={{ color: 'var(--red-text)' }}
                                onClick={() => {
                                    if (gs.id !== settings.defaultGradeScaleId) setDeleteScaleId(gs.id);
                                    else showToast(t('settings.alert_cannot_delete_default'), 'info');
                                }}
                            >
                                <Trash2 size={14} aria-hidden="true" />
                            </button>
                        </div>

                        {editingScaleId === gs.id && (
                            <div style={{ padding: '0 16px 16px' }}>
                                <table className="data-table" style={{ marginBottom: 10 }}>
                                    <thead>
                                        <tr>
                                            <th>{t('settings.label_label')}</th>
                                            <th>{t('settings.label_min_pct')}</th>
                                            <th>{t('settings.label_max_pct')}</th>
                                            <th>{t('settings.label_color')}</th>
                                            <th></th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {gs.ranges.map((r, idx) => (
                                            <tr key={idx}>
                                                <td>
                                                    <input
                                                        type="text"
                                                        value={r.label}
                                                        onChange={(e) =>
                                                            updateRange(gs.id, idx, {
                                                                label: e.target.value,
                                                            })
                                                        }
                                                        style={{ width: 80 }}
                                                    />
                                                </td>
                                                <td>
                                                    <input
                                                        type="number"
                                                        value={r.min}
                                                        min={0}
                                                        max={100}
                                                        onChange={(e) =>
                                                            updateRange(gs.id, idx, {
                                                                min: Number(e.target.value),
                                                            })
                                                        }
                                                        style={{ width: 60 }}
                                                    />
                                                </td>
                                                <td>
                                                    <input
                                                        type="number"
                                                        value={r.max}
                                                        min={0}
                                                        max={100}
                                                        onChange={(e) =>
                                                            updateRange(gs.id, idx, {
                                                                max: Number(e.target.value),
                                                            })
                                                        }
                                                        style={{ width: 60 }}
                                                    />
                                                </td>
                                                <td>
                                                    <div
                                                        style={{
                                                            display: 'flex',
                                                            gap: 6,
                                                            alignItems: 'center',
                                                        }}
                                                    >
                                                        <input
                                                            type="color"
                                                            value={r.color}
                                                            onChange={(e) =>
                                                                updateRange(gs.id, idx, {
                                                                    color: e.target.value,
                                                                })
                                                            }
                                                            style={{
                                                                width: 36,
                                                                height: 32,
                                                                padding: 2,
                                                                border: '1px solid var(--border)',
                                                                borderRadius: 5,
                                                            }}
                                                        />
                                                        <input
                                                            type="text"
                                                            value={r.color}
                                                            onChange={(e) =>
                                                                updateRange(gs.id, idx, {
                                                                    color: e.target.value,
                                                                })
                                                            }
                                                            style={{ width: 80 }}
                                                        />
                                                    </div>
                                                </td>
                                                <td>
                                                    <button
                                                        className="btn btn-ghost btn-icon btn-sm"
                                                        aria-label={t('common.delete')}
                                                        style={{ color: 'var(--red-text)' }}
                                                        onClick={() => removeRange(gs.id, idx)}
                                                    >
                                                        <Trash2 size={13} aria-hidden="true" />
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                                {!hasFloorRange(gs.ranges) && (
                                    <div
                                        role="alert"
                                        style={{
                                            display: 'flex',
                                            flexWrap: 'wrap',
                                            alignItems: 'center',
                                            gap: 8,
                                            marginBottom: 10,
                                            padding: '8px 12px',
                                            borderRadius: 6,
                                            border: '1px solid var(--yellow)',
                                            color: 'var(--text)',
                                            fontSize: '0.85rem',
                                        }}
                                    >
                                        <span style={{ flex: 1 }}>{t('settings.scale_no_floor_warning')}</span>
                                        <button className="btn btn-secondary btn-sm" onClick={() => fixScaleFloor(gs)}>
                                            {t('settings.action_fix_scale_floor')}
                                        </button>
                                    </div>
                                )}
                                <button className="btn btn-secondary btn-sm" onClick={() => addRange(gs.id)}>
                                    <Plus size={14} aria-hidden="true" /> {t('settings.action_add_range')}
                                </button>{' '}
                                <GradeRangeWarnings ranges={gs.ranges} />
                            </div>
                        )}
                    </div>
                ))}
                {schoolShared.length > 0 && (
                    <div style={{ marginTop: 18 }}>
                        <h3 style={{ fontSize: '0.95rem', margin: '0 0 10px' }}>{t('settings.school_grade_scales')}</h3>
                        {schoolShared.map((gs) => (
                            <div
                                key={gs.id}
                                style={{
                                    marginBottom: 10,
                                    background: 'var(--bg-elevated)',
                                    borderRadius: 10,
                                    padding: '12px 16px',
                                    border: '1px solid var(--border)',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 10,
                                }}
                            >
                                <span style={{ flex: 1, fontWeight: 600, fontSize: '0.9rem' }}>{gs.name}</span>
                                {gs.schoolDefault && (
                                    <span className="badge" style={{ fontSize: '0.68rem' }}>
                                        {t('settings.school_default_badge')}
                                    </span>
                                )}
                                <div style={{ display: 'flex', gap: 4 }}>
                                    {gs.ranges.map((r, i) => (
                                        <div
                                            key={i}
                                            title={`${r.label}: ${r.min}–${r.max}%`}
                                            style={{
                                                width: 14,
                                                height: 14,
                                                borderRadius: 3,
                                                background: r.color,
                                            }}
                                        />
                                    ))}
                                </div>
                                <button
                                    type="button"
                                    className={`btn btn-sm ${settings.defaultGradeScaleId === gs.id ? 'btn-primary' : 'btn-secondary'}`}
                                    aria-pressed={settings.defaultGradeScaleId === gs.id}
                                    onClick={() => applySharedScale(gs)}
                                >
                                    {settings.defaultGradeScaleId === gs.id
                                        ? t('settings.label_default')
                                        : t('settings.action_set_default')}
                                </button>
                            </div>
                        ))}
                    </div>
                )}
            </div>
            {/* Delete grade scale confirm */}
            {deleteScaleId && (
                <Modal titleId="delete-scale-title" onClose={() => setDeleteScaleId(null)} maxWidth={420}>
                    <div className="modal-header">
                        <h3 id="delete-scale-title" style={{ margin: 0 }}>
                            {t('settings.delete_scale_title')}
                        </h3>
                        <button
                            className="btn btn-ghost btn-icon btn-sm"
                            onClick={() => setDeleteScaleId(null)}
                            aria-label={t('common.close')}
                        >
                            ✕
                        </button>
                    </div>
                    <div style={{ padding: '20px 24px' }}>
                        <p className="text-muted" style={{ marginBottom: 20 }}>
                            {t('settings.delete_scale_confirm')}
                        </p>
                        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                            <button className="btn btn-ghost" onClick={() => setDeleteScaleId(null)}>
                                {t('common.cancel')}
                            </button>
                            <button className="btn btn-danger" onClick={confirmDeleteScale}>
                                {t('common.delete')}
                            </button>
                        </div>
                    </div>
                </Modal>
            )}
        </>
    );
}
