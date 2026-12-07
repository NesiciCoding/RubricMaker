import { fireEvent, render, screen } from '@testing-library/react';
import { axe } from 'jest-axe';
import { describe, expect, it, vi } from 'vitest';
import type { TestQuestion } from '../../../types';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: Record<string, unknown>) => (opts ? `${key} ${JSON.stringify(opts)}` : key),
    }),
}));

import KeyWordAnswer from '../KeyWordAnswer';

const combine = {
    id: 'q1',
    type: 'key-word-transformation',
    prompt: '',
    points: 2,
    combineSources: ['The hotel was expensive.', ' ', 'We stayed there for a week.'],
    keyWord: 'although',
} as TestQuestion;

describe('KeyWordAnswer sentence combining', () => {
    it('lists the sentences, shows the linker and takes the whole sentence without a word counter', async () => {
        const onChange = vi.fn();
        const { container } = render(<KeyWordAnswer question={combine} value="" onChange={onChange} />);
        const list = screen.getByRole('list', { name: 'tests.taking.kwt_combine_sources_label' });
        expect(list.querySelectorAll('li')).toHaveLength(2);
        expect(screen.getByText('although')).toBeInTheDocument();
        const box = screen.getByRole('textbox', { name: 'tests.taking.kwt_combined_label' });
        expect(box.tagName).toBe('TEXTAREA');
        fireEvent.change(box, { target: { value: 'Although it rained, we went out.' } });
        expect(onChange).toHaveBeenCalledWith('Although it rained, we went out.');
        expect(screen.queryByRole('status')).toBeNull();
        // jsdom has no rendering engine, so colour contrast cannot be measured here.
        const results = (await axe(container, { rules: { 'color-contrast': { enabled: false } } })) as unknown as {
            violations: { id: string }[];
        };
        expect(results.violations.map((v) => v.id)).toEqual([]);
    });

    it('fills the gap of a sentence frame and counts words when a limit is set', () => {
        render(
            <KeyWordAnswer
                question={{ ...combine, gappedSentence: 'We stayed there ___.', answerWordLimit: { min: 3, max: 9 } }}
                value="for a week"
                onChange={vi.fn()}
            />
        );
        expect(screen.getByRole('textbox', { name: 'tests.taking.kwt_answer_label' }).tagName).toBe('INPUT');
        expect(screen.getByRole('status')).toHaveTextContent('"count":3');
    });

    it('keeps the default limit for a plain key word transformation', () => {
        render(<KeyWordAnswer question={{ ...combine, combineSources: undefined }} value="" onChange={vi.fn()} />);
        expect(screen.queryByRole('list')).toBeNull();
        expect(screen.getByRole('status')).toHaveTextContent('"min":2,"max":5');
    });
});
