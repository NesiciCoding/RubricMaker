import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../i18n';
import type { Test } from '../../../types';
import TestA4Preview from '../TestA4Preview';

const test: Test = {
    id: 't1',
    name: 'Unit quiz',
    requireSEB: false,
    shuffleQuestions: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    questions: [
        {
            id: 'q1',
            type: 'multiple-choice',
            points: 2,
            prompt: 'Capital of France?',
            partialCredit: true,
            options: [
                { id: 'o1', text: 'Paris', isCorrect: true },
                { id: 'o2', text: 'Berlin', isCorrect: false },
            ],
        },
    ],
};

function sectionedTest(): Test {
    return {
        ...test,
        sections: [
            { id: 'sec-a', title: 'Text A', content: '<p>Passage A</p>' },
            { id: 'sec-b', title: 'Text B', content: '<p>Passage B</p>' },
        ],
        questions: [
            { ...test.questions[0], id: 'q1', prompt: 'Reading A?', sectionId: 'sec-a' },
            { ...test.questions[0], id: 'q2', prompt: 'Reading B?', sectionId: 'sec-b' },
        ],
    };
}

describe('TestA4Preview', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('renders an A4 page with the questions after the debounce', () => {
        render(<TestA4Preview test={test} onChange={vi.fn()} />);
        act(() => {
            vi.advanceTimersByTime(300);
        });
        const page = screen.getByTestId('a4-page');
        expect(page).toHaveTextContent('Unit quiz');
        expect(page).toHaveTextContent('Capital of France?');
    });

    it('toggles the answer key and the point values', () => {
        render(<TestA4Preview test={test} onChange={vi.fn()} />);
        const page = screen.getByTestId('a4-page');
        expect(page).toHaveTextContent('2 pts');
        fireEvent.click(screen.getByLabelText('Points'));
        expect(page).not.toHaveTextContent('2 pts');
        expect(page.innerHTML).not.toContain('#16a34a');
        fireEvent.click(screen.getByLabelText('Answer key'));
        expect(page.innerHTML).toContain('#16a34a');
    });

    it('offers editable header, instructions and footer on the page', () => {
        render(<TestA4Preview test={{ ...test, printIntro: '<p>Read well</p>' }} onChange={vi.fn()} />);
        expect(screen.getByTestId('a4-printHeader')).toBeInTheDocument();
        expect(screen.getByTestId('a4-printIntro')).toHaveTextContent('Read well');
        expect(screen.getByTestId('a4-printFooter')).toBeInTheDocument();
    });

    it('shows a page count that starts at one page and no boundary markers', () => {
        render(<TestA4Preview test={test} onChange={vi.fn()} />);
        expect(screen.getByTestId('a4-page-count')).toHaveTextContent('1 page');
        expect(screen.queryByTestId('a4-page-break-1')).not.toBeInTheDocument();
        // The count is measured on the print document in a hidden frame, not the on-screen sheet.
        expect(screen.getByTestId('a4-print-frame')).toHaveAttribute('aria-hidden', 'true');
    });

    it('narrows the sheet to the open section or question', () => {
        render(<TestA4Preview test={sectionedTest()} onChange={vi.fn()} questionId="q1" sectionId="sec-a" />);
        act(() => {
            vi.advanceTimersByTime(300);
        });
        const page = screen.getByTestId('a4-page');

        fireEvent.change(screen.getByTestId('a4-scope'), { target: { value: 'section' } });
        act(() => {
            vi.advanceTimersByTime(300);
        });
        expect(page).toHaveTextContent('Reading A?');
        expect(page).not.toHaveTextContent('Reading B?');

        fireEvent.change(screen.getByTestId('a4-scope'), { target: { value: 'question' } });
        act(() => {
            vi.advanceTimersByTime(300);
        });
        expect(page).toHaveTextContent('Reading A?');
        expect(page).toHaveTextContent('Passage A');
        expect(page).not.toHaveTextContent('Reading B?');

        fireEvent.change(screen.getByTestId('a4-scope'), { target: { value: 'all' } });
        act(() => {
            vi.advanceTimersByTime(300);
        });
        expect(page).toHaveTextContent('Reading B?');
    });

    it('disables the single-section and single-question scopes without an open question', () => {
        render(<TestA4Preview test={sectionedTest()} onChange={vi.fn()} />);
        const scope = screen.getByTestId('a4-scope');
        expect(within(scope).getByRole('option', { name: 'This section' })).toBeDisabled();
        expect(within(scope).getByRole('option', { name: 'This question' })).toBeDisabled();
    });

    it('zooms the whole sheet with the print size control and keeps the chosen margin', () => {
        render(<TestA4Preview test={test} onChange={vi.fn()} />);
        const page = screen.getByTestId('a4-page');
        const zoomOf = () => page.style.getPropertyValue('zoom') || page.getAttribute('style') || '';

        fireEvent.change(screen.getByTestId('a4-scale'), { target: { value: '0.9' } });
        expect(zoomOf()).toContain('0.9');

        fireEvent.change(screen.getByTestId('a4-margin'), { target: { value: '20' } });
        expect(screen.getByTestId('a4-margin')).toHaveValue('20');

        fireEvent.change(screen.getByTestId('a4-scale'), { target: { value: '1' } });
        expect(zoomOf()).toContain('1');
    });
});
