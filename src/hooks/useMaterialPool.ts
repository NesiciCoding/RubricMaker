import { useMemo } from 'react';
import { useSharedMaterials } from './useSharedMaterials';
import type { Class, Rubric, StudentRubric, Test } from '../types';

/**
 * Own rubrics plus colleagues' rubrics reachable through `useSharedMaterials` (per-person shares,
 * school sharing, and rubrics used in a co-taught class — see migrations 095/096). Own rubrics win
 * on an id collision. For pages that only ever read rubrics (comparative grading, exports,
 * statistics, student profiles) rather than list/edit a teacher's own library, where
 * `useOwnOrSharedItem` already covers single-item lookups.
 */
export function useRubricPool(ownRubrics: Rubric[]): {
    rubrics: Rubric[];
    isOwnRubric: (id: string) => boolean;
    ownerNameOf: (id: string) => string | undefined;
} {
    const shared = useSharedMaterials('rubric');
    return useMemo(() => {
        const ownIds = new Set(ownRubrics.map((r) => r.id));
        const colleague = shared.items.filter((e) => !ownIds.has(e.item.id));
        const owners = new Map(colleague.map((e) => [e.item.id, e.ownerName]));
        return {
            rubrics: colleague.length ? [...ownRubrics, ...colleague.map((e) => e.item)] : ownRubrics,
            isOwnRubric: (id: string) => ownIds.has(id),
            ownerNameOf: (id: string) => owners.get(id) || undefined,
        };
    }, [ownRubrics, shared.items]);
}

/** Test counterpart of {@link useRubricPool}. */
export function useTestPool(ownTests: Test[]): {
    tests: Test[];
    isOwnTest: (id: string) => boolean;
    ownerNameOf: (id: string) => string | undefined;
} {
    const shared = useSharedMaterials('test');
    return useMemo(() => {
        const ownIds = new Set(ownTests.map((t) => t.id));
        const colleague = shared.items.filter((e) => !ownIds.has(e.item.id));
        const owners = new Map(colleague.map((e) => [e.item.id, e.ownerName]));
        return {
            tests: colleague.length ? [...ownTests, ...colleague.map((e) => e.item)] : ownTests,
            isOwnTest: (id: string) => ownIds.has(id),
            ownerNameOf: (id: string) => owners.get(id) || undefined,
        };
    }, [ownTests, shared.items]);
}

/**
 * What a picker should offer from a pool: every own item, plus a colleague's only when my roster
 * actually uses it. The pool holds everything shared with me — the whole school for an admin, and
 * every colleague's copy of the same test under school sharing — so listing it as-is offers the
 * same material once per colleague. Lookups by id (a grade's rubric, a result's test) keep the
 * full pool.
 */
export function pickableFromPool<T extends { id: string }>(
    pool: T[],
    isOwn: (id: string) => boolean,
    usedIds: ReadonlySet<string>
): T[] {
    const kept = pool.filter((item) => isOwn(item.id) || usedIds.has(item.id));
    return kept.length === pool.length ? pool : kept;
}

/** Rubrics my roster uses: graded with (`studentRubrics`) or linked to one of my classes. */
export function rubricIdsInUse(studentRubrics: StudentRubric[], classes: Class[]): Set<string> {
    const used = new Set(studentRubrics.map((sr) => sr.rubricId));
    for (const cls of classes) cls.rubricIds?.forEach((id) => used.add(id));
    return used;
}

/** A colleague's item can share its name with mine or another colleague's copy; the owner tells them apart. */
export function withOwner(name: string, ownerName: string | undefined): string {
    return ownerName ? `${name} — ${ownerName}` : name;
}
