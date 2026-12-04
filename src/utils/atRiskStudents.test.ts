import { describe, it, expect } from 'vitest';
import { rankAtRiskStudents, type RecentGrade } from './atRiskStudents';

const NOW = new Date('2026-12-04T12:00:00Z').getTime();
const g = (pct: number, day: number, rubricId = 'r'): RecentGrade => ({
    pct,
    gradedAt: `2026-11-${String(day).padStart(2, '0')}T10:00:00Z`,
    rubricId,
});

describe('rankAtRiskStudents', () => {
    it('flags students with two of their last three grades below the mark', () => {
        const grades = new Map([
            ['a', [g(40, 1), g(50, 2), g(80, 3)]],
            ['b', [g(40, 1), g(80, 2), g(90, 3)]],
        ]);
        const { atRisk, total } = rankAtRiskStudents(grades, 55, 10, NOW);
        expect(atRisk.map((e) => e.studentId)).toEqual(['a']);
        expect(total).toBe(1);
    });

    it('only looks at the three most recent grades, whatever order they arrive in', () => {
        const grades = new Map([['a', [g(30, 1), g(30, 2), g(90, 20), g(90, 21), g(90, 22)]]]);
        expect(rankAtRiskStudents(grades, 55, 10, NOW).atRisk).toEqual([]);
    });

    it('orders by lowest recent average before capping, and reports the uncapped total', () => {
        const grades = new Map([
            ['mild', [g(50, 1), g(50, 2), g(50, 3)]],
            ['worst', [g(10, 1), g(20, 2), g(15, 3)]],
            ['mid', [g(30, 1), g(30, 2), g(60, 3)]],
        ]);
        const { atRisk, total } = rankAtRiskStudents(grades, 55, 2, NOW);
        expect(atRisk.map((e) => e.studentId)).toEqual(['worst', 'mid']);
        expect(total).toBe(3);
    });

    it('moves the line with the pass mark', () => {
        const grades = new Map([['a', [g(58, 1), g(59, 2), g(90, 3)]]]);
        expect(rankAtRiskStudents(grades, 55, 10, NOW).atRisk).toEqual([]);
        expect(rankAtRiskStudents(grades, 60, 10, NOW).atRisk.map((e) => e.studentId)).toEqual(['a']);
    });

    it('reports days since the latest grade for every student, flagged or not', () => {
        const grades = new Map([['ok', [g(90, 1), g(80, 24)]]]);
        expect(rankAtRiskStudents(grades, 55, 10, NOW).daysSinceGraded.get('ok')).toBe(10);
    });
});
