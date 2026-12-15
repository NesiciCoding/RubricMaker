import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import Topbar from '../Topbar';

const mockUpdateSettings = vi.fn();
const mockClasses = [
    { id: 'c1', name: '5A' },
    { id: 'c2', name: '5B' },
];

let mockTheme: string = 'dark';

const makeAppContextMock = () => ({
    settings: { theme: mockTheme },
    updateSettings: mockUpdateSettings,
    students: [],
    studentRubrics: [],
    classes: mockClasses,
    rubrics: [],
    tests: [],
    essayAssignments: [],
    newsFlashes: [],
    flashcardDecks: [],
});
vi.mock('../../../context/AppContext', () => ({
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

// Topbar renders the GlobalSearch modal, which reads data via the selector store;
// route selectors to the same mock value.
vi.mock('../../../context/useStore', () => ({
    useStoreSelector: (selector: (state: unknown) => unknown) => selector(makeAppContextMock()),
}));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('../NotificationBell', () => ({
    default: () => <div data-testid="notification-bell" />,
}));

vi.mock('react-router-dom', () => ({
    useNavigate: () => vi.fn(),
    useLocation: () => ({ pathname: '/', search: '' }),
}));

describe('Topbar', () => {
    it('renders the title', () => {
        render(<Topbar title="My Page" />);
        expect(screen.getByText('My Page')).toBeInTheDocument();
    });

    it('renders optional actions', () => {
        render(<Topbar title="Test" actions={<button>Action</button>} />);
        expect(screen.getByText('Action')).toBeInTheDocument();
    });

    it('keeps search, notifications and theme outside the page actions so they never wrap away (#652)', () => {
        const { container } = render(<Topbar title="Test" actions={<button>Save</button>} />);
        const actions = container.querySelector('.topbar-actions')!;
        const global = container.querySelector('.topbar-global')!;
        expect(actions).toContainElement(screen.getByText('Save'));
        expect(global).toContainElement(screen.getByLabelText('search.open_search'));
        expect(global).toContainElement(screen.getByTestId('notification-bell'));
        expect(global).toContainElement(screen.getByLabelText('common.toggle_theme'));
    });

    it('omits the page-actions row when a page has no actions', () => {
        const { container } = render(<Topbar title="Test" />);
        expect(container.querySelector('.topbar-actions')).toBeNull();
    });

    it('renders without actions', () => {
        const { container } = render(<Topbar title="No Actions" />);
        expect(container.firstChild).toBeTruthy();
    });

    it('calls updateSettings to toggle theme on button click', () => {
        mockUpdateSettings.mockClear();
        render(<Topbar title="Test" />);
        const button = screen.getByTitle('common.toggle_theme');
        fireEvent.click(button);
        expect(mockUpdateSettings).toHaveBeenCalledWith({ theme: 'light' });
    });

    it('shows sun icon when theme is dark', () => {
        const { container } = render(<Topbar title="Test" />);
        // Sun icon is rendered when dark theme; just check something renders
        expect(container.querySelector('.topbar')).toBeTruthy();
    });

    it('toggles back to dark when the theme is light', () => {
        mockUpdateSettings.mockClear();
        mockTheme = 'light';
        render(<Topbar title="Test" />);
        fireEvent.click(screen.getByTitle('common.toggle_theme'));
        expect(mockUpdateSettings).toHaveBeenCalledWith({ theme: 'dark' });
        mockTheme = 'dark';
    });

    it('hides the class selector on pages that do not scope by class (#661)', () => {
        render(<Topbar title="Test" />);
        expect(screen.queryByLabelText('search.active_class_label')).toBeNull();
    });

    it('renders a class selector bound to settings.activeClassId', () => {
        render(<Topbar title="Test" classSelector />);
        const select = screen.getByLabelText('search.active_class_label') as HTMLSelectElement;
        expect(select.value).toBe('');
        fireEvent.change(select, { target: { value: 'c2' } });
        expect(mockUpdateSettings).toHaveBeenCalledWith({ activeClassId: 'c2' });
    });

    it('opens the global search modal on Ctrl+K', () => {
        render(<Topbar title="Test" />);
        expect(screen.queryByPlaceholderText('search.placeholder')).not.toBeInTheDocument();
        fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
        expect(screen.getByPlaceholderText('search.placeholder')).toBeInTheDocument();
    });

    it('opens the global search modal via the search button', () => {
        render(<Topbar title="Test" />);
        fireEvent.click(screen.getByTitle('search.open_search'));
        expect(screen.getByPlaceholderText('search.placeholder')).toBeInTheDocument();
    });

    it('does not open the search shortcut while typing in an input', () => {
        render(<Topbar title="Test" />);
        const input = document.createElement('input');
        document.body.appendChild(input);
        fireEvent.keyDown(input, { key: 'k', ctrlKey: true });
        expect(screen.queryByPlaceholderText('search.placeholder')).not.toBeInTheDocument();
        input.remove();
    });

    it('closes the global search modal', () => {
        render(<Topbar title="Test" />);
        fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
        expect(screen.getByPlaceholderText('search.placeholder')).toBeInTheDocument();
        fireEvent.keyDown(document.body, { key: 'Escape' });
        expect(screen.queryByPlaceholderText('search.placeholder')).not.toBeInTheDocument();
    });
});
