import React, { lazy } from 'react';
import { useSearchParams } from 'react-router-dom';
import { parseStudentTab, type StudentTab } from '../utils/studentTabs';

const StudentProfilePage = lazy(() => import('./StudentProfilePage'));
const StudentCefrOverviewPage = lazy(() => import('./StudentCefrOverviewPage'));
const StudentLearningPathPage = lazy(() => import('./StudentLearningPathPage'));
const StudentGrammarOverviewPage = lazy(() => import('./StudentGrammarOverviewPage'));

const TAB_PAGES: Record<StudentTab, React.LazyExoticComponent<React.ComponentType>> = {
    profile: StudentProfilePage,
    cefr: StudentCefrOverviewPage,
    path: StudentLearningPathPage,
    grammar: StudentGrammarOverviewPage,
};

export default function StudentWorkspacePage() {
    const [searchParams] = useSearchParams();
    const Page = TAB_PAGES[parseStudentTab(searchParams.get('tab'))];
    return <Page />;
}
