const BUCKETS = ['0–10', '10–20', '20–30', '30–40', '40–50', '50–60', '60–70', '70–80', '80–90', '90–100'];

export function buildHistogramData(scores: number[]) {
    const counts = new Array(10).fill(0);
    for (const s of scores) {
        const idx = Math.min(Math.floor(s / 10), 9);
        counts[idx]++;
    }
    return BUCKETS.map((range, i) => ({ range, count: counts[i] }));
}
