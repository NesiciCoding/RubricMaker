import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import ProofMarkSummaryCard from '../ProofMarkSummaryCard';
import { summarizeMarks } from '../../../utils/markAggregation';
import type { DocumentMark } from '../../../types';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (k: string, o?: { count?: number }) => (o?.count === undefined ? k : `${k}:${o.count}`),
    }),
}));

const mark = (id: string, symbolId: string, status: DocumentMark['status'] = 'noted'): DocumentMark => ({
    id,
    attachmentId: 'a',
    authorId: 't',
    symbolId,
    anchor: { from: 1, to: 2 },
    status,
    createdAt: '2026-01-01',
});

describe('ProofMarkSummaryCard', () => {
    it('renders nothing when there are no marks', () => {
        const { container } = render(<ProofMarkSummaryCard summary={summarizeMarks([])} scope="student" />);
        expect(container).toBeEmptyDOMElement();
    });

    it('lists each symbol with its plain-language label, count and accepted count', () => {
        const summary = summarizeMarks([mark('1', 'sp'), mark('2', 'sp', 'accepted'), mark('3', 'del')]);
        render(<ProofMarkSummaryCard summary={summary} scope="class" />);
        const rows = within(screen.getByTestId('proof-mark-summary-class')).getAllByRole('row').slice(1);
        expect(rows).toHaveLength(2);
        expect(rows[0]).toHaveTextContent('proofMarks.sp.label');
        expect(rows[0]).toHaveTextContent('2');
        expect(rows[0]).toHaveTextContent('1');
        expect(screen.getByText('proofMarks.summary.title_class')).toBeInTheDocument();
    });
});
