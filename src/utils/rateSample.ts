import type { Rubric, RateCriterion, RateSampleSpec } from '../types';

/** The rubric a student scores with, frozen at this moment: levels run weakest to strongest, so a distance is a count of levels. */
export function rateCriteriaFromRubric(rubric: Rubric): RateCriterion[] {
    return rubric.criteria.map((criterion) => ({
        id: criterion.id,
        title: criterion.title,
        levels: [...criterion.levels]
            .sort((a, b) => a.maxPoints - b.maxPoints || a.minPoints - b.minPoints)
            .map((level) => ({
                id: level.id,
                label: level.label,
                ...(level.description ? { description: level.description } : {}),
            })),
    }));
}

/** Freeze a rubric into a spec, keeping only the reference scores and settings that still fit its criteria. */
export function rateSampleForRubric(rubric: Rubric, previous?: RateSampleSpec): RateSampleSpec {
    const criteria = rateCriteriaFromRubric(rubric);
    const reference = (previous?.reference ?? []).filter((ref) =>
        criteria.some((c) => c.id === ref.criterionId && c.levels.some((l) => l.id === ref.levelId))
    );
    return {
        ...previous,
        rubricId: rubric.id,
        criteria,
        reference,
        ...(previous?.explainCriterionId && criteria.some((c) => c.id === previous.explainCriterionId)
            ? {}
            : { explainCriterionId: undefined }),
    };
}

function importCriteria(raw: unknown): RateCriterion[] {
    if (!Array.isArray(raw)) return [];
    // A repeated id would share one radio group and one answer, so only the first of each is kept.
    const seenCriteria = new Set<string>();
    return raw.flatMap((entry): RateCriterion[] => {
        if (!entry || typeof entry !== 'object') return [];
        const { id, title, levels } = entry as Record<string, unknown>;
        if (typeof id !== 'string' || typeof title !== 'string' || !Array.isArray(levels)) return [];
        if (seenCriteria.has(id)) return [];
        seenCriteria.add(id);
        const seenLevels = new Set<string>();
        const kept = levels.flatMap((level): RateCriterion['levels'] => {
            if (!level || typeof level !== 'object') return [];
            const record = level as Record<string, unknown>;
            if (typeof record.id !== 'string' || typeof record.label !== 'string') return [];
            if (seenLevels.has(record.id)) return [];
            seenLevels.add(record.id);
            return [
                {
                    id: record.id,
                    label: record.label,
                    ...(typeof record.description === 'string' && record.description
                        ? { description: record.description }
                        : {}),
                },
            ];
        });
        return kept.length > 0 ? [{ id, title, levels: kept }] : [];
    });
}

/** A rate-the-sample spec from a file; undefined when it carries no usable rubric. */
export function importRateSample(raw: unknown): RateSampleSpec | undefined {
    if (!raw || typeof raw !== 'object') return undefined;
    const record = raw as Record<string, unknown>;
    const criteria = importCriteria(record.criteria);
    if (criteria.length === 0) return undefined;
    const reference = Array.isArray(record.reference)
        ? record.reference.flatMap((entry): { criterionId: string; levelId: string }[] => {
              if (!entry || typeof entry !== 'object') return [];
              const { criterionId, levelId } = entry as Record<string, unknown>;
              return typeof criterionId === 'string' &&
                  typeof levelId === 'string' &&
                  criteria.some((c) => c.id === criterionId && c.levels.some((l) => l.id === levelId))
                  ? [{ criterionId, levelId }]
                  : [];
          })
        : [];
    const tolerance =
        typeof record.tolerance === 'number' && Number.isFinite(record.tolerance) && record.tolerance >= 1
            ? Math.min(3, Math.floor(record.tolerance))
            : undefined;
    return {
        criteria,
        reference,
        ...(typeof record.rubricId === 'string' ? { rubricId: record.rubricId } : {}),
        ...(tolerance ? { tolerance } : {}),
        ...(typeof record.explainCriterionId === 'string' && criteria.some((c) => c.id === record.explainCriterionId)
            ? { explainCriterionId: record.explainCriterionId }
            : {}),
        ...(typeof record.sampleHtml === 'string' && record.sampleHtml ? { sampleHtml: record.sampleHtml } : {}),
    };
}

const escapeText = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Plain paragraphs (one per line) to the HTML a sample is stored as. */
export function sampleTextToHtml(text: string): string {
    return text
        .split('\n')
        .filter((line) => line.trim() !== '')
        .map((line) => `<p>${escapeText(line)}</p>`)
        .join('');
}

const BLOCK_TAGS = new Set([
    'P',
    'DIV',
    'H1',
    'H2',
    'H3',
    'H4',
    'H5',
    'H6',
    'LI',
    'UL',
    'OL',
    'BLOCKQUOTE',
    'PRE',
    'TABLE',
    'SECTION',
]);

/** The reverse of sampleTextToHtml for the editor's textarea; other markup is flattened to its text by a parser, never by pattern. */
export function sampleHtmlToText(html: string): string {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
    const lines: string[] = [];
    let run = '';
    const flush = () => {
        if (run.trim() !== '') lines.push(run);
        run = '';
    };
    doc.body.childNodes.forEach((node) => {
        const block = node.nodeType === 1 && BLOCK_TAGS.has((node as Element).tagName);
        if (block) {
            flush();
            lines.push(node.textContent ?? '');
        } else run += node.textContent ?? '';
    });
    flush();
    return lines.join('\n');
}
