import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import FlashcardStylePicker from '../FlashcardStylePicker';
import type { FlashcardStyle } from '../../../types';
import { DEFAULT_FLASHCARD_STYLE, getFlashcardStylePreset } from '../../../data/flashcardStyles';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key),
    }),
}));

function Harness({ initial, spy }: { initial: FlashcardStyle; spy: (s: FlashcardStyle) => void }) {
    const [style, setStyle] = useState(initial);
    return (
        <FlashcardStylePicker
            value={style}
            onChange={(next) => {
                spy(next);
                setStyle(next);
            }}
        />
    );
}

function setup(initial: FlashcardStyle = DEFAULT_FLASHCARD_STYLE) {
    const spy = vi.fn();
    render(<Harness initial={initial} spy={spy} />);
    return { spy, last: () => spy.mock.calls.at(-1)![0] as FlashcardStyle };
}

const preset = (name: string) => screen.getByRole('button', { name });

describe('FlashcardStylePicker', () => {
    it('marks the current preset and switches to another', () => {
        const { last } = setup();
        expect(preset('flashcards.style_preset_classic')).toHaveAttribute('aria-pressed', 'true');
        fireEvent.click(preset('flashcards.style_preset_chalkboard'));
        expect(last()).toEqual(getFlashcardStylePreset('chalkboard'));
        expect(preset('flashcards.style_preset_chalkboard')).toHaveAttribute('aria-pressed', 'true');
        expect(preset('flashcards.style_preset_classic')).toHaveAttribute('aria-pressed', 'false');
    });

    it('hides the settings until Customise is opened', () => {
        setup();
        const toggle = screen.getByRole('button', { name: 'flashcards.style_customise' });
        expect(toggle).toHaveAttribute('aria-expanded', 'false');
        expect(screen.queryByLabelText('flashcards.style_font')).not.toBeInTheDocument();
        fireEvent.click(toggle);
        expect(toggle).toHaveAttribute('aria-expanded', 'true');
        expect(screen.getByLabelText('flashcards.style_font')).toBeInTheDocument();
        fireEvent.click(toggle);
        expect(screen.queryByLabelText('flashcards.style_font')).not.toBeInTheDocument();
    });

    it('edits every setting, marks the preset as edited and resets it', () => {
        const { last } = setup(getFlashcardStylePreset('night'));
        fireEvent.click(screen.getByRole('button', { name: 'flashcards.style_customise' }));
        fireEvent.change(screen.getByLabelText('flashcards.style_font'), { target: { value: 'Georgia' } });
        fireEvent.change(screen.getByLabelText('flashcards.style_size'), { target: { value: 'large' } });
        fireEvent.change(screen.getByLabelText('flashcards.style_align'), { target: { value: 'start' } });
        fireEvent.change(screen.getByLabelText('flashcards.style_corners'), { target: { value: 'square' } });
        fireEvent.change(screen.getByLabelText('flashcards.style_border'), { target: { value: 'thick' } });
        fireEvent.change(screen.getByLabelText('flashcards.style_pattern'), { target: { value: 'grid' } });
        fireEvent.change(screen.getByLabelText('flashcards.style_accent'), { target: { value: '#ff0000' } });
        expect(last()).toEqual({
            presetId: 'night',
            colors: { background: '#0f172a', text: '#e2e8f0', accent: '#ff0000' },
            font: 'Georgia',
            textSize: 'large',
            align: 'start',
            corners: 'square',
            border: 'thick',
            pattern: 'grid',
        });
        expect(preset('flashcards.style_edited:{"name":"flashcards.style_preset_night"}')).toHaveAttribute(
            'aria-pressed',
            'true'
        );

        fireEvent.click(
            screen.getByRole('button', { name: 'flashcards.style_reset:{"name":"flashcards.style_preset_night"}' })
        );
        expect(last()).toEqual(getFlashcardStylePreset('night'));
        expect(screen.queryByRole('button', { name: /flashcards\.style_reset/ })).not.toBeInTheDocument();
    });

    it('switches between theme colours and custom colours, rating the text contrast', () => {
        const { last } = setup();
        fireEvent.click(screen.getByRole('button', { name: 'flashcards.style_customise' }));
        const themeColours = screen.getByRole('checkbox', { name: 'flashcards.style_theme_colors' });
        expect(themeColours).toBeChecked();
        expect(screen.queryByLabelText('flashcards.style_background')).not.toBeInTheDocument();

        fireEvent.click(themeColours);
        expect(last().colors).toEqual({ background: '#ffffff', text: '#1e293b', accent: '#4f46e5' });
        expect(screen.getByTestId('flashcard-style-contrast')).toHaveTextContent('flashcards.style_contrast_aaa');

        fireEvent.change(screen.getByLabelText('flashcards.style_text'), { target: { value: '#6b7280' } });
        expect(screen.getByTestId('flashcard-style-contrast')).toHaveTextContent('flashcards.style_contrast_aa');
        fireEvent.change(screen.getByLabelText('flashcards.style_background'), { target: { value: '#9ca3af' } });
        expect(screen.getByTestId('flashcard-style-contrast')).toHaveTextContent('flashcards.style_contrast_low');

        fireEvent.click(themeColours);
        expect(last().colors).toBeUndefined();
        expect(screen.queryByTestId('flashcard-style-contrast')).not.toBeInTheDocument();
    });

    it('starts custom colours from the preset’s own', () => {
        const { last } = setup({ ...getFlashcardStylePreset('bold'), colors: undefined });
        fireEvent.click(screen.getByRole('button', { name: 'flashcards.style_customise' }));
        fireEvent.click(screen.getByRole('checkbox', { name: 'flashcards.style_theme_colors' }));
        expect(last().colors).toEqual(getFlashcardStylePreset('bold').colors);
    });
});
