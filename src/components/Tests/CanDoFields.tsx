import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { TestQuestion } from '../../types';
import CefrBadge from '../CEFR/CefrBadge';
import CefrPickerModal from '../CEFR/CefrPickerModal';
import { canDoText } from '../../utils/canDoRating';
import HelpPopover from './HelpPopover';

interface Props {
    question: TestQuestion;
    update: (patch: Partial<TestQuestion>) => void;
}

/** Editor for a can-do self-rating: the statements the student rates, picked from the CEFR descriptors. */
export default function CanDoFields({ question, update }: Props) {
    const { t, i18n } = useTranslation();
    const [picking, setPicking] = useState(false);
    const descriptors = question.canDoDescriptors ?? [];
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontWeight: 600 }}>{t('tests.can_do_statements_label')}</span>
                <HelpPopover title={t('tests.help.can_do_rating_teacher_title')}>
                    {t('tests.help.can_do_rating_teacher_body')}
                </HelpPopover>
            </div>
            {descriptors.length > 0 && (
                <ul
                    style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                        margin: 0,
                        padding: 0,
                        listStyle: 'none',
                    }}
                >
                    {descriptors.map((descriptor) => (
                        <li key={descriptor.descriptorId} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <CefrBadge level={descriptor.level} size="sm" />
                            <span style={{ flex: 1 }}>{canDoText(descriptor, i18n.language)}</span>
                            <button
                                type="button"
                                className="btn btn-ghost btn-icon btn-sm"
                                aria-label={t('tests.can_do_remove', {
                                    statement: canDoText(descriptor, i18n.language),
                                })}
                                style={{ color: 'var(--red-text)' }}
                                onClick={() =>
                                    update({
                                        canDoDescriptors: descriptors.filter(
                                            (d) => d.descriptorId !== descriptor.descriptorId
                                        ),
                                    })
                                }
                            >
                                <X size={14} />
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ alignSelf: 'flex-start' }}
                onClick={() => setPicking(true)}
            >
                <Plus size={14} /> {t('tests.can_do_pick')}
            </button>
            <p className="text-muted text-xs" style={{ margin: 0 }}>
                {t('tests.can_do_help')}
            </p>
            {picking && (
                <CefrPickerModal
                    linkedDescriptors={descriptors}
                    onAdd={(descriptor) =>
                        update({ canDoDescriptors: [...(question.canDoDescriptors ?? []), descriptor] })
                    }
                    onRemove={(descriptorId) =>
                        update({
                            canDoDescriptors: (question.canDoDescriptors ?? []).filter(
                                (d) => d.descriptorId !== descriptorId
                            ),
                        })
                    }
                    onClose={() => setPicking(false)}
                />
            )}
        </div>
    );
}
