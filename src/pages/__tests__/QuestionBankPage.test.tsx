import type { ReactNode } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithRouter } from '../../test-utils/renderWithProviders';
import QuestionBankPage from '../QuestionBankPage';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));

vi.mock('../../components/Layout/Topbar', () => ({
    default: ({ title, actions }: { title: string; actions?: ReactNode }) => (
        <header>
            <h1>{title}</h1>
            {actions}
        </header>
    ),
}));

vi.mock('../../components/Tour/PageTour', () => ({ default: () => null }));

vi.mock('../../hooks/usePageTourState', () => ({
    usePageTourState: () => ({ tourProps: {}, start: vi.fn() }),
}));

vi.mock('../../components/Tests/QuestionBankManager', () => ({
    default: () => <div data-testid="question-bank-manager" />,
}));

describe('QuestionBankPage', () => {
    it('renders the bank and links to a new test, where bank questions are used', () => {
        renderWithRouter(<QuestionBankPage />, { initialRoute: '/library?tab=questions' });
        expect(screen.getByRole('heading', { name: 'library.page_title' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'library.tab_questions' })).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByTestId('question-bank-manager')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: /questionBank\.build_test/ })).toHaveAttribute('href', '/tests/new');
    });
});
