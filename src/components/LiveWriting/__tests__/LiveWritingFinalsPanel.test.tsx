import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import LiveWritingFinalsPanel from '../LiveWritingFinalsPanel';
import type { LiveWritingFinalText } from '../../../types';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: Record<string, unknown>) =>
            opts ? `${key.replace('liveWriting.', '')}:${JSON.stringify(opts)}` : key.replace('liveWriting.', ''),
        i18n: { language: 'en' },
    }),
}));

function text(overrides: Partial<LiveWritingFinalText>): LiveWritingFinalText {
    return {
        participantId: 'p1',
        studentId: 'stu1',
        displayName: 'Alice Jansen',
        contentHtml: '<p>My first sentence. My second sentence is longer.</p>',
        wordCount: 9,
        votesReceived: 1,
        hidden: false,
        handedInAt: '2026-01-01T10:00:00Z',
        ...overrides,
    };
}

const alice = text({ cefrEstimate: 'B1', selfRating: 'happy', selfNote: 'Proud of it' });
const bram = text({
    participantId: 'p2',
    studentId: 'stu2',
    displayName: 'Bram de Vries',
    contentHtml: '<p>Short.</p>',
    wordCount: 1,
    votesReceived: 3,
    gradingSubmissionId: 'sub-2',
});
const chloe = text({
    participantId: 'p3',
    studentId: 'stu3',
    displayName: 'Chloe',
    handedInAt: undefined,
    wordCount: 0,
    votesReceived: 0,
});

function renderPanel(overrides: Partial<React.ComponentProps<typeof LiveWritingFinalsPanel>> = {}) {
    const props: React.ComponentProps<typeof LiveWritingFinalsPanel> = {
        roundIndex: 1,
        roundCount: 2,
        status: 'finals',
        texts: [alice, bram, chloe],
        rubrics: [{ id: 'r1', name: 'Essay rubric' }],
        rubricId: 'r1',
        busy: false,
        failed: false,
        sendingParticipantIds: new Set(),
        sendingAll: false,
        onRubricChange: vi.fn(),
        onToggleHidden: vi.fn(),
        onReplace: vi.fn(),
        onSendToGrading: vi.fn(),
        onUnsendFromGrading: vi.fn(),
        onSendAllToGrading: vi.fn(),
        onAnotherRound: vi.fn(),
        ...overrides,
    };
    render(
        <MemoryRouter>
            <LiveWritingFinalsPanel {...props} />
        </MemoryRouter>
    );
    return props;
}

const card = (label: string) => screen.getByRole('article', { name: label });

describe('LiveWritingFinalsPanel', () => {
    afterEach(() => vi.restoreAllMocks());

    it('shows one card per handed-in text: label, votes, CEFR, excerpt, stats and self-check', () => {
        renderPanel();
        // Bram has the most votes, so the gallery starts with him; Chloe never handed in.
        expect(screen.getAllByTestId('live-final-card')).toHaveLength(2);
        const first = card('finals_text_label:{"number":1}');
        expect(within(first).getByText('finals_vote_count:{"count":1}')).toBeInTheDocument();
        expect(within(first).getByText('B1')).toBeInTheDocument();
        expect(within(first).getByText('My first sentence. My second sentence is longer.')).toBeInTheDocument();
        expect(within(first).getByText('finals_card_stats:{"words":9,"sentences":2}')).toBeInTheDocument();
        expect(within(first).getByText('finals_card_avg:{"avg":4}')).toBeInTheDocument();
        expect(
            within(first).getByText('finals_self_check_value:{"rating":"student_selfcheck_happy"}')
        ).toBeInTheDocument();
        expect(within(first).getByText('“Proud of it”')).toBeInTheDocument();
        expect(within(card('finals_text_label:{"number":2}')).getByText('finals_self_check_none')).toBeInTheDocument();
    });

    it('sends an unsent text and offers Unsend for a sent one', () => {
        const props = renderPanel();
        const unsent = card('finals_text_label:{"number":1}');
        expect(within(unsent).getByText('finals_not_sent')).toBeInTheDocument();
        fireEvent.click(within(unsent).getByRole('button', { name: 'finals_send' }));
        expect(props.onSendToGrading).toHaveBeenCalledWith(alice);

        const sent = card('finals_text_label:{"number":2}');
        expect(within(sent).getByText('finals_sent')).toBeInTheDocument();
        expect(within(sent).queryByRole('button', { name: 'finals_send' })).not.toBeInTheDocument();
        fireEvent.click(within(sent).getByRole('button', { name: 'finals_unsend' }));
        expect(props.onUnsendFromGrading).toHaveBeenCalledWith(bram);
    });

    it('shows a text on its way to grading as sending', () => {
        renderPanel({ sendingParticipantIds: new Set(['p1']) });
        const sending = card('finals_text_label:{"number":1}');
        expect(within(sending).getByText('finals_sending')).toBeInTheDocument();
        expect(within(sending).getByRole('button', { name: 'finals_send' })).toBeDisabled();
    });

    it('disables sending until a rubric is chosen', () => {
        renderPanel({ rubricId: '' });
        expect(
            within(card('finals_text_label:{"number":1}')).getByRole('button', { name: 'finals_send' })
        ).toBeDisabled();
        expect(screen.getByText('finals_rubric_required')).toBeInTheDocument();
    });

    it('names the card actions after the card, and wires spotlight, hide and replace', () => {
        const props = renderPanel();
        const first = card('finals_text_label:{"number":1}');
        const hide = within(first).getByRole('button', { name: 'finals_hide' });
        expect(hide).toHaveAccessibleDescription('finals_text_label:{"number":1}');
        fireEvent.click(hide);
        expect(props.onToggleHidden).toHaveBeenCalledWith(alice);

        fireEvent.click(within(first).getByRole('button', { name: 'finals_spotlight' }));
        expect(screen.getByRole('dialog')).toHaveTextContent(
            'finals_spotlight_stats:{"words":9,"sentences":2,"avg":4,"votes":1}'
        );
        fireEvent.click(screen.getByRole('button', { name: 'finals_close_spotlight' }));

        fireEvent.click(within(first).getByRole('button', { name: 'finals_replace' }));
        fireEvent.click(screen.getByRole('button', { name: 'finals_replace_save' }));
        expect(props.onReplace).toHaveBeenCalledWith(alice, 'My first sentence. My second sentence is longer.');
    });

    it('keeps names out of the table until they are revealed', () => {
        renderPanel();
        const table = screen.getByRole('table', { name: 'finals_table_title' });
        expect(within(table).queryByText('Alice Jansen')).not.toBeInTheDocument();
        expect(within(table).queryByRole('link')).not.toBeInTheDocument();
        expect(within(table).getByRole('rowheader', { name: 'finals_text_label:{"number":3}' })).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'finals_reveal_names' }));
        expect(within(table).getByRole('link', { name: 'Alice Jansen' })).toHaveAttribute('href', '/students/stu1');
        expect(card('Alice Jansen')).toBeInTheDocument();
    });

    it('groups the table columns and sorts by any of them', () => {
        renderPanel();
        const table = screen.getByRole('table', { name: 'finals_table_title' });
        expect(
            within(table)
                .getAllByRole('columnheader')
                .filter((th) => th.getAttribute('scope') === 'colgroup')
                .map((th) => th.textContent)
        ).toEqual(['finals_group_writing', 'finals_group_engagement', 'finals_group_grading']);

        const rowOrder = () =>
            within(table)
                .getAllByRole('rowheader')
                .map((th) => th.textContent);
        expect(rowOrder()).toEqual([
            'finals_text_label:{"number":1}',
            'finals_text_label:{"number":2}',
            'finals_text_label:{"number":3}',
        ]);

        const votes = within(table).getByRole('button', { name: 'finals_votes' });
        fireEvent.click(votes);
        expect(votes.closest('th')).toHaveAttribute('aria-sort', 'descending');
        expect(rowOrder()[0]).toBe('finals_text_label:{"number":2}');
        fireEvent.click(votes);
        expect(votes.closest('th')).toHaveAttribute('aria-sort', 'ascending');
        expect(rowOrder()[0]).toBe('finals_text_label:{"number":3}');
    });

    it('shows a task-shaped skeleton while the first fetch runs, not the empty message', () => {
        renderPanel({ texts: [], loading: true });
        expect(screen.getByTestId('live-finals-skeleton')).toBeInTheDocument();
        expect(screen.getByRole('status')).toHaveTextContent('finals_loading');
        expect(screen.queryByText('finals_empty')).not.toBeInTheDocument();
    });

    it('says the round has no texts once loading is done', () => {
        renderPanel({ texts: [], loading: false });
        expect(screen.queryByTestId('live-finals-skeleton')).not.toBeInTheDocument();
        expect(screen.getByText('finals_empty')).toBeInTheDocument();
    });

    it('lists hidden texts separately and can bring one back', () => {
        const props = renderPanel({ texts: [alice, { ...bram, hidden: true }] });
        expect(screen.getAllByTestId('live-final-card')).toHaveLength(1);
        fireEvent.click(screen.getByRole('button', { name: 'finals_show_hidden:{"count":1}' }));
        fireEvent.click(screen.getByRole('button', { name: 'finals_unhide' }));
        expect(props.onToggleHidden).toHaveBeenCalledWith({ ...bram, hidden: true });
    });

    it('keeps the CSV columns unchanged', async () => {
        let csv: Blob | undefined;
        vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
            csv = blob as Blob;
            return 'blob:csv';
        });
        vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
        vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
        renderPanel();
        fireEvent.click(screen.getByRole('button', { name: 'finals_csv' }));
        const [header, first] = (await csv!.text()).replace(/^\uFEFF/, '').split('\r\n');
        expect(header).toBe(
            [
                'finals_student',
                'finals_student_id',
                'finals_words',
                'finals_votes',
                'finals_self_check',
                'finals_self_note',
                'finals_cefr',
                'finals_hidden',
                'finals_handed_in',
                'finals_grading_status',
            ]
                .map((cell) => `"${cell}"`)
                .join(',')
        );
        expect(first.startsWith('"Alice Jansen","stu1","9","1"')).toBe(true);
    });
});
