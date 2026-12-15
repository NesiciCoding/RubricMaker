import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import type { AppSettings } from '../../../types';
import type { StoreData } from '../../../store/storage';
import Sidebar from '../Sidebar';

let mockUserRole: string | undefined = 'user';
let mockToGradeCount = 0;
const mockSignOut = vi.fn();

const makeAppContextMock = (): Partial<StoreData> => ({
    settings: { userRole: mockUserRole } as AppSettings,
    rubrics: [],
    studentRubrics: [
        {
            id: 'sr1',
            rubricId: 'r1',
            studentId: 's1',
            entries: [],
            overallComment: '',
            isPeerReview: false,
            deletedAt: undefined,
        },
    ],
    peerReviews: [],
    students: [],
});

vi.mock('../../../hooks/useToGradeWork', () => ({
    useToGradeWork: () => ({ total: mockToGradeCount }),
}));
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
    usePlatform: () => ({ signOutFromDatabase: mockSignOut }),
}));

// Sidebar reads data via the selector store; route selectors to the same mock value.
vi.mock('../../../context/useStore', () => ({
    useStoreSelector: <T,>(selector: (state: StoreData) => T): T => selector(makeAppContextMock() as StoreData),
    useStoreActions: () => makeAppContextMock(),
}));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string) => key,
    }),
}));

function renderSidebar(initialRoute = '/') {
    return render(
        <MemoryRouter initialEntries={[initialRoute]}>
            <Sidebar />
        </MemoryRouter>
    );
}

describe('Sidebar', () => {
    beforeEach(() => {
        mockUserRole = 'user';
    });

    it('renders the domain rail', () => {
        renderSidebar();
        expect(screen.getAllByText('navigation.dashboard').length).toBeGreaterThan(0);
        expect(screen.getByText('sidebar.domain_assessments')).toBeInTheDocument();
        expect(screen.getByText('sidebar.domain_students')).toBeInTheDocument();
        expect(screen.getByText('sidebar.domain_insights')).toBeInTheDocument();
        expect(screen.getByText('sidebar.domain_library')).toBeInTheDocument();
    });

    it('shows the Dashboard alone at /, with the activity grid as one of its tabs instead of a page', () => {
        renderSidebar('/');
        expect(screen.getAllByText('navigation.dashboard').length).toBeGreaterThan(0);
        expect(screen.queryByText('navigation.activity_dashboard')).not.toBeInTheDocument();
        expect(screen.queryByText('navigation.statistics')).not.toBeInTheDocument();
    });

    it('lists one Library page and no Notifications page', () => {
        renderSidebar('/library');
        expect(screen.getAllByText('navigation.library').length).toBeGreaterThan(0);
        expect(screen.queryByText('navigation.comment_bank')).not.toBeInTheDocument();
        renderSidebar('/statistics');
        expect(screen.queryByText('navigation.notifications')).not.toBeInTheDocument();
    });

    it('keeps Second marking out of the sidebar but lights To grade on it (#1528)', () => {
        const { container } = renderSidebar('/second-marking');
        expect(screen.queryByText('navigation.moderation')).not.toBeInTheDocument();
        expect(container.querySelector('.nav-item.active')).toHaveTextContent('navigation.to_grade');
    });

    it('shows messages under Students', () => {
        renderSidebar('/messages');
        expect(screen.getByText('navigation.messages')).toBeInTheDocument();
    });

    it('marks cloud-only pages while the app runs in local mode', () => {
        localStorage.removeItem('rm_local_mode');
        const { unmount } = renderSidebar('/rubrics');
        expect(screen.queryByText('sidebar.cloud_only')).not.toBeInTheDocument();
        unmount();

        localStorage.setItem('rm_local_mode', 'true');
        renderSidebar('/rubrics');
        expect(screen.getByRole('link', { name: /navigation\.marketplace/ })).toHaveTextContent('sidebar.cloud_only');
        expect(screen.getByRole('link', { name: /navigation\.writing/ })).not.toHaveTextContent('sidebar.cloud_only');
        expect(screen.getByRole('link', { name: /navigation\.rubrics/ })).not.toHaveTextContent('sidebar.cloud_only');
        localStorage.removeItem('rm_local_mode');
    });

    it('shows the Assessments domain sub-items when on a rubrics route', () => {
        renderSidebar('/rubrics');
        expect(screen.getByText('navigation.rubrics')).toBeInTheDocument();
        expect(screen.getByText('navigation.tests')).toBeInTheDocument();
        expect(screen.getByText('navigation.writing')).toBeInTheDocument();
        expect(screen.queryByText('navigation.live_writing')).not.toBeInTheDocument();
        expect(screen.getByText('navigation.marketplace')).toBeInTheDocument();
    });

    it('keeps Writing active on the live writing list, which is one of its tabs', () => {
        renderSidebar('/live');
        expect(screen.getByRole('link', { name: 'navigation.writing' })).toHaveClass('active');
    });

    it('shows the Students domain sub-items when on a students route', () => {
        renderSidebar('/students');
        expect(screen.getByText('navigation.students')).toBeInTheDocument();
        expect(screen.getByText('navigation.progress')).toBeInTheDocument();
        expect(screen.queryByText('navigation.cefr_overview')).not.toBeInTheDocument();
    });

    it('keeps the Students domain open on the Progress page', () => {
        renderSidebar('/progress');
        expect(screen.getByText('navigation.progress')).toBeInTheDocument();
        expect(screen.getByText('navigation.students')).toBeInTheDocument();
    });

    it('renders settings nav link', () => {
        renderSidebar();
        expect(screen.getByText('common.settings')).toBeInTheDocument();
    });

    it('hides admin link for non-admin user', () => {
        mockUserRole = 'user';
        renderSidebar();
        expect(screen.queryByText('admin.title')).toBeNull();
    });

    it('shows admin link for admin user', () => {
        mockUserRole = 'admin';
        renderSidebar();
        expect(screen.getByText('admin.title')).toBeInTheDocument();
    });

    it('shows admin link to the local owner when the role is unset, matching Settings (#641)', () => {
        mockUserRole = undefined;
        localStorage.setItem('rm_local_mode', 'true');
        try {
            renderSidebar();
            expect(screen.getByText('admin.title')).toBeInTheDocument();
        } finally {
            localStorage.removeItem('rm_local_mode');
        }
    });

    it('hides the admin link while a connected role is still unset (#641)', () => {
        mockUserRole = undefined;
        renderSidebar();
        expect(screen.queryByText('admin.title')).not.toBeInTheDocument();
    });

    it('keeps a domain highlighted on a footer route with no matching domain', () => {
        renderSidebar('/settings');
        // Footer routes match no domain — the previously-active (Dashboard) domain stays highlighted
        const rail = screen.getAllByRole('link', { name: 'navigation.dashboard' });
        expect(rail.some((link) => link.classList.contains('nav-rail-item') && link.classList.contains('active'))).toBe(
            true
        );
    });

    it('badges To grade with the To grade count', () => {
        mockToGradeCount = 0;
        renderSidebar('/to-grade');
        expect(screen.queryByLabelText('sidebar.to_grade_badge')).not.toBeInTheDocument();
        mockToGradeCount = 3;
        renderSidebar('/to-grade');
        expect(screen.getByLabelText('sidebar.to_grade_badge')).toHaveTextContent('3');
    });

    it('marks the active sub-item and footer links with the active class', () => {
        const { container } = renderSidebar('/statistics');
        const active = container.querySelector('.nav-item.active');
        expect(active).toBeTruthy();
    });

    it('marks docs, privacy, and admin links active when on those routes', () => {
        mockUserRole = 'admin';
        const docs = renderSidebar('/docs');
        expect(docs.container.querySelector('.nav-item.active')).toBeTruthy();
        const admin = renderSidebar('/admin');
        expect(admin.container.querySelector('.nav-item.active')).toBeTruthy();
        const privacy = renderSidebar('/privacy');
        expect(privacy.container.querySelector('.nav-item.active')).toBeTruthy();
    });

    it('calls onMobileClose when a location change happens while the drawer is open', () => {
        const onMobileClose = vi.fn();
        function NavigateLater() {
            const navigate = useNavigate();
            return <button onClick={() => navigate('/rubrics')}>go</button>;
        }
        render(
            <MemoryRouter initialEntries={['/']}>
                <NavigateLater />
                <Sidebar mobileOpen onMobileClose={onMobileClose} />
            </MemoryRouter>
        );
        const callsAfterMount = onMobileClose.mock.calls.length;
        fireEvent.click(screen.getByText('go'));
        // navigating to a new location triggers the effect again
        expect(onMobileClose.mock.calls.length).toBeGreaterThan(callsAfterMount);
    });

    it('signs out from the footer, but hides the button in local mode', () => {
        renderSidebar();
        fireEvent.click(screen.getByText('admin.sign_out'));
        expect(mockSignOut).toHaveBeenCalled();

        localStorage.setItem('rm_local_mode', 'true');
        try {
            renderSidebar();
            expect(screen.getAllByText('admin.sign_out')).toHaveLength(1);
        } finally {
            localStorage.removeItem('rm_local_mode');
        }
    });

    it('applies mobile-open styling when the drawer is open', () => {
        const { container } = render(
            <MemoryRouter initialEntries={['/']}>
                <Sidebar mobileOpen onMobileClose={vi.fn()} />
            </MemoryRouter>
        );
        expect(container.querySelector('.sidebar.mobile-open')).toBeTruthy();
        expect(container.querySelector('.sidebar-backdrop.visible')).toBeTruthy();
    });
});

// The final `?? domains[0]` fallback can never fire: lastDomainKey is always seeded from a valid domain key.
