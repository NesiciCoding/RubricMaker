import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { DEFAULT_FORMAT } from '../../../types';
import type { Rubric } from '../../../types';
import RubricVersionDiffModal from '../RubricVersionDiffModal';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: string | Record<string, unknown>) => {
            if (typeof opts === 'string') return opts;
            if (opts && typeof opts === 'object') return `${key}:${JSON.stringify(opts)}`;
            return key;
        },
        i18n: { language: 'en' },
    }),
}));

const baseRubric: Omit<Rubric, 'versions'> = {
    id: 'r1',
    name: 'Essay Rubric',
    subject: 'English',
    description: 'Base description',
    criteria: [
        {
            id: 'c1',
            title: 'Content',
            description: '',
            weight: 100,
            levels: [{ id: 'l1', label: 'Excellent', minPoints: 90, maxPoints: 100, description: '', subItems: [] }],
        },
    ],
    gradeScaleId: 'gs1',
    format: DEFAULT_FORMAT,
    attachmentIds: [],
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
    totalMaxPoints: 100,
    scoringMode: 'weighted-percentage',
};

const changedRubric: Omit<Rubric, 'versions'> = {
    ...baseRubric,
    name: 'Essay Rubric v2',
    criteria: [
        { ...baseRubric.criteria[0], title: 'Updated Content' },
        {
            id: 'c2',
            title: 'New Criterion',
            description: '',
            weight: 50,
            levels: [],
        },
    ],
};

describe('RubricVersionDiffModal', () => {
    it('shows no-diff message when rubrics are identical', () => {
        render(<RubricVersionDiffModal from={baseRubric} to={baseRubric} onClose={() => {}} />);
        expect(screen.getByText('rubricBuilder.no_diff_changes')).toBeInTheDocument();
    });

    it('renders diffs when rubrics differ', () => {
        render(<RubricVersionDiffModal from={baseRubric} to={changedRubric} onClose={() => {}} />);
        expect(screen.getByText('rubricBuilder.version_diff')).toBeInTheDocument();
        // 'added' status shown for new criterion
        expect(screen.getByText(/rubricBuilder.diff_added/)).toBeInTheDocument();
    });

    it('names both sub-item modes when a criterion switches mode', () => {
        const switched = {
            ...baseRubric,
            criteria: [{ ...baseRubric.criteria[0], subItemMode: 'checklist' as const }],
        };
        render(<RubricVersionDiffModal from={baseRubric} to={switched} onClose={() => {}} />);
        expect(
            screen.getByText(
                /rubricBuilder.diff_field_subItemMode: rubricBuilder.sub_item_mode_points → rubricBuilder.sub_item_mode_checklist/
            )
        ).toBeInTheDocument();
    });

    it('calls onClose when close button clicked', () => {
        const onClose = vi.fn();
        render(<RubricVersionDiffModal from={baseRubric} to={baseRubric} onClose={onClose} />);
        fireEvent.click(screen.getByLabelText('common.close'));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('renders description field changes and level diffs', () => {
        const levelChanged: Omit<Rubric, 'versions'> = {
            ...baseRubric,
            criteria: [
                {
                    ...baseRubric.criteria[0],
                    description: 'Updated criterion description',
                    levels: [{ ...baseRubric.criteria[0].levels[0], label: 'Excellent v2' }],
                },
            ],
        };
        render(<RubricVersionDiffModal from={baseRubric} to={levelChanged} onClose={vi.fn()} />);
        expect(screen.getByText('rubricBuilder.diff_description_changed')).toBeInTheDocument();
        expect(screen.getByText('Excellent v2')).toBeInTheDocument();
    });
});
