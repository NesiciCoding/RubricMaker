import { useTranslation } from 'react-i18next';
import PageTabs from '../ui/PageTabs';

type WritingTab = 'essays' | 'live';

const PATHS: Record<WritingTab, string> = { essays: '/essays', live: '/live' };

export default function WritingTabs({ active }: { active: WritingTab }) {
    const { t } = useTranslation();
    return (
        <PageTabs<WritingTab>
            ariaLabel={t('writing.tabs_label')}
            active={active}
            fallback="essays"
            paths={PATHS}
            tabs={[
                { value: 'essays', label: t('navigation.essays') },
                { value: 'live', label: t('navigation.live_writing') },
            ]}
        />
    );
}
