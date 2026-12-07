import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import QuestionColumnControls from './QuestionColumnControls';
import type { Test } from '../../types';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));

const untagged: Test = {
    id: 't',
    name: 'T',
    requireSEB: false,
    shuffleQuestions: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    questions: [{ id: 'q1', type: 'open', prompt: 'Why?', points: 1 }],
};

const props = { groupBy: null, onGroupByChange: vi.fn(), onFilterChange: vi.fn() };

describe('QuestionColumnControls', () => {
    it('renders nothing for a test without tags', () => {
        const { container } = render(<QuestionColumnControls test={untagged} filter={null} {...props} />);
        expect(container).toBeEmptyDOMElement();
    });

    it('keeps a stale filter clearable after its tags are gone', () => {
        const onFilterChange = vi.fn();
        render(
            <QuestionColumnControls
                test={untagged}
                {...props}
                filter={{ kind: 'section', key: 'removed' }}
                onFilterChange={onFilterChange}
            />
        );
        expect(screen.queryByTestId('matrix-column-filter')).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'tests.matrix_columns.clear_filter' }));
        expect(onFilterChange).toHaveBeenCalledWith(null);
    });
});
