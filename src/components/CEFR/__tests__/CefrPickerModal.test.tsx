import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CefrPickerModal from '../CefrPickerModal';
import type { LinkedCefrDescriptor, LinkedFrameworkDescriptor } from '../../../types';

let mockLang = 'en';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: { count: number }) => {
            if (key === 'framework.selected_count') return `${opts?.count} selected`;
            if (key === 'framework.ib_short') return 'IB';
            if (key === 'framework.blooms_short') return "Bloom's";
            if (key === 'framework.slo_short') return 'SLO';
            return key;
        },
        i18n: { language: mockLang, changeLanguage: vi.fn() },
    }),
}));

const baseProps = {
    linkedDescriptors: [] as LinkedCefrDescriptor[],
    onAdd: vi.fn(),
    onRemove: vi.fn(),
    linkedFrameworkDescriptors: [] as LinkedFrameworkDescriptor[],
    onAddFramework: vi.fn(),
    onRemoveFramework: vi.fn(),
    onClose: vi.fn(),
};

function levelHeader(text: string) {
    return screen.getByText(text).closest('button')!;
}

const A1_LEVEL_DESC = 'Breakthrough – Can understand and use very basic familiar expressions.';
const B1_LEVEL_DESC =
    'Threshold – Can deal with most situations likely to arise while travelling and can express personal opinions.';

const linkedCefr: LinkedCefrDescriptor = {
    descriptorId: 'r-a1-1',
    level: 'A1',
    skill: 'reading',
    descriptionEn: 'Can understand very short, simple texts, picking up familiar names, words and basic phrases.',
    descriptionNl: 'NL text',
};

describe('CefrPickerModal', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockLang = 'en';
    });

    it('renders the header, title and CEFR tab by default', () => {
        render(<CefrPickerModal {...baseProps} />);
        expect(screen.getByText('framework.picker_title')).toBeInTheDocument();
        expect(screen.getByText('CEFR / ERK')).toBeInTheDocument();
        expect(screen.getByText('IB')).toBeInTheDocument();
        expect(screen.getByText("Bloom's")).toBeInTheDocument();
    });

    it('shows "none selected" in the footer when nothing is linked', () => {
        render(<CefrPickerModal {...baseProps} />);
        expect(screen.getByText('cefr.none_selected')).toBeInTheDocument();
    });

    it('shows the total linked count across CEFR and framework descriptors', () => {
        render(
            <CefrPickerModal
                {...baseProps}
                linkedDescriptors={[linkedCefr]}
                linkedFrameworkDescriptors={[
                    {
                        descriptorId: 'ib-inq-1',
                        framework: 'ib',
                        categoryId: 'inquirers',
                        categoryLabelEn: 'Inquirers',
                        categoryLabelNl: 'NL',
                        categoryColor: '#000',
                        descriptionEn: 'Nurtures curiosity.',
                        descriptionNl: 'NL',
                    },
                ]}
            />
        );
        expect(screen.getByText('2 selected')).toBeInTheDocument();
    });

    it('calls onClose from the close button and the save button', () => {
        const onClose = vi.fn();
        render(<CefrPickerModal {...baseProps} onClose={onClose} />);
        fireEvent.click(screen.getByRole('button', { name: /close/i }));
        fireEvent.click(screen.getByRole('button', { name: 'common.save' }));
        expect(onClose).toHaveBeenCalledTimes(2);
    });

    it('renders Dutch descriptions when the active language is Dutch', () => {
        mockLang = 'nl';
        render(<CefrPickerModal {...baseProps} />);
        const search = screen.getByPlaceholderText('cefr.search_placeholder');

        // CEFR: skill label, level header & descriptor text in Dutch, filtered by Dutch search text
        expect(screen.getByRole('button', { name: 'Lezen' })).toBeInTheDocument();
        fireEvent.change(search, { target: { value: 'vertrouwde namen' } });
        fireEvent.click(
            screen
                .getByText('Doorbraak – Kan elementaire vertrouwde uitdrukkingen begrijpen en gebruiken.')
                .closest('button')!
        );
        expect(
            screen.getByText(
                'Kan zeer korte, eenvoudige teksten begrijpen door vertrouwde namen, woorden en eenvoudige zinnen te herkennen.'
            )
        ).toBeInTheDocument();
        fireEvent.change(search, { target: { value: '' } });

        // IB tab label & descriptor text in Dutch, filtered by Dutch search text
        fireEvent.click(screen.getByText('IB'));
        fireEvent.change(search, { target: { value: 'nieuwsgierigheid' } });
        const inquirersHeader = screen.getByRole('button', { name: /Onderzoekers/i });
        fireEvent.click(inquirersHeader);
        expect(
            screen.getByText('Koestert nieuwsgierigheid en stelt betekenisvolle vragen om begrip te verdiepen.')
        ).toBeInTheDocument();
        fireEvent.change(search, { target: { value: '' } });

        // Bloom's tab label & descriptor text in Dutch, filtered by Dutch search text
        fireEvent.click(screen.getByText("Bloom's"));
        fireEvent.change(search, { target: { value: 'sleutelbegrippen' } });
        const onthoudenHeader = screen.getByRole('button', { name: /1\. Onthouden/i });
        fireEvent.click(onthoudenHeader);
        expect(
            screen.getByText('Kan sleutelbegrippen, feiten en definities uit het geheugen reproduceren.')
        ).toBeInTheDocument();
    });

    describe('CEFR tab', () => {
        it('renders level sections expanded by default for B1 and B2', () => {
            render(<CefrPickerModal {...baseProps} />);
            const b1Header = levelHeader(B1_LEVEL_DESC);
            const a1Header = levelHeader(A1_LEVEL_DESC);
            expect(b1Header).toBeInTheDocument();
            expect(a1Header).toBeInTheDocument();
        });

        it('toggles expand/collapse of a level section', () => {
            render(<CefrPickerModal {...baseProps} />);
            const a1Header = levelHeader(A1_LEVEL_DESC);
            // A1 starts collapsed; expand it
            fireEvent.click(a1Header);
            expect(screen.getByText(linkedCefr.descriptionEn)).toBeInTheDocument();
            // Collapse again
            fireEvent.click(a1Header);
            expect(screen.queryByText(linkedCefr.descriptionEn)).not.toBeInTheDocument();
        });

        it('adds and removes a CEFR descriptor when its row is clicked', () => {
            const onAdd = vi.fn();
            const onRemove = vi.fn();
            const { rerender } = render(<CefrPickerModal {...baseProps} onAdd={onAdd} onRemove={onRemove} />);
            fireEvent.click(levelHeader(A1_LEVEL_DESC));
            const row = screen.getByText(linkedCefr.descriptionEn).closest('button')!;
            fireEvent.click(row);
            expect(onAdd).toHaveBeenCalledWith(
                expect.objectContaining({ descriptorId: 'r-a1-1', level: 'A1', skill: 'reading' })
            );

            rerender(
                <CefrPickerModal {...baseProps} linkedDescriptors={[linkedCefr]} onAdd={onAdd} onRemove={onRemove} />
            );
            const linkedRow = screen.getByText(linkedCefr.descriptionEn).closest('button')!;
            fireEvent.click(linkedRow);
            expect(onRemove).toHaveBeenCalledWith('r-a1-1');
        });

        it('shows a linked-count badge on a level section with linked descriptors', () => {
            render(<CefrPickerModal {...baseProps} linkedDescriptors={[linkedCefr]} />);
            const a1Header = levelHeader(A1_LEVEL_DESC);
            expect(within(a1Header).getByText('1')).toBeInTheDocument();
        });

        it('filters by skill', () => {
            render(<CefrPickerModal {...baseProps} />);
            fireEvent.click(levelHeader(A1_LEVEL_DESC));
            expect(screen.getByText(linkedCefr.descriptionEn)).toBeInTheDocument();

            const writingBtn = screen.getByRole('button', { name: 'Writing' });
            fireEvent.click(writingBtn);
            expect(screen.queryByText(linkedCefr.descriptionEn)).not.toBeInTheDocument();

            // Click the same skill again to deselect it
            fireEvent.click(writingBtn);
            expect(screen.getByText(linkedCefr.descriptionEn)).toBeInTheDocument();

            // Select again, then reset via "all skills"
            fireEvent.click(writingBtn);
            fireEvent.click(screen.getByRole('button', { name: 'cefr.all_skills' }));
            expect(screen.getByText(linkedCefr.descriptionEn)).toBeInTheDocument();
        });

        it('filters by level', () => {
            render(<CefrPickerModal {...baseProps} />);
            const a1LevelBtn = screen.getAllByRole('button', { name: 'A1' })[0];
            fireEvent.click(a1LevelBtn);
            // B1 section should no longer be present
            expect(screen.queryByText(B1_LEVEL_DESC)).not.toBeInTheDocument();
            expect(screen.getByText(A1_LEVEL_DESC)).toBeInTheDocument();
            // Click again to deselect
            fireEvent.click(a1LevelBtn);
            expect(screen.getByText(B1_LEVEL_DESC)).toBeInTheDocument();
        });

        it('filters via the search box and shows a no-results message', () => {
            render(<CefrPickerModal {...baseProps} />);
            const search = screen.getByPlaceholderText('cefr.search_placeholder');
            fireEvent.change(search, { target: { value: 'familiar names' } });
            fireEvent.click(levelHeader(A1_LEVEL_DESC));
            expect(screen.getByText(linkedCefr.descriptionEn)).toBeInTheDocument();

            fireEvent.change(search, { target: { value: 'zzzznoresultzzzz' } });
            expect(screen.getByText('cefr.no_results')).toBeInTheDocument();
        });

        it('clears the search and resets expansion when switching tabs', () => {
            render(<CefrPickerModal {...baseProps} />);
            const search = screen.getByPlaceholderText('cefr.search_placeholder');
            fireEvent.change(search, { target: { value: 'familiar' } });
            fireEvent.click(screen.getByText('IB'));
            fireEvent.click(screen.getByText('CEFR / ERK'));
            expect((screen.getByPlaceholderText('cefr.search_placeholder') as HTMLInputElement).value).toBe('');
        });
    });

    describe('IB tab', () => {
        it('lists IB attributes and toggles a descriptor', () => {
            const onAddFramework = vi.fn();
            render(<CefrPickerModal {...baseProps} onAddFramework={onAddFramework} />);
            fireEvent.click(screen.getByText('IB'));

            const inquirersHeader = screen.getByRole('button', { name: /Inquirers/i });
            fireEvent.click(inquirersHeader);

            const row = screen
                .getByText('Nurtures curiosity and asks meaningful questions to deepen understanding.')
                .closest('button')!;
            fireEvent.click(row);
            expect(onAddFramework).toHaveBeenCalledWith(
                expect.objectContaining({ descriptorId: 'ib-inq-1', framework: 'ib', categoryId: 'inquirers' })
            );
        });

        it('removes an already-linked IB descriptor', () => {
            const onRemoveFramework = vi.fn();
            render(
                <CefrPickerModal
                    {...baseProps}
                    linkedFrameworkDescriptors={[
                        {
                            descriptorId: 'ib-inq-1',
                            framework: 'ib',
                            categoryId: 'inquirers',
                            categoryLabelEn: 'Inquirers',
                            categoryLabelNl: 'NL',
                            categoryColor: '#000',
                            descriptionEn: 'Nurtures curiosity.',
                            descriptionNl: 'NL',
                        },
                    ]}
                    onRemoveFramework={onRemoveFramework}
                />
            );
            fireEvent.click(screen.getByText('IB'));
            const inquirersHeader = screen.getByRole('button', { name: /Inquirers/i });
            expect(within(inquirersHeader).getByText('1')).toBeInTheDocument();
            fireEvent.click(inquirersHeader);
            const row = screen
                .getByText('Nurtures curiosity and asks meaningful questions to deepen understanding.')
                .closest('button')!;
            fireEvent.click(row);
            expect(onRemoveFramework).toHaveBeenCalledWith('ib-inq-1');
        });

        it('shows a no-results message when the search matches nothing in the IB tab', () => {
            render(<CefrPickerModal {...baseProps} />);
            fireEvent.click(screen.getByText('IB'));
            fireEvent.change(screen.getByPlaceholderText('cefr.search_placeholder'), {
                target: { value: 'zzzznoresultzzzz' },
            });
            expect(screen.getByText('cefr.no_results')).toBeInTheDocument();
        });

        it('filters IB descriptors by search text', () => {
            render(<CefrPickerModal {...baseProps} />);
            fireEvent.click(screen.getByText('IB'));
            fireEvent.change(screen.getByPlaceholderText('cefr.search_placeholder'), {
                target: { value: 'curiosity' },
            });
            const inquirersHeader = screen.getByRole('button', { name: /Inquirers/i });
            fireEvent.click(inquirersHeader);
            expect(
                screen.getByText('Nurtures curiosity and asks meaningful questions to deepen understanding.')
            ).toBeInTheDocument();
        });
    });

    describe("Bloom's tab", () => {
        it('lists Bloom levels and toggles a descriptor', () => {
            const onAddFramework = vi.fn();
            render(<CefrPickerModal {...baseProps} onAddFramework={onAddFramework} />);
            fireEvent.click(screen.getByText("Bloom's"));

            const rememberHeader = screen.getByRole('button', { name: /1\. Remember/i });
            fireEvent.click(rememberHeader);

            const buttons = screen.getAllByRole('button');
            const descriptorRow = buttons.find(
                (b) => b.textContent?.includes("Bloom's — Remember") && b !== rememberHeader
            );
            expect(descriptorRow).toBeTruthy();
            fireEvent.click(descriptorRow!);
            expect(onAddFramework).toHaveBeenCalledWith(
                expect.objectContaining({ framework: 'blooms', categoryId: 'remember' })
            );
        });

        it('shows a no-results message when the search matches nothing in the Bloom tab', () => {
            render(<CefrPickerModal {...baseProps} />);
            fireEvent.click(screen.getByText("Bloom's"));
            fireEvent.change(screen.getByPlaceholderText('cefr.search_placeholder'), {
                target: { value: 'zzzznoresultzzzz' },
            });
            expect(screen.getByText('cefr.no_results')).toBeInTheDocument();
        });

        it('removes an already linked Bloom descriptor', () => {
            const onRemoveFramework = vi.fn();
            render(
                <CefrPickerModal
                    {...baseProps}
                    linkedFrameworkDescriptors={[
                        {
                            descriptorId: 'bl-rem-1',
                            framework: 'blooms',
                            categoryId: 'remember',
                            categoryLabelEn: 'Remember',
                            categoryLabelNl: 'Onthouden',
                            categoryColor: '#ef4444',
                            descriptionEn: 'Can recall key terms, facts, and definitions from memory.',
                            descriptionNl: 'NL',
                        },
                    ]}
                    onRemoveFramework={onRemoveFramework}
                />
            );
            fireEvent.click(screen.getByText("Bloom's"));
            const rememberHeader = screen.getByRole('button', { name: /1\. Remember/i });
            expect(within(rememberHeader).getByText('1')).toBeInTheDocument();
            fireEvent.click(rememberHeader);
            const row = screen
                .getByText('Can recall key terms, facts, and definitions from memory.')
                .closest('button')!;
            fireEvent.click(row);
            expect(onRemoveFramework).toHaveBeenCalledWith('bl-rem-1');
        });
    });
    describe('SLO tab', () => {
        function openSloTab(props: Partial<typeof baseProps> = {}) {
            render(<CefrPickerModal {...baseProps} {...props} />);
            fireEvent.click(screen.getByText('SLO'));
        }

        it('lists primary and secondary kerndoelen and links a goal with its code', () => {
            const onAddFramework = vi.fn();
            openSloTab({ onAddFramework });
            expect(screen.getByText('Primary · Core goal 34')).toBeInTheDocument();
            expect(screen.getByText('Secondary · Core goal 34')).toBeInTheDocument();

            fireEvent.click(levelHeader('Secondary · Core goal 35'));
            fireEvent.click(screen.getByText(/^35D — /));

            expect(onAddFramework).toHaveBeenCalledWith(
                expect.objectContaining({
                    descriptorId: 'slo-vo-35d',
                    framework: 'slo',
                    categoryId: 'slo-vo-35',
                    descriptionEn: expect.stringMatching(/^35D — The pupil writes in English/),
                })
            );
        });

        it('filters by phase', () => {
            openSloTab();
            fireEvent.click(screen.getByText('framework.slo_phase_vo'));
            expect(screen.queryByText('Primary · Core goal 33')).not.toBeInTheDocument();
            expect(screen.getByText('Secondary · Core goal 36')).toBeInTheDocument();

            fireEvent.click(screen.getByText('framework.slo_phase_po'));
            expect(screen.getByText('Primary · Core goal 33')).toBeInTheDocument();
            expect(screen.queryByText('Secondary · Core goal 36')).not.toBeInTheDocument();

            fireEvent.click(screen.getByText('framework.slo_phase_all'));
            expect(screen.getByText('Secondary · Core goal 36')).toBeInTheDocument();
        });

        it('finds a goal by its code and says when nothing matches', () => {
            openSloTab();
            fireEvent.change(screen.getByPlaceholderText('cefr.search_placeholder'), { target: { value: '36c' } });
            expect(screen.getByText('Secondary · Core goal 36')).toBeInTheDocument();
            expect(screen.queryByText('Secondary · Core goal 35')).not.toBeInTheDocument();

            fireEvent.change(screen.getByPlaceholderText('cefr.search_placeholder'), { target: { value: 'zzzz' } });
            expect(screen.getByText('cefr.no_results')).toBeInTheDocument();
        });

        it('removes an already linked goal and shows Dutch text in Dutch', () => {
            mockLang = 'nl';
            const onRemoveFramework = vi.fn();
            openSloTab({
                onRemoveFramework,
                linkedFrameworkDescriptors: [
                    {
                        descriptorId: 'slo-po-33a',
                        framework: 'slo',
                        categoryId: 'slo-po-33',
                        categoryLabelEn: 'Primary · Core goal 33',
                        categoryLabelNl: 'PO · Kerndoel 33',
                        categoryColor: '#000',
                        descriptionEn: '33A',
                        descriptionNl: '33A',
                    },
                ],
            });
            fireEvent.click(levelHeader('PO · Kerndoel 33'));
            fireEvent.click(screen.getByText(/^33A — De leerling toont begrip/));
            expect(onRemoveFramework).toHaveBeenCalledWith('slo-po-33a');
        });
    });
});

describe('CefrPickerModal grammar tab', () => {
    const onAddFramework = vi.fn();

    const onRemoveFramework = vi.fn();

    const onClose = vi.fn();

    const baseProps = {
        linkedDescriptors: [] as LinkedCefrDescriptor[],
        onAdd: vi.fn(),
        onRemove: vi.fn(),
        linkedFrameworkDescriptors: [] as LinkedFrameworkDescriptor[],
        onAddFramework,
        onRemoveFramework,
        onClose,
    };

    function openGrammarTab() {
        fireEvent.click(screen.getByText('framework.grammar_short'));
    }

    beforeEach(() => {
        vi.clearAllMocks();
        mockLang = 'en';
    });

    it('renders the grammar level filter and category sections', () => {
        render(<CefrPickerModal {...baseProps} />);
        openGrammarTab();
        expect(screen.getByText('cefr.all_levels')).toBeInTheDocument();
        // Level buttons A1..C2 plus all-levels
        expect(
            screen.getAllByRole('button').filter((b) => /^(A1|A2|B1|B2|C1|C2)$/.test(b.textContent ?? ''))
        ).toHaveLength(6);
        // Categories with matching items render, header collapsed by default
        expect(screen.getByText('Present Simple')).toBeInTheDocument();
    });

    it('filters grammar items by level and clears the level filter', () => {
        render(<CefrPickerModal {...baseProps} />);
        openGrammarTab();
        fireEvent.click(screen.getByText('A2'));
        // A2 selection is reflected in the button class
        expect(screen.getByText('A2')).toHaveClass('btn-primary');
        // Some A1-only items disappear from the visible list
        expect(screen.queryByText('Affirmative (I work, she works)')).not.toBeInTheDocument();
        // Clicking the same level again clears the selection
        fireEvent.click(screen.getByText('A2'));
        expect(screen.getByText('A2')).toHaveClass('btn-ghost');
        fireEvent.click(screen.getByText('A2'));
        fireEvent.click(screen.getByText('cefr.all_levels'));
        expect(screen.getByText('cefr.all_levels')).toHaveClass('btn-primary');
    });

    it('expands a category and adds a grammar descriptor', () => {
        render(<CefrPickerModal {...baseProps} />);
        openGrammarTab();
        fireEvent.click(screen.getByText('Present Simple'));
        fireEvent.click(screen.getByText('Affirmative (I work, she works)'));
        expect(onAddFramework).toHaveBeenCalledWith(
            expect.objectContaining({
                descriptorId: 'gr-present-simple-affirmative',
                framework: 'grammar',
                categoryId: 'present-simple',
                categoryLabelEn: 'Present Simple',
                level: 'A1',
            })
        );
    });

    it('removes an already-linked grammar descriptor', () => {
        render(
            <CefrPickerModal
                {...baseProps}
                linkedFrameworkDescriptors={[
                    {
                        descriptorId: 'gr-present-simple-affirmative',
                        framework: 'grammar',
                        categoryId: 'present-simple',
                        categoryLabelEn: 'Present Simple',
                        categoryLabelNl: 'Tegenwoordige tijd (Present Simple)',
                        categoryColor: '#3b82f6',
                        descriptionEn: 'Affirmative (I work, she works)',
                        descriptionNl: 'Bevestigend (I work, she works)',
                        level: 'A1',
                    },
                ]}
            />
        );
        openGrammarTab();
        fireEvent.click(screen.getByText('Present Simple'));
        fireEvent.click(screen.getByText('Affirmative (I work, she works)'));
        expect(onRemoveFramework).toHaveBeenCalledWith('gr-present-simple-affirmative');
    });

    it('shows a linked-count badge on a category with linked grammar items', () => {
        render(
            <CefrPickerModal
                {...baseProps}
                linkedFrameworkDescriptors={[
                    {
                        descriptorId: 'gr-present-simple-affirmative',
                        framework: 'grammar',
                        categoryId: 'present-simple',
                        categoryLabelEn: 'Present Simple',
                        categoryLabelNl: 'Tegenwoordige tijd (Present Simple)',
                        categoryColor: '#3b82f6',
                        descriptionEn: 'Affirmative (I work, she works)',
                        descriptionNl: 'Bevestigend (I work, she works)',
                        level: 'A1',
                    },
                ]}
            />
        );
        openGrammarTab();
        expect(screen.getAllByText('1').length).toBeGreaterThan(0);
    });

    it('filters grammar items by search text', () => {
        render(<CefrPickerModal {...baseProps} />);
        openGrammarTab();
        fireEvent.click(screen.getByText('Present Simple'));
        expect(screen.getByText('Affirmative (I work, she works)')).toBeInTheDocument();
        fireEvent.change(screen.getByPlaceholderText('cefr.search_placeholder'), {
            target: { value: 'negative' },
        });
        expect(screen.queryByText('Affirmative (I work, she works)')).not.toBeInTheDocument();
        fireEvent.change(screen.getByPlaceholderText('cefr.search_placeholder'), {
            target: { value: '' },
        });
        expect(screen.getByText('Affirmative (I work, she works)')).toBeInTheDocument();
    });

    it('shows the no-results empty state when nothing matches in the grammar tab', () => {
        render(<CefrPickerModal {...baseProps} />);
        openGrammarTab();
        fireEvent.change(screen.getByPlaceholderText('cefr.search_placeholder'), {
            target: { value: 'zzzz-no-match' },
        });
        expect(screen.getByText('cefr.no_results')).toBeInTheDocument();
    });

    it('renders Dutch category and item labels when the language is Dutch', () => {
        mockLang = 'nl-NL';
        render(<CefrPickerModal {...baseProps} />);
        openGrammarTab();
        expect(screen.getByText('Tegenwoordige tijd (Present Simple)')).toBeInTheDocument();
        fireEvent.click(screen.getByText('Tegenwoordige tijd (Present Simple)'));
        expect(screen.getByText('Bevestigend (I work, she works)')).toBeInTheDocument();
        // Search matching runs the Dutch label path inside `matches`
        fireEvent.change(screen.getByPlaceholderText('cefr.search_placeholder'), {
            target: { value: 'bevestigend' },
        });
        expect(screen.getByText('Bevestigend (I work, she works)')).toBeInTheDocument();
    });
});
