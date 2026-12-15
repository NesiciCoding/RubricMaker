import { LIBRARY_TABS, type LibraryTab } from '../utils/libraryTabs';
import { useTabParam } from '../hooks/useTabParam';
import CommentBankPage from './CommentBankPage';
import QuestionBankPage from './QuestionBankPage';
import AttachmentsPage from './AttachmentsPage';

export default function LibraryPage() {
    const [tab] = useTabParam<LibraryTab>(LIBRARY_TABS, 'comments');
    if (tab === 'questions') return <QuestionBankPage />;
    if (tab === 'attachments') return <AttachmentsPage />;
    return <CommentBankPage />;
}
