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

import NumberLineAnswer from '../NumberLineAnswer';
import NumberLineResult from '../NumberLineResult';
import NumberLineFields from '../NumberLineFields';
import NumberLineValueFields from '../NumberLineValueFields';

const question: TestQuestion = {
    id: 'nl',
    type: 'number-line',
    prompt: 'Place the events.',
    points: 2,
    numberLine: { min: 1900, max: 2000, step: 1, labels: [{ at: 1950, text: 'mid-century' }] },
    numberLineTargets: [
        { id: 'moon', label: 'Moon landing', value: 1969 },
        { id: 'wall', value: 1989 },
    ],
};

function Controlled({ initial = '' }: { initial?: string }) {
    const [value, setValue] = useState(initial);
    return (
        <>
            <NumberLineAnswer question={question} value={value} onChange={setValue} />
            <output data-testid="value">{value}</output>
        </>
    );
}

describe('NumberLineAnswer', () => {
    it('gives every point its own slider, named after it, that reads “not placed” until moved', () => {
        render(<Controlled />);
        const moon = screen.getByRole('slider', { name: /Moon landing/ });
        const wall = screen.getByRole('slider', { name: /tests\.taking\.number_line_marker {"number":2}/ });
        expect(moon).toHaveAttribute('aria-valuetext', 'tests.taking.number_line_not_placed');
        expect(moon).toHaveAttribute('min', '1900');
        expect(moon).toHaveAttribute('step', '1');
        fireEvent.change(moon, { target: { value: '1970' } });
        expect(JSON.parse(screen.getByTestId('value').textContent!)).toEqual({ moon: 1970 });
        expect(moon).toHaveAttribute('aria-valuetext', '1970');
        expect(wall).toHaveAttribute('aria-valuetext', 'tests.taking.number_line_not_placed');
    });

    it('places a point on release too, where a tap on the thumb changes nothing', () => {
        render(<Controlled />);
        const wall = screen.getByRole('slider', { name: /number_line_marker/ });
        fireEvent.pointerUp(wall);
        expect(JSON.parse(screen.getByTestId('value').textContent!)).toEqual({ wall: 1950 });
    });

    it('shows each placed point on the line, with the labels as ticks', () => {
        const { container } = render(<Controlled initial='{"moon":1969}' />);
        const line = container.querySelector('[data-number-line]')!;
        expect(line).toHaveAttribute('aria-hidden', 'true');
        expect(line.querySelector('[data-marker="moon"]')).toHaveStyle({ left: '69%' });
        expect(line.querySelector('[data-marker="wall"]')).toBeNull();
        expect(line.textContent).toContain('mid-century');
    });
});

describe('NumberLineResult', () => {
    it('tabulates each point’s place, right place, error and credit', () => {
        render(<NumberLineResult question={question} response='{"moon":1971,"wall":1999}' />);
        const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1);
        expect(
            rows.map((row) =>
                within(row)
                    .getAllByRole('cell')
                    .map((cell) => cell.textContent)
            )
        ).toEqual([
            ['1. Moon landing', '1971', '1969', '2%', '100%'],
            ['2. tests.taking.number_line_marker {"number":2}', '1999', '1989', '10%', '0%'],
        ]);
    });

    it('flags a point just outside a band, and shows an unplaced one as a dash', () => {
        render(<NumberLineResult question={question} response='{"moon":1974.5}' />);
        const [moon, wall] = within(screen.getByRole('table')).getAllByRole('row').slice(1);
        expect(moon).toHaveAttribute('data-near-miss', 'true');
        expect(moon.textContent).toContain('tests.results.number_line_near_edge');
        expect(within(wall).getAllByRole('cell')[1].textContent).toBe('—');
    });
});

describe('NumberLineFields', () => {
    function Editor() {
        const [q, setQ] = useState<TestQuestion>(question);
        return (
            <>
                <NumberLineFields question={q} update={(patch) => setQ((prev) => ({ ...prev, ...patch }))} />
                <output data-testid="q">{JSON.stringify(q)}</output>
            </>
        );
    }
    const current = () => JSON.parse(screen.getByTestId('q').textContent!) as TestQuestion;

    it('edits the scale and the points, adding a new point in the middle', () => {
        render(<Editor />);
        fireEvent.change(screen.getByLabelText('tests.number_line_max_label'), { target: { value: '2020' } });
        expect(current().numberLine?.max).toBe(2020);
        fireEvent.change(screen.getByLabelText('tests.number_line_step_label'), { target: { value: '' } });
        expect(current().numberLine?.step).toBeUndefined();
        fireEvent.click(screen.getByRole('button', { name: 'tests.number_line_add_target' }));
        expect(current().numberLineTargets?.[2].value).toBe(1960);
        fireEvent.click(screen.getByRole('button', { name: 'tests.number_line_target_remove {"number":1}' }));
        expect(current().numberLineTargets?.map((target) => target.id)).not.toContain('moon');
    });

    it('starts a second band from the default, twice as wide, at half credit', () => {
        render(<Editor />);
        fireEvent.click(screen.getByRole('button', { name: 'tests.number_line_add_band' }));
        expect(current().numberLineBands).toEqual([
            { withinPct: 5, credit: 1 },
            { withinPct: 10, credit: 0.5 },
        ]);
        fireEvent.change(screen.getByLabelText('tests.number_line_band_credit {"number":2}'), {
            target: { value: '25' },
        });
        expect(current().numberLineBands?.[1].credit).toBe(0.25);
        fireEvent.click(screen.getByRole('button', { name: 'tests.number_line_band_remove {"number":1}' }));
        fireEvent.click(screen.getByRole('button', { name: 'tests.number_line_band_remove {"number":1}' }));
        expect(current().numberLineBands).toBeUndefined();
    });

    it('adds a label at the middle of the line', () => {
        render(<Editor />);
        fireEvent.click(screen.getByRole('button', { name: 'tests.number_line_add_label' }));
        expect(current().numberLine?.labels?.[1]).toEqual({ at: 1950, text: '' });
    });
});

describe('NumberLineValueFields', () => {
    it('types each point’s place from a scanned sheet, and clears it again', () => {
        const onChange = vi.fn();
        const { rerender } = render(<NumberLineValueFields question={question} value="" onChange={onChange} />);
        fireEvent.change(screen.getByLabelText('1. Moon landing'), { target: { value: '1968' } });
        expect(onChange).toHaveBeenLastCalledWith('{"moon":1968}');
        rerender(<NumberLineValueFields question={question} value='{"moon":1968}' onChange={onChange} />);
        fireEvent.change(screen.getByLabelText('1. Moon landing'), { target: { value: '' } });
        expect(onChange).toHaveBeenLastCalledWith('');
    });
});
