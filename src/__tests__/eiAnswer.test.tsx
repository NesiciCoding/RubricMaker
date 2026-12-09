import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../i18n';
import type { TestQuestion } from '../types';
import EiAnswer from '../components/Tests/EiAnswer';
import { parseEiRecordings } from '../../supabase/functions/_shared/testScoring';

const recorder = {
    status: 'idle',
    recordingKey: null,
    error: null,
    start: vi.fn(async () => true),
    stop: vi.fn(async () => ({ blob: new Blob(['x'], { type: 'audio/webm' }), mimeType: 'audio/webm' })),
};
const tts = {
    status: 'idle',
    charIndex: 0,
    totalChars: 0,
    speak: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    stop: vi.fn(),
};
vi.mock('../hooks/useMediaRecorder', () => ({ useMediaRecorder: () => recorder }));
vi.mock('../hooks/useTTS', () => ({ useTTS: () => tts }));
vi.mock('../utils/fileToDataUrl', () => ({ fileToDataUrl: async () => 'data:audio/webm;base64,AAAA' }));

const question: TestQuestion = {
    id: 'ei',
    type: 'elicited-imitation',
    prompt: 'Repeat.',
    points: 4,
    eiSentences: [
        { id: 'a', text: 'I like tea.', syllables: 4 },
        { id: 'b', text: 'She went home.' },
    ],
};

beforeEach(() => {
    vi.useFakeTimers();
    recorder.start.mockClear();
    tts.speak.mockClear();
    tts.status = 'idle';
});
afterEach(() => vi.useRealTimers());

describe('EiAnswer', () => {
    it('never shows the sentence text, only a listen button', () => {
        render(<EiAnswer question={question} value="" onChange={() => {}} />);
        expect(screen.queryByText('I like tea.')).toBeNull();
        expect(screen.getByRole('button', { name: /listen/i })).toBeTruthy();
    });

    it('speaks the sentence once, then records with a visible cue and saves on Done', async () => {
        let value = '';
        const { rerender } = render(<EiAnswer question={question} value={value} onChange={(v) => (value = v)} />);
        fireEvent.click(screen.getByRole('button', { name: /^listen$/i }));
        expect(tts.speak).toHaveBeenCalledWith('I like tea.');
        tts.status = 'speaking';
        rerender(<EiAnswer question={question} value={value} onChange={(v) => (value = v)} />);
        tts.status = 'idle';
        await act(async () => {
            rerender(<EiAnswer question={question} value={value} onChange={(v) => (value = v)} />);
        });
        expect(recorder.start).toHaveBeenCalledTimes(1);
        expect(document.querySelector('[data-ei-cue]')).not.toBeNull();
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /done/i }));
        });
        expect(Object.keys(parseEiRecordings(value))).toEqual(['a']);
    });

    it('skips an unused blank row but keeps a clip-only one', () => {
        const q = {
            ...question,
            eiSentences: [
                { id: 'a', text: 'I like tea.' },
                { id: 'x', text: '' },
                { id: 'c', text: '', audioUrl: 'https://x/c.mp3' },
            ],
        };
        render(<EiAnswer question={q} value="" onChange={() => {}} />);
        expect(screen.getByText(/1.*2/)).toBeTruthy();
    });

    it('releases the recording flag when it unmounts mid-recording', () => {
        const flag = vi.fn();
        const { unmount } = render(
            <EiAnswer question={question} value="" onChange={() => {}} onRecordingChange={flag} />
        );
        unmount();
        expect(flag).toHaveBeenLastCalledWith(false);
    });

    it('starts only one recording when a clip fails twice and none after unmount', async () => {
        const created: { onended?: () => void; onerror?: () => void; pause: () => void; play: () => Promise<void> }[] =
            [];
        vi.stubGlobal(
            'Audio',
            class {
                onended?: () => void;
                onerror?: () => void;
                pause = vi.fn();
                play = () => Promise.reject(new Error('blocked'));
                constructor() {
                    created.push(this);
                }
            }
        );
        const clipQuestion = { ...question, eiSentences: [{ id: 'a', text: 'x', audioUrl: 'https://x/a.mp3' }] };
        const { unmount } = render(<EiAnswer question={clipQuestion} value="" onChange={() => {}} />);
        fireEvent.click(screen.getByRole('button', { name: /^listen$/i }));
        await act(async () => {
            created[0].onerror?.();
            await Promise.resolve();
        });
        expect(recorder.start).toHaveBeenCalledTimes(1);
        unmount();
        recorder.start.mockClear();
        await act(async () => {
            created[0].onended?.();
        });
        expect(recorder.start).not.toHaveBeenCalled();
        vi.unstubAllGlobals();
    });

    it('moves to the next sentence once one has a recording and ends when all do', () => {
        const rec = { dataUri: 'data:audio/webm;base64,AAAA', mimeType: 'audio/webm', durationSec: 2 };
        const { rerender } = render(
            <EiAnswer question={question} value={JSON.stringify({ a: rec })} onChange={() => {}} />
        );
        expect(screen.getByText(/2/)).toBeTruthy();
        rerender(<EiAnswer question={question} value={JSON.stringify({ a: rec, b: rec })} onChange={() => {}} />);
        expect(document.querySelector('[data-ei-phase="done"]')).not.toBeNull();
    });

    it('stops by itself when the time is up', async () => {
        const onChange = vi.fn();
        const { rerender } = render(<EiAnswer question={question} value="" onChange={onChange} />);
        fireEvent.click(screen.getByRole('button', { name: /^listen$/i }));
        tts.status = 'speaking';
        rerender(<EiAnswer question={question} value="" onChange={onChange} />);
        tts.status = 'idle';
        await act(async () => {
            rerender(<EiAnswer question={question} value="" onChange={onChange} />);
        });
        await act(async () => {
            await vi.advanceTimersByTimeAsync(6000);
        });
        expect(recorder.stop).toHaveBeenCalled();
        expect(onChange).toHaveBeenCalled();
    });
});
