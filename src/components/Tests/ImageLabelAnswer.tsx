import { useId, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { withAnswer } from '../../utils/answerMap';
import { imageLabelChoices, parseImageLabelResponse } from '@shared/testScoring';
import ImageLabelOverlay, { IMAGE_LABEL_MIN_TARGET_PX, ZoneNumber } from './ImageLabelOverlay';
import { zoneName } from './answerTargetNames';
import type { TestQuestion } from '../../types';

interface Props {
    question: TestQuestion;
    value: string;
    onChange: (value: string) => void;
    lang?: string;
}

const selectStyle: React.CSSProperties = {
    flex: 1,
    minWidth: 140,
    minHeight: 36,
    padding: '6px 10px',
    borderRadius: 8,
    border: '1px solid var(--border)',
    background: 'var(--bg)',
    color: 'var(--text)',
    fontSize: '0.95rem',
};

/**
 * Image labelling: a label per numbered zone, or a pick of the zones that answer the prompt. In labels
 * mode the numbered list of dropdowns is the way to answer by keyboard or screen reader, and clicking a
 * zone's number on the picture moves to its dropdown; in hotspot mode each zone is a toggle button.
 */
export default function ImageLabelAnswer({ question, value, onChange, lang }: Props) {
    const { t } = useTranslation();
    const base = useId();
    const zones = question.imageLabelZones ?? [];
    const hotspot = question.imageLabelMode === 'hotspot';
    const choices = useMemo(() => imageLabelChoices(question), [question]);
    const { labels, picks } = useMemo(() => parseImageLabelResponse(value), [value]);
    const selectId = (zoneId: string) => `${base}-select-${zoneId}`;

    const togglePick = (zoneId: string) =>
        onChange(JSON.stringify(picks.includes(zoneId) ? picks.filter((id) => id !== zoneId) : [...picks, zoneId]));

    if (hotspot) {
        return (
            <div lang={lang ?? 'en'} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <p className="text-muted text-sm" style={{ margin: 0 }}>
                    {t('tests.taking.image_label_hotspot_help')}
                </p>
                <ImageLabelOverlay
                    imageUrl={question.imageUrl}
                    zones={zones}
                    zoneStyle={(zone) =>
                        picks.includes(zone.id)
                            ? {
                                  border: '3px solid var(--accent)',
                                  background: 'color-mix(in srgb, var(--accent) 22%, transparent)',
                              }
                            : {}
                    }
                    renderZone={(zone, index) => (
                        <button
                            type="button"
                            aria-pressed={picks.includes(zone.id)}
                            aria-label={zoneName(t, zone, index)}
                            onClick={() => togglePick(zone.id)}
                            style={{
                                position: 'absolute',
                                inset: 0,
                                minWidth: IMAGE_LABEL_MIN_TARGET_PX,
                                minHeight: IMAGE_LABEL_MIN_TARGET_PX,
                                padding: 2,
                                display: 'flex',
                                alignItems: 'flex-start',
                                justifyContent: 'flex-start',
                                background: 'transparent',
                                border: 'none',
                                cursor: 'pointer',
                            }}
                        >
                            <ZoneNumber number={index + 1} />
                        </button>
                    )}
                />
                {!question.imageUrl && (
                    <ul style={{ margin: 0, paddingLeft: 0, listStyle: 'none', display: 'grid', gap: 6 }}>
                        {zones.map((zone, index) => (
                            <li key={zone.id}>
                                <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    aria-pressed={picks.includes(zone.id)}
                                    onClick={() => togglePick(zone.id)}
                                >
                                    {zoneName(t, zone, index)}
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        );
    }

    return (
        <div lang={lang ?? 'en'} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <ImageLabelOverlay
                imageUrl={question.imageUrl}
                zones={zones}
                renderZone={(zone, index) => (
                    <label
                        htmlFor={selectId(zone.id)}
                        aria-hidden="true"
                        style={{
                            position: 'absolute',
                            inset: 0,
                            padding: 2,
                            display: 'flex',
                            flexWrap: 'wrap',
                            alignItems: 'flex-start',
                            gap: 4,
                            cursor: 'pointer',
                        }}
                    >
                        <ZoneNumber number={index + 1} />
                        {labels[zone.id] && (
                            <span
                                style={{
                                    padding: '2px 6px',
                                    borderRadius: 6,
                                    background: 'var(--bg-elevated)',
                                    color: 'var(--text)',
                                    border: '1px solid var(--border)',
                                    fontSize: '0.8rem',
                                    fontWeight: 600,
                                }}
                            >
                                {labels[zone.id]}
                            </span>
                        )}
                    </label>
                )}
            />
            <ol style={{ margin: 0, paddingLeft: 0, listStyle: 'none', display: 'grid', gap: 8 }}>
                {zones.map((zone, index) => (
                    <li key={zone.id} style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        <span id={`${base}-name-${zone.id}`} style={{ flex: 1, minWidth: 140, color: 'var(--text)' }}>
                            {zoneName(t, zone, index)}
                        </span>
                        <select
                            id={selectId(zone.id)}
                            aria-labelledby={`${base}-name-${zone.id}`}
                            value={labels[zone.id] ?? ''}
                            onChange={(e) => onChange(JSON.stringify(withAnswer(labels, zone.id, e.target.value)))}
                            style={selectStyle}
                        >
                            <option value="">{t('tests.taking.matching_select_placeholder')}</option>
                            {choices.map((label) => (
                                <option key={label} value={label}>
                                    {label}
                                </option>
                            ))}
                        </select>
                    </li>
                ))}
            </ol>
        </div>
    );
}
