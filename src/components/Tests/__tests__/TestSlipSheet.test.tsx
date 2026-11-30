import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import TestSlipSheet from '../TestSlipSheet';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key),
    }),
}));

const mockToCanvas = vi.fn().mockResolvedValue(undefined);

vi.mock('qrcode', () => ({
    default: {
        toCanvas: (...args: unknown[]) => mockToCanvas(...args),
    },
}));

const students = [
    { id: 's1', name: 'Alice' },
    { id: 's2', name: 'Bob' },
];

describe('TestSlipSheet', () => {
    beforeEach(() => vi.clearAllMocks());

    it('renders one item with a QR canvas per student', () => {
        const buildUrl = (id: string) => `https://app/#/test/${id}`;
        render(
            <TestSlipSheet
                students={students}
                testName="Unit 3 Test"
                durationMinutes={45}
                buildUrl={buildUrl}
                onClose={vi.fn()}
            />
        );
        expect(screen.getByText('Alice')).toBeInTheDocument();
        expect(screen.getByText('Bob')).toBeInTheDocument();
        expect(screen.getAllByText('Unit 3 Test')).toHaveLength(2);
        expect(mockToCanvas).toHaveBeenCalledTimes(2);
        expect(mockToCanvas).toHaveBeenCalledWith(
            expect.any(HTMLCanvasElement),
            'https://app/#/test/s1',
            expect.objectContaining({ width: 192 })
        );
    });

    it('switches column layout and closes', () => {
        const onClose = vi.fn();
        render(<TestSlipSheet students={students} testName="T" buildUrl={(id) => id} onClose={onClose} />);
        const grid = document.querySelector('.slip-sheet-grid') as HTMLElement;
        expect(grid.style.gridTemplateColumns).toBe('repeat(2, minmax(0px, 1fr))');
        fireEvent.click(screen.getByRole('button', { name: '4 slip_sheet.columns' }));
        expect(grid.style.gridTemplateColumns).toBe('repeat(4, minmax(0px, 1fr))');

        fireEvent.click(screen.getByRole('button', { name: 'common.close' }));
        expect(onClose).toHaveBeenCalled();
    });

    it('prints an SEB badge and instruction on every slip when the test requires SEB', () => {
        render(<TestSlipSheet students={students} testName="T" requireSEB buildUrl={(id) => id} onClose={vi.fn()} />);
        expect(screen.getAllByText('slip_sheet.seb_badge')).toHaveLength(2);
        expect(screen.getAllByText('slip_sheet.seb_instruction')).toHaveLength(2);
    });

    it('omits the SEB badge when the test does not require SEB', () => {
        render(<TestSlipSheet students={students} testName="T" buildUrl={(id) => id} onClose={vi.fn()} />);
        expect(screen.queryByText('slip_sheet.seb_badge')).not.toBeInTheDocument();
    });

    it('toggles QR canvases off via the shared SlipSheet control', () => {
        render(<TestSlipSheet students={students} testName="T" buildUrl={(id) => id} onClose={vi.fn()} />);
        const grid = document.querySelector('.slip-sheet-grid') as HTMLElement;
        const toggle = screen.getByRole('checkbox', { name: 'slip_sheet.show_qr' });
        expect(toggle).toBeChecked();
        expect(grid.classList.contains('hide-qr')).toBe(false);
        fireEvent.click(toggle);
        expect(grid.classList.contains('hide-qr')).toBe(true);
    });
});
