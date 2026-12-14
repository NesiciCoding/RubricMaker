import { renderClozeSegments } from './clozeParse';
import { htmlToPlainText } from '../hooks/useTTS';
import { plainInlineScript } from './inlineScript';
import type { TestQuestion } from '../types';

/** Plain read-aloud text for a question's prompt + options — cloze gaps become `blankWord` rather
 * than their answer, so a graded cloze's read-aloud accommodation can't hand out the answer. */
export function speakableQuestionText(question: TestQuestion, blankWord: string): string {
    const isCloze = ['cloze', 'cloze-dropdown', 'cloze-bank'].includes(question.type);
    const promptText = isCloze
        ? renderClozeSegments(question.prompt)
              .map((s) => (s.type === 'gap' ? blankWord : s.text))
              .join('')
        : htmlToPlainText(question.prompt);
    const introText = isCloze && question.clozeIntro ? htmlToPlainText(question.clozeIntro) : '';
    const optionsText = (question.options ?? []).map((o) => plainInlineScript(o.text)).join('. ');
    const dialogueText = question.dialogue
        ? [
              question.dialogue.situation.trim(),
              ...question.dialogue.turns.map((turn) => {
                  const said = turn.isGap ? blankWord : (turn.text ?? '').trim();
                  return said ? `${turn.speaker.trim()}: ${said}` : '';
              }),
          ]
              .filter(Boolean)
              .join('. ')
        : '';
    return [introText, promptText, dialogueText, optionsText].filter(Boolean).join('. ');
}
