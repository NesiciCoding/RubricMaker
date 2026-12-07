import { useTranslation } from 'react-i18next';
import HelpPopover from './HelpPopover';
import type { ClozeLayout, TestQuestion } from '../../types';

interface Props {
    question: TestQuestion;
    update: (patch: Partial<TestQuestion>) => void;
}

const LAYOUTS: ClozeLayout[] = ['prose', 'notes', 'table'];

/** Exam-style completion settings for an open cloze: the word limit per gap and how the passage is laid out. */
export default function ClozeLimitFields({ question, update }: Props) {
    const { t } = useTranslation();
    const id = question.id;
    const limit = question.gapWordLimit;
    return (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 12 }}>
            <div style={{ width: 150 }}>
                <label htmlFor={`gap-word-limit-${id}`} className="text-xs">
                    {t('tests.gap_word_limit_label')}{' '}
                    <HelpPopover title={t('tests.gap_word_limit_label')}>{t('tests.gap_word_limit_help')}</HelpPopover>
                </label>
                <input
                    id={`gap-word-limit-${id}`}
                    type="number"
                    min={1}
                    step={1}
                    placeholder={t('tests.gap_word_limit_none')}
                    value={limit?.maxWords ?? ''}
                    onChange={(e) => {
                        const maxWords = Math.floor(Number(e.target.value));
                        update({
                            gapWordLimit:
                                e.target.value === '' || !(maxWords >= 1) ? undefined : { ...limit, maxWords },
                        });
                    }}
                />
            </div>
            {limit && (
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85rem', minHeight: 32 }}>
                    <input
                        type="checkbox"
                        checked={!!limit.allowNumber}
                        onChange={(e) =>
                            update({ gapWordLimit: { ...limit, allowNumber: e.target.checked || undefined } })
                        }
                    />
                    {t('tests.gap_word_limit_allow_number')}
                </label>
            )}
            <div style={{ width: 170 }}>
                <label htmlFor={`cloze-layout-${id}`} className="text-xs">
                    {t('tests.cloze_layout_label')}{' '}
                    <HelpPopover title={t('tests.cloze_layout_label')}>{t('tests.cloze_layout_help')}</HelpPopover>
                </label>
                <select
                    id={`cloze-layout-${id}`}
                    value={question.clozeLayout ?? 'prose'}
                    onChange={(e) => {
                        const layout = e.target.value as ClozeLayout;
                        update({ clozeLayout: layout === 'prose' ? undefined : layout });
                    }}
                >
                    {LAYOUTS.map((layout) => (
                        <option key={layout} value={layout}>
                            {t(`tests.cloze_layout_${layout}`)}
                        </option>
                    ))}
                </select>
            </div>
        </div>
    );
}
