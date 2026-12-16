import type { ComponentType } from 'react';
import {
    ListPageSkeleton,
    BuilderPageSkeleton,
    DashboardSkeleton,
    TablePageSkeleton,
    CardGridSkeleton,
    TabbedPageSkeleton,
    DocumentSkeleton,
    GradingSkeleton,
    PortalSkeleton,
    FlashcardCardSkeleton,
    MonitorGridSkeleton,
    TestResultsSkeleton,
    ProfilePageSkeleton,
    DocsPageSkeleton,
    SettingsPageSkeleton,
} from './Skeleton';

export type SkeletonShape = ComponentType;

// Ordered most-specific-first; the first match wins. Every route in App.tsx has an
// explicit entry so nothing silently falls back to the list shape; add new routes here.
export const ROUTE_SKELETON_RULES: ReadonlyArray<readonly [RegExp, SkeletonShape]> = [
    [/^\/$/, DashboardSkeleton],

    [/^\/rubrics$/, TablePageSkeleton],
    [/^\/rubrics\/new$/, BuilderPageSkeleton],
    [/^\/rubrics\/[^/]+\/peer-review\//, GradingSkeleton],
    [/^\/students\/[^/]+\/self-assess\//, GradingSkeleton],
    [/^\/rubrics\/[^/]+\/grade$/, TablePageSkeleton],
    [/^\/rubrics\/[^/]+\/grade\//, GradingSkeleton],
    [/^\/rubrics\/[^/]+\/peer-analytics$/, DashboardSkeleton],
    [/^\/rubrics\/[^/]+\/speaking\//, GradingSkeleton],
    [/^\/rubrics\/[^/]+\/compare(\/|$)/, GradingSkeleton],
    [/^\/rubrics\/[^/]+/, BuilderPageSkeleton],

    [/^\/students$/, TablePageSkeleton],
    [/^\/students\/[^/]+\/learning-path/, ListPageSkeleton],
    [/^\/students\/[^/]+\/grammar-overview/, ProfilePageSkeleton],
    [/^\/students\/[^/]+/, ProfilePageSkeleton],

    [/^\/progress$/, DashboardSkeleton],

    [/^\/tests$/, TablePageSkeleton],
    [/^\/tests\/new$/, BuilderPageSkeleton],
    [/^\/tests\/[^/]+\/results\//, TestResultsSkeleton],
    [/^\/tests\/[^/]+\/monitor/, MonitorGridSkeleton],
    [/^\/tests\/[^/]+/, BuilderPageSkeleton],

    [/^\/essays$/, ListPageSkeleton],
    [/^\/essays\/new$/, BuilderPageSkeleton],
    [/^\/essays\/[^/]+\/monitor/, MonitorGridSkeleton],
    [/^\/essays\/[^/]+/, BuilderPageSkeleton],

    [/^\/flashcards$/, ListPageSkeleton],
    [/^\/flashcards\/[^/]+/, BuilderPageSkeleton],
    [/^\/news-flashes/, ListPageSkeleton],

    [/^\/portal\/[^/]+\/flashcards\//, FlashcardCardSkeleton],
    [/^\/portal\/[^/]+\/peer-review\//, DocumentSkeleton],
    [/^\/portal\//, PortalSkeleton],

    [/^\/export/, TablePageSkeleton],
    [/^\/statistics/, DashboardSkeleton],
    [/^\/second-marking/, ListPageSkeleton],
    [/^\/to-grade/, ListPageSkeleton],
    [/^\/messages/, ListPageSkeleton],
    [/^\/library$/, ListPageSkeleton],

    [/^\/marketplace/, CardGridSkeleton],

    [/^\/settings/, SettingsPageSkeleton],
    [/^\/admin/, TabbedPageSkeleton],
    [/^\/docs/, DocsPageSkeleton],
    [/^\/privacy/, DocumentSkeleton],
];

export const STUDENT_TAB_SKELETONS: Record<string, SkeletonShape> = { path: ListPageSkeleton };

export function getRouteSkeleton(pathname: string, search = ''): SkeletonShape {
    if (/^\/students\/[^/]+\/?$/.test(pathname)) {
        const tab = new URLSearchParams(search).get('tab') ?? '';
        const shape = STUDENT_TAB_SKELETONS[tab];
        if (shape) return shape;
    }
    const match = ROUTE_SKELETON_RULES.find(([re]) => re.test(pathname));
    return match ? match[1] : ListPageSkeleton;
}
