import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import LiveDraftPanel from '../LiveDraftPanel';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: string | Record<string, unknown>) => {
            if (typeof opts === 'string') return opts;
            if (opts && typeof opts === 'object') return `${key}:${JSON.stringify(opts)}`;
            return key;
        },
        i18n: { language: 'en' },
    }),
}));

vi.mock('../PresenceBadge', () => ({
    default: () => React.createElement('span', { 'data-testid': 'presence-badge' }),
}));

describe('LiveDraftPanel', () => {
    it('renders the student display name', () => {
        render(<LiveDraftPanel displayName="Alice" presence="active" />);
        expect(screen.getByText('Alice')).toBeInTheDocument();
        expect(screen.getByTestId('presence-badge')).toBeInTheDocument();
    });

    it('shows word count when provided', () => {
        render(<LiveDraftPanel displayName="Bob" presence="active" wordCount={42} />);
        expect(screen.getByText(/tests.monitor.draft.word_count/)).toBeInTheDocument();
    });

    it('shows last activity time when provided', () => {
        render(<LiveDraftPanel displayName="Carol" presence="active" lastActivityAt="2024-01-15T10:30:00Z" />);
        expect(screen.getByText(/tests.monitor.draft.last_activity/)).toBeInTheDocument();
    });

    it('shows toggle button when draftText is provided', () => {
        render(<LiveDraftPanel displayName="Dave" presence="active" draftText="Some draft..." />);
        expect(screen.getByLabelText('tests.monitor.draft.toggle_preview')).toBeInTheDocument();
    });

    it('expands to show draft text on toggle click', () => {
        render(<LiveDraftPanel displayName="Eve" presence="active" draftText="Hello world" />);
        fireEvent.click(screen.getByLabelText('tests.monitor.draft.toggle_preview'));
        expect(screen.getByText('Hello world')).toBeInTheDocument();
    });

    it('shows empty draft message when draftText is empty string', () => {
        render(<LiveDraftPanel displayName="Frank" presence="active" draftText="" />);
        fireEvent.click(screen.getByLabelText('tests.monitor.draft.toggle_preview'));
        expect(screen.getByText('tests.monitor.draft.empty')).toBeInTheDocument();
    });
});
