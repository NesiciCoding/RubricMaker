import { useTranslation } from 'react-i18next';
import type { DialogueSpec } from '../../types';

interface Props {
    dialogue: DialogueSpec;
    lang?: string;
}

/** The situation and the dialogue as a list, each turn led by its speaker's name so a screen reader announces who talks; the missing turn is a visible blank. */
export default function DialogueLayout({ dialogue, lang }: Props) {
    const { t } = useTranslation();
    return (
        <div data-dialogue style={{ margin: '0 0 16px' }}>
            {dialogue.situation.trim() && (
                <p lang={lang ?? 'en'} style={{ margin: '0 0 8px', fontStyle: 'italic' }}>
                    {dialogue.situation}
                </p>
            )}
            <ol
                aria-label={t('tests.taking.dialogue_label')}
                lang={lang ?? 'en'}
                style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}
            >
                {dialogue.turns.map((turn) => (
                    <li
                        key={turn.id}
                        style={{
                            padding: '6px 10px',
                            borderRadius: 8,
                            border: `1px ${turn.isGap ? 'dashed' : 'solid'} var(--border)`,
                            background: turn.isGap ? 'transparent' : 'var(--bg-elevated)',
                        }}
                    >
                        <strong>{turn.speaker}:</strong>{' '}
                        {turn.isGap ? <span data-dialogue-gap>{t('tests.taking.dialogue_gap')}</span> : turn.text}
                    </li>
                ))}
            </ol>
        </div>
    );
}
