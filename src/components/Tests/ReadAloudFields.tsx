import { useTranslation } from 'react-i18next';
import type { TestQuestion } from '../../types';
import { READ_ALOUD_DEFAULT_SECONDS, readAloudWords } from '../../../supabase/functions/_shared/testScoring';
import HelpPopover from './HelpPopover';

interface Props {
    question: TestQuestion;
    update: (patch: Partial<TestQuestion>) => void;
}

const secondsOrUndefined = (raw: string, max: number) => {
    const value = Number(raw);
    return raw === '' || !Number.isFinite(value) ? undefined : Math.max(1, Math.min(max, Math.round(value)));
};

/** Editor for a read-aloud: the passage, the reading time and an optional preparation time. */
export default function ReadAloudFields({ question, update }: Props) {
    const { t } = useTranslation();
    const id = question.id;
    const wordCount = readAloudWords(question.readAloudPassage ?? '').length;
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div>
                <label htmlFor={`read-aloud-passage-${id}`}>
                    {t('tests.read_aloud_passage_label')}{' '}
                    <HelpPopover title={t('tests.help.read_aloud_teacher_title')}>
                        {t('tests.help.read_aloud_teacher_body')}
                    </HelpPopover>
                </label>
                <textarea
                    id={`read-aloud-passage-${id}`}
                    rows={6}
                    value={question.readAloudPassage ?? ''}
                    onChange={(e) => update({ readAloudPassage: e.target.value })}
                />
                <p className="text-muted text-xs" style={{ margin: '4px 0 0' }}>
                    {t('tests.read_aloud_word_count', { number: wordCount })}
                </p>
            </div>
            <label htmlFor={`read-aloud-time-${id}`} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {t('tests.read_aloud_time_label')}
                <input
                    id={`read-aloud-time-${id}`}
                    type="number"
                    min={10}
                    max={300}
                    value={question.readAloudTimeLimit ?? ''}
                    placeholder={String(READ_ALOUD_DEFAULT_SECONDS)}
                    style={{ width: 80 }}
                    onChange={(e) => update({ readAloudTimeLimit: secondsOrUndefined(e.target.value, 300) })}
                />
            </label>
            <label htmlFor={`read-aloud-prep-${id}`} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {t('tests.read_aloud_prep_label')}
                <input
                    id={`read-aloud-prep-${id}`}
                    type="number"
                    min={0}
                    max={120}
                    value={question.prepSeconds ?? ''}
                    placeholder="0"
                    style={{ width: 80 }}
                    onChange={(e) => update({ prepSeconds: secondsOrUndefined(e.target.value, 120) })}
                />
            </label>
            <p className="text-muted text-xs" style={{ margin: 0 }}>
                {t('tests.read_aloud_scoring_help')}
            </p>
        </div>
    );
}
