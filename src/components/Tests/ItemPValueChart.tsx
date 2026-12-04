import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { pValueColor } from './ScoreSheet/qualityColors';

interface Props {
    items: { label: string; pValue: number | null }[];
    /** Tooltip name for the plotted value. */
    valueLabel: string;
}

/** One bar per item, coloured by difficulty. A null p-value draws no bar rather than a misleading zero-height "hard" one. */
export default function ItemPValueChart({ items, valueLabel }: Props) {
    return (
        <ResponsiveContainer width="100%" height={170}>
            <BarChart data={items} margin={{ top: 4, right: 8, bottom: 0, left: -16 }}>
                <XAxis dataKey="label" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} />
                <YAxis domain={[0, 1]} tick={{ fill: 'var(--text-muted)', fontSize: 11 }} />
                <Tooltip
                    contentStyle={{
                        background: 'var(--bg-card)',
                        border: '1px solid var(--border)',
                        borderRadius: 8,
                    }}
                    formatter={(value: unknown) => [typeof value === 'number' ? value.toFixed(2) : '—', valueLabel]}
                />
                <Bar dataKey="pValue" radius={[4, 4, 0, 0]}>
                    {items.map((it, i) => (
                        <Cell key={i} fill={pValueColor(it.pValue)} fillOpacity={0.8} />
                    ))}
                </Bar>
            </BarChart>
        </ResponsiveContainer>
    );
}
