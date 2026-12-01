import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import VocabThemesSettings from '../VocabThemesSettings';
import type { AppSettings } from '../../../types';

let settings: Partial<AppSettings> = {};
const updateSettings = vi.fn();

vi.mock('../../../context/AppContext', () => ({
    useSettings: () => ({ settings, updateSettings }),
}));
vi.mock('../../../hooks/useToast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: { name?: string }) => (opts?.name ? `${key}:${opts.name}` : key),
        i18n: { language: 'en' },
    }),
}));

describe('VocabThemesSettings', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        settings = {};
    });

    it('shows the starter set and saves the first edit as the school list', () => {
        render(<VocabThemesSettings />);
        expect(screen.getByText('settings.vocab_themes_using_defaults')).toBeInTheDocument();
        fireEvent.click(screen.getByLabelText('settings.vocab_theme_remove:Family'));
        const saved = updateSettings.mock.calls[0][0].vocabThemes as { id: string; items: { id: string }[] }[];
        expect(saved.length).toBeGreaterThan(5);
        expect(saved.flatMap((c) => c.items.map((i) => i.id))).not.toContain('vt-family');
    });

    it('adds a category from the footer row', () => {
        render(<VocabThemesSettings />);
        const input = screen.getByLabelText('settings.vocab_category_add_placeholder');
        fireEvent.change(input, { target: { value: 'Sports' } });
        fireEvent.click(screen.getByRole('button', { name: /settings.vocab_category_add/ }));
        const saved = updateSettings.mock.calls[0][0].vocabThemes as { labelEn: string }[];
        expect(saved[saved.length - 1].labelEn).toBe('Sports');
    });

    it('commits a renamed theme on blur only', () => {
        render(<VocabThemesSettings />);
        const input = screen.getByLabelText('settings.vocab_theme_name:Family');
        fireEvent.change(input, { target: { value: 'Relatives' } });
        expect(updateSettings).not.toHaveBeenCalled();
        fireEvent.blur(input);
        const saved = updateSettings.mock.calls[0][0].vocabThemes as { items: { id: string; labelEn: string }[] }[];
        expect(saved.flatMap((c) => c.items).find((i) => i.id === 'vt-family')?.labelEn).toBe('Relatives');
    });

    it('only offers a reset once the list is custom', () => {
        const { rerender } = render(<VocabThemesSettings />);
        expect(screen.queryByText('settings.vocab_themes_reset')).not.toBeInTheDocument();
        settings = { vocabThemes: [] };
        rerender(<VocabThemesSettings />);
        expect(screen.getByText('settings.vocab_themes_reset')).toBeInTheDocument();
        expect(screen.queryByText('settings.vocab_themes_using_defaults')).not.toBeInTheDocument();
    });
});
