import { useTranslation } from 'react-i18next';
import type { TestQuestion } from '../../types';
import { getGrammarItemById, resolveGrammarItemId } from '../../data/grammarStandards';
import { getQuestionGrammarIds } from '../../utils/grammarLinks';

export interface TaggablePart {
    key: string;
    label: string;
    grammarItemId: string | undefined;
}

interface Props {
    question: TestQuestion;
    parts: TaggablePart[];
    onChange: (key: string, grammarItemId: string | undefined) => void;
    title: string;
}

/**
 * One grammar picker per part (a paradigm column, a translation chunk, a marking point), offering the
 * question's own grammar links. A tagged part's result then counts for that item instead of the whole
 * question's.
 */
export default function PartGrammarTags({ question, parts, onChange, title }: Props) {
    const { t, i18n } = useTranslation();
    if (parts.length === 0) return null;
    const links = Array.from(new Set(getQuestionGrammarIds(question).map(resolveGrammarItemId)));
    const nameOf = (id: string) => {
        const item = getGrammarItemById(id);
        if (!item) return id;
        return i18n.language === 'nl' ? item.labelNl : item.labelEn;
    };
    return (
        <fieldset
            data-part-grammar-tags
            style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '8px 10px', margin: 0 }}
        >
            <legend style={{ padding: '0 4px', fontWeight: 600, fontSize: '0.85rem' }}>{title}</legend>
            {links.length === 0 ? (
                <p className="text-muted text-xs" style={{ margin: 0 }}>
                    {t('tests.part_grammar_no_links')}
                </p>
            ) : (
                <>
                    <p className="text-muted text-xs" style={{ margin: '0 0 6px' }}>
                        {t('tests.part_grammar_help')}
                    </p>
                    <div
                        style={{
                            display: 'grid',
                            gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.4fr)',
                            gap: '4px 8px',
                            alignItems: 'center',
                        }}
                    >
                        {parts.map((part) => {
                            const selected = part.grammarItemId ? resolveGrammarItemId(part.grammarItemId) : '';
                            const stale = selected !== '' && !links.includes(selected);
                            return (
                                <label key={part.key} style={{ display: 'contents' }}>
                                    <span style={{ fontSize: '0.8rem', overflowWrap: 'anywhere' }}>{part.label}</span>
                                    <select
                                        value={selected}
                                        aria-label={t('tests.part_grammar_select', { part: part.label })}
                                        onChange={(e) => onChange(part.key, e.target.value || undefined)}
                                    >
                                        <option value="">{t('tests.part_grammar_whole_question')}</option>
                                        {stale && (
                                            <option value={selected}>
                                                {t('tests.part_grammar_unlinked', { name: nameOf(selected) })}
                                            </option>
                                        )}
                                        {links.map((id) => (
                                            <option key={id} value={id}>
                                                {nameOf(id)}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                            );
                        })}
                    </div>
                </>
            )}
        </fieldset>
    );
}
