import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ReadingMark, TestQuestion } from '../../../types';
import { encodeAudioResponse } from '../../../utils/audioResponseCode';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, params?: Record<string, unknown>) => (params ? `${key} ${JSON.stringify(params)}` : key),
        i18n: { language: 'en' },
    }),
}));

import ReadAloudMarker from '../ReadAloudMarker';

const question: TestQuestion = {
    id: 'q',
    type: 'read-aloud',
    prompt: 'Read the text aloud.',
    points: 2,
    readAloudPassage: 'Sam walks his dog to the park before school starts.',
};
const response = encodeAudioResponse({ dataUri: 'data:audio/webm;base64,AA', mimeType: 'audio/webm', durationSec: 30 });

const word = (index: number) => document.querySelector(`[data-word-index="${index}"]`) as HTMLButtonElement;
const measure = (label: string) => screen.getByText(label).nextElementSibling?.textContent;

describe('ReadAloudMarker', () => {
    it('marks the selected word with a letter key and moves with the arrow keys', () => {
        const onChange = vi.fn();
        render(<ReadAloudMarker question={question} response={response} marks={[]} onChange={onChange} />);
        expect(word(0).tabIndex).toBe(0);
        fireEvent.keyDown(word(0), { key: 'ArrowRight' });
        expect(document.activeElement).toBe(word(1));
        expect(word(1).tabIndex).toBe(0);
        fireEvent.keyDown(word(1), { key: 's' });
        expect(onChange).toHaveBeenLastCalledWith([{ wordIndex: 1, code: 'sub' }], undefined);
        fireEvent.keyDown(word(1), { key: 'End' });
        expect(document.activeElement).toBe(word(9));
        fireEvent.keyDown(word(9), { key: 'Home' });
        expect(document.activeElement).toBe(word(0));
        fireEvent.keyDown(word(0), { key: 'ArrowLeft' });
        expect(document.activeElement).toBe(word(0));
    });

    it('records where the student stopped, and the last word means the whole passage', () => {
        const onChange = vi.fn();
        render(<ReadAloudMarker question={question} response={response} marks={[]} onChange={onChange} />);
        fireEvent.click(word(4));
        fireEvent.keyDown(word(4), { key: 'e' });
        expect(onChange).toHaveBeenLastCalledWith([], 4);
        fireEvent.click(word(9));
        fireEvent.click(screen.getByRole('button', { name: /tests.read_aloud.code_stop/ }));
        expect(onChange).toHaveBeenLastCalledWith([], undefined);
    });

    it('leaves modified keys to the browser', () => {
        const onChange = vi.fn();
        render(<ReadAloudMarker question={question} response={response} marks={[]} onChange={onChange} />);
        fireEvent.keyDown(word(0), { key: 's', ctrlKey: true });
        expect(onChange).not.toHaveBeenCalled();
    });

    it('shows the measures and level for the marks, and is read-only without onChange', () => {
        const marks: ReadingMark[] = [
            { wordIndex: 1, code: 'omit' },
            { wordIndex: 2, code: 'self-correct' },
            { wordIndex: 3, code: 'insert' },
        ];
        render(<ReadAloudMarker question={question} response={response} marks={marks} lastWordIndex={7} />);
        expect(screen.queryByRole('toolbar')).toBeNull();
        expect(measure('tests.read_aloud.words_read')).toBe('8');
        expect(measure('tests.read_aloud.errors')).toBe('2');
        expect(measure('tests.read_aloud.self_corrections')).toBe('1');
        expect(measure('tests.read_aloud.accuracy')).toBe('75%');
        expect(measure('tests.read_aloud.wcpm')).toBe('12');
        expect(document.querySelector('[data-reading-level]')?.getAttribute('data-reading-level')).toBe('frustration');
        expect(word(1).getAttribute('aria-label')).toBe('walks (tests.read_aloud.code_omit)');
        expect(word(3).getAttribute('aria-label')).toBe('dog (tests.read_aloud.inserted_after)');
        expect(word(7).getAttribute('aria-label')).toBe('before (tests.read_aloud.stopped_here)');
        fireEvent.keyDown(word(0), { key: 's' });
        expect(document.querySelector('[data-miscue="sub"]')).toBeNull();
    });

    it('says when there is no recording and has no rate then', () => {
        render(<ReadAloudMarker question={question} marks={[]} />);
        expect(screen.getByText('tests.read_aloud.no_recording')).toBeInTheDocument();
        expect(measure('tests.read_aloud.wcpm')).toBe('—');
    });
});
