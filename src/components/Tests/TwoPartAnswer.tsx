import { useTranslation } from 'react-i18next';
import type { TestQuestion } from '../../types';
import { MultipleChoiceAnswer, MultipleResponseAnswer } from './ChoiceAnswer';
import HotTextAnswer from './HotTextAnswer';
import InlineScript from './InlineScript';
import { TWO_PART_KEYS, twoPartSubQuestion, twoPartSubValue, withTwoPartSubValue } from '../../utils/twoPart';

interface Props {
    question: TestQuestion;
    value: string;
    onChange: (value: string) => void;
    lang?: string;
    code?: string;
}

/** Part A and part B as two labelled steps; either can be answered first. */
export default function TwoPartAnswer({ question, value, onChange, lang, code = '' }: Props) {
    const { t } = useTranslation();
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {TWO_PART_KEYS.map((part) => {
                const sub = twoPartSubQuestion(question, part);
                const props = {
                    question: sub,
                    value: twoPartSubValue(question, value, part),
                    onChange: (next: string) => onChange(withTwoPartSubValue(question, value, part, next)),
                    lang,
                    code,
                };
                return (
                    <fieldset
                        key={part}
                        data-two-part={part}
                        style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '10px 12px', margin: 0 }}
                    >
                        <legend style={{ padding: '0 4px', fontWeight: 700, color: 'var(--text)' }}>
                            {t(part === 'a' ? 'tests.taking.two_part_a' : 'tests.taking.two_part_b')}
                        </legend>
                        {sub.prompt && (
                            <p
                                lang={lang ?? 'en'}
                                style={{ margin: '0 0 10px', color: 'var(--text)', fontWeight: 600 }}
                            >
                                <InlineScript text={sub.prompt} />
                            </p>
                        )}
                        {sub.type === 'hot-text' && <HotTextAnswer {...props} />}
                        {sub.type === 'multiple-choice' && <MultipleChoiceAnswer {...props} />}
                        {sub.type === 'multiple-response' && <MultipleResponseAnswer {...props} />}
                    </fieldset>
                );
            })}
        </div>
    );
}
