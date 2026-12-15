import { useTranslation } from 'react-i18next';
import PageTabs from '../ui/PageTabs';
import type { ProgressTab } from '../../utils/progressTabs';

export default function ProgressTabs({ active }: { active: ProgressTab }) {
    const { t } = useTranslation();
    return (
        <PageTabs<ProgressTab>
            ariaLabel={t('progress.tabs_label')}
            active={active}
            fallback="cefr"
            tabs={[
                { value: 'cefr', label: t('progress.tab_cefr') },
                { value: 'grammar', label: t('progress.tab_grammar') },
                { value: 'vocabulary', label: t('progress.tab_vocabulary') },
            ]}
        />
    );
}
