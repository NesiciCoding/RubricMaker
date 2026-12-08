import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import '../i18n';
import type { TestQuestion } from '../types';
import DictoglossAnswer from '../components/Tests/DictoglossAnswer';
import DictoglossFields from '../components/Tests/DictoglossFields';
import { QUICK_START_TEMPLATES } from '../data/templates';
import { autoScoreResponse, dictoglossText } from '../../supabase/functions/_shared/testScoring';
import { convertQuestionType } from '../utils/questionTypeConvert';
import { parseQuestionBankJson } from '../utils/questionBankImport';
import { paperInstructions } from '../utils/testExamContent';
import { testAssignBlockers, testQuestionIssues } from '../utils/testQuestionIssues';

const mediation: TestQuestion = {
    id: 'm',
    type: 'dictogloss',
    prompt: 'Relay the information.',
    points: 2,
    dictoglossSource: 'text',
    mediationTask: 'Email your exchange partner the dates and the price.',
    markingPoints: [
        { id: 'date', accept: ['12 May', 'May 12'] },
        { id: 'price', accept: ['50 euros', '€50'] },
    ],
};

function Harness({ question }: { question: TestQuestion }) {
    const [value, setValue] = useState('');
    return <DictoglossAnswer question={question} value={value} onChange={setValue} lang="en" />;
}

describe('mediation (dictogloss with a text source)', () => {
    it('shows the task and one writing box, with no notes phase and the target language', () => {
        const { container } = render(<Harness question={mediation} />);
        expect(container.querySelector('[data-dictogloss-phase="mediation"]')).not.toBeNull();
        expect(screen.getByText(mediation.mediationTask!)).toBeTruthy();
        expect(screen.queryByRole('button')).toBeNull();
        const box = screen.getByRole('textbox') as HTMLTextAreaElement;
        expect(box.getAttribute('lang')).toBe('en');
        fireEvent.change(box, { target: { value: 'It is on 12 May and costs 50 euros.' } });
        expect(box.value).toBe('It is on 12 May and costs 50 euros.');
    });

    it('keeps the audio flow for a plain dictogloss', () => {
        const { container } = render(<Harness question={{ ...mediation, dictoglossSource: undefined }} />);
        expect(container.querySelector('[data-dictogloss-phase="notes"]')).not.toBeNull();
    });

    it('scores the written message by marking points, like a dictogloss text', () => {
        const stored = JSON.stringify({ notes: '', text: 'On 12 May, for 50 euros.', writing: true });
        expect(dictoglossText(stored)).toBe('On 12 May, for 50 euros.');
        expect(autoScoreResponse(mediation, stored)).toBe(2);
        expect(autoScoreResponse(mediation, JSON.stringify({ notes: '', text: 'On 12 May.', writing: true }))).toBe(1);
    });

    it('asks for the task, not for a text to read aloud', () => {
        expect(testQuestionIssues({ ...mediation, mediationTask: ' ' })).toEqual(['no_mediation_task']);
        expect(testQuestionIssues(mediation)).toEqual([]);
        expect(testQuestionIssues({ ...mediation, dictoglossSource: undefined })).toContain('no_dictogloss_text');
    });

    it('blocks assigning a mediation question that has no passage to read', () => {
        const section = { id: 's1', title: 'Text', content: '<p>Dear all, the meeting moved.</p>' };
        const q = { ...mediation, sectionId: 's1' };
        const blockers = (sections: (typeof section)[], question = q) =>
            testAssignBlockers({ questions: [question], sections }).entries[0]?.issues;
        expect(blockers([section])).toBeUndefined();
        expect(blockers([])).toEqual(['no_mediation_passage']);
        expect(blockers([{ ...section, content: '<p> </p>' }])).toEqual(['no_mediation_passage']);
        expect(blockers([section], { ...q, sectionId: '' })).toEqual(['no_mediation_passage']);
        expect(blockers([], { ...q, dictoglossSource: undefined, spokenText: 'Hello' })).toBeUndefined();
    });

    it('prints the task as the paper instruction', () => {
        expect(paperInstructions(mediation)).toEqual([
            { key: 'paper_mediation', params: { task: mediation.mediationTask } },
        ]);
        expect(paperInstructions({ ...mediation, dictoglossSource: undefined })).toEqual([]);
    });

    it('keeps the source settings between question types that do not own them only for dictogloss', () => {
        expect(convertQuestionType(mediation, 'marking-points').question.dictoglossSource).toBeUndefined();
        const { markingPoints: _omit, id: _id, ...fields } = mediation;
        const imported = parseQuestionBankJson(JSON.stringify({ items: [{ question: fields }] })).items[0]?.question;
        expect(imported?.dictoglossSource).toBe('text');
        expect(imported?.mediationTask).toBe(mediation.mediationTask);
    });

    it('editor switches the source and hides the audio fields', () => {
        const update = vi.fn();
        const { rerender } = render(
            <DictoglossFields question={{ ...mediation, dictoglossSource: undefined }} update={update} />
        );
        expect(screen.getByLabelText(/play limit/i, { selector: 'input' })).toBeTruthy();
        fireEvent.change(screen.getByRole('combobox'), { target: { value: 'text' } });
        expect(update).toHaveBeenCalledWith({ dictoglossSource: 'text' });
        rerender(<DictoglossFields question={mediation} update={update} />);
        expect(screen.queryByLabelText(/play limit/i, { selector: 'input' })).toBeNull();
        fireEvent.change(screen.getByLabelText(/the task/i), { target: { value: 'Pass it on.' } });
        expect(update).toHaveBeenCalledWith({ mediationTask: 'Pass it on.' });
    });
});

describe('mediation rubric template', () => {
    it('is in the template list with weights that add up to 100', () => {
        const template = QUICK_START_TEMPLATES.find((tpl) => tpl.name === 'Mediation: relaying specific information');
        expect(template).toBeTruthy();
        expect(template!.criteria!.reduce((sum, c) => sum + c.weight, 0)).toBe(100);
        for (const criterion of template!.criteria!) expect(criterion.levels).toHaveLength(4);
    });
});
