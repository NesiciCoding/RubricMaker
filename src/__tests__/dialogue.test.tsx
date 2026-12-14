import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import '../i18n';
import type { Test, TestQuestion } from '../types';
import DialogueLayout from '../components/Tests/DialogueLayout';
import StudentQuestionCard from '../components/Tests/StudentQuestionCard';
import { speakableQuestionText } from '../utils/speakableQuestionText';
import { autoScoreResponse } from '@shared/testScoring';
import { DEFAULT_EXAM_EXPORT_OPTIONS } from '../utils/testExamContent';
import { buildExamBookletHtml } from '../utils/testExamExportHtml';
import { defaultDialogue, dialogueBookletLines, importDialogue } from '../utils/dialogue';
import { testQuestionIssues } from '../utils/testQuestionIssues';
import { convertQuestionType } from '../utils/questionTypeConvert';
import { QUICK_START_TEMPLATES } from '../data/templates';

const dialogue = {
    situation: 'You want your neighbour to turn the music down.',
    turns: [
        { id: 't1', speaker: 'Neighbour', text: 'Hi! Did you want something?' },
        { id: 't2', speaker: 'You', isGap: true },
    ],
};
const mc: TestQuestion = {
    id: 'q',
    type: 'multiple-choice',
    prompt: '<p>Choose the best reply.</p>',
    points: 1,
    dialogue,
    options: [
        { id: 'a', text: 'Turn it down!', isCorrect: false, feedback: 'Too blunt.' },
        { id: 'b', text: 'Would you mind turning it down a little?', isCorrect: true },
    ],
};

describe('DialogueLayout', () => {
    it('lists the turns with the speaker first and a visible blank for the gap', () => {
        render(<DialogueLayout dialogue={dialogue} />);
        const items = within(screen.getByRole('list')).getAllByRole('listitem');
        expect(items).toHaveLength(2);
        expect(items[0].textContent).toContain('Neighbour:');
        expect(items[0].textContent).toContain('Hi! Did you want something?');
        expect(items[1].querySelector('[data-dialogue-gap]')).not.toBeNull();
        expect(screen.getByText(dialogue.situation)).toBeTruthy();
    });

    it('shows on the student card for multiple choice and open without changing the scorer', () => {
        render(<StudentQuestionCard question={mc} index={0} total={1} value="" onChange={() => {}} code="" />);
        expect(document.querySelector('[data-dialogue]')).not.toBeNull();
        expect(autoScoreResponse(mc, 'b')).toBe(1);
        expect(autoScoreResponse(mc, 'a')).toBe(0);
        const open: TestQuestion = { ...mc, type: 'open', options: undefined };
        render(<StudentQuestionCard question={open} index={0} total={1} value="" onChange={() => {}} code="" />);
        expect(document.querySelectorAll('[data-dialogue]').length).toBe(2);
    });
});

describe('dialogue helpers', () => {
    it('imports turns with a speaker, drops text on the gap and repairs ids', () => {
        const spec = importDialogue({
            situation: 'S',
            turns: [
                { id: 'x', speaker: 'A', text: 'Hi' },
                { id: 'x', speaker: 'B', isGap: true, text: 'dropped' },
                { text: 'no speaker' },
            ],
        });
        expect(spec?.turns).toHaveLength(2);
        expect(spec?.turns[1]).toMatchObject({ speaker: 'B', isGap: true });
        expect(spec?.turns[1].text).toBeUndefined();
        expect(new Set(spec?.turns.map((t) => t.id)).size).toBe(2);
        expect(importDialogue({ turns: [] })).toBeUndefined();
        expect(importDialogue('x')).toBeUndefined();
    });

    it('starts with one gap turn and prints the gap as an empty line', () => {
        expect(defaultDialogue().turns.filter((t) => t.isGap)).toHaveLength(1);
        expect(dialogueBookletLines(dialogue).lines[1]).toEqual({ speaker: 'You', text: '', gap: true });
    });

    it('needs exactly one gap turn', () => {
        expect(testQuestionIssues(mc)).toEqual([]);
        const none = { ...dialogue, turns: dialogue.turns.map((t) => ({ ...t, isGap: undefined })) };
        expect(testQuestionIssues({ ...mc, dialogue: none })).toContain('dialogue_gap_count');
    });

    it('is kept between multiple choice and open and dropped for other types', () => {
        expect(convertQuestionType(mc, 'open').question.dialogue).toEqual(dialogue);
        expect(convertQuestionType(mc, 'true-false').question.dialogue).toBeUndefined();
    });

    it('prints on paper with the speaker names and a ruled blank', () => {
        const html = buildExamBookletHtml(
            {
                id: 't',
                name: 'T',
                questions: [mc],
                requireSEB: false,
                shuffleQuestions: false,
                createdAt: '2026-01-01',
            } as Test,
            DEFAULT_EXAM_EXPORT_OPTIONS
        );
        expect(html).toContain('Neighbour:');
        expect(html).toContain('You want your neighbour to turn the music down.');
        const youItem = html.match(/<li[^>]*>(?:(?!<\/li>).)*You:(?:(?!<\/li>).)*<\/li>/s)?.[0] ?? '';
        expect(youItem).toContain('border-bottom:1px solid #000');
    });

    it('reads the situation and turns aloud with the gap as a blank, never its stored text', () => {
        const spoken = speakableQuestionText(
            {
                ...mc,
                dialogue: { ...dialogue, turns: dialogue.turns.map((t) => (t.isGap ? { ...t, text: 'SECRET' } : t)) },
            },
            'blank'
        );
        expect(spoken).toContain('You want your neighbour to turn the music down.');
        expect(spoken).toContain('Neighbour:');
        expect(spoken).toContain('You: blank');
        expect(spoken).not.toContain('SECRET');
    });

    it('ships a Pragmatic Appropriateness rubric template', () => {
        const tpl = QUICK_START_TEMPLATES.find((t) => t.name?.startsWith('Pragmatic Appropriateness'));
        expect(tpl?.criteria?.map((c) => c.title)).toEqual([
            'Directness',
            'Politeness markers',
            'Register',
            'Task fulfilment',
        ]);
        expect(tpl?.criteria?.every((c) => c.levels.length === 4)).toBe(true);
    });
});
