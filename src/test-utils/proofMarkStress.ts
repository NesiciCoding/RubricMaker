import type { DocumentMark } from '../types';
import { hashSnippet } from '../utils/proofRail';

/**
 * The 200-mark, three-sheet fixture PM-10's density policy is measured against.
 *
 * The demo fixture (`proofMarkDemo.ts`) is one A4 sheet of 40 marks - the case Phase 0 proved. This
 * one is deliberately pathological: enough paragraphs that the page box grows past three sheets, and
 * 200 marks spread evenly through them, so several lines carry more than one mark and the document
 * crosses the multi-sheet threshold that switches the rail to the list. It is test-only: nothing in
 * the app imports it.
 *
 * Positions are ProseMirror positions for a document of top-level paragraphs, exactly like the demo
 * fixture, and `proofMarkStress.test.ts` resolves every mark against the parsed essay.
 */
const TEXTS = [
    'The debate about how much homework students should receive has continued for decades, and most schools still rely on a simple rule of thumb rather than on evidence gathered in their own classrooms.',
    'Supporters argue that regular practice builds discipline and prepares learners for examinations, while critics point out that the same exercises are repeated long after they stop teaching anything new to the student doing them.',
    'Research on the subject is more ambiguous than either side usually admits, because the studies measure different things, follow different age groups and rarely track the same students for more than a single term.',
    'In one large survey, primary pupils who spent more than an hour each evening reported more stress and less sleep, but their results were not noticeably better than those of classmates who stopped after twenty minutes.',
    'A second study found the opposite pattern in secondary schools, where short daily tasks seemed to help weaker students consolidate the basic skills they had missed earlier in the school year.',
    'Neither finding is surprising once the purpose of the task is considered, since practice only improves performance when the learner can tell whether the attempt was correct and what to change next time.',
    'The reasonable conclusion is that quality matters more than quantity, and that a teacher who sets five thoughtful questions is likely to achieve more than one who sets fifty repetitive exercises.',
    'Schools should therefore publish clear guidance about the purpose of each task, give students time to start it in class, and treat the homework diary as a planning tool rather than as a record of punishment.',
];

/** Seven copies of the eight texts: 56 paragraphs, roughly three A4 sheets at the production metrics. */
export const PROOF_MARK_STRESS_PARAGRAPHS: readonly string[] = Array.from({ length: 7 }, () => TEXTS).flat();

export const PROOF_MARK_STRESS_ESSAY = PROOF_MARK_STRESS_PARAGRAPHS.map((text) => `<p>${text}</p>`).join('');

export const PROOF_MARK_STRESS_MARK_COUNT = 200;

const SYMBOLS = ['sp', 'lc', 'del', 'ital', 'tr', 'comma', 'caps', 'para'] as const;

interface Word {
    text: string;
    from: number;
}

/** Words of a paragraph-only document, with the ProseMirror position each one starts at. */
function wordsWithPositions(paragraphs: readonly string[]): Word[] {
    const words: Word[] = [];
    let contentStart = 1; // the first paragraph's content begins one token into the document
    for (const text of paragraphs) {
        for (const match of text.matchAll(/[A-Za-z]{3,}/g)) {
            words.push({ text: match[0], from: contentStart + (match.index ?? 0) });
        }
        contentStart += text.length + 2; // paragraph end token, then the next paragraph's start
    }
    return words;
}

/** 200 marks sampled evenly through the three-sheet essay, in document order. */
export function buildProofMarkStress(
    attachmentId: string,
    authorId: string,
    createdAt = new Date().toISOString()
): DocumentMark[] {
    const words = wordsWithPositions(PROOF_MARK_STRESS_PARAGRAPHS);
    const step = Math.max(1, Math.floor(words.length / PROOF_MARK_STRESS_MARK_COUNT));
    const marks: DocumentMark[] = [];

    for (let i = 0; i < words.length && marks.length < PROOF_MARK_STRESS_MARK_COUNT; i += step) {
        const word = words[i];
        marks.push({
            id: `stress-mark-${marks.length + 1}`,
            attachmentId,
            authorId,
            symbolId: SYMBOLS[marks.length % SYMBOLS.length],
            anchor: { from: word.from, to: word.from + word.text.length },
            snippetHash: hashSnippet(word.text),
            status: 'noted',
            createdAt,
        });
    }

    return marks;
}
