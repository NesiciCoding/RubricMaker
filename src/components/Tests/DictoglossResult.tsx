import { useTranslation } from 'react-i18next';
import type { TestQuestion } from '../../types';
import { parseDictoglossResponse } from '../../../supabase/functions/_shared/testScoring';
import type { PartCreditChoices } from '../../utils/answerKeyParts';
import MarkingPointsAnswer from './MarkingPointsAnswer';

interface Props {
    question: TestQuestion;
    response: string;
    partCredits?: PartCreditChoices;
    onPartClick?: (partId: string, currentCredit: number) => void;
}

/** A dictogloss answer for the teacher: the notes beside the reconstructed text with its found points. */
export default function DictoglossResult({ question, response, partCredits, onPartClick }: Props) {
    const { t } = useTranslation();
    const { notes, text } = parseDictoglossResponse(response);
    return (
        <div
            data-dictogloss-result
            style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}
        >
            <section aria-label={t('tests.results.dictogloss_notes')}>
                <div className="text-muted text-xs" style={{ fontWeight: 600, marginBottom: 4 }}>
                    {t('tests.results.dictogloss_notes')}
                </div>
                <div
                    className="text-sm"
                    lang={question.contentLanguage ?? 'en'}
                    style={{ whiteSpace: 'pre-wrap', color: 'var(--text-muted)' }}
                >
                    {notes.trim() || '—'}
                </div>
            </section>
            <section aria-label={t('tests.results.dictogloss_text')}>
                <div className="text-muted text-xs" style={{ fontWeight: 600, marginBottom: 4 }}>
                    {t('tests.results.dictogloss_text')}
                </div>
                {text.trim() ? (
                    <MarkingPointsAnswer
                        question={question}
                        response={text}
                        partCredits={partCredits}
                        onPartClick={onPartClick}
                    />
                ) : (
                    <div className="text-sm">{t('tests.results.no_response')}</div>
                )}
            </section>
        </div>
    );
}
