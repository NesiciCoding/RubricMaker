import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TestQuestion } from '../../../types';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, params?: Record<string, unknown>) => (params ? `${key} ${JSON.stringify(params)}` : key),
        i18n: { language: 'en' },
    }),
}));

import DictoglossAnswer from '../DictoglossAnswer';
import DictoglossResult from '../DictoglossResult';
import QuestionStimulus from '../QuestionStimulus';

const question: TestQuestion = {
    id: 'dg',
    type: 'dictogloss',
    prompt: 'Listen, take notes, then write.',
    points: 2,
    spokenText: 'It rained all weekend.',
    markingPoints: [
        { id: 'rain', accept: ['rained'] },
        { id: 'weekend', accept: ['weekend'] },
    ],
};

afterEach(() => vi.useRealTimers());

describe('DictoglossAnswer', () => {
    it('keeps the notes, and moves to writing only after a confirmation', () => {
        const onChange = vi.fn();
        const onStartWriting = vi.fn();
        const { rerender } = render(
            <DictoglossAnswer question={question} value="" onChange={onChange} onStartWriting={onStartWriting} />
        );
        fireEvent.change(screen.getByLabelText('tests.taking.dictogloss_notes_label'), {
            target: { value: 'rain weekend' },
        });
        expect(JSON.parse(onChange.mock.lastCall![0])).toEqual({ notes: 'rain weekend', text: '', writing: false });

        const notes = '{"notes":"rain weekend","text":"","writing":false}';
        rerender(
            <DictoglossAnswer question={question} value={notes} onChange={onChange} onStartWriting={onStartWriting} />
        );
        fireEvent.click(screen.getByRole('button', { name: 'tests.taking.dictogloss_start_writing' }));
        fireEvent.click(screen.getByRole('button', { name: 'tests.taking.dictogloss_not_yet' }));
        expect(onStartWriting).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: 'tests.taking.dictogloss_start_writing' }));
        const group = screen.getByRole('group');
        fireEvent.click(group.querySelector('button')!);
        expect(onStartWriting).toHaveBeenCalledTimes(1);
        expect(JSON.parse(onChange.mock.lastCall![0])).toEqual({ notes: 'rain weekend', text: '', writing: true });
    });

    it('hides the notes once writing has started and stores the text beside them', () => {
        const onChange = vi.fn();
        render(
            <DictoglossAnswer
                question={question}
                value='{"notes":"rain weekend","text":"","writing":true}'
                onChange={onChange}
            />
        );
        expect(screen.queryByLabelText('tests.taking.dictogloss_notes_label')).toBeNull();
        expect(screen.queryByText('rain weekend')).toBeNull();
        expect(screen.queryByRole('button', { name: 'tests.taking.dictogloss_start_writing' })).toBeNull();
        fireEvent.change(screen.getByLabelText('tests.taking.dictogloss_text_label'), {
            target: { value: 'It rained.' },
        });
        expect(JSON.parse(onChange.mock.lastCall![0])).toEqual({
            notes: 'rain weekend',
            text: 'It rained.',
            writing: true,
        });
    });

    it('moves on by itself when the notes time runs out', () => {
        vi.useFakeTimers();
        const onChange = vi.fn();
        const onStartWriting = vi.fn();
        render(
            <DictoglossAnswer
                question={{ ...question, dictoglossNotesSeconds: 30 }}
                value=""
                onChange={onChange}
                code="timer-test"
                onStartWriting={onStartWriting}
            />
        );
        expect(screen.getByRole('timer').textContent).toContain('0:30');
        act(() => {
            vi.advanceTimersByTime(10_000);
        });
        expect(screen.getByRole('timer').textContent).toContain('0:20');
        act(() => {
            vi.advanceTimersByTime(21_000);
        });
        expect(onStartWriting).toHaveBeenCalled();
        expect(JSON.parse(onChange.mock.lastCall![0]).writing).toBe(true);
    });
});

describe('DictoglossResult', () => {
    it('shows the notes beside the text and the points found in it', () => {
        render(
            <DictoglossResult
                question={question}
                response='{"notes":"rain weekend","text":"It rained all weekend.","writing":true}'
            />
        );
        expect(screen.getByRole('region', { name: 'tests.results.dictogloss_notes' }).textContent).toContain(
            'rain weekend'
        );
        const text = screen.getByRole('region', { name: 'tests.results.dictogloss_text' });
        expect(text.textContent).toContain('rained');
        expect(text.textContent).toContain('weekend');
    });

    it('says when nothing was written', () => {
        render(<DictoglossResult question={question} response='{"notes":"","text":" ","writing":true}' />);
        expect(screen.getByText('tests.results.no_response')).toBeInTheDocument();
        expect(screen.getByText('—')).toBeInTheDocument();
    });
});

describe('QuestionStimulus', () => {
    it('leaves the audio out while hidden', () => {
        const recorded = { ...question, audioUrl: 'https://example.com/text.mp3' };
        const { container, rerender } = render(<QuestionStimulus question={recorded} />);
        expect(container.querySelector('button, audio')).not.toBeNull();
        rerender(<QuestionStimulus question={recorded} hideAudio />);
        expect(container.querySelector('button, audio')).toBeNull();
    });
});
