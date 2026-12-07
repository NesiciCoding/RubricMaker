import { useTranslation } from 'react-i18next';
import { gapAnswerOverLimit } from '../../../supabase/functions/_shared/testScoring';
import { gapLimitUsed, gapWordLimitRuleId } from '../../utils/gapWordLimit';
import type { GapWordLimit } from '../../types';

/** The exam rubric line, above the task: "Write no more than two words and/or a number for each answer." */
export function GapWordLimitRule({ limit, questionId }: { limit: GapWordLimit; questionId: string }) {
    const { t } = useTranslation();
    return (
        <p
            id={gapWordLimitRuleId(questionId)}
            data-gap-word-limit-rule
            style={{ margin: 0, fontWeight: 700, color: 'var(--text)' }}
        >
            {t(limit.allowNumber ? 'tests.taking.gap_word_limit_number' : 'tests.taking.gap_word_limit', {
                count: limit.maxWords,
            })}
        </p>
    );
}

/**
 * The words used in one gap, beside it. Visual only: the input's aria-invalid and the question's one
 * polite announcement (GapWordLimitAnnouncer) carry it to a screen reader, so typing is not read out
 * word by word.
 */
export function GapWordCount({ limit, text }: { limit: GapWordLimit; text: string }) {
    if (!text.trim()) return null;
    const over = gapAnswerOverLimit(limit, text);
    return (
        <span
            aria-hidden="true"
            data-gap-word-count={over ? 'over' : 'ok'}
            className="text-xs"
            style={{
                marginRight: 4,
                fontWeight: over ? 700 : 400,
                color: over ? 'var(--red-text)' : 'var(--text-muted)',
                whiteSpace: 'nowrap',
            }}
        >
            {gapLimitUsed(limit, text)}/{limit.maxWords}
        </span>
    );
}

/** Speaks once when a gap goes over the limit or back under it; its text only changes then, never per keystroke. */
export function GapWordLimitAnnouncer({ overGaps }: { overGaps: number[] }) {
    const { t } = useTranslation();
    return (
        <div aria-live="polite" className="sr-only" data-gap-word-limit-live>
            {overGaps.length > 0
                ? t('tests.taking.gap_word_limit_over', { count: overGaps.length, gaps: overGaps.join(', ') })
                : ''}
        </div>
    );
}
