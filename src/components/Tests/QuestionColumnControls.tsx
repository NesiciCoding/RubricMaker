import React, { useMemo } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
    availableFacetKinds,
    decodeColumnFilter,
    encodeColumnFilter,
    facetOptions,
    type ColumnFilter,
    type QuestionFacetKind,
} from '../../utils/questionFacets';
import type { Test } from '../../types';

export interface QuestionColumnControlsProps {
    test: Test;
    groupBy: QuestionFacetKind | null;
    onGroupByChange: (kind: QuestionFacetKind | null) => void;
    filter: ColumnFilter | null;
    onFilterChange: (filter: ColumnFilter | null) => void;
}

const labelStyle: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85rem' };

/** Group-by and show-only pickers for a per-question results matrix (grading queue, live monitor). */
export default function QuestionColumnControls({
    test,
    groupBy,
    onGroupByChange,
    filter,
    onFilterChange,
}: QuestionColumnControlsProps) {
    const { t, i18n } = useTranslation();
    const lang = i18n?.language?.startsWith('nl') ? 'nl' : 'en';
    const kinds = useMemo(() => availableFacetKinds(test), [test]);
    const optionsByKind = useMemo(
        () => kinds.map((kind) => ({ kind, options: facetOptions(test, kind, lang) })),
        [kinds, test, lang]
    );

    const clearButton = filter && (
        <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => onFilterChange(null)}
            aria-label={t('tests.matrix_columns.clear_filter')}
            title={t('tests.matrix_columns.clear_filter')}
        >
            <X size={14} />
        </button>
    );

    // A filter can outlive the tags it names (a colleague edits a shared test), so it must stay clearable.
    if (kinds.length === 0) return clearButton || null;

    return (
        <>
            <label style={labelStyle}>
                <span style={{ whiteSpace: 'nowrap' }}>{t('tests.matrix_columns.group_label')}</span>
                <select
                    value={groupBy ?? ''}
                    onChange={(e) => onGroupByChange((e.target.value || null) as QuestionFacetKind | null)}
                    data-testid="matrix-group-by"
                >
                    <option value="">{t('tests.matrix_columns.group_none')}</option>
                    {kinds.map((kind) => (
                        <option key={kind} value={kind}>
                            {t(`tests.matrix_columns.kind.${kind}`)}
                        </option>
                    ))}
                </select>
            </label>
            <label style={labelStyle}>
                <span style={{ whiteSpace: 'nowrap' }}>{t('tests.matrix_columns.filter_label')}</span>
                <select
                    value={encodeColumnFilter(filter)}
                    onChange={(e) => onFilterChange(decodeColumnFilter(e.target.value))}
                    style={{ maxWidth: 260 }}
                    data-testid="matrix-column-filter"
                >
                    <option value="">{t('tests.matrix_columns.filter_all')}</option>
                    {optionsByKind.map(({ kind, options }) => (
                        <optgroup key={kind} label={t(`tests.matrix_columns.kind.${kind}`)}>
                            {options.map((o) => (
                                <option key={o.key} value={encodeColumnFilter({ kind, key: o.key })}>
                                    {t('tests.matrix_columns.option', { label: o.label, n: o.count })}
                                </option>
                            ))}
                        </optgroup>
                    ))}
                </select>
            </label>
            {clearButton}
        </>
    );
}
