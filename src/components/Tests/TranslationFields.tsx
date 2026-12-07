import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { translationChunkSets } from '../../../supabase/functions/_shared/testScoring';
import type { TestQuestion } from '../../types';
import { CONTENT_LANGUAGES } from '../../utils/contentLanguage';
import AnswerToleranceFields from './AnswerToleranceFields';
import HelpPopover from './HelpPopover';
import PartGrammarTags from './PartGrammarTags';

interface Props {
    question: TestQuestion;
    update: (patch: Partial<TestQuestion>) => void;
    partialCreditToggle: React.ReactNode;
}

const answersOf = (text: string) =>
    text
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);

/** Editor for a translation: the source sentence, its language, and the accepted translations in chunks. */
export default function TranslationFields({ question, update, partialCreditToggle }: Props) {
    const { t } = useTranslation();
    const id = question.id;
    const stored = question.expectedAnswers ?? (question.expectedAnswer ? [question.expectedAnswer] : []);
    // Kept as typed so a blank line being entered survives until the next keystroke.
    const [draft, setDraft] = useState(stored.join('\n'));
    const shown = answersOf(draft).join('\n') === stored.join('\n') ? draft : stored.join('\n');
    const chunks = translationChunkSets(question)[0] ?? [];
    const chunkCount = chunks.length;
    const chunkTags = question.translationChunkGrammarIds ?? [];
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div>
                <label htmlFor={`translation-source-${id}`}>
                    {t('tests.translation_source_label')}{' '}
                    <HelpPopover title={t('tests.help.translation_teacher_title')}>
                        {t('tests.help.translation_teacher_body')}
                    </HelpPopover>
                </label>
                <textarea
                    id={`translation-source-${id}`}
                    rows={2}
                    value={question.translationSource ?? ''}
                    lang={question.translationSourceLanguage || undefined}
                    onChange={(e) => update({ translationSource: e.target.value })}
                />
            </div>
            <div>
                <label htmlFor={`translation-language-${id}`}>{t('tests.translation_source_language_label')}</label>
                <select
                    id={`translation-language-${id}`}
                    value={question.translationSourceLanguage ?? ''}
                    onChange={(e) => update({ translationSourceLanguage: e.target.value || undefined })}
                    style={{ width: 'auto', maxWidth: '100%' }}
                >
                    <option value="">{t('tests.translation_source_language_same')}</option>
                    {CONTENT_LANGUAGES.map((code) => (
                        <option key={code} value={code}>
                            {t(`settings.language_${code}`)}
                        </option>
                    ))}
                </select>
            </div>
            <div>
                <label htmlFor={`translation-answers-${id}`}>{t('tests.translation_answers_label')}</label>
                <textarea
                    id={`translation-answers-${id}`}
                    rows={3}
                    value={shown}
                    placeholder={t('tests.translation_answers_placeholder')}
                    onChange={(e) => {
                        setDraft(e.target.value);
                        const next = answersOf(e.target.value);
                        update({ expectedAnswers: next.length ? next : undefined, expectedAnswer: undefined });
                    }}
                    spellCheck={false}
                />
                <p className="text-muted text-xs" style={{ margin: '4px 0 0' }}>
                    {t('tests.translation_answers_help')}
                    {chunkCount > 0 && <> {t('tests.translation_chunk_count', { count: chunkCount })}</>}
                </p>
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input
                    type="checkbox"
                    checked={question.chunksOrdered !== false}
                    onChange={(e) => update({ chunksOrdered: e.target.checked ? undefined : false })}
                />
                {t('tests.translation_chunks_ordered_label')}
            </label>
            <PartGrammarTags
                question={question}
                title={t('tests.part_grammar_translation_title')}
                parts={chunks.map((wordings, i) => ({
                    key: String(i),
                    label: wordings.join(' / '),
                    grammarItemId: chunkTags[i] || undefined,
                }))}
                onChange={(key, grammarItemId) => {
                    const next = Array.from({ length: chunkCount }, (_, i) => chunkTags[i] ?? '');
                    next[Number(key)] = grammarItemId ?? '';
                    update({ translationChunkGrammarIds: next.some(Boolean) ? next : undefined });
                }}
            />
            <AnswerToleranceFields
                value={question.answerTolerance}
                onChange={(answerTolerance) => update({ answerTolerance })}
            />
            {partialCreditToggle}
        </div>
    );
}
