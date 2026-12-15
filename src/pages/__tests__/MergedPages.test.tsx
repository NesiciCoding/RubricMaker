import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import LibraryPage from '../LibraryPage';
import HomePage from '../HomePage';
import { libraryPath } from '../../utils/libraryTabs';
import { dashboardPath } from '../../utils/dashboardTabs';
import { progressPath } from '../../utils/progressTabs';

vi.mock('../CommentBankPage', () => ({ default: () => <h1>comments</h1> }));
vi.mock('../QuestionBankPage', () => ({ default: () => <h1>questions</h1> }));
vi.mock('../AttachmentsPage', () => ({ default: () => <h1>attachments</h1> }));
vi.mock('../Dashboard', () => ({ default: () => <h1>overview</h1> }));
vi.mock('../ActivityDashboardPage', () => ({ default: () => <h1>activity</h1> }));

function renderAt(url: string, page: React.ReactNode) {
    render(<MemoryRouter initialEntries={[url]}>{page}</MemoryRouter>);
    return screen.getByRole('heading').textContent;
}

describe('pages made of several former pages', () => {
    it.each([
        ['/library', 'comments'],
        ['/library?tab=questions', 'questions'],
        ['/library?tab=attachments&rubric=r1', 'attachments'],
        ['/library?tab=unknown', 'comments'],
    ])('Library at %s shows %s', (url, heading) => {
        expect(renderAt(url, <LibraryPage />)).toBe(heading);
    });

    it.each([
        ['/', 'overview'],
        ['/?tab=activity', 'activity'],
    ])('the Dashboard at %s shows %s', (url, heading) => {
        expect(renderAt(url, <HomePage />)).toBe(heading);
    });

    it('builds the paths of each tab', () => {
        expect(libraryPath()).toBe('/library');
        expect(libraryPath('attachments', { rubric: 'r 1', student: '' })).toBe('/library?tab=attachments&rubric=r+1');
        expect(dashboardPath()).toBe('/');
        expect(dashboardPath('activity')).toBe('/?tab=activity');
        expect(progressPath()).toBe('/progress');
        expect(progressPath('grammar')).toBe('/progress?tab=grammar');
    });
});
