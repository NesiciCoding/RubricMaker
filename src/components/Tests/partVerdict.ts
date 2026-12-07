export const PART_TONES = {
    correct: 'var(--green)',
    partial: 'var(--yellow)',
    wrong: 'var(--red)',
} as const;

export type PartVerdict = keyof typeof PART_TONES;

export function partVerdict(credit: number): PartVerdict {
    return credit >= 1 ? 'correct' : credit > 0 ? 'partial' : 'wrong';
}
