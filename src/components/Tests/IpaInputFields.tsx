import { useTranslation } from 'react-i18next';
import type { IpaTolerance } from '../../../supabase/functions/_shared/testScoring';

const FLAGS = ['ignoreStress', 'ignoreLength', 'rhoticEquivalent'] as const;

interface Props {
    enabled: boolean;
    tolerance?: IpaTolerance;
    onChange: (ipaInput: boolean | undefined, ipaTolerance: IpaTolerance | undefined) => void;
}

export default function IpaInputFields({ enabled, tolerance, onChange }: Props) {
    const { t } = useTranslation();
    const toggleFlag = (flag: (typeof FLAGS)[number], on: boolean) => {
        const next = { ...tolerance, [flag]: on || undefined };
        onChange(true, FLAGS.some((f) => next[f]) ? next : undefined);
    };
    return (
        <fieldset style={{ border: 'none', padding: 0, margin: '4px 0 0' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.85rem', fontWeight: 600 }}>
                <input
                    type="checkbox"
                    checked={enabled}
                    onChange={(e) => onChange(e.target.checked || undefined, e.target.checked ? tolerance : undefined)}
                />
                {t('tests.ipa_input_label')}
            </label>
            {enabled && (
                <>
                    <p className="text-muted text-xs" style={{ margin: '2px 0 4px' }}>
                        {t('tests.ipa_input_help')}
                    </p>
                    {FLAGS.map((flag) => (
                        <label
                            key={flag}
                            style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.85rem' }}
                        >
                            <input
                                type="checkbox"
                                checked={!!tolerance?.[flag]}
                                onChange={(e) => toggleFlag(flag, e.target.checked)}
                            />
                            {t(`tests.ipa_${flag}`)}
                        </label>
                    ))}
                </>
            )}
        </fieldset>
    );
}
