import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import EssayEditor from './EssayEditor';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

/** The A4 sheet is the only element carrying the fixed page width. */
function pageSheet(container: HTMLElement) {
    return container.querySelector('div[style*="max-width: 794px"]');
}

const baseProps = {
    content: '<p>One two three</p>',
    onChange: vi.fn(),
    editable: false,
};

describe('EssayEditor page mode', () => {
    it('starts compact and takes the A4 sheet when the page mode arrives after mount', () => {
        const { container, rerender } = render(
            <EssayEditor {...baseProps} defaultPageMode={false} allowPageMode={false} />
        );
        expect(pageSheet(container)).toBeNull();

        rerender(<EssayEditor {...baseProps} defaultPageMode allowPageMode />);
        expect(pageSheet(container)).not.toBeNull();
    });

    it('returns to the compact flow when the sheet is no longer allowed', () => {
        const { container, rerender } = render(<EssayEditor {...baseProps} defaultPageMode allowPageMode />);
        expect(pageSheet(container)).not.toBeNull();

        rerender(<EssayEditor {...baseProps} defaultPageMode allowPageMode={false} />);
        expect(pageSheet(container)).toBeNull();
    });

    it('keeps a manual toggle when the prop itself has not changed', () => {
        const { container, rerender } = render(
            <EssayEditor {...baseProps} editable defaultPageMode={false} allowPageMode />
        );
        expect(pageSheet(container)).toBeNull();

        fireEvent.click(screen.getByTitle('editor.switchToPageView'));
        expect(pageSheet(container)).not.toBeNull();

        rerender(<EssayEditor {...baseProps} editable defaultPageMode={false} allowPageMode />);
        expect(pageSheet(container)).not.toBeNull();
    });
});

/** #0f172a, the fixed page ink; jsdom reports computed colours as `rgb()`. */
const PAGE_INK_RGB = 'rgb(15, 23, 42)';

describe('EssayEditor page mode ink', () => {
    afterEach(() => {
        delete document.documentElement.dataset.theme;
    });

    for (const theme of ['light', 'dark'] as const) {
        it(`keeps the A4 sheet on page ink in the ${theme} theme`, async () => {
            document.documentElement.dataset.theme = theme;
            render(<EssayEditor content="<p>A marked essay</p>" onChange={() => {}} defaultPageMode />);

            const page = await screen.findByTestId('essay-page');
            expect(page).toHaveStyle({ background: '#fff' });
            // Not the theme's --text: page mode must stay legible on white paper in every palette.
            expect(getComputedStyle(page).color).toBe(PAGE_INK_RGB);
        });
    }

    it('leaves the compact editor theme-driven', async () => {
        document.documentElement.dataset.theme = 'dark';
        render(<EssayEditor content="<p>A marked essay</p>" onChange={() => {}} />);

        await waitFor(() => expect(document.querySelector('.essay-editor-content')).toBeTruthy());
        expect(screen.queryByTestId('essay-page')).not.toBeInTheDocument();
    });
});
