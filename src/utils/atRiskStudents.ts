export interface RecentGrade {
    pct: number;
    gradedAt: string;
    rubricId: string;
}

export interface AtRiskEntry {
    studentId: string;
    /** Percentage of the most recent grade */
    recentPct: number;
    gradedAt: string;
    rubricId: string;
}

export const AT_RISK_MIN_GRADES = 2;
export const AT_RISK_WINDOW = 3;

/**
 * Students with at least two of their last three grades below the pass mark, worst first. The list
 * is capped for display, so the order decides who the teacher sees: lowest average of the window,
 * then most grades below the mark, then the most recently graded.
 */
export function rankAtRiskStudents(
    gradesByStudent: Map<string, RecentGrade[]>,
    passThreshold: number,
    limit: number,
    now: number = Date.now()
): { atRisk: AtRiskEntry[]; total: number; daysSinceGraded: Map<string, number> } {
    const daysSinceGraded = new Map<string, number>();
    const ranked: { entry: AtRiskEntry; mean: number; below: number }[] = [];

    for (const [studentId, grades] of gradesByStudent) {
        const sorted = [...grades].sort((a, b) => b.gradedAt.localeCompare(a.gradedAt));
        const latest = sorted[0];
        const days = Math.floor((now - new Date(latest.gradedAt).getTime()) / 86_400_000);
        daysSinceGraded.set(studentId, days);

        const recent = sorted.slice(0, AT_RISK_WINDOW);
        const below = recent.filter((g) => g.pct < passThreshold).length;
        if (below < AT_RISK_MIN_GRADES) continue;
        ranked.push({
            entry: {
                studentId,
                recentPct: latest.pct,
                gradedAt: latest.gradedAt,
                rubricId: latest.rubricId,
            },
            mean: recent.reduce((sum, g) => sum + g.pct, 0) / recent.length,
            below,
        });
    }

    ranked.sort((a, b) => a.mean - b.mean || b.below - a.below || b.entry.gradedAt.localeCompare(a.entry.gradedAt));
    return { atRisk: ranked.slice(0, limit).map((r) => r.entry), total: ranked.length, daysSinceGraded };
}
