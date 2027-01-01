import ClozeAnswer from './ClozeAnswer';
import MatrixAnswer from './MatrixAnswer';
import ParadigmTableAnswer from './ParadigmTableAnswer';
import MatchingAnswer from './MatchingAnswer';
import OrderingAnswer from './OrderingAnswer';
import CategorizeAnswer from './CategorizeAnswer';
import HotTextAnswer from './HotTextAnswer';
import { MultipleChoiceAnswer, MultipleResponseAnswer } from './ChoiceAnswer';
import TrueFalseAnswer from './TrueFalseAnswer';
import { DictationAnswer, NumericInput, OpenAnswer, ShortAnswerInput } from './TextAnswer';
import AudioResponseAnswer, { DEFAULT_MAX_RECORDING_SECONDS } from './AudioResponseAnswer';
import ProofreadAnswer from './ProofreadAnswer';
import ErrorCorrectionAnswer from './ErrorCorrectionAnswer';
import SentenceBuilderAnswer from './SentenceBuilderAnswer';
import KeyWordAnswer from './KeyWordAnswer';
import TranslationAnswer from './TranslationAnswer';
import CanDoRatingAnswer from './CanDoRatingAnswer';
import RatingScaleAnswer from './RatingScaleAnswer';
import TwoPartAnswer from './TwoPartAnswer';
import VocabChecklistAnswer from './VocabChecklistAnswer';
import DictoglossAnswer from './DictoglossAnswer';
import ImageLabelAnswer from './ImageLabelAnswer';
import NumberLineAnswer from './NumberLineAnswer';
import EiAnswer from './EiAnswer';
import RateSampleAnswer from './RateSampleAnswer';
import GjtAnswer from './GjtAnswer';
import { READ_ALOUD_DEFAULT_SECONDS } from '@shared/testScoring';
import type { TestQuestion, TimeAccommodation } from '../../types';

interface Props {
    question: TestQuestion;
    /** The student's current answer for this question, as the runner stores it. */
    value: string;
    onChange: (value: string) => void;
    /** Seed for shuffled surfaces (matching, ordering, cloze bank). */
    code?: string;
    lang?: string;
    onRecordingChange?: (recording: boolean) => void;
    /** Read-aloud is allowed: surfaces with their own text in another language offer it too. */
    readAloud?: boolean;
    /** A dictogloss student moved from notes to writing. */
    onStartWriting?: () => void;
    /** This student's time accommodation, applied to the question's own timer. */
    timeAccommodation?: TimeAccommodation;
    /** Extra-time percentage used with `timeAccommodation: 'extra'`. */
    extraTimePercent?: number;
}

/**
 * The answer surface a student gets for a question type. Shared by the student runner and the
 * builder's student-view inspector, so a teacher previews exactly what the class will see.
 */
export default function StudentAnswerSurface({
    question,
    value,
    onChange,
    code,
    lang,
    onRecordingChange,
    readAloud,
    onStartWriting,
    timeAccommodation,
    extraTimePercent,
}: Props) {
    const isCloze = question.type === 'cloze' || question.type === 'cloze-dropdown' || question.type === 'cloze-bank';
    const answer = { question, value, onChange, code: code ?? '', lang };

    return (
        <div data-testid="answer-surface">
            {question.type === 'multiple-choice' && <MultipleChoiceAnswer {...answer} />}
            {question.type === 'multiple-response' && <MultipleResponseAnswer {...answer} />}
            {question.type === 'true-false' && (
                <TrueFalseAnswer
                    value={value}
                    onChange={onChange}
                    trueLabel={question.trueLabel}
                    falseLabel={question.falseLabel}
                />
            )}
            {isCloze && <ClozeAnswer {...answer} />}
            {question.type === 'matrix' && <MatrixAnswer {...answer} />}
            {question.type === 'paradigm-table' && <ParadigmTableAnswer {...answer} />}
            {question.type === 'matching' && <MatchingAnswer {...answer} />}
            {question.type === 'categorize' && <CategorizeAnswer {...answer} />}
            {question.type === 'hot-text' && <HotTextAnswer {...answer} />}
            {question.type === 'image-label' && <ImageLabelAnswer {...answer} />}
            {question.type === 'number-line' && <NumberLineAnswer {...answer} />}
            {question.type === 'elicited-imitation' && <EiAnswer {...answer} onRecordingChange={onRecordingChange} />}
            {question.type === 'rate-sample' && <RateSampleAnswer {...answer} />}
            {question.type === 'grammaticality-judgement' && (
                <GjtAnswer {...answer} timeAccommodation={timeAccommodation} extraTimePercent={extraTimePercent} />
            )}
            {question.type === 'dictation' && <DictationAnswer value={value} onChange={onChange} lang={lang} />}
            {question.type === 'error-correction' && <ErrorCorrectionAnswer {...answer} />}
            {question.type === 'proofread' && <ProofreadAnswer {...answer} />}
            {question.type === 'sentence-builder' && <SentenceBuilderAnswer {...answer} />}
            {question.type === 'key-word-transformation' && <KeyWordAnswer {...answer} />}
            {question.type === 'translation' && <TranslationAnswer {...answer} readAloud={readAloud} />}
            {question.type === 'short-answer' && (
                <ShortAnswerInput value={value} onChange={onChange} lang={lang} ipa={question.ipaInput} />
            )}
            {question.type === 'numeric' && (
                <NumericInput value={value} onChange={onChange} lang={lang} unit={question.numericUnit} />
            )}
            {(question.type === 'open' || question.type === 'marking-points') && (
                <OpenAnswer value={value} onChange={onChange} lang={lang} />
            )}
            {question.type === 'ordering' && <OrderingAnswer {...answer} />}
            {question.type === 'can-do-rating' && <CanDoRatingAnswer {...answer} />}
            {question.type === 'rating-scale' && <RatingScaleAnswer {...answer} />}
            {question.type === 'two-part' && <TwoPartAnswer {...answer} />}
            {question.type === 'vocab-checklist' && <VocabChecklistAnswer {...answer} />}
            {question.type === 'dictogloss' && <DictoglossAnswer {...answer} onStartWriting={onStartWriting} />}
            {question.type === 'audio-response' && (
                <AudioResponseAnswer
                    value={value}
                    lang={lang}
                    onChange={onChange}
                    maxRecordingSeconds={question.maxRecordingSeconds ?? DEFAULT_MAX_RECORDING_SECONDS}
                    prepSeconds={question.prepSeconds}
                    cueBullets={question.cueBullets}
                    onRecordingChange={onRecordingChange}
                />
            )}
            {question.type === 'read-aloud' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <p
                        lang={lang ?? 'en'}
                        data-read-aloud-passage
                        style={{
                            margin: 0,
                            padding: '12px 14px',
                            border: '1px solid var(--border)',
                            borderRadius: 8,
                            fontSize: '1.15rem',
                            lineHeight: 1.8,
                            whiteSpace: 'pre-wrap',
                            color: 'var(--text)',
                        }}
                    >
                        {question.readAloudPassage}
                    </p>
                    <AudioResponseAnswer
                        value={value}
                        lang={lang}
                        onChange={onChange}
                        maxRecordingSeconds={question.readAloudTimeLimit ?? READ_ALOUD_DEFAULT_SECONDS}
                        prepSeconds={question.prepSeconds}
                        onRecordingChange={onRecordingChange}
                    />
                </div>
            )}
        </div>
    );
}
