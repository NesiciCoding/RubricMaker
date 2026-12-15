export const DASHBOARD_TABS = ['overview', 'activity'] as const;
export type DashboardTab = (typeof DASHBOARD_TABS)[number];

export function dashboardPath(tab: DashboardTab = 'overview'): string {
    return tab === 'overview' ? '/' : `/?tab=${tab}`;
}
