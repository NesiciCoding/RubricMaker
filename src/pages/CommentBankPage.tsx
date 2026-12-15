import PageTour from '../components/Tour/PageTour';
import { usePageTourState } from '../hooks/usePageTourState';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ListChecks } from 'lucide-react';
import Topbar from '../components/Layout/Topbar';
import LibraryTabs from '../components/Library/LibraryTabs';
import CommentBankManager from '../components/Comments/CommentBankManager';

export default function CommentBankPage() {
    const { t } = useTranslation();
    const tour = usePageTourState('comments');

    return (
        <>
            <PageTour {...tour.tourProps} />
            <Topbar
                title={t('library.page_title')}
                actions={
                    <div style={{ display: 'flex', gap: 8 }}>
                        <Link to="/to-grade" className="btn btn-secondary btn-sm">
                            <ListChecks size={15} aria-hidden="true" /> {t('commentBank.use_while_grading')}
                        </Link>
                        <button className="btn btn-ghost btn-sm" onClick={tour.start}>
                            {t('tutorial.page_tour_button')}
                        </button>
                    </div>
                }
            />
            <div className="page-content fade-in" data-tour="cb-manager">
                <LibraryTabs active="comments" />
                <CommentBankManager fullPage />
            </div>
        </>
    );
}
