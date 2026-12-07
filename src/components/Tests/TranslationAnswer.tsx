import { useTranslation } from 'react-i18next';
import RichContent from '../Editor/RichContent';
import PassageReadAloud from './PassageReadAloud';
import type { TestQuestion } from '../../types';

interface Props {
    question: TestQuestion;
    value: string;
    onChange: (value: string) => void;
    /** Content language of the question: the language the answer is written in. */
    lang?: string;
    /** Offer the read-aloud button for the source sentence, in its own language. */
    readAloud?: boolean;
}

/** The sentence to translate, in its own language, above a box for the translation. */
export default function TranslationAnswer({ question, value, onChange, lang, readAloud }: Props) {
    const { t } = useTranslation();
    const sourceLang = question.translationSourceLanguage || lang || 'en';
    const source = question.translationSource ?? '';
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {source.trim() !== '' && (
                <div
                    style={{
                        padding: '10px 14px',
                        borderLeft: '3px solid var(--accent)',
                        background: 'var(--bg-elevated)',
                        borderRadius: 6,
                    }}
                >
                    {readAloud && <PassageReadAloud contentHtml={source} lang={sourceLang} />}
                    <RichContent html={source} className="rm-translation-source" lang={sourceLang} />
                </div>
            )}
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span className="text-sm text-muted">{t('tests.taking.translation_answer_label')}</span>
                <textarea
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    lang={lang ?? 'en'}
                    spellCheck={false}
                    autoCorrect="off"
                    autoCapitalize="off"
                    rows={3}
                    style={{
                        width: '100%',
                        padding: '10px 14px',
                        borderRadius: 8,
                        border: '1px solid var(--border)',
                        fontSize: '0.95rem',
                        resize: 'vertical',
                        background: 'var(--bg)',
                        color: 'var(--text)',
                        fontFamily: 'inherit',
                    }}
                />
            </label>
        </div>
    );
}
