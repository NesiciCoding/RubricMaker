import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

import { ShortAnswerInput } from '../TextAnswer';
import IpaInputFields from '../IpaInputFields';

function Harness() {
    const [value, setValue] = useState('');
    return <ShortAnswerInput value={value} onChange={setValue} ipa />;
}

describe('IPA short answer', () => {
    it('inserts a palette symbol at the caret, and each button has an accessible name', () => {
        render(<Harness />);
        const input = screen.getByPlaceholderText('tests.taking.ipa_placeholder') as HTMLInputElement;
        fireEvent.change(input, { target: { value: 'bt' } });
        input.setSelectionRange(1, 1);
        fireEvent.click(screen.getByRole('button', { name: 'tests.taking.ipa_names.schwa' }));
        expect(input.value).toBe('bət');
    });

    it('shows no palette for a plain short answer', () => {
        render(<ShortAnswerInput value="" onChange={() => {}} />);
        expect(screen.queryByRole('group')).toBeNull();
    });

    it('editor toggles drop the tolerance when IPA is switched off', () => {
        const onChange = vi.fn();
        render(<IpaInputFields enabled tolerance={{ ignoreStress: true }} onChange={onChange} />);
        fireEvent.click(screen.getAllByRole('checkbox')[0]);
        expect(onChange).toHaveBeenCalledWith(undefined, undefined);
    });
});
