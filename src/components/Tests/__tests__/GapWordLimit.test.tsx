import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { TestQuestion } from '../../../types';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, params?: Record<string, unknown>) => (params ? `${key} ${JSON.stringify(params)}` : key),
        i18n: { language: 'en' },
    }),
}));

import ClozeAnswer from '../ClozeAnswer';
import ClozeLimitFields from '../ClozeLimitFields';
import QueueAnswer from '../QueueAnswer';

const notes: TestQuestion = {
    id: 'q1',
    type: 'cloze',
    points: 2,
    prompt: 'Opens at {{10:30}}\nBring {{packed lunch}}',
    gapWordLimit: { maxWords: 2, allowNumber: true },
};

function Controlled({ question }: { question: TestQuestion }) {
    const [value, setValue] = useState('');
    return <ClozeAnswer question={question} value={value} onChange={setValue} code="c" />;
}

describe('cloze with a word limit, for the student', () => {
    it('shows the rule above the task and points every gap at it', () => {
        render(<Controlled question={notes} />);
        const rule = screen.getByText('tests.taking.gap_word_limit_number {"count":2}');
        expect(rule).toHaveAttribute('id', 'gap-word-limit-q1');
        for (const gap of screen.getAllByRole('textbox')) {
            expect(gap).toHaveAttribute('aria-describedby', 'gap-word-limit-q1');
        }
    });

    it('counts words beside a gap and warns without blocking, announcing only when a gap goes over', () => {
        const { container } = render(<Controlled question={notes} />);
        const live = container.querySelector('[data-gap-word-limit-live]')!;
        expect(live).toHaveAttribute('aria-live', 'polite');
        const lunch = screen.getByRole('textbox', { name: /"number":2/ });
        fireEvent.change(lunch, { target: { value: 'a packed' } });
        expect(container.querySelector('[data-gap-word-count]')).toHaveTextContent('2/2');
        expect(live).toHaveTextContent('');
        fireEvent.change(lunch, { target: { value: 'a packed lunch' } });
        expect(lunch).toHaveValue('a packed lunch');
        expect(lunch).toHaveAttribute('aria-invalid', 'true');
        expect(container.querySelector('[data-gap-word-count="over"]')).toHaveTextContent('3/2');
        expect(live).toHaveTextContent('tests.taking.gap_word_limit_over {"count":1,"gaps":"2"}');
        // More typing in the same state leaves the announcement as it was, so nothing new is read out.
        fireEvent.change(lunch, { target: { value: 'a packed lunch box' } });
        expect(live).toHaveTextContent('tests.taking.gap_word_limit_over {"count":1,"gaps":"2"}');
    });

    it('lays the passage out as notes or as a table', () => {
        const { container, rerender } = render(<Controlled question={{ ...notes, clozeLayout: 'notes' }} />);
        expect(container.querySelector('[data-cloze-layout="notes"]')?.children).toHaveLength(2);
        rerender(
            <Controlled question={{ ...notes, clozeLayout: 'table', prompt: 'Day | Time\nMonday | {{10:30}}' }} />
        );
        expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['Day', 'Time']);
        const cells = screen.getAllByRole('cell');
        expect(cells.map((td) => td.textContent?.trim())).toEqual(['Monday', '']);
        expect(within(cells[1]).getByRole('textbox')).toBeInTheDocument();
    });

    it('shows nothing extra without a limit', () => {
        const { container } = render(<Controlled question={{ ...notes, gapWordLimit: undefined }} />);
        expect(container.querySelector('[data-gap-word-limit-rule]')).toBeNull();
        expect(container.querySelector('[data-gap-word-limit-live]')).toBeNull();
    });
});

describe('ClozeLimitFields', () => {
    function Editor() {
        const [q, setQ] = useState<TestQuestion>({ ...notes, gapWordLimit: undefined });
        return (
            <>
                <ClozeLimitFields question={q} update={(patch) => setQ((prev) => ({ ...prev, ...patch }))} />
                <output data-testid="q">{JSON.stringify(q)}</output>
            </>
        );
    }
    const current = () => JSON.parse(screen.getByTestId('q').textContent!) as TestQuestion;

    it('sets and clears the limit, the number allowance and the layout', () => {
        const { container } = render(<Editor />);
        const limit = container.querySelector('#gap-word-limit-q1')!;
        const layout = container.querySelector('#cloze-layout-q1')!;
        expect(screen.queryByRole('checkbox')).toBeNull();
        fireEvent.change(limit, { target: { value: '3' } });
        expect(current().gapWordLimit).toEqual({ maxWords: 3 });
        fireEvent.click(screen.getByRole('checkbox', { name: 'tests.gap_word_limit_allow_number' }));
        expect(current().gapWordLimit).toEqual({ maxWords: 3, allowNumber: true });
        fireEvent.change(limit, { target: { value: '' } });
        expect(current().gapWordLimit).toBeUndefined();
        fireEvent.change(layout, { target: { value: 'table' } });
        expect(current().clozeLayout).toBe('table');
        fireEvent.change(layout, { target: { value: 'prose' } });
        expect(current().clozeLayout).toBeUndefined();
    });
});

describe('QueueAnswer with a word limit', () => {
    it('marks a gap over the limit and offers no credit choice for it', () => {
        const onPartClick = vi.fn();
        const { container } = render(
            <QueueAnswer
                question={{ ...notes, partialCredit: true }}
                response={JSON.stringify({ 0: '10:30', 1: 'a packed lunch box' })}
                onPartClick={onPartClick}
            />
        );
        const over = container.querySelector('[data-gap-over-limit]')!;
        expect(over).toHaveTextContent('a packed lunch box');
        expect(over).toHaveAttribute('title', 'tests.queue.gap_over_limit');
        expect(screen.queryByRole('button')).toBeNull();
    });
});
