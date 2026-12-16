export const ADMIN_TABS = ['users', 'schools', 'database', 'data', 'backup', 'retention', 'audit', 'archive'] as const;
export type AdminTab = (typeof ADMIN_TABS)[number];

export function adminPath(tab: AdminTab = 'users'): string {
    return tab === 'users' ? '/admin' : `/admin?tab=${tab}`;
}
