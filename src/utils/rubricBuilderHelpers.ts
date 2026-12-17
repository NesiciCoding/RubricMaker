import type { RubricCriterion, RubricLevel, SubItem } from '../types';
import { nanoid } from './nanoid';
import { subItemMode, subItemRange } from './subItems';

export function newLevel(min = 0, max = 0, label = ''): RubricLevel {
    return {
        id: nanoid(),
        label,
        minPoints: min,
        maxPoints: max,
        description: '',
        subItems: [],
    };
}

// Criteria can carry different level counts (levels are added per criterion in the form view),
// so grids are as wide as the widest criterion and each column is labelled by its first level.
export function sharedColumns(criteria: RubricCriterion[]): { columnCount: number; headerLevels: RubricLevel[] } {
    const columnCount = Math.max(0, ...criteria.map((c) => c.levels.length));
    const headerLevels = Array.from({ length: columnCount }, (_, i) => criteria.find((c) => c.levels[i])!.levels[i]);
    return { columnCount, headerLevels };
}

/** "☐ label" for a checklist item, "label (2 pts)" or "label (1–3 pts)" for a points item. */
export function subItemPreview(c: RubricCriterion, si: SubItem, unit: string): string {
    if (subItemMode(c) === 'checklist') return `☐ ${si.label}`;
    const { min, max } = subItemRange(si);
    return `${si.label} (${min > 0 ? `${min}–${max}` : max} ${unit})`;
}

export function newCriterion(weight: number): RubricCriterion {
    return {
        id: nanoid(),
        title: 'New Criterion',
        description: '',
        weight,
        levels: [
            { id: nanoid(), label: 'Excellent', minPoints: 4, maxPoints: 4, description: '', subItems: [] },
            { id: nanoid(), label: 'Good', minPoints: 3, maxPoints: 3, description: '', subItems: [] },
            { id: nanoid(), label: 'Adequate', minPoints: 2, maxPoints: 2, description: '', subItems: [] },
            { id: nanoid(), label: 'Poor', minPoints: 1, maxPoints: 1, description: '', subItems: [] },
        ],
    };
}
