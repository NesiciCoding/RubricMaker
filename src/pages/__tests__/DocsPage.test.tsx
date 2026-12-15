import { screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { renderWithRouter } from '../../test-utils/renderWithProviders';
import { DEFAULT_FORMAT } from '../../types';
import type { AppSettings } from '../../types';
import DocsPage from '../DocsPage';

const mockSettings: AppSettings = {
    defaultGradeScaleId: 'gs1',
    theme: 'dark',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
};

const makeAppContextMock = () => ({
    settings: mockSettings,
    updateSettings: vi.fn(),
    classes: [],
    students: [],
    studentRubrics: [],
});
vi.mock('../../context/AppContext', () => ({
    useRoster: () => makeAppContextMock(),
    useStudents: () => makeAppContextMock(),
    useClasses: () => makeAppContextMock(),
    useGrading: () => makeAppContextMock(),
    useAuthoring: () => makeAppContextMock(),
    useAssessment: () => makeAppContextMock(),
    useEssays: () => makeAppContextMock(),
    useFlashcards: () => makeAppContextMock(),
    useSettings: () => makeAppContextMock(),
    usePlatform: () => makeAppContextMock(),
}));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string) => key,
        i18n: { language: 'en' },
    }),
}));

describe('DocsPage', () => {
    it('renders the getting-started tab by default', () => {
        renderWithRouter(<DocsPage />);
        expect(screen.getAllByText('navigation.docs').length).toBeGreaterThan(0);
        expect(screen.getAllByText('docs.tab_getting_started').length).toBeGreaterThan(0);
    });

    it.each([
        'docs.tab_route_map',
        'docs.tab_rubrics',
        'docs.tab_grading',
        'docs.tab_cefr',
        'docs.tab_essays',
        'docs.tab_live_writing',
        'docs.tab_analytics',
        'docs.tab_data',
    ])('switches to the %s tab without crashing', (tabKey) => {
        renderWithRouter(<DocsPage />);
        // Count before clicking — nav button renders the label regardless of activeTab.
        // After clicking, the breadcrumb also shows the label, so count increases.
        const before = screen.getAllByText(tabKey).length;
        fireEvent.click(screen.getByText(tabKey));
        expect(screen.getAllByText(tabKey).length).toBeGreaterThan(before);
    });

    it('lets the route map open every page that needs no record id', () => {
        renderWithRouter(<DocsPage />, { initialRoute: '/docs?section=route-map' });
        expect(screen.getByRole('link', { name: 'docs.route_rubrics_label' })).toHaveAttribute('href', '/rubrics');
        expect(screen.queryByRole('link', { name: 'docs.route_rubric_builder_label' })).not.toBeInTheDocument();
        expect(screen.getByText('docs.route_rubric_builder_label')).toBeInTheDocument();
    });

    it('renders the builder shortcut list instead of only describing it', () => {
        renderWithRouter(<DocsPage />);
        fireEvent.click(screen.getByText('docs.tab_rubrics'));
        const list = screen.getByTestId('docs-shortcuts');
        expect(list).toHaveTextContent('tests.shortcut_next_question');
        expect(list).toHaveTextContent('Alt+↓');
        expect(list).toHaveTextContent('Ctrl+K');
        expect(list).toHaveTextContent('tests.shortcut_quick_jump');
    });
});

describe('DocsPage deep links and search', () => {
    const sectionNav = () => within(screen.getByRole('navigation', { name: 'docs.sections_nav_label' }));

    it('opens the section named in the URL', () => {
        renderWithRouter(<DocsPage />, { initialRoute: '/docs?section=grading' });
        expect(sectionNav().getByRole('button', { name: 'docs.tab_grading' })).toHaveAttribute('aria-current', 'true');
    });

    it('falls back to getting started for an unknown section', () => {
        renderWithRouter(<DocsPage />, { initialRoute: '/docs?section=nope' });
        expect(sectionNav().getByRole('button', { name: 'docs.tab_getting_started' })).toHaveAttribute(
            'aria-current',
            'true'
        );
    });

    it('searches the text of every section, not only the section names', () => {
        renderWithRouter(<DocsPage />);
        fireEvent.change(screen.getByRole('searchbox', { name: 'docs.filter_label' }), {
            target: { value: 'gr_comment_bank_title' },
        });
        const nav = sectionNav();
        expect(nav.getByText('docs.tab_grading')).toBeInTheDocument();
        expect(nav.queryByText('docs.tab_rubrics')).not.toBeInTheDocument();
        expect(nav.queryByText('docs.tab_getting_started')).not.toBeInTheDocument();
        expect(screen.getByRole('status')).toHaveTextContent('docs.search_other_sections');

        fireEvent.click(nav.getByText('docs.tab_grading'));
        expect(screen.getByRole('status')).toHaveTextContent('docs.search_position');
    });

    it('says so when nothing matches', () => {
        renderWithRouter(<DocsPage />);
        fireEvent.change(screen.getByRole('searchbox', { name: 'docs.filter_label' }), {
            target: { value: 'zzz-no-such-text' },
        });
        expect(screen.getByText('docs.filter_empty')).toBeInTheDocument();
    });
});
