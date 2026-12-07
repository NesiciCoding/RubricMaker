import { useTranslation } from 'react-i18next';
import { numberLineMarks } from '../../../supabase/functions/_shared/testScoring';
import { formatScaleValue } from '../../utils/numberLineScale';
import NumberLineScaleView, { type ScaleMarker } from './NumberLineScaleView';
import { numberLineTargetName } from './NumberLineAnswer';
import type { TestQuestion } from '../../types';

interface Props {
    question: TestQuestion;
    response: string;
}

const cell: React.CSSProperties = { padding: '4px 8px', borderBottom: '1px solid var(--border)', textAlign: 'left' };

/** Each placed marker beside where it belongs, with its error in percent of the line and the credit it earned. */
export default function NumberLineResult({ question, response }: Props) {
    const { t } = useTranslation();
    const scale = question.numberLine;
    if (!scale || !(scale.max > scale.min)) return null;
    const marks = numberLineMarks(question, response);
    const targets = question.numberLineTargets ?? [];
    const indexOf = (targetId: string) => targets.findIndex((target) => target.id === targetId);

    const markers: ScaleMarker[] = marks.flatMap((mark) => {
        const index = indexOf(mark.targetId);
        const target = targets[index];
        const key: ScaleMarker[] =
            target?.value === undefined
                ? []
                : [{ key: `${mark.targetId}-key`, value: target.value, text: `✓${index + 1}`, tone: 'key' }];
        const answer: ScaleMarker[] =
            mark.placed === null
                ? []
                : [
                      {
                          key: mark.targetId,
                          value: mark.placed,
                          text: String(index + 1),
                          tone: mark.credit >= 1 ? 'good' : 'bad',
                      },
                  ];
        return [...key, ...answer];
    });

    return (
        <div style={{ display: 'grid', gap: 8 }} data-number-line-result>
            <NumberLineScaleView scale={scale} markers={markers} />
            <table style={{ borderCollapse: 'collapse', fontSize: '0.85rem', width: '100%' }}>
                <thead>
                    <tr>
                        <th style={cell}>{t('tests.results.number_line_marker')}</th>
                        <th style={cell}>{t('tests.results.number_line_placed')}</th>
                        <th style={cell}>{t('tests.results.number_line_target')}</th>
                        <th style={cell}>{t('tests.results.number_line_error')}</th>
                        <th style={cell}>{t('tests.results.number_line_credit')}</th>
                    </tr>
                </thead>
                <tbody>
                    {marks.map((mark) => {
                        const index = indexOf(mark.targetId);
                        const target = targets[index];
                        return (
                            <tr key={mark.targetId} data-near-miss={mark.nearMiss || undefined}>
                                <td style={cell}>
                                    {index + 1}. {numberLineTargetName(t, question, index)}
                                </td>
                                <td style={cell}>
                                    {mark.placed === null ? '—' : formatScaleValue(mark.placed, scale)}
                                </td>
                                <td style={cell}>
                                    {target?.value === undefined ? '—' : formatScaleValue(target.value, scale)}
                                </td>
                                <td style={cell}>
                                    {mark.errorPct === null ? '—' : `${Number(mark.errorPct.toFixed(1))}%`}
                                </td>
                                <td
                                    style={{
                                        ...cell,
                                        fontWeight: 600,
                                        color: mark.credit >= 1 ? 'var(--green-text)' : 'var(--red-text)',
                                    }}
                                >
                                    {`${Math.round(mark.credit * 100)}%`}
                                    {mark.nearMiss ? ` · ${t('tests.results.number_line_near_edge')}` : ''}
                                </td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
}
