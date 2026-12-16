import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import StatsCustomizeModal from '../StatsCustomizeModal';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

describe('StatsCustomizeModal', () => {
    it('reflects hidden sections and resets everything', () => {
        const onChange = vi.fn();
        const onClose = vi.fn();
        render(
            <StatsCustomizeModal
                hiddenSections={['heatmap']}
                includeTestsInTrends={false}
                onChange={onChange}
                onClose={onClose}
            />
        );
        expect(screen.getByRole('checkbox', { name: 'statistics.heatmap' })).not.toBeChecked();
        // The class trend card appears in both the rubric and the test view, each toggled on its own.
        const rubricGroup = screen.getByRole('group', { name: 'statistics.view_by_rubric' });
        const testGroup = screen.getByRole('group', { name: 'statistics.view_by_test' });
        expect(within(rubricGroup).getByRole('checkbox', { name: 'statistics.class_trend' })).toBeChecked();
        fireEvent.click(within(testGroup).getByRole('checkbox', { name: 'statistics.class_trend' }));
        expect(onChange).toHaveBeenCalledWith({ statisticsHiddenSections: ['heatmap', 'testClassTrend'] });
        fireEvent.click(screen.getByRole('checkbox', { name: 'statistics.heatmap' }));
        expect(onChange).toHaveBeenCalledWith({ statisticsHiddenSections: [] });
        fireEvent.click(screen.getByText('statistics.customize.reset'));
        expect(onChange).toHaveBeenCalledWith({ statisticsHiddenSections: [], statisticsTrendIncludeTests: true });
        fireEvent.click(screen.getByRole('button', { name: 'common.close' }));
        expect(onClose).toHaveBeenCalled();
    });
});
