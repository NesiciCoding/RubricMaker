import { useTranslation } from 'react-i18next';
import HelpPopover from './HelpPopover';
import PassageReadAloud from './PassageReadAloud';
import QuestionStimulus from './QuestionStimulus';
import StudentAnswerSurface from './StudentAnswerSurface';
import RichContent from '../Editor/RichContent';
import DialogueLayout from './DialogueLayout';
import { renderClozeSegments } from '../../utils/clozeParse';
import { clozeInstructionKey, questionTypeHelpKey } from '../../utils/questionTypeKey';
import { htmlToPlainText } from '../../hooks/useTTS';
import { plainInlineScript } from '../../utils/inlineScript';
import type { TestQuestion, TimeAccommodation } from '../../types';
import { parseDictoglossResponse } from '../../../supabase/functions/_shared/testScoring';

export interface StudentQuestionCardProps {
    question: TestQuestion;
    index: number;
    total: number;
    value: string;
    onChange: (value: string) => void;
    code: string;
    onRecordingChange?: (recording: boolean) => void;
    /** True for an adaptive (staircase) run, where the total question count isn't known ahead of time */
    hideTotal?: boolean;
    /** Per-student read-aloud accommodation gate (roadmap Phase 44, §6.2) — practice mode is always allowed regardless. */
    readAloudAllowed?: boolean;
    /** Per-student time accommodation, applied to a question's own timer (timed grammaticality judgement). */
    timeAccommodation?: TimeAccommodation;
    /** BCP-47 base language code for read-aloud voice selection. */
    lang?: string;
    audioPlays?: number;
    onAudioPlay?: (count: number) => void;
    /** A dictogloss student moved from notes to writing; the runner logs it. */
    onDictoglossWrite?: () => void;
}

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

/**
 * The question card a student answers in the runner. Extracted so the builder's student-view preview
 * can be rendered from the same component tree in tests, instead of a hand-copied stand-in.
 */
export default function StudentQuestionCard({
    question,
    index,
    total,
    value,
    onChange,
    code,
    onRecordingChange,
    hideTotal,
    readAloudAllowed,
    timeAccommodation,
    lang,
    audioPlays = 0,
    onAudioPlay,
    onDictoglossWrite,
}: StudentQuestionCardProps) {
    const { t } = useTranslation();
    const isCloze = question.type === 'cloze' || question.type === 'cloze-dropdown' || question.type === 'cloze-bank';
    const multiSelectGrid = question.type === 'matrix' && !!question.matrixMultiSelect;
    return (
        <div
            style={{
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
                borderRadius: 12,
                padding: 20,
            }}
        >
            {readAloudAllowed && (
                <PassageReadAloud
                    contentHtml={speakableQuestionText(question, t('tests.taking.cloze_blank_spoken'))}
                    lang={lang ?? 'en'}
                />
            )}
            <div
                style={{
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    color: 'var(--accent-text)',
                    marginBottom: 8,
                    letterSpacing: '0.05em',
                }}
            >
                {hideTotal
                    ? t('tests.taking.question_label_no_total', { current: index + 1 })
                    : t('tests.taking.question_label', { current: index + 1, total })}
            </div>
            <div
                style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 6,
                    margin: '0 0 16px',
                    fontSize: '1rem',
                    lineHeight: 1.6,
                    color: 'var(--text)',
                }}
            >
                {isCloze ? (
                    <p style={{ margin: 0 }}>{t(clozeInstructionKey(question.type))}</p>
                ) : (
                    <RichContent html={question.prompt} className="rm-question-prompt" lang={lang ?? 'en'} />
                )}
                {(question.type === 'true-false' ||
                    question.type === 'multiple-response' ||
                    question.type === 'matching' ||
                    question.type === 'ordering' ||
                    question.type === 'categorize' ||
                    question.type === 'hot-text' ||
                    question.type === 'matrix' ||
                    question.type === 'paradigm-table' ||
                    question.type === 'translation' ||
                    question.type === 'marking-points' ||
                    question.type === 'can-do-rating' ||
                    question.type === 'rating-scale' ||
                    question.type === 'two-part' ||
                    question.type === 'vocab-checklist' ||
                    question.type === 'read-aloud' ||
                    question.type === 'dictogloss' ||
                    question.type === 'image-label' ||
                    question.type === 'number-line' ||
                    question.type === 'proofread' ||
                    question.type === 'elicited-imitation' ||
                    question.type === 'rate-sample' ||
                    question.type === 'grammaticality-judgement' ||
                    isCloze) && (
                    <HelpPopover
                        title={t(
                            multiSelectGrid
                                ? 'tests.help.matrix_multi_student_title'
                                : questionTypeHelpKey(question.type, 'student', 'title')
                        )}
                    >
                        {t(
                            multiSelectGrid
                                ? 'tests.help.matrix_multi_student_body'
                                : questionTypeHelpKey(question.type, 'student', 'body')
                        )}
                    </HelpPopover>
                )}
            </div>

            {isCloze && question.clozeIntro && (
                <div style={{ margin: '0 0 16px', color: 'var(--text)' }}>
                    <RichContent html={question.clozeIntro} className="rm-question-prompt" lang={lang ?? 'en'} />
                </div>
            )}

            {question.dialogue && question.dialogue.turns.length > 0 && (
                <DialogueLayout dialogue={question.dialogue} lang={lang} />
            )}

            <QuestionStimulus
                question={question}
                lang={lang}
                plays={audioPlays}
                onPlay={onAudioPlay}
                hideAudio={
                    question.type === 'dictogloss' &&
                    (question.dictoglossSource === 'text' || parseDictoglossResponse(value).writing)
                }
            />

            <StudentAnswerSurface
                question={question}
                value={value}
                onChange={onChange}
                code={code}
                lang={lang}
                onRecordingChange={onRecordingChange}
                readAloud={readAloudAllowed}
                timeAccommodation={timeAccommodation}
                onStartWriting={onDictoglossWrite}
            />
        </div>
    );
}
