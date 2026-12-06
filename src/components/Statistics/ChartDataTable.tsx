type Cell = string | number | null | undefined;

interface Props {
    caption: string;
    columns: string[];
    /** One row per data point; the first cell names the row. */
    rows: ReadonlyArray<ReadonlyArray<Cell>>;
}

/** The numbers behind a chart, for screen readers (WCAG 1.1.1): a chart's SVG has no text equivalent of its own. */
export default function ChartDataTable({ caption, columns, rows }: Props) {
    const show = (value: Cell) => (value === null || value === undefined || value === '' ? '—' : String(value));
    return (
        // aria-label, not <caption>: the caption usually repeats the card heading right above the chart.
        <table className="sr-only" data-chart-table="" aria-label={caption}>
            <thead>
                <tr>
                    {columns.map((column) => (
                        <th key={column} scope="col">
                            {column}
                        </th>
                    ))}
                </tr>
            </thead>
            <tbody>
                {rows.map((row, i) => (
                    <tr key={i}>
                        {row.map((value, j) =>
                            j === 0 ? (
                                <th key={j} scope="row">
                                    {show(value)}
                                </th>
                            ) : (
                                <td key={j}>{show(value)}</td>
                            )
                        )}
                    </tr>
                ))}
            </tbody>
        </table>
    );
}
