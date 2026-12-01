import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import CefrPickerModal from '../CefrPickerModal';
import type { LinkedCefrDescriptor, LinkedFrameworkDescriptor } from '../../../types';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: { count: number }) => {
            if (key === 'framework.all_short') return 'All';
            if (key === 'framework.grammar_short') return 'Grammar';
            if (key === 'framework.vocab_short') return 'Vocabulary';
            if (key === 'framework.search_all_banner') return `${opts?.count} matches across frameworks`;
            return key;
        },
        i18n: { language: 'en', changeLanguage: vi.fn() },
    }),
}));

function setup() {
    const props = {
        linkedDescriptors: [] as LinkedCefrDescriptor[],
        onAdd: vi.fn(),
        onRemove: vi.fn(),
        linkedFrameworkDescriptors: [] as LinkedFrameworkDescriptor[],
        onAddFramework: vi.fn(),
        onRemoveFramework: vi.fn(),
        onClose: vi.fn(),
    };
    render(<CefrPickerModal {...props} />);
    return props;
}

const search = (value: string) => fireEvent.change(screen.getByRole('textbox'), { target: { value } });

describe('CefrPickerModal cross-framework search', () => {
    it('prompts for a query on the All tab before anything is typed', () => {
        setup();
        fireEvent.click(screen.getByRole('button', { name: 'All' }));
        expect(screen.getByText('framework.all_prompt')).toBeInTheDocument();
    });

    it('finds a grammar item through its category and label words at once', () => {
        const props = setup();
        fireEvent.click(screen.getByRole('button', { name: 'All' }));
        search('present continuous question');
        const row = screen.getByText('Questions & short answers (Am/Is/Are … -ing?)');
        fireEvent.click(row);
        expect(props.onAddFramework).toHaveBeenCalledWith(
            expect.objectContaining({
                descriptorId: 'gr-present-continuous-question',
                framework: 'grammar',
                categoryLabelEn: 'Present Continuous',
            })
        );
    });

    it('aggregates grammar and vocabulary matches into one list', () => {
        const props = setup();
        fireEvent.click(screen.getByRole('button', { name: 'All' }));
        search('food');
        fireEvent.click(screen.getByText('Meals & drinks'));
        expect(props.onAddFramework).toHaveBeenCalledWith(
            expect.objectContaining({ descriptorId: 'vt-meals', framework: 'vocab', categoryLabelEn: 'Food & drink' })
        );
    });

    it('shows an empty state when nothing matches', () => {
        setup();
        fireEvent.click(screen.getByRole('button', { name: 'All' }));
        search('zzzzqqqq');
        expect(screen.getByText('cefr.no_results')).toBeInTheDocument();
    });

    it('offers the aggregated view from a single-framework tab and keeps the query', () => {
        setup();
        search('shall');
        fireEvent.click(screen.getByText(/matches across frameworks/));
        expect(screen.getByRole('textbox')).toHaveValue('shall');
        expect(
            screen.getByText('Shall as a modal verb (offers & suggestions: Shall I / Shall we …?)')
        ).toBeInTheDocument();
    });

    it('lists the starter vocabulary themes on the Vocabulary tab', () => {
        setup();
        fireEvent.click(screen.getByRole('button', { name: 'Vocabulary' }));
        fireEvent.click(screen.getByText('Food & drink'));
        expect(screen.getByText('Fruit & vegetables')).toBeInTheDocument();
    });
});
