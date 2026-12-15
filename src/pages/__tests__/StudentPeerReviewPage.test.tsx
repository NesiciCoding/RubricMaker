import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { axe } from 'jest-axe';
import StudentPeerReviewPage from '../StudentPeerReviewPage';
import type { MyPeerReviewAssignment } from '../../types';

const listMine = vi.fn<() => Promise<MyPeerReviewAssignment[]>>();
const submit = vi.fn<(id: string, entries: unknown[], overall: string) => Promise<string>>();
let connected = true;
vi.mock('../../services/database/lazyDb', () => ({
    loadDb: () =>
        Promise.resolve({
            PeerReviewAssignmentAdapter: { connected: () => (connected ? { listMine, submit } : null) },
        }),
}));
const showToast = vi.fn();
vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ showToast }) }));

const assignment: MyPeerReviewAssignment = {
    id: 'pa1',
    reviewerStudentId: 's1',
    rubricName: 'Essay',
    revieweeName: 'Bram',
    round: 1,
    anonymous: true,
    instructions: 'Name one strength.',
    criteria: [
        {
            id: 'c1',
            title: 'Ideas',
            description: 'Are the ideas clear?',
            levels: [
                { id: 'l1', label: 'Strong', description: '' },
                { id: 'l2', label: 'Weak', description: 'Hard to follow' },
            ],
        },
        { id: 'c2', title: 'Language', description: '', levels: [{ id: 'l3', label: 'Fine', description: '' }] },
    ],
};

function renderPage(path = '/portal/s1/peer-review/pa1') {
    return render(
        <MemoryRouter initialEntries={[path]}>
            <Routes>
                <Route path="/portal/:studentId/peer-review/:assignmentId" element={<StudentPeerReviewPage />} />
                <Route path="/portal/:studentId" element={<p>portal home</p>} />
            </Routes>
        </MemoryRouter>
    );
}

describe('StudentPeerReviewPage', () => {
    beforeEach(() => {
        listMine.mockReset();
        submit.mockReset();
        showToast.mockReset();
        connected = true;
    });

    it('shows the rubric outline and the teacher’s instructions', async () => {
        listMine.mockResolvedValue([assignment]);
        renderPage();
        expect(await screen.findByRole('group', { name: 'Ideas' })).toBeTruthy();
        expect(screen.getByRole('group', { name: 'Language' })).toBeTruthy();
        expect(screen.getByText('Name one strength.')).toBeTruthy();
        expect(screen.getByText('Hard to follow')).toBeTruthy();
        expect(screen.getByText('portalPeerReview.privacy_anonymous')).toBeTruthy();
        expect(screen.getByRole('link', { name: /portalPeerReview\.back/ }).getAttribute('href')).toBe(
            '/portal/s1?tab=assignments'
        );
    });

    it('sends one entry per criterion and returns to the assignments tab', async () => {
        listMine.mockResolvedValue([assignment]);
        submit.mockResolvedValue('2026-12-15T12:00:00.000Z');
        renderPage();
        fireEvent.click(await screen.findByRole('radio', { name: /Weak/ }));
        fireEvent.change(screen.getAllByLabelText('portalPeerReview.comment_label')[0], {
            target: { value: 'Clear start' },
        });
        fireEvent.change(screen.getByLabelText('portalPeerReview.overall_label'), { target: { value: 'Nice' } });
        fireEvent.click(screen.getByRole('button', { name: /portalPeerReview\.send/ }));
        await screen.findByText('portal home');
        expect(submit).toHaveBeenCalledWith(
            'pa1',
            [
                { criterionId: 'c1', levelId: 'l2', comment: 'Clear start' },
                { criterionId: 'c2', levelId: null, comment: '' },
            ],
            'Nice'
        );
        expect(showToast).toHaveBeenCalledWith('portalPeerReview.sent_toast', 'success');
    });

    it('starts from the review already sent', async () => {
        listMine.mockResolvedValue([
            {
                ...assignment,
                anonymous: false,
                entries: [{ criterionId: 'c1', levelId: 'l1', comment: 'Earlier' }],
                overallComment: 'Before',
                submittedAt: '2026-12-14T10:00:00.000Z',
            },
        ]);
        renderPage();
        expect(((await screen.findByRole('radio', { name: /Strong/ })) as HTMLInputElement).checked).toBe(true);
        expect((screen.getAllByLabelText('portalPeerReview.comment_label')[0] as HTMLTextAreaElement).value).toBe(
            'Earlier'
        );
        expect(screen.getByText('portalPeerReview.privacy_named')).toBeTruthy();
        expect(screen.getByRole('button', { name: /portalPeerReview\.send_again/ })).toBeTruthy();
    });

    it('keeps the review on the page when sending fails', async () => {
        listMine.mockResolvedValue([assignment]);
        submit.mockRejectedValue(new Error('unknown level'));
        renderPage();
        fireEvent.click(await screen.findByRole('button', { name: /portalPeerReview\.send/ }));
        expect(await screen.findByRole('alert')).toBeTruthy();
        expect(screen.queryByText('portal home')).toBeNull();
    });

    it('says the review is gone when it is not one of the student’s assignments', async () => {
        listMine.mockResolvedValue([{ ...assignment, reviewerStudentId: 'sibling' }]);
        renderPage();
        expect(await screen.findByText('portalPeerReview.not_found_title')).toBeTruthy();
    });

    it('says the review is gone without a cloud session', async () => {
        connected = false;
        renderPage();
        await waitFor(() => expect(screen.getByText('portalPeerReview.not_found_title')).toBeTruthy());
        expect(listMine).not.toHaveBeenCalled();
    });

    it('has no axe violations on the review form', async () => {
        listMine.mockResolvedValue([assignment]);
        const { container } = renderPage();
        await screen.findByRole('group', { name: 'Ideas' });
        const results = await axe(container, { rules: { region: { enabled: false } } });
        expect(results.violations).toEqual([]);
    });

    it('reports a failed load', async () => {
        listMine.mockRejectedValue(new Error('down'));
        renderPage();
        expect(await screen.findByRole('alert')).toBeTruthy();
    });
});
