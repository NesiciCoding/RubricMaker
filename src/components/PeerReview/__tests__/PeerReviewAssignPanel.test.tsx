import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { axe } from 'jest-axe';
import { PeerReviewAssignPanel } from '../PeerReviewAssignPanel';
import type { Class, PeerReviewAssignment, Student, StudentRubric } from '../../../types';

const listForRubric = vi.fn<(id: string) => Promise<PeerReviewAssignment[]>>();
const save = vi.fn<(owner: string, rows: PeerReviewAssignment[]) => Promise<void>>();
const remove = vi.fn<(ids: string[]) => Promise<void>>();
const release = vi.fn<(ids: string[]) => Promise<string[]>>();
vi.mock('../../../services/database/PeerReviewAssignmentAdapter', () => ({
    PeerReviewAssignmentAdapter: { connected: () => ({ listForRubric, save, remove, release }) },
}));
let isConnected = true;
vi.mock('../../../hooks/useDbStatus', () => ({ useDbStatus: () => ({ isConnected, userId: 'teacher-1' }) }));
const showToast = vi.fn();
vi.mock('../../../hooks/useToast', () => ({ useToast: () => ({ showToast }) }));

const students = [
    { id: 'a', name: 'Anna', classId: 'k1' },
    { id: 'b', name: 'Bram', classId: 'k1' },
    { id: 'c', name: 'Cas', classId: 'k1' },
    { id: 'x', name: 'Xen', classId: 'k2' },
    { id: 'y', name: 'Yara', classId: 'k2' },
] as Student[];
const classes = [
    { id: 'k1', name: '3A' },
    { id: 'k2', name: '3B' },
] as Class[];

function assignment(id: string, reviewer: string, reviewee: string): PeerReviewAssignment {
    return { id, rubricId: 'r1', reviewerStudentId: reviewer, revieweeStudentId: reviewee, round: 1, anonymous: true };
}

function review(id: string, assignmentId: string, extra: Partial<StudentRubric> = {}): StudentRubric {
    return {
        id,
        rubricId: 'r1',
        studentId: 'b',
        entries: [],
        overallComment: '',
        isPeerReview: true,
        gradedBy: 'a',
        peerAssignmentId: assignmentId,
        ...extra,
    };
}

function renderPanel(peerReviews: StudentRubric[] = []) {
    return render(
        <MemoryRouter>
            <PeerReviewAssignPanel
                rubricId="r1"
                roster={students}
                peerReviews={peerReviews}
                classById={new Map(classes.map((c) => [c.id, c]))}
                studentById={new Map(students.map((s) => [s.id, s]))}
                herePath="/rubrics/r1/peer-review"
            />
        </MemoryRouter>
    );
}

describe('PeerReviewAssignPanel', () => {
    beforeEach(() => {
        for (const fn of [listForRubric, save, remove, release, showToast]) fn.mockReset();
        isConnected = true;
        save.mockResolvedValue();
        remove.mockResolvedValue();
    });

    it('explains that portal peer review needs the cloud', () => {
        isConnected = false;
        renderPanel();
        expect(screen.getByText('peerAssign.offline')).toBeTruthy();
        expect(screen.queryByRole('button', { name: /peerAssign\.assign/ })).toBeNull();
        expect(listForRubric).not.toHaveBeenCalled();
    });

    it('pairs reviewers within each class and saves them under the teacher', async () => {
        listForRubric.mockResolvedValue([]);
        renderPanel();
        const assign = screen.getByRole('button', { name: /peerAssign\.assign/ });
        await waitFor(() => expect((assign as HTMLButtonElement).disabled).toBe(false));
        fireEvent.change(screen.getByLabelText('peerAssign.instructions'), { target: { value: 'Be kind' } });
        fireEvent.click(screen.getByLabelText('peerAssign.anonymous'));
        fireEvent.click(assign);
        await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
        const [owner, rows] = save.mock.calls[0];
        expect(owner).toBe('teacher-1');
        expect(rows).toHaveLength(5);
        const classOf = (id: string) => students.find((s) => s.id === id)?.classId;
        expect(rows.every((r) => classOf(r.reviewerStudentId) === classOf(r.revieweeStudentId))).toBe(true);
        expect(rows.every((r) => !r.anonymous && r.instructions === 'Be kind' && r.round === 1)).toBe(true);
        expect(showToast).toHaveBeenCalledWith('peerAssign.assigned', 'success');
        expect(await screen.findAllByText('peerAssign.status_waiting')).toHaveLength(5);
    });

    it('says so when every pair for the round already exists', async () => {
        listForRubric.mockResolvedValue([
            assignment('1', 'a', 'b'),
            assignment('2', 'b', 'c'),
            assignment('3', 'c', 'a'),
            assignment('4', 'x', 'y'),
            assignment('5', 'y', 'x'),
            assignment('6', 'b', 'a'),
            assignment('7', 'c', 'b'),
            assignment('8', 'a', 'c'),
        ]);
        renderPanel();
        await screen.findAllByText('peerAssign.status_waiting');
        fireEvent.click(screen.getByRole('button', { name: /peerAssign\.assign/ }));
        await waitFor(() => expect(showToast).toHaveBeenCalledWith('peerAssign.nothing_new', 'info'));
        expect(save).not.toHaveBeenCalled();
    });

    it('shows each assignment’s status and releases sent reviews', async () => {
        listForRubric.mockResolvedValue([
            assignment('pa1', 'a', 'b'),
            assignment('pa2', 'b', 'c'),
            assignment('pa3', 'c', 'a'),
        ]);
        release.mockResolvedValue(['pr_pa1']);
        renderPanel([
            review('pr_pa1', 'pa1'),
            review('pr_pa2', 'pa2', { studentId: 'c', gradedBy: 'b', peerReleasedAt: '2026-12-15T12:00:00.000Z' }),
        ]);
        expect(await screen.findByText('peerAssign.status_submitted')).toBeTruthy();
        expect(screen.getByText('peerAssign.status_released')).toBeTruthy();
        expect(screen.getByText('peerAssign.status_waiting')).toBeTruthy();

        fireEvent.click(screen.getByRole('button', { name: /peerAssign\.release_all/ }));
        await waitFor(() => expect(release).toHaveBeenCalledWith(['pr_pa1']));
        await waitFor(() => expect(screen.getAllByText('peerAssign.status_released')).toHaveLength(2));
        expect(showToast).toHaveBeenCalledWith('peerAssign.released', 'success');
    });

    it('links a sent review to the peer review view as its reviewer', async () => {
        listForRubric.mockResolvedValue([assignment('pa1', 'a', 'b')]);
        renderPanel([review('pr_pa1', 'pa1')]);
        const read = await screen.findByRole('link', { name: 'peerAssign.read_label' });
        expect(read.getAttribute('href')).toBe(
            '/rubrics/r1/peer-review/b?reviewerId=a&from=%2Frubrics%2Fr1%2Fpeer-review'
        );
    });

    it('removes an assignment nobody has answered yet', async () => {
        listForRubric.mockResolvedValue([assignment('pa1', 'a', 'b'), assignment('pa2', 'b', 'a')]);
        renderPanel([review('pr_pa2', 'pa2', { studentId: 'a', gradedBy: 'b' })]);
        const rows = await screen.findAllByRole('row');
        const removeButtons = screen.getAllByRole('button', { name: 'peerAssign.remove_label' });
        expect(removeButtons).toHaveLength(1);
        fireEvent.click(removeButtons[0]);
        await waitFor(() => expect(remove).toHaveBeenCalledWith(['pa1']));
        await waitFor(() => expect(screen.getAllByRole('row')).toHaveLength(rows.length - 1));
        expect(within(screen.getByRole('table')).queryByText('peerAssign.status_waiting')).toBeNull();
    });

    it('has no axe violations with assignments listed', async () => {
        listForRubric.mockResolvedValue([assignment('pa1', 'a', 'b'), assignment('pa2', 'b', 'a')]);
        const { container } = renderPanel([review('pr_pa1', 'pa1')]);
        await screen.findByText('peerAssign.status_submitted');
        const results = await axe(container, { rules: { region: { enabled: false } } });
        expect(results.violations).toEqual([]);
    });

    it('reports a failed load and a failed save', async () => {
        listForRubric.mockRejectedValueOnce(new Error('down'));
        const { unmount } = renderPanel();
        expect(await screen.findByRole('alert')).toBeTruthy();
        unmount();

        listForRubric.mockResolvedValue([]);
        save.mockRejectedValue(new Error('denied'));
        renderPanel();
        const assign = screen.getByRole('button', { name: /peerAssign\.assign/ });
        await waitFor(() => expect((assign as HTMLButtonElement).disabled).toBe(false));
        fireEvent.click(assign);
        await waitFor(() => expect(showToast).toHaveBeenCalledWith('peerAssign.save_failed', 'error'));
    });
});
