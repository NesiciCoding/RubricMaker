import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import SlipSheet from '../SlipSheet';

// jsdom has no layout, so `offsetParent` is always null and SlipSheet's visibility filter would see
// no focusable elements. Report a parent for laid-out nodes so Tab containment is exercised.
const offsetParentDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetParent');

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key),
    }),
}));

function renderSheet(overrides: Partial<React.ComponentProps<typeof SlipSheet>> = {}) {
    const onClose = vi.fn();
    const onColumnsChange = vi.fn();
    const result = render(
        <SlipSheet
            title="Password slips"
            columns={2}
            onColumnsChange={onColumnsChange}
            onClose={onClose}
            {...overrides}
        >
            <div className="slip-item">
                <span>Alice</span>
                <canvas className="slip-qr" />
            </div>
            <div className="slip-item">
                <span>Bob</span>
                <canvas className="slip-qr" />
            </div>
        </SlipSheet>
    );
    return { ...result, onClose, onColumnsChange };
}

describe('SlipSheet', () => {
    beforeEach(() => {
        Object.defineProperty(HTMLElement.prototype, 'offsetParent', {
            configurable: true,
            get() {
                return this.parentElement;
            },
        });
    });

    afterEach(() => {
        vi.restoreAllMocks();
        if (offsetParentDescriptor) {
            Object.defineProperty(HTMLElement.prototype, 'offsetParent', offsetParentDescriptor);
        }
    });

    it('is a labelled, modal dialog rendered as a print sheet', () => {
        renderSheet();
        const dialog = screen.getByRole('dialog', { name: 'Password slips' });
        expect(dialog).toHaveAttribute('aria-modal', 'true');
        expect(screen.getByText('Alice')).toBeInTheDocument();
    });

    it('is portalled to the body and moves focus to its Close button on open', () => {
        const { container } = renderSheet();
        const dialog = screen.getByRole('dialog');
        expect(container.contains(dialog)).toBe(false);
        expect(dialog.parentElement).toBe(document.body);
        expect(document.activeElement).toBe(screen.getByRole('button', { name: 'common.close' }));
    });

    it('stops listening for Escape once it has closed', () => {
        const { onClose, unmount } = renderSheet();
        unmount();
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(onClose).not.toHaveBeenCalled();
    });

    it('does not try to restore focus to an opener that has left the page', () => {
        const opener = document.createElement('button');
        document.body.appendChild(opener);
        opener.focus();
        const focusSpy = vi.spyOn(opener, 'focus');

        const { unmount } = renderSheet();
        opener.remove();
        unmount();
        expect(focusSpy).not.toHaveBeenCalled();
    });

    it('marks the chosen column count as pressed', () => {
        renderSheet({ columns: 4 });
        expect(screen.getByRole('button', { name: '4 slip_sheet.columns' })).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByRole('button', { name: '2 slip_sheet.columns' })).toHaveAttribute('aria-pressed', 'false');
    });

    it('closes on Escape', () => {
        const { onClose } = renderSheet();
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('closes on an overlay click but not on a click inside the sheet', () => {
        const { onClose } = renderSheet();
        fireEvent.mouseDown(screen.getByText('Alice'));
        expect(onClose).not.toHaveBeenCalled();

        fireEvent.mouseDown(screen.getByRole('dialog'));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('restores focus to the element that opened it', () => {
        const opener = document.createElement('button');
        document.body.appendChild(opener);
        opener.focus();
        expect(document.activeElement).toBe(opener);

        const { unmount } = renderSheet();
        expect(document.activeElement).not.toBe(opener);

        unmount();
        expect(document.activeElement).toBe(opener);
    });

    it('wraps Tab and Shift+Tab inside the sheet', () => {
        renderSheet({ qrToggleLabel: 'Show QR codes' });
        const first = screen.getByLabelText('Show QR codes');
        const close = screen.getByRole('button', { name: 'common.close' });

        // Last focusable -> Tab goes back to the first.
        close.focus();
        fireEvent.keyDown(document, { key: 'Tab' });
        expect(document.activeElement).toBe(first);

        // First focusable -> Shift+Tab goes to the last.
        first.focus();
        fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
        expect(document.activeElement).toBe(close);
    });

    it('reports column changes through the controls', () => {
        const { onColumnsChange } = renderSheet();
        fireEvent.click(screen.getByRole('button', { name: '4 slip_sheet.columns' }));
        expect(onColumnsChange).toHaveBeenCalledWith(4);
    });

    it('uses minmax(0, 1fr) tracks and a per-column QR size so no column is cut off', () => {
        const { rerender } = renderSheet();
        const grid = document.querySelector('.slip-sheet-grid') as HTMLElement;
        expect(grid.style.gridTemplateColumns).toBe('repeat(2, minmax(0px, 1fr))');
        expect(grid.style.getPropertyValue('--slip-qr-size')).toBe('96px');

        rerender(
            <SlipSheet title="Password slips" columns={4} onColumnsChange={vi.fn()} onClose={vi.fn()}>
                <div className="slip-item">
                    <span>Alice</span>
                    <canvas className="slip-qr" />
                </div>
            </SlipSheet>
        );
        expect(grid.style.gridTemplateColumns).toBe('repeat(4, minmax(0px, 1fr))');
        expect(grid.style.getPropertyValue('--slip-qr-size')).toBe('72px');
    });

    it('hides the QR canvases when the QR toggle is switched off', () => {
        renderSheet({ qrToggleLabel: 'Show QR codes' });
        const grid = document.querySelector('.slip-sheet-grid') as HTMLElement;
        expect(grid.className).not.toContain('hide-qr');

        fireEvent.click(screen.getByLabelText('Show QR codes'));
        expect(grid.className).toContain('hide-qr');
    });

    it('prints through the browser dialog', () => {
        const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
        renderSheet();
        fireEvent.click(screen.getByRole('button', { name: /common\.print/ }));
        expect(printSpy).toHaveBeenCalled();
    });

    it('does not render a QR toggle when no label is given', () => {
        renderSheet();
        expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    });
});
