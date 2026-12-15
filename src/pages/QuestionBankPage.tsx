import PageTour from '../components/Tour/PageTour';
import { usePageTourState } from '../hooks/usePageTourState';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import Topbar from '../components/Layout/Topbar';
import LibraryTabs from '../components/Library/LibraryTabs';
import QuestionBankManager from '../components/Tests/QuestionBankManager';

export default function QuestionBankPage() {
    const { t } = useTranslation();
    const tour = usePageTourState('questions');

    return (
        <>
            <PageTour {...tour.tourProps} />
            <Topbar
                title={t('library.page_title')}
                actions={
                    <div style={{ display: 'flex', gap: 8 }}>
                        <Link to="/tests/new" className="btn btn-secondary btn-sm">
                            <Plus size={15} aria-hidden="true" /> {t('questionBank.build_test')}
                        </Link>
                        <button className="btn btn-ghost btn-sm" onClick={tour.start}>
                            {t('tutorial.page_tour_button')}
                        </button>
                    </div>
                }
            />
            <div className="page-content fade-in" style={{ display: 'flex', flexDirection: 'column' }}>
                <LibraryTabs active="questions" />
                <p className="text-muted text-xs" style={{ marginBottom: 16 }}>
                    {t('questionBank.page_intro')}
                </p>
                <div
                    data-tour="qb-manager"
                    className="card"
                    style={{ padding: 0, display: 'flex', flexDirection: 'column', flex: 1 }}
                >
                    <QuestionBankManager />
                </div>
            </div>
        </>
    );
}
