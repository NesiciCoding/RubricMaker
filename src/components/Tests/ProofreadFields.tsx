import { useTranslation } from 'react-i18next';
import { PROOF_TEXT_SYMBOLS, parseProofPassage } from '../../../supabase/functions/_shared/testScoring';
import { PROOF_MARK_IDS } from '../../data/proofMarks';
import type { TestQuestion } from '../../types';

interface Props {
    question: TestQuestion;
    update: (patch: Partial<TestQuestion>) => void;
}

/** Author the passage with each error as `[[printed|correction]]{symbol}`; the student sees only plain text. */
export default function ProofreadFields({ question, update }: Props) {
    const { t } = useTranslation();
    const { errors } = parseProofPassage(question.proofPassage ?? '');
    return (
        <div style={{ display: 'grid', gap: 8 }}>
            <label className="form-label" htmlFor={`proof-${question.id}`}>
                {t('tests.proofread_passage')}
            </label>
            <textarea
                id={`proof-${question.id}`}
                className="form-control"
                rows={5}
                value={question.proofPassage ?? ''}
                placeholder={t('tests.proofread_placeholder')}
                onChange={(e) => update({ proofPassage: e.target.value })}
            />
            <p className="text-muted text-sm" style={{ margin: 0 }}>
                {t('tests.proofread_help', {
                    symbols: PROOF_MARK_IDS.join(', '),
                    withText: PROOF_TEXT_SYMBOLS.join(', '),
                })}
            </p>
            <p className="text-muted text-sm" style={{ margin: 0 }} aria-live="polite">
                {t('tests.proofread_count', { count: errors.length })}
            </p>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input
                    type="checkbox"
                    checked={!!question.penaliseFalsePicks}
                    onChange={(e) => update({ penaliseFalsePicks: e.target.checked })}
                />
                {t('tests.proofread_penalise')}
            </label>
        </div>
    );
}
