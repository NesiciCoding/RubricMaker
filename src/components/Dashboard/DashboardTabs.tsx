import { useTranslation } from 'react-i18next';
import PageTabs from '../ui/PageTabs';
import type { DashboardTab } from '../../utils/dashboardTabs';

export default function DashboardTabs({ active }: { active: DashboardTab }) {
    const { t } = useTranslation();
    return (
        <PageTabs<DashboardTab>
            ariaLabel={t('dashboard.tabs_label')}
            active={active}
            fallback="overview"
            tabs={[
                { value: 'overview', label: t('dashboard.tab_overview') },
                { value: 'activity', label: t('dashboard.tab_activity') },
            ]}
        />
    );
}
