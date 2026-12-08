import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuthoring } from '../../context/AppContext';
import { rateSampleForRubric, sampleHtmlToText, sampleTextToHtml } from '../../utils/rateSample';
import type { RateSampleSpec, TestQuestion } from '../../types';
import HelpPopover from './HelpPopover';

interface Props {
    question: TestQuestion;
    update: (patch: Partial<TestQuestion>) => void;
}

/** Editor for rate-the-sample: the sample, the rubric (frozen into the question when picked) and the teacher's reference level per criterion. */
export default function RateSampleFields({ question, update }: Props) {
    const { t } = useTranslation();
    const { rubrics } = useAuthoring();
    const spec: RateSampleSpec = question.rateSample ?? { criteria: [], reference: [] };
    const set = (patch: Partial<RateSampleSpec>) => update({ rateSample: { ...spec, ...patch } });
    // The raw text is kept while typing: converting it each keystroke would drop a trailing newline.
    const [draft, setDraft] = useState(() => sampleHtmlToText(spec.sampleHtml ?? ''));
    useEffect(() => {
        setDraft((current) =>
            sampleTextToHtml(current) === (spec.sampleHtml ?? '') ? current : sampleHtmlToText(spec.sampleHtml ?? '')
        );
    }, [spec.sampleHtml]);
    const referenceFor = (criterionId: string) => spec.reference?.find((r) => r.criterionId === criterionId)?.levelId;
    const setReference = (criterionId: string, levelId: string) =>
        set({
            reference: [
                ...(spec.reference ?? []).filter((r) => r.criterionId !== criterionId),
                ...(levelId ? [{ criterionId, levelId }] : []),
            ],
        });
    const pickRubric = (rubricId: string) => {
        const rubric = rubrics.find((r) => r.id === rubricId);
        if (rubric) update({ rateSample: rateSampleForRubric(rubric, spec) });
    };
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <p className="text-muted text-xs" style={{ margin: 0 }}>
                {t('tests.rate_sample_help')}{' '}
                <HelpPopover title={t('tests.help.rate_sample_teacher_title')}>
                    {t('tests.help.rate_sample_teacher_body')}
                </HelpPopover>
            </p>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {t('tests.rate_sample_text_label')}
                <textarea
                    rows={5}
                    value={draft}
                    onChange={(e) => {
                        setDraft(e.target.value);
                        set({ sampleHtml: sampleTextToHtml(e.target.value) || undefined });
                    }}
                />
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {t('tests.rate_sample_rubric_label')}
                <select value={spec.rubricId ?? ''} onChange={(e) => pickRubric(e.target.value)}>
                    <option value="">{t('tests.rate_sample_rubric_none')}</option>
                    {rubrics.map((rubric) => (
                        <option key={rubric.id} value={rubric.id}>
                            {rubric.name}
                        </option>
                    ))}
                </select>
            </label>
            {spec.criteria.length > 0 && (
                <>
                    <p className="text-muted text-xs" style={{ margin: 0 }}>
                        {t('tests.rate_sample_frozen')}
                    </p>
                    <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
                        <legend style={{ fontWeight: 600 }}>{t('tests.rate_sample_reference_label')}</legend>
                        {spec.criteria.map((criterion) => (
                            <label
                                key={criterion.id}
                                style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '3px 0' }}
                            >
                                <span style={{ minWidth: 140 }}>{criterion.title}</span>
                                <select
                                    value={referenceFor(criterion.id) ?? ''}
                                    onChange={(e) => setReference(criterion.id, e.target.value)}
                                    aria-label={t('tests.rate_sample_reference_for', { criterion: criterion.title })}
                                >
                                    <option value="">{t('tests.rate_sample_reference_unset')}</option>
                                    {criterion.levels.map((level) => (
                                        <option key={level.id} value={level.id}>
                                            {level.label}
                                        </option>
                                    ))}
                                </select>
                            </label>
                        ))}
                    </fieldset>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {t('tests.rate_sample_tolerance_label')}
                        <select
                            value={spec.tolerance ?? 0}
                            onChange={(e) => set({ tolerance: Number(e.target.value) || undefined })}
                        >
                            <option value={0}>{t('tests.rate_sample_tolerance_exact')}</option>
                            <option value={1}>{t('tests.rate_sample_tolerance_adjacent')}</option>
                            <option value={2}>{t('tests.rate_sample_tolerance_two')}</option>
                        </select>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {t('tests.rate_sample_explain_label')}
                        <select
                            value={spec.explainCriterionId ?? ''}
                            onChange={(e) => set({ explainCriterionId: e.target.value || undefined })}
                        >
                            <option value="">{t('tests.rate_sample_explain_none')}</option>
                            {spec.criteria.map((criterion) => (
                                <option key={criterion.id} value={criterion.id}>
                                    {criterion.title}
                                </option>
                            ))}
                        </select>
                    </label>
                </>
            )}
        </div>
    );
}
