import { nanoid } from './nanoid';
import { questionDefaultsFor } from './questionTypeDefaults';
import type { TestQuestion, TestQuestionType, TestSection, QuestionBankItem } from '../types';

/**
 * Default shape for a freshly-added question — shared by the Test Builder and the Question Bank's
 * section editor. `type` defaults to multiple-choice so the quick-add paths that don't ask for a
 * type keep the shape they always had.
 */
export function newQuestion(sectionId?: string, type: TestQuestionType = 'multiple-choice'): TestQuestion {
    return { id: nanoid(), prompt: '', type, points: 1, sectionId, ...questionDefaultsFor(type) };
}

/**
 * Regenerates the question's own id plus every nested option/pair/item id.
 * Required when inserting a bank question into a test — reusing the stored
 * ids would collide if the same bank item is inserted twice (into the same
 * test, or into two tests that then get merged in one aggregator view).
 */
export function cloneQuestionWithFreshIds(question: TestQuestion): TestQuestion {
    const categoryIdMap = new Map((question.categories ?? []).map((c) => [c.id, nanoid()]));
    const columnIdMap = new Map((question.matrixColumns ?? []).map((c) => [c.id, nanoid()]));
    const formIdMap = new Map((question.paradigmColumns ?? []).map((c) => [c.id, nanoid()]));
    return {
        ...question,
        id: nanoid(),
        sectionId: undefined,
        options: question.options?.map((o) => ({ ...o, id: nanoid() })),
        matchingPairs: question.matchingPairs?.map((p) => ({ ...p, id: nanoid() })),
        orderItems: question.orderItems?.map((i) => ({ ...i, id: nanoid() })),
        categories: question.categories?.map((c) => ({ ...c, id: categoryIdMap.get(c.id)! })),
        categorizeItems: question.categorizeItems?.map((i) => ({
            ...i,
            id: nanoid(),
            categoryId: categoryIdMap.get(i.categoryId) ?? i.categoryId,
        })),
        matrixColumns: question.matrixColumns?.map((c) => ({ ...c, id: columnIdMap.get(c.id)! })),
        matrixRows: question.matrixRows?.map((r) => ({
            ...r,
            id: nanoid(),
            correctColumnId: columnIdMap.get(r.correctColumnId) ?? r.correctColumnId,
            ...(r.correctColumnIds
                ? { correctColumnIds: r.correctColumnIds.map((id) => columnIdMap.get(id) ?? id) }
                : {}),
        })),
        paradigmColumns: question.paradigmColumns?.map((c) => ({ ...c, id: formIdMap.get(c.id)! })),
        paradigmRows: question.paradigmRows?.map((r) => ({
            id: nanoid(),
            cells: Object.fromEntries(
                Object.entries(r.cells ?? {}).map(([columnId, cell]) => [formIdMap.get(columnId) ?? columnId, cell])
            ),
        })),
    };
}

/**
 * A copy of a question to insert right after it in the same test: fresh ids, same section. The Elo
 * calibration is dropped because it was earned by the original item, not by the edited copy.
 */
export function duplicateQuestion(question: TestQuestion): TestQuestion {
    return { ...cloneQuestionWithFreshIds(question), sectionId: question.sectionId, eloRating: undefined };
}

/**
 * Instantiates a fresh, freshly-id'd copy of a bank item ready to insert into a test.
 * Both the Test Builder's "insert from bank" action and the test generator call this
 * one function, so bundle-cloning logic exists in exactly one place.
 */
export function cloneBankItemIntoTest(item: QuestionBankItem): { questions: TestQuestion[]; section?: TestSection } {
    if (item.kind === 'section') {
        if (!item.section) throw new Error(`Bank item ${item.id} is kind: 'section' but has no section payload`);
        const sectionId = nanoid();
        const questions = item.section.questions.map((q) => ({
            ...cloneQuestionWithFreshIds({ ...q, sectionId: undefined } as TestQuestion),
            sectionId,
        }));
        const section: TestSection = {
            id: sectionId,
            title: item.section.title,
            content: item.section.content,
            audioUrl: item.section.audioUrl,
            maxPlays: item.section.maxPlays,
            spokenText: item.section.spokenText,
            transcript: item.section.transcript,
            cefrLevel: item.cefrLevel,
        };
        return { questions, section };
    }
    if (!item.question) throw new Error(`Bank item ${item.id} has no question payload`);
    return { questions: [cloneQuestionWithFreshIds({ ...item.question, sectionId: undefined } as TestQuestion)] };
}
