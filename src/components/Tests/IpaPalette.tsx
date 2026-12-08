import { useTranslation } from 'react-i18next';

export const IPA_SYMBOLS = [
    ['schwa', 'ə'],
    ['nearCloseFront', 'ɪ'],
    ['nearCloseBack', 'ʊ'],
    ['openMidBackUnrounded', 'ʌ'],
    ['openBackRounded', 'ɒ'],
    ['openMidBackRounded', 'ɔ'],
    ['nearOpenFront', 'æ'],
    ['openMidFront', 'ɛ'],
    ['openMidCentral', 'ɜ'],
    ['openBackUnrounded', 'ɑ'],
    ['postalveolarVoiceless', 'ʃ'],
    ['postalveolarVoiced', 'ʒ'],
    ['dentalVoiceless', 'θ'],
    ['dentalVoiced', 'ð'],
    ['velarNasal', 'ŋ'],
    ['alveolarApproximant', 'ɹ'],
    ['velarPlosive', 'ɡ'],
    ['glottalStop', 'ʔ'],
    ['primaryStress', 'ˈ'],
    ['secondaryStress', 'ˌ'],
    ['length', 'ː'],
] as const;

interface Props {
    onInsert: (symbol: string) => void;
}

/** A row of IPA symbol buttons; each carries the symbol's phonetic name as its accessible name. */
export default function IpaPalette({ onInsert }: Props) {
    const { t } = useTranslation();
    return (
        <div
            role="group"
            aria-label={t('tests.taking.ipa_palette_label')}
            style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}
        >
            {IPA_SYMBOLS.map(([id, symbol]) => (
                <button
                    key={id}
                    type="button"
                    className="btn btn-ghost btn-sm"
                    aria-label={t(`tests.taking.ipa_names.${id}`)}
                    title={t(`tests.taking.ipa_names.${id}`)}
                    onClick={() => onInsert(symbol)}
                    style={{ minWidth: 36, minHeight: 36, fontSize: '1.05rem' }}
                >
                    {symbol}
                </button>
            ))}
        </div>
    );
}
