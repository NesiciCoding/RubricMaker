import { PROGRESS_TABS, type ProgressTab } from '../utils/progressTabs';
import { useTabParam } from '../hooks/useTabParam';
import CefrOverviewPage from './CefrOverviewPage';
import GrammarOverviewPage from './GrammarOverviewPage';
import VocabularyDashboardPage from './VocabularyDashboardPage';

export default function ProgressPage() {
    const [tab] = useTabParam<ProgressTab>(PROGRESS_TABS, 'cefr');
    if (tab === 'grammar') return <GrammarOverviewPage />;
    if (tab === 'vocabulary') return <VocabularyDashboardPage />;
    return <CefrOverviewPage />;
}
