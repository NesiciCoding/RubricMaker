import { useTranslation } from 'react-i18next';
import { imageLabelZoneCorrect, parseImageLabelResponse } from '@shared/testScoring';
import ImageLabelOverlay, { ZoneNumber } from './ImageLabelOverlay';
import { zoneName } from './answerTargetNames';
import type { TestQuestion } from '../../types';

interface Props {
    question: TestQuestion;
    response: string;
}

const cell: React.CSSProperties = { padding: '4px 8px', borderBottom: '1px solid var(--border)', textAlign: 'left' };

/** A labelled or picked image as the teacher reviews it: each zone marked right or wrong, then the same as a table. */
export default function ImageLabelResult({ question, response }: Props) {
    const { t } = useTranslation();
    const zones = question.imageLabelZones ?? [];
    const hotspot = question.imageLabelMode === 'hotspot';
    const { labels, picks } = parseImageLabelResponse(response);
    const verdict = (zoneId: string) => {
        const zone = zones.find((z) => z.id === zoneId);
        return zone ? imageLabelZoneCorrect(question, zone, response) : false;
    };
    const yesNo = (value: boolean) =>
        value ? t('tests.results.image_label_picked') : t('tests.results.image_label_not_picked');

    return (
        <div style={{ display: 'grid', gap: 8 }} data-image-label-result>
            <ImageLabelOverlay
                imageUrl={question.imageUrl}
                zones={zones}
                maxHeight={320}
                zoneStyle={(zone) => ({
                    border: `2px solid ${verdict(zone.id) ? 'var(--green)' : 'var(--red)'}`,
                })}
                renderZone={(zone, index) => (
                    <div style={{ padding: 2 }}>
                        <ZoneNumber number={index + 1} tone={verdict(zone.id) ? 'good' : 'bad'} />
                    </div>
                )}
            />
            <table style={{ borderCollapse: 'collapse', fontSize: '0.85rem', width: '100%' }}>
                <thead>
                    <tr>
                        <th style={cell}>{t('tests.results.image_label_zone')}</th>
                        <th style={cell}>{t('tests.results.image_label_answer')}</th>
                        <th style={cell}>{t('tests.results.image_label_key')}</th>
                    </tr>
                </thead>
                <tbody>
                    {zones.map((zone, index) => {
                        const right = verdict(zone.id);
                        return (
                            <tr key={zone.id}>
                                <td style={cell}>{zoneName(t, zone, index)}</td>
                                <td
                                    style={{
                                        ...cell,
                                        color: right ? 'var(--green-text)' : 'var(--red-text)',
                                        fontWeight: 600,
                                    }}
                                >
                                    {right ? '✓ ' : '✗ '}
                                    {hotspot ? yesNo(picks.includes(zone.id)) : labels[zone.id] || '—'}
                                </td>
                                <td style={cell}>{hotspot ? yesNo(!!zone.isTarget) : zone.correctLabel}</td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
}
