import { BookOpen, GraduationCap, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { LinkedCefrDescriptor, LinkedFrameworkDescriptor, LinkedStandard } from '../../types';

export interface LinkedTagChipsProps {
    standards: LinkedStandard[];
    cefrDescriptors: LinkedCefrDescriptor[];
    frameworkDescriptors: LinkedFrameworkDescriptor[];
    onRemoveStandard: (index: number) => void;
    onRemoveCefr: (descriptorId: string) => void;
    onRemoveFramework: (descriptorId: string) => void;
}

/** The removable chips for what a test question or flashcard is linked to: standards, CEFR Can-Dos and framework descriptors. */
export default function LinkedTagChips({
    standards,
    cefrDescriptors,
    frameworkDescriptors,
    onRemoveStandard,
    onRemoveCefr,
    onRemoveFramework,
}: LinkedTagChipsProps) {
    const { t, i18n } = useTranslation();
    if (standards.length + cefrDescriptors.length + frameworkDescriptors.length === 0) return null;
    return (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {standards.map((std, idx) => (
                <div
                    key={std.guid + idx}
                    style={{
                        display: 'inline-flex',
                        flexWrap: 'wrap',
                        rowGap: 2,
                        maxWidth: '100%',
                        alignItems: 'center',
                        gap: 8,
                        background: 'var(--accent-soft)',
                        border: '1px solid var(--accent)',
                        borderRadius: 8,
                        padding: '6px 12px',
                        fontSize: '0.8rem',
                    }}
                >
                    <BookOpen size={13} aria-hidden="true" style={{ color: 'var(--accent-text)', flexShrink: 0 }} />
                    <span style={{ color: 'var(--accent-text)', fontWeight: 600 }}>
                        {std.statementNotation ?? std.guid}
                    </span>
                    <span
                        style={{
                            color: 'var(--text)',
                            maxWidth: 280,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                        }}
                    >
                        {std.description}
                    </span>
                    <button
                        className="btn btn-ghost btn-icon btn-sm"
                        aria-label={t('rubricBuilder.action_unlink_standard')}
                        style={{ color: 'var(--text-muted)', padding: 2 }}
                        onClick={() => onRemoveStandard(idx)}
                    >
                        <X size={12} />
                    </button>
                </div>
            ))}
            {cefrDescriptors.map((descriptor) => (
                <div
                    key={descriptor.descriptorId}
                    style={{
                        display: 'inline-flex',
                        flexWrap: 'wrap',
                        rowGap: 2,
                        maxWidth: '100%',
                        alignItems: 'center',
                        gap: 8,
                        background: 'var(--accent-soft)',
                        border: '1px solid var(--accent)',
                        borderRadius: 8,
                        padding: '6px 12px',
                        fontSize: '0.8rem',
                    }}
                >
                    <GraduationCap
                        size={13}
                        aria-hidden="true"
                        style={{ color: 'var(--accent-text)', flexShrink: 0 }}
                    />
                    <span style={{ color: 'var(--accent-text)', fontWeight: 600 }}>{descriptor.level}</span>
                    <span
                        style={{
                            color: 'var(--text)',
                            maxWidth: 280,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                        }}
                    >
                        {descriptor.descriptionEn}
                    </span>
                    <button
                        className="btn btn-ghost btn-icon btn-sm"
                        aria-label={t('rubricBuilder.action_remove_descriptor')}
                        style={{ color: 'var(--text-muted)', padding: 2 }}
                        onClick={() => onRemoveCefr(descriptor.descriptorId)}
                    >
                        <X size={12} />
                    </button>
                </div>
            ))}
            {frameworkDescriptors.map((descriptor) => (
                <div
                    key={descriptor.descriptorId}
                    style={{
                        display: 'inline-flex',
                        flexWrap: 'wrap',
                        rowGap: 2,
                        maxWidth: '100%',
                        alignItems: 'center',
                        gap: 8,
                        background: `color-mix(in srgb, ${descriptor.categoryColor} 8%, transparent)`,
                        border: `1px solid color-mix(in srgb, ${descriptor.categoryColor} 25%, transparent)`,
                        borderRadius: 8,
                        padding: '6px 12px',
                        fontSize: '0.8rem',
                    }}
                >
                    <span
                        style={{
                            // A tint with body text, not white on the raw category colour: several
                            // category colours fall below 7:1 against white.
                            background: `color-mix(in srgb, ${descriptor.categoryColor} 22%, var(--bg-card))`,
                            border: `1px solid ${descriptor.categoryColor}`,
                            color: 'var(--text)',
                            borderRadius: 4,
                            padding: '1px 5px',
                            fontSize: 10,
                            fontWeight: 700,
                            whiteSpace: 'nowrap',
                        }}
                    >
                        {i18n.language.startsWith('nl') ? descriptor.categoryLabelNl : descriptor.categoryLabelEn}
                    </span>
                    <span
                        style={{
                            color: 'var(--text)',
                            maxWidth: 280,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                        }}
                    >
                        {i18n.language.startsWith('nl') ? descriptor.descriptionNl : descriptor.descriptionEn}
                    </span>
                    <button
                        className="btn btn-ghost btn-icon btn-sm"
                        aria-label={t('rubricBuilder.action_remove_descriptor')}
                        style={{ color: 'var(--text-muted)', padding: 2 }}
                        onClick={() => onRemoveFramework(descriptor.descriptorId)}
                    >
                        <X size={12} />
                    </button>
                </div>
            ))}
        </div>
    );
}
