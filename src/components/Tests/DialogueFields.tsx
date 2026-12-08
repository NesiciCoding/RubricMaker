import { useTranslation } from 'react-i18next';
import { Plus, Trash2 } from 'lucide-react';
import { nanoid } from '../../utils/nanoid';
import { defaultDialogue } from '../../utils/dialogue';
import type { DialogueSpec, DialogueTurn, TestQuestion } from '../../types';
import HelpPopover from './HelpPopover';

interface Props {
    question: TestQuestion;
    update: (patch: Partial<TestQuestion>) => void;
}

/** Optional dialogue layout for a multiple-choice or written question: the options or the answer fill the one gap turn. */
export default function DialogueFields({ question, update }: Props) {
    const { t } = useTranslation();
    const dialogue = question.dialogue;
    const set = (patch: Partial<DialogueSpec>) => dialogue && update({ dialogue: { ...dialogue, ...patch } });
    const setTurn = (id: string, patch: Partial<DialogueTurn>) =>
        dialogue && set({ turns: dialogue.turns.map((turn) => (turn.id === id ? { ...turn, ...patch } : turn)) });
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input
                    type="checkbox"
                    checked={!!dialogue}
                    onChange={(e) => update({ dialogue: e.target.checked ? defaultDialogue() : undefined })}
                />
                {t('tests.dialogue_toggle')}{' '}
                <HelpPopover title={t('tests.help.dialogue_teacher_title')}>
                    {t('tests.help.dialogue_teacher_body')}
                </HelpPopover>
            </label>
            {dialogue && (
                <>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {t('tests.dialogue_situation_label')}
                        <textarea
                            rows={2}
                            value={dialogue.situation}
                            onChange={(e) => set({ situation: e.target.value })}
                        />
                    </label>
                    <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
                        <legend style={{ fontWeight: 600 }}>{t('tests.dialogue_turns_label')}</legend>
                        {dialogue.turns.map((turn, i) => (
                            <div
                                key={turn.id}
                                style={{
                                    display: 'flex',
                                    gap: 6,
                                    alignItems: 'center',
                                    flexWrap: 'wrap',
                                    padding: '3px 0',
                                }}
                            >
                                <input
                                    type="text"
                                    style={{ width: 90 }}
                                    aria-label={t('tests.dialogue_speaker_label', { number: i + 1 })}
                                    value={turn.speaker}
                                    onChange={(e) => setTurn(turn.id, { speaker: e.target.value })}
                                />
                                {turn.isGap ? (
                                    <span className="text-muted text-sm" style={{ flex: 1, minWidth: 160 }}>
                                        {t('tests.dialogue_gap_hint')}
                                    </span>
                                ) : (
                                    <input
                                        type="text"
                                        style={{ flex: 1, minWidth: 160 }}
                                        aria-label={t('tests.dialogue_text_label', { number: i + 1 })}
                                        value={turn.text ?? ''}
                                        onChange={(e) => setTurn(turn.id, { text: e.target.value })}
                                    />
                                )}
                                <label style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                    <input
                                        type="checkbox"
                                        checked={!!turn.isGap}
                                        onChange={(e) =>
                                            setTurn(turn.id, { isGap: e.target.checked || undefined, text: undefined })
                                        }
                                    />
                                    {t('tests.dialogue_gap_label')}
                                </label>
                                <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    aria-label={t('tests.dialogue_remove_turn', { number: i + 1 })}
                                    onClick={() =>
                                        set({ turns: dialogue.turns.filter((other) => other.id !== turn.id) })
                                    }
                                >
                                    <Trash2 size={14} aria-hidden="true" />
                                </button>
                            </div>
                        ))}
                        <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ marginTop: 6 }}
                            onClick={() =>
                                set({
                                    turns: [
                                        ...dialogue.turns,
                                        {
                                            id: nanoid(),
                                            speaker: dialogue.turns.length % 2 === 0 ? 'A' : 'B',
                                            text: '',
                                        },
                                    ],
                                })
                            }
                        >
                            <Plus size={14} aria-hidden="true" /> {t('tests.dialogue_add_turn')}
                        </button>
                    </fieldset>
                </>
            )}
        </div>
    );
}
