import { useTranslation } from 'react-i18next';
import PageTabs from '../ui/PageTabs';
import type { LibraryTab } from '../../utils/libraryTabs';

export default function LibraryTabs({ active }: { active: LibraryTab }) {
    const { t } = useTranslation();
    return (
        <PageTabs<LibraryTab>
            ariaLabel={t('library.tabs_label')}
            active={active}
            fallback="comments"
            tabs={[
                { value: 'comments', label: t('library.tab_comments') },
                { value: 'questions', label: t('library.tab_questions') },
                { value: 'attachments', label: t('library.tab_attachments') },
            ]}
        />
    );
}
