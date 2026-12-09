import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, useSearchParams } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import StudentTabs from '../StudentTabs';
import { parseStudentTab } from '../../../utils/studentTabs';

function Workspace() {
    const [params] = useSearchParams();
    const tab = parseStudentTab(params.get('tab'));
    return (
        <div key={tab}>
            <StudentTabs studentId="s1" active={tab} />
        </div>
    );
}

function renderWorkspace() {
    const router = createMemoryRouter([{ path: '/students/:id', element: <Workspace /> }], {
        initialEntries: ['/students/s1'],
    });
    return render(<RouterProvider router={router} />);
}

describe('StudentTabs focus', () => {
    it('puts focus on the selected tab after the page behind it is swapped', () => {
        renderWorkspace();
        const buttons = screen.getAllByRole('button');
        const first = buttons[0];
        expect(first).toHaveAttribute('aria-pressed', 'true');

        fireEvent.click(buttons[1]);

        const pressed = screen.getAllByRole('button').find((b) => b.getAttribute('aria-pressed') === 'true');
        expect(pressed).toBeDefined();
        expect(pressed).not.toBe(first);
        expect(pressed).toHaveFocus();
    });

    it('does not steal focus on first render', () => {
        renderWorkspace();
        expect(document.body).toHaveFocus();
    });

    it('does not leave a pending focus after clicking the already-active tab', () => {
        const { unmount } = renderWorkspace();
        fireEvent.click(screen.getAllByRole('button')[0]);
        unmount();

        renderWorkspace();
        expect(document.body).toHaveFocus();
    });
});
