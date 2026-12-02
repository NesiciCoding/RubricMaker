import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Trash2, X } from 'lucide-react';
import { CONTENT_LANGUAGES } from '../../utils/contentLanguage';
import type { BulkMetaField } from '../../utils/testBulkOps';
import type { TestSection } from '../../types';

interface Props {
    count: number;
    /** Picked questions the current outline filter hides: still acted on, so they are named. */
    hidden: number;
    /** Picked questions that still have a problem the test checks report. */
    withIssues: number;
    sections: TestSection[];
    /** The open question's title for "apply from", or null when none is open or it is itself picked alone. */
    sourceLabel: string | null;
    onDuplicate: () => void;
    onMoveTo: (sectionId: string | undefined) => void;
    onRemove: () => void;
    onSetPoints: (points: number) => void;
    onSetLanguage: (language: string | undefined) => void;
    onCopyFromOpen: (fields: BulkMetaField[]) => void;
    onClear: () => void;
}

const COPY_FIELDS: { field: BulkMetaField; labelKey: string }[] = [
    { field: 'standards', labelKey: 'tests.bulk_copy_standards' },
    { field: 'cefr', labelKey: 'tests.bulk_copy_cefr' },
    { field: 'grammar', labelKey: 'tests.bulk_copy_grammar' },
    { field: 'language', labelKey: 'tests.bulk_copy_language' },
];

/** The sticky action bar of the outline rail while several questions are picked. */
export default function TestBulkBar({
    count,
    hidden,
    withIssues,
    sections,
    sourceLabel,
    onDuplicate,
    onMoveTo,
    onRemove,
    onSetPoints,
    onSetLanguage,
    onCopyFromOpen,
    onClear,
}: Props) {
    const { t } = useTranslation();
    const [points, setPoints] = useState('');
    const [copyFields, setCopyFields] = useState<Set<BulkMetaField>>(new Set());
    const pointsValue = Number(points);
    const pointsValid = points.trim() !== '' && Number.isFinite(pointsValue) && pointsValue >= 0;

    return (
        <section
            aria-label={t('tests.bulk_bar_label')}
            data-testid="bulk-bar"
            style={{
                position: 'sticky',
                top: 0,
                zIndex: 2,
                display: 'grid',
                gap: 8,
                padding: 8,
                marginBottom: 10,
                border: '1px solid var(--accent)',
                borderRadius: 8,
                background: 'var(--bg-elevated)',
            }}
        >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <strong role="status" style={{ fontSize: '0.82rem' }} data-testid="bulk-count">
                    {t('tests.bulk_selected', { count })}
                </strong>
                <button
                    type="button"
                    className="btn btn-ghost btn-icon btn-sm"
                    onClick={onClear}
                    aria-label={t('tests.bulk_clear')}
                    title={t('tests.bulk_clear')}
                    data-testid="bulk-clear"
                    style={{ marginLeft: 'auto' }}
                >
                    <X size={14} aria-hidden="true" />
                </button>
            </div>
            {(hidden > 0 || withIssues > 0) && (
                <p className="text-xs" style={{ margin: 0, color: 'var(--yellow-text)' }} data-testid="bulk-notes">
                    {hidden > 0 && t('tests.bulk_hidden', { count: hidden })}
                    {hidden > 0 && withIssues > 0 && ' '}
                    {withIssues > 0 && t('tests.bulk_issues', { count: withIssues })}
                </p>
            )}

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={onDuplicate}
                    data-testid="bulk-duplicate"
                >
                    <Copy size={12} aria-hidden="true" /> {t('tests.bulk_duplicate')}
                </button>
                <button type="button" className="btn btn-danger btn-sm" onClick={onRemove} data-testid="bulk-delete">
                    <Trash2 size={12} aria-hidden="true" /> {t('tests.bulk_delete')}
                </button>
            </div>

            <label className="text-xs" style={{ display: 'grid', gap: 2 }}>
                {t('tests.bulk_move_label')}
                <select
                    value=""
                    data-testid="bulk-move"
                    onChange={(e) => {
                        const value = e.target.value;
                        if (value === '') return;
                        onMoveTo(value === '__none__' ? undefined : value);
                    }}
                >
                    <option value="">{t('tests.bulk_choose')}</option>
                    <option value="__none__">{t('tests.no_section')}</option>
                    {sections.map((section) => (
                        <option key={section.id} value={section.id}>
                            {section.title}
                        </option>
                    ))}
                </select>
            </label>

            <div style={{ display: 'flex', gap: 6, alignItems: 'end' }}>
                <label className="text-xs" style={{ display: 'grid', gap: 2, flex: 1 }}>
                    {t('tests.bulk_points_label')}
                    <input
                        type="number"
                        min={0}
                        step="any"
                        value={points}
                        onChange={(e) => setPoints(e.target.value)}
                        data-testid="bulk-points"
                    />
                </label>
                <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={!pointsValid}
                    onClick={() => {
                        onSetPoints(pointsValue);
                        setPoints('');
                    }}
                    data-testid="bulk-points-apply"
                >
                    {t('tests.bulk_apply')}
                </button>
            </div>

            <label className="text-xs" style={{ display: 'grid', gap: 2 }}>
                {t('tests.question_content_language_label')}
                <select
                    value="__keep__"
                    data-testid="bulk-language"
                    onChange={(e) => {
                        const value = e.target.value;
                        if (value === '__keep__') return;
                        onSetLanguage(value === '' ? undefined : value);
                    }}
                >
                    <option value="__keep__">{t('tests.bulk_choose')}</option>
                    <option value="">{t('tests.content_language_inherit')}</option>
                    {CONTENT_LANGUAGES.map((language) => (
                        <option key={language} value={language}>
                            {t(`settings.language_${language}`)}
                        </option>
                    ))}
                </select>
            </label>

            {sourceLabel !== null && (
                <fieldset style={{ border: 'none', margin: 0, padding: 0, display: 'grid', gap: 4 }}>
                    <legend className="text-xs" style={{ padding: 0 }}>
                        {t('tests.bulk_copy_legend', { question: sourceLabel })}
                    </legend>
                    {COPY_FIELDS.map(({ field, labelKey }) => (
                        <label
                            key={field}
                            className="text-xs"
                            style={{ display: 'flex', gap: 6, alignItems: 'center' }}
                        >
                            <input
                                type="checkbox"
                                checked={copyFields.has(field)}
                                onChange={(e) =>
                                    setCopyFields((prev) => {
                                        const next = new Set(prev);
                                        if (e.target.checked) next.add(field);
                                        else next.delete(field);
                                        return next;
                                    })
                                }
                            />
                            {t(labelKey)}
                        </label>
                    ))}
                    <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={copyFields.size === 0}
                        onClick={() => {
                            onCopyFromOpen([...copyFields]);
                            setCopyFields(new Set());
                        }}
                        data-testid="bulk-copy-apply"
                    >
                        {t('tests.bulk_apply')}
                    </button>
                </fieldset>
            )}
        </section>
    );
}
