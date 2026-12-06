import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import FolderDropPlaceholder from '../FolderDropPlaceholder';

const rowPlaceholder = (
    <tr data-testid="placeholder">
        <td />
    </tr>
);

describe('FolderDropPlaceholder', () => {
    it('puts a dragged row’s placeholder inside a hidden table, so the drop target holds no bare <tr>', () => {
        const { container, getByTestId } = render(
            <div>
                <FolderDropPlaceholder placeholder={rowPlaceholder} draggingRow />
            </div>
        );
        const table = container.querySelector('table');
        expect(table).toHaveAttribute('hidden');
        expect(getByTestId('placeholder').closest('tbody')?.parentElement).toBe(table);
    });

    it('renders a card’s placeholder in place, or out of the layout when hidden', () => {
        const card = <div data-testid="placeholder" />;
        const { getByTestId, rerender } = render(<FolderDropPlaceholder placeholder={card} draggingRow={false} />);
        expect(getByTestId('placeholder').parentElement?.tagName).toBe('DIV');

        rerender(<FolderDropPlaceholder placeholder={card} draggingRow={false} hidden />);
        expect(getByTestId('placeholder').parentElement).toHaveAttribute('hidden');
        expect(getByTestId('placeholder').parentElement?.tagName).toBe('SPAN');
    });
});
