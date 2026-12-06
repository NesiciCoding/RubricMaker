import { useState } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import FlashcardStylePicker, { type FlashcardStyleLibraryPatch } from '../FlashcardStylePicker';
import type { FlashcardStyle, SavedFlashcardStyle } from '../../../types';
import { DEFAULT_FLASHCARD_STYLE, getFlashcardStylePreset } from '../../../data/flashcardStyles';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key),
    }),
}));

function Harness({
    initial,
    spy,
    library,
    initialSaved,
    initialDefault,
}: {
    initial: FlashcardStyle;
    spy: (s: FlashcardStyle) => void;
    library: (p: FlashcardStyleLibraryPatch) => void;
    initialSaved: SavedFlashcardStyle[];
    initialDefault?: string;
}) {
    const [style, setStyle] = useState(initial);
    const [settings, setSettings] = useState<FlashcardStyleLibraryPatch>({
        flashcardSavedStyles: initialSaved,
        flashcardDefaultStyleId: initialDefault,
    });
    return (
        <FlashcardStylePicker
            value={style}
            onChange={(next) => {
                spy(next);
                setStyle(next);
            }}
            savedStyles={settings.flashcardSavedStyles ?? []}
            defaultStyleId={settings.flashcardDefaultStyleId}
            onLibraryChange={(patch) => {
                library(patch);
                setSettings((s) => ({ ...s, ...patch }));
            }}
        />
    );
}

function setup(
    initial: FlashcardStyle = DEFAULT_FLASHCARD_STYLE,
    saved: SavedFlashcardStyle[] = [],
    defaultId?: string
) {
    const spy = vi.fn();
    const library = vi.fn();
    render(<Harness initial={initial} spy={spy} library={library} initialSaved={saved} initialDefault={defaultId} />);
    return {
        spy,
        library,
        last: () => spy.mock.calls.at(-1)![0] as FlashcardStyle,
        lastLibrary: () => library.mock.calls.at(-1)![0] as FlashcardStyleLibraryPatch,
    };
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

    describe('my styles', () => {
        const chalk: SavedFlashcardStyle = {
            id: 'mine-1',
            name: 'Year 9 chalk',
            style: { ...getFlashcardStylePreset('chalkboard'), textSize: 'large' },
        };
        const mine = () => screen.getByRole('group', { name: 'flashcards.style_mine_heading' });

        it('invites saving a style when there are none', () => {
            setup();
            expect(screen.getByText('flashcards.style_mine_empty')).toBeInTheDocument();
            expect(screen.queryByRole('group', { name: 'flashcards.style_mine_heading' })).not.toBeInTheDocument();
        });

        it('saves the designed card under a name and links the deck to it', () => {
            const { last, lastLibrary } = setup(getFlashcardStylePreset('night'));
            fireEvent.click(screen.getByRole('button', { name: 'flashcards.style_save_as' }));
            const nameInput = screen.getByLabelText('flashcards.style_name_label');
            expect(nameInput).toHaveFocus();
            const save = screen.getByRole('button', { name: 'common.save' });
            expect(save).toBeDisabled();
            fireEvent.change(nameInput, { target: { value: '  Starry  ' } });
            fireEvent.click(save);

            const saved = lastLibrary().flashcardSavedStyles!;
            expect(saved).toHaveLength(1);
            expect(saved[0].name).toBe('Starry');
            expect(saved[0].style).toEqual(getFlashcardStylePreset('night'));
            expect(last()).toEqual({ ...getFlashcardStylePreset('night'), savedStyleId: saved[0].id });
            expect(within(mine()).getByRole('button', { name: 'Starry' })).toHaveAttribute('aria-pressed', 'true');
            expect(preset('flashcards.style_preset_night')).toHaveAttribute('aria-pressed', 'false');
            expect(screen.queryByLabelText('flashcards.style_name_label')).not.toBeInTheDocument();
            expect(screen.queryByRole('button', { name: 'flashcards.style_save_as' })).not.toBeInTheDocument();
        });

        it('cancels naming with the button or Escape', () => {
            setup();
            fireEvent.click(screen.getByRole('button', { name: 'flashcards.style_save_as' }));
            fireEvent.click(screen.getByRole('button', { name: 'common.cancel' }));
            expect(screen.queryByLabelText('flashcards.style_name_label')).not.toBeInTheDocument();
            fireEvent.click(screen.getByRole('button', { name: 'flashcards.style_save_as' }));
            fireEvent.keyDown(screen.getByLabelText('flashcards.style_name_label'), { key: 'Escape' });
            expect(screen.queryByLabelText('flashcards.style_name_label')).not.toBeInTheDocument();
        });

        it('applies a saved style, measures edits against it, and updates or resets it', () => {
            const { last, lastLibrary } = setup(DEFAULT_FLASHCARD_STYLE, [chalk]);
            fireEvent.click(within(mine()).getByRole('button', { name: 'Year 9 chalk' }));
            expect(last()).toEqual({ ...chalk.style, savedStyleId: 'mine-1' });
            expect(screen.queryByRole('button', { name: /flashcards\.style_reset/ })).not.toBeInTheDocument();

            fireEvent.click(screen.getByRole('button', { name: 'flashcards.style_customise' }));
            fireEvent.change(screen.getByLabelText('flashcards.style_align'), { target: { value: 'start' } });
            expect(
                within(mine()).getByRole('button', { name: 'flashcards.style_edited:{"name":"Year 9 chalk"}' })
            ).toBeInTheDocument();

            fireEvent.click(screen.getByRole('button', { name: 'flashcards.style_reset:{"name":"Year 9 chalk"}' }));
            expect(last()).toEqual({ ...chalk.style, savedStyleId: 'mine-1' });

            fireEvent.change(screen.getByLabelText('flashcards.style_align'), { target: { value: 'start' } });
            fireEvent.click(screen.getByRole('button', { name: 'flashcards.style_update:{"name":"Year 9 chalk"}' }));
            expect(lastLibrary().flashcardSavedStyles![0].style.align).toBe('start');
            expect(within(mine()).getByRole('button', { name: 'Year 9 chalk' })).toHaveAttribute(
                'aria-pressed',
                'true'
            );
        });

        it('saves an edited saved style as a new one', () => {
            const { lastLibrary } = setup({ ...chalk.style, savedStyleId: 'mine-1', border: 'none' }, [chalk]);
            fireEvent.click(screen.getByRole('button', { name: 'flashcards.style_save_as' }));
            fireEvent.change(screen.getByLabelText('flashcards.style_name_label'), { target: { value: 'Borderless' } });
            fireEvent.click(screen.getByRole('button', { name: 'common.save' }));
            expect(lastLibrary().flashcardSavedStyles!.map((s) => s.name)).toEqual(['Year 9 chalk', 'Borderless']);
        });

        it('renames a saved style', () => {
            const { lastLibrary } = setup({ ...chalk.style, savedStyleId: 'mine-1' }, [chalk]);
            fireEvent.click(screen.getByRole('button', { name: 'flashcards.style_rename:{"name":"Year 9 chalk"}' }));
            const input = screen.getByLabelText('flashcards.style_rename_label');
            expect(input).toHaveValue('Year 9 chalk');
            fireEvent.change(input, { target: { value: 'Chalk' } });
            fireEvent.submit(input.closest('form')!);
            expect(lastLibrary().flashcardSavedStyles![0].name).toBe('Chalk');
        });

        it('makes a saved style the default for new decks, and clears it again', () => {
            const { lastLibrary } = setup({ ...chalk.style, savedStyleId: 'mine-1' }, [chalk]);
            const toggle = screen.getByRole('checkbox', {
                name: 'flashcards.style_default_toggle:{"name":"Year 9 chalk"}',
            });
            fireEvent.click(toggle);
            expect(lastLibrary()).toEqual({ flashcardDefaultStyleId: 'mine-1' });
            expect(
                within(mine()).getByRole('button', {
                    name: 'flashcards.style_mine_default_name:{"name":"Year 9 chalk"}',
                })
            ).toBeInTheDocument();
            fireEvent.click(toggle);
            expect(lastLibrary()).toEqual({ flashcardDefaultStyleId: undefined });
        });

        it('deletes a saved style after confirming, keeping the deck’s look', async () => {
            const { last, lastLibrary, library } = setup({ ...chalk.style, savedStyleId: 'mine-1' }, [chalk], 'mine-1');
            fireEvent.click(screen.getByRole('button', { name: 'flashcards.style_delete:{"name":"Year 9 chalk"}' }));
            const dialog = await screen.findByRole('dialog');
            fireEvent.click(within(dialog).getByRole('button', { name: 'common.cancel' }));
            await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
            expect(library).not.toHaveBeenCalled();

            fireEvent.click(screen.getByRole('button', { name: 'flashcards.style_delete:{"name":"Year 9 chalk"}' }));
            fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'common.delete' }));
            await waitFor(() => expect(library).toHaveBeenCalled());
            expect(lastLibrary()).toEqual({ flashcardSavedStyles: [], flashcardDefaultStyleId: undefined });
            expect(last()).toEqual(chalk.style);
            expect(screen.getByText('flashcards.style_mine_empty')).toBeInTheDocument();
            expect(preset('flashcards.style_edited:{"name":"flashcards.style_preset_chalkboard"}')).toHaveAttribute(
                'aria-pressed',
                'true'
            );
        });

        it('says when the library is full instead of offering to save', () => {
            const many = Array.from({ length: 24 }, (_, i) => ({ ...chalk, id: `s${i}`, name: `Style ${i}` }));
            setup(getFlashcardStylePreset('bold'), many);
            expect(screen.queryByRole('button', { name: 'flashcards.style_save_as' })).not.toBeInTheDocument();
            expect(screen.getByText('flashcards.style_library_full:{"max":24}')).toBeInTheDocument();
        });
    });
});
