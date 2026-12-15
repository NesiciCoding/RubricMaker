import { DASHBOARD_TABS, type DashboardTab } from '../utils/dashboardTabs';
import { useTabParam } from '../hooks/useTabParam';
import Dashboard from './Dashboard';
import ActivityDashboardPage from './ActivityDashboardPage';

export default function HomePage() {
    const [tab] = useTabParam<DashboardTab>(DASHBOARD_TABS, 'overview');
    return tab === 'activity' ? <ActivityDashboardPage /> : <Dashboard />;
}
