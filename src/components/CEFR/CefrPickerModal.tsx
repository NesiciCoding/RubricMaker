import React, { useState, useMemo } from 'react';
import { X, Search, Check, BookOpen, ChevronDown, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Modal from '../ui/Modal';
import {
    CEFR_LEVELS,
    CEFR_SKILLS,
    CEFR_SKILL_LABELS,
    CEFR_LEVEL_DESCRIPTORS,
    CEFR_LEVEL_COLORS,
    getCefrDescriptors,
} from '../../data/cefrDescriptors';
import { IB_ATTRIBUTES } from '../../data/ibLearnerProfile';
import { BLOOM_LEVELS } from '../../data/bloomsTaxonomy';
import { GRAMMAR_CATEGORIES } from '../../data/grammarStandards';
import { getVocabThemeCategories, vocabThemeToFrameworkDescriptor } from '../../data/vocabThemes';
import { useOptionalSettings } from '../../context/domains/settings';
import { SLO_KERNDOELEN, SLO_PHASES, sloGoalToFrameworkDescriptor, type SloPhase } from '../../data/sloKerndoelen';
import type {
    CefrLevel,
    CefrSkill,
    LinkedCefrDescriptor,
    LinkedFrameworkDescriptor,
    AssessmentFramework,
} from '../../types';
import { textOnTheme } from '../../utils/contrastCheck';
import { EmptyState } from '../ui/EmptyState';

type ActiveFramework = 'all' | 'cefr' | AssessmentFramework;

const MAX_SEARCH_RESULTS = 150;

interface SearchEntry {
    key: string;
    framework: Exclude<ActiveFramework, 'all'>;
    id: string;
    text: string;
    sublabel: string;
    /** Lower-cased text in both languages plus category, so a query can hit any of them. */
    haystack: string;
    cefr?: ReturnType<typeof getCefrDescriptors>[number];
    descriptor?: LinkedFrameworkDescriptor;
}

interface Props {
    linkedDescriptors: LinkedCefrDescriptor[];
    onAdd: (descriptor: LinkedCefrDescriptor) => void;
    onRemove: (descriptorId: string) => void;
    linkedFrameworkDescriptors: LinkedFrameworkDescriptor[];
    onAddFramework: (descriptor: LinkedFrameworkDescriptor) => void;
    onRemoveFramework: (descriptorId: string) => void;
    onClose: () => void;
}

export default function CefrPickerModal({
    linkedDescriptors,
    onAdd,
    onRemove,
    linkedFrameworkDescriptors,
    onAddFramework,
    onRemoveFramework,
    onClose,
}: Props) {
    const { t, i18n } = useTranslation();
    const lang = i18n.language.startsWith('nl') ? 'nl' : 'en';

    const [activeFramework, setActiveFramework] = useState<ActiveFramework>('cefr');
    const settingsCtx = useOptionalSettings();
    const vocabCategories = getVocabThemeCategories(settingsCtx?.settings.vocabThemes);

    // ── CEFR state ──────────────────────────────────────────────────────────────
    const [selectedSkill, setSelectedSkill] = useState<CefrSkill | null>(null);
    const [selectedLevel, setSelectedLevel] = useState<CefrLevel | null>(null);
    const [search, setSearch] = useState('');
    const [expandedSections, setExpandedSections] = useState<Set<string>>(new Set(['B1', 'B2']));
    const [selectedSloPhase, setSelectedSloPhase] = useState<SloPhase | null>(null);

    const linkedCefrIds = useMemo(() => new Set(linkedDescriptors.map((d) => d.descriptorId)), [linkedDescriptors]);
    const linkedFrameworkIds = useMemo(
        () => new Set(linkedFrameworkDescriptors.map((d) => d.descriptorId)),
        [linkedFrameworkDescriptors]
    );

    // ── CEFR computed ────────────────────────────────────────────────────────────
    const cefrFiltered = useMemo(() => {
        return getCefrDescriptors({
            skill: selectedSkill ?? undefined,
            level: selectedLevel ?? undefined,
        }).filter((d) => {
            if (!search) return true;
            const text = lang === 'nl' ? d.descriptionNl : d.descriptionEn;
            return text.toLowerCase().includes(search.toLowerCase());
        });
    }, [selectedSkill, selectedLevel, search, lang]);

    const cefrByLevel = useMemo(() => {
        const map = new Map<CefrLevel, typeof cefrFiltered>();
        for (const level of CEFR_LEVELS) {
            const items = cefrFiltered.filter((d) => d.level === level);
            if (items.length > 0) map.set(level, items);
        }
        return map;
    }, [cefrFiltered]);

    function matchesSearch(textEn: string, textNl: string) {
        if (!search) return true;
        return (lang === 'nl' ? textNl : textEn).toLowerCase().includes(search.toLowerCase());
    }

    function toggleSection(key: string) {
        setExpandedSections((prev) => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
        });
    }

    function toggleCefr(d: ReturnType<typeof getCefrDescriptors>[number]) {
        if (linkedCefrIds.has(d.id)) {
            onRemove(d.id);
        } else {
            onAdd({
                descriptorId: d.id,
                level: d.level,
                skill: d.skill,
                descriptionEn: d.descriptionEn,
                descriptionNl: d.descriptionNl,
            });
        }
    }

    function toggleFramework(descriptor: LinkedFrameworkDescriptor) {
        if (linkedFrameworkIds.has(descriptor.descriptorId)) {
            onRemoveFramework(descriptor.descriptorId);
        } else {
            onAddFramework(descriptor);
        }
    }

    // ── Total linked count for footer ────────────────────────────────────────────
    const totalLinked = linkedDescriptors.length + linkedFrameworkDescriptors.length;

    const FRAMEWORK_TABS: { id: ActiveFramework; label: string }[] = [
        { id: 'all', label: t('framework.all_short') },
        { id: 'cefr', label: 'CEFR / ERK' },
        { id: 'ib', label: t('framework.ib_short') },
        { id: 'blooms', label: t('framework.blooms_short') },
        { id: 'grammar', label: t('framework.grammar_short') },
        { id: 'vocab', label: t('framework.vocab_short') },
        { id: 'slo', label: t('framework.slo_short') },
    ];

    // ── Cross-framework search ───────────────────────────────────────────────────
    const searchCatalog = useMemo<SearchEntry[]>(() => {
        const both = (en: string, nl: string) => `${en} ${nl}`.toLowerCase();
        const entries: SearchEntry[] = [];
        for (const d of getCefrDescriptors({})) {
            const skillLabel = CEFR_SKILL_LABELS[d.skill][lang];
            entries.push({
                key: `cefr:${d.id}`,
                framework: 'cefr',
                id: d.id,
                text: lang === 'nl' ? d.descriptionNl : d.descriptionEn,
                sublabel: `CEFR / ERK — ${skillLabel} · ${d.level}`,
                haystack: `${both(d.descriptionEn, d.descriptionNl)} ${skillLabel.toLowerCase()} ${d.level.toLowerCase()}`,
                cefr: d,
            });
        }
        for (const attr of IB_ATTRIBUTES) {
            const attrLabel = lang === 'nl' ? attr.labelNl : attr.labelEn;
            for (const d of attr.descriptors) {
                entries.push({
                    key: `ib:${d.id}`,
                    framework: 'ib',
                    id: d.id,
                    text: lang === 'nl' ? d.descriptionNl : d.descriptionEn,
                    sublabel: `IB — ${attrLabel}`,
                    haystack: `${both(d.descriptionEn, d.descriptionNl)} ${both(attr.labelEn, attr.labelNl)}`,
                    descriptor: {
                        descriptorId: d.id,
                        framework: 'ib',
                        categoryId: attr.id,
                        categoryLabelEn: attr.labelEn,
                        categoryLabelNl: attr.labelNl,
                        categoryColor: attr.color,
                        descriptionEn: d.descriptionEn,
                        descriptionNl: d.descriptionNl,
                    },
                });
            }
        }
        for (const level of BLOOM_LEVELS) {
            const levelLabel = lang === 'nl' ? level.labelNl : level.labelEn;
            for (const d of level.descriptors) {
                entries.push({
                    key: `blooms:${d.id}`,
                    framework: 'blooms',
                    id: d.id,
                    text: lang === 'nl' ? d.descriptionNl : d.descriptionEn,
                    sublabel: `Bloom's — ${levelLabel}`,
                    haystack: `${both(d.descriptionEn, d.descriptionNl)} ${both(level.labelEn, level.labelNl)}`,
                    descriptor: {
                        descriptorId: d.id,
                        framework: 'blooms',
                        categoryId: level.id,
                        categoryLabelEn: level.labelEn,
                        categoryLabelNl: level.labelNl,
                        categoryColor: level.color,
                        descriptionEn: d.descriptionEn,
                        descriptionNl: d.descriptionNl,
                    },
                });
            }
        }
        for (const cat of GRAMMAR_CATEGORIES) {
            const catLabel = lang === 'nl' ? cat.labelNl : cat.labelEn;
            for (const item of cat.items) {
                entries.push({
                    key: `grammar:${item.id}`,
                    framework: 'grammar',
                    id: item.id,
                    text: lang === 'nl' ? item.labelNl : item.labelEn,
                    sublabel: `${catLabel} · ${item.level}`,
                    haystack: `${both(cat.labelEn, cat.labelNl)} ${both(item.labelEn, item.labelNl)} ${(item.examplesEn ?? []).join(' ').toLowerCase()} ${item.level.toLowerCase()}`,
                    descriptor: {
                        descriptorId: item.id,
                        framework: 'grammar',
                        categoryId: cat.id,
                        categoryLabelEn: cat.labelEn,
                        categoryLabelNl: cat.labelNl,
                        categoryColor: cat.color,
                        descriptionEn: item.labelEn,
                        descriptionNl: item.labelNl,
                        level: item.level,
                    },
                });
            }
        }
        for (const cat of vocabCategories) {
            const catLabel = lang === 'nl' ? cat.labelNl : cat.labelEn;
            for (const item of cat.items) {
                entries.push({
                    key: `vocab:${item.id}`,
                    framework: 'vocab',
                    id: item.id,
                    text: lang === 'nl' ? item.labelNl || item.labelEn : item.labelEn,
                    sublabel: catLabel,
                    haystack: `${both(cat.labelEn, cat.labelNl)} ${both(item.labelEn, item.labelNl)} ${(item.examplesEn ?? []).join(' ').toLowerCase()}`,
                    descriptor: vocabThemeToFrameworkDescriptor(cat, item),
                });
            }
        }
        for (const kd of SLO_KERNDOELEN) {
            const kdLabel = lang === 'nl' ? kd.labelNl : kd.labelEn;
            for (const goal of kd.goals) {
                entries.push({
                    key: `slo:${goal.id}`,
                    framework: 'slo',
                    id: goal.id,
                    text: `${goal.code} — ${lang === 'nl' ? goal.descriptionNl : goal.descriptionEn}`,
                    sublabel: `SLO — ${kdLabel}`,
                    haystack: `${goal.code} ${both(goal.descriptionEn, goal.descriptionNl)} ${both(kd.labelEn, kd.labelNl)} ${both(kd.titleEn, kd.titleNl)}`,
                    descriptor: sloGoalToFrameworkDescriptor(kd, goal),
                });
            }
        }
        return entries;
    }, [lang, vocabCategories]);

    // Every word must appear somewhere, so "present continuous question" finds the item whose category and
    // label each hold part of it.
    const searchResults = useMemo(() => {
        const tokens = search.toLowerCase().split(/\s+/).filter(Boolean);
        if (tokens.length === 0) return [];
        return searchCatalog.filter((e) => tokens.every((tok) => e.haystack.includes(tok)));
    }, [search, searchCatalog]);

    function toggleSearchEntry(entry: SearchEntry) {
        if (entry.cefr) toggleCefr(entry.cefr);
        else toggleFramework(entry.descriptor!);
    }

    const searchGroups = useMemo(() => {
        const visible = searchResults.slice(0, MAX_SEARCH_RESULTS);
        return FRAMEWORK_TABS.filter((tab) => tab.id !== 'all')
            .map((tab) => ({ tab, entries: visible.filter((e) => e.framework === tab.id) }))
            .filter((g) => g.entries.length > 0);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [searchResults, lang]);

    return (
        <Modal
            titleId="cefr-picker-title"
            onClose={onClose}
            maxWidth={720}
            style={{ width: '95vw', maxHeight: '90vh', display: 'flex', flexDirection: 'column', padding: 0 }}
        >
            {/* Header */}
            <div
                className="modal-header"
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
            >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <BookOpen size={18} style={{ color: 'var(--accent-text)' }} aria-hidden="true" />
                    <div>
                        <div id="cefr-picker-title" style={{ fontWeight: 600, fontSize: 15 }}>
                            {t('framework.picker_title')}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t('framework.picker_subtitle')}</div>
                    </div>
                </div>
                <button className="btn btn-ghost btn-sm btn-icon" onClick={onClose} aria-label={t('common.close')}>
                    <X size={16} />
                </button>
            </div>

            {/* Framework tabs */}
            <div
                style={{
                    display: 'flex',
                    gap: 0,
                    borderBottom: '1px solid var(--border)',
                    padding: '0 20px',
                }}
            >
                {FRAMEWORK_TABS.map((tab) => (
                    <button
                        key={tab.id}
                        onClick={() => {
                            setActiveFramework(tab.id);
                            setSearch('');
                            setExpandedSections(tab.id === 'cefr' ? new Set(['B1', 'B2']) : new Set());
                        }}
                        style={{
                            background: 'none',
                            border: 'none',
                            borderBottom:
                                activeFramework === tab.id ? '2px solid var(--accent)' : '2px solid transparent',
                            color: activeFramework === tab.id ? 'var(--accent-text)' : 'var(--text-muted)',
                            fontWeight: activeFramework === tab.id ? 600 : 400,
                            fontSize: 13,
                            padding: '10px 14px',
                            cursor: 'pointer',
                            marginBottom: -1,
                        }}
                    >
                        {tab.label}
                    </button>
                ))}
            </div>

            {/* CEFR: skill + level filters */}
            {activeFramework === 'cefr' && (
                <div
                    style={{
                        padding: '12px 20px',
                        borderBottom: '1px solid var(--border)',
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: 8,
                    }}
                >
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        <button
                            className={`btn btn-sm ${!selectedSkill ? 'btn-primary' : 'btn-ghost'}`}
                            onClick={() => setSelectedSkill(null)}
                        >
                            {t('cefr.all_skills')}
                        </button>
                        {CEFR_SKILLS.map((skill) => (
                            <button
                                key={skill}
                                className={`btn btn-sm ${selectedSkill === skill ? 'btn-primary' : 'btn-ghost'}`}
                                onClick={() => setSelectedSkill((prev) => (prev === skill ? null : skill))}
                            >
                                {CEFR_SKILL_LABELS[skill][lang]}
                            </button>
                        ))}
                    </div>
                    <div style={{ display: 'flex', gap: 4, marginLeft: 'auto' }}>
                        {CEFR_LEVELS.map((level) => (
                            <button
                                key={level}
                                className={`btn btn-sm ${selectedLevel === level ? 'btn-primary' : 'btn-ghost'}`}
                                style={
                                    selectedLevel === level
                                        ? {}
                                        : {
                                              borderColor: CEFR_LEVEL_COLORS[level],
                                              color: textOnTheme(CEFR_LEVEL_COLORS[level]),
                                          }
                                }
                                onClick={() => setSelectedLevel((prev) => (prev === level ? null : level))}
                            >
                                {level}
                            </button>
                        ))}
                    </div>
                </div>
            )}

            {/* Grammar: level filter */}
            {activeFramework === 'grammar' && (
                <div
                    style={{
                        padding: '12px 20px',
                        borderBottom: '1px solid var(--border)',
                        display: 'flex',
                        gap: 4,
                        flexWrap: 'wrap',
                    }}
                >
                    <button
                        type="button"
                        className={`btn btn-sm ${!selectedLevel ? 'btn-primary' : 'btn-ghost'}`}
                        onClick={() => setSelectedLevel(null)}
                    >
                        {t('cefr.all_levels')}
                    </button>
                    {CEFR_LEVELS.map((level) => (
                        <button
                            type="button"
                            key={level}
                            className={`btn btn-sm ${selectedLevel === level ? 'btn-primary' : 'btn-ghost'}`}
                            style={
                                selectedLevel === level
                                    ? {}
                                    : {
                                          borderColor: CEFR_LEVEL_COLORS[level],
                                          color: textOnTheme(CEFR_LEVEL_COLORS[level]),
                                      }
                            }
                            onClick={() => setSelectedLevel((prev) => (prev === level ? null : level))}
                        >
                            {level}
                        </button>
                    ))}
                </div>
            )}

            {/* SLO: phase filter */}
            {activeFramework === 'slo' && (
                <div
                    style={{
                        padding: '12px 20px',
                        borderBottom: '1px solid var(--border)',
                        display: 'flex',
                        gap: 4,
                        flexWrap: 'wrap',
                    }}
                >
                    <button
                        type="button"
                        className={`btn btn-sm ${!selectedSloPhase ? 'btn-primary' : 'btn-ghost'}`}
                        aria-pressed={!selectedSloPhase}
                        onClick={() => setSelectedSloPhase(null)}
                    >
                        {t('framework.slo_phase_all')}
                    </button>
                    {SLO_PHASES.map((phase) => (
                        <button
                            type="button"
                            key={phase}
                            className={`btn btn-sm ${selectedSloPhase === phase ? 'btn-primary' : 'btn-ghost'}`}
                            aria-pressed={selectedSloPhase === phase}
                            onClick={() => setSelectedSloPhase((prev) => (prev === phase ? null : phase))}
                        >
                            {t(`framework.slo_phase_${phase}`)}
                        </button>
                    ))}
                </div>
            )}

            {/* Search (all frameworks) */}
            <div style={{ padding: '10px 20px', borderBottom: '1px solid var(--border)' }}>
                <div style={{ position: 'relative' }}>
                    <Search
                        size={14}
                        style={{
                            position: 'absolute',
                            left: 10,
                            top: '50%',
                            transform: 'translateY(-50%)',
                            color: 'var(--text-muted)',
                        }}
                    />
                    <input
                        className="input"
                        style={{ paddingLeft: 32, width: '100%' }}
                        placeholder={
                            activeFramework === 'all'
                                ? t('framework.search_all_placeholder')
                                : t('cefr.search_placeholder')
                        }
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        autoFocus
                    />
                </div>
            </div>

            {activeFramework !== 'all' && search.trim() && searchResults.length > 0 && (
                <div style={{ padding: '6px 20px', borderBottom: '1px solid var(--border)' }}>
                    <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setActiveFramework('all')}
                        style={{ padding: 0 }}
                    >
                        {t('framework.search_all_banner', { count: searchResults.length })}
                    </button>
                </div>
            )}

            {/* Descriptor list */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '8px 0' }}>
                {/* ── All frameworks: one aggregated result list ── */}
                {activeFramework === 'all' &&
                    (!search.trim() ? (
                        <EmptyState style={{ padding: 40 }} description={t('framework.all_prompt')} />
                    ) : searchResults.length === 0 ? (
                        <EmptyState style={{ padding: 40 }} description={t('cefr.no_results')} />
                    ) : (
                        <>
                            {searchGroups.map(({ tab, entries }) => (
                                <div key={tab.id}>
                                    <div
                                        style={{
                                            padding: '6px 20px',
                                            background: 'var(--bg-elevated)',
                                            fontSize: 12,
                                            fontWeight: 700,
                                            color: 'var(--text-muted)',
                                        }}
                                    >
                                        {tab.label} · {searchResults.filter((e) => e.framework === tab.id).length}
                                    </div>
                                    {entries.map((entry) => (
                                        <DescriptorRow
                                            key={entry.key}
                                            isLinked={
                                                entry.cefr
                                                    ? linkedCefrIds.has(entry.id)
                                                    : linkedFrameworkIds.has(entry.id)
                                            }
                                            text={entry.text}
                                            sublabel={entry.sublabel}
                                            onClick={() => toggleSearchEntry(entry)}
                                        />
                                    ))}
                                </div>
                            ))}
                            {searchResults.length > MAX_SEARCH_RESULTS && (
                                <p className="text-muted text-xs" style={{ padding: '8px 20px', margin: 0 }}>
                                    {t('framework.search_all_truncated', { count: MAX_SEARCH_RESULTS })}
                                </p>
                            )}
                        </>
                    ))}

                {/* ── CEFR list ── */}
                {activeFramework === 'cefr' && (
                    <>
                        {cefrByLevel.size === 0 && (
                            <EmptyState style={{ padding: 40 }} description={t('cefr.no_results')} />
                        )}
                        {Array.from(cefrByLevel.entries()).map(([level, descriptors]) => {
                            const expanded = expandedSections.has(level);
                            const levelDesc = CEFR_LEVEL_DESCRIPTORS[level][lang];
                            const linkedCount = descriptors.filter((d) => linkedCefrIds.has(d.id)).length;

                            return (
                                <div key={level}>
                                    <button
                                        style={{
                                            width: '100%',
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: 10,
                                            padding: '8px 20px',
                                            background: 'var(--bg-elevated)',
                                            border: 'none',
                                            cursor: 'pointer',
                                            textAlign: 'left',
                                            borderLeft: `4px solid ${CEFR_LEVEL_COLORS[level]}`,
                                        }}
                                        onClick={() => toggleSection(level)}
                                    >
                                        <span
                                            style={{
                                                fontWeight: 700,
                                                fontSize: 13,
                                                color: textOnTheme(CEFR_LEVEL_COLORS[level]),
                                                minWidth: 28,
                                            }}
                                        >
                                            {level}
                                        </span>
                                        <span style={{ fontSize: 12, color: 'var(--text-muted)', flex: 1 }}>
                                            {levelDesc}
                                        </span>
                                        {linkedCount > 0 && (
                                            <span
                                                style={{
                                                    background: 'var(--accent)',
                                                    color: '#fff',
                                                    borderRadius: 10,
                                                    padding: '1px 7px',
                                                    fontSize: 11,
                                                    fontWeight: 600,
                                                }}
                                            >
                                                {linkedCount}
                                            </span>
                                        )}
                                        {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                    </button>
                                    {expanded &&
                                        descriptors.map((descriptor) => {
                                            const isLinked = linkedCefrIds.has(descriptor.id);
                                            const text =
                                                lang === 'nl' ? descriptor.descriptionNl : descriptor.descriptionEn;
                                            const skillLabel = CEFR_SKILL_LABELS[descriptor.skill][lang];

                                            return (
                                                <DescriptorRow
                                                    key={descriptor.id}
                                                    isLinked={isLinked}
                                                    text={text}
                                                    sublabel={skillLabel}
                                                    onClick={() => toggleCefr(descriptor)}
                                                />
                                            );
                                        })}
                                </div>
                            );
                        })}
                    </>
                )}

                {/* ── IB list ── */}
                {activeFramework === 'ib' && (
                    <>
                        {IB_ATTRIBUTES.map((attr) => {
                            const filtered = attr.descriptors.filter((d) =>
                                matchesSearch(d.descriptionEn, d.descriptionNl)
                            );
                            if (filtered.length === 0) return null;
                            const attrLabel = lang === 'nl' ? attr.labelNl : attr.labelEn;
                            return (
                                <CategorySection
                                    key={attr.id}
                                    color={attr.color}
                                    label={attrLabel}
                                    linkedCount={filtered.filter((d) => linkedFrameworkIds.has(d.id)).length}
                                    expanded={expandedSections.has(attr.id)}
                                    onToggle={() => toggleSection(attr.id)}
                                >
                                    {filtered.map((descriptor) => (
                                        <DescriptorRow
                                            key={descriptor.id}
                                            isLinked={linkedFrameworkIds.has(descriptor.id)}
                                            text={lang === 'nl' ? descriptor.descriptionNl : descriptor.descriptionEn}
                                            sublabel={`IB — ${attrLabel}`}
                                            onClick={() =>
                                                toggleFramework({
                                                    descriptorId: descriptor.id,
                                                    framework: 'ib',
                                                    categoryId: attr.id,
                                                    categoryLabelEn: attr.labelEn,
                                                    categoryLabelNl: attr.labelNl,
                                                    categoryColor: attr.color,
                                                    descriptionEn: descriptor.descriptionEn,
                                                    descriptionNl: descriptor.descriptionNl,
                                                })
                                            }
                                        />
                                    ))}
                                </CategorySection>
                            );
                        })}
                        {IB_ATTRIBUTES.every(
                            (attr) => !attr.descriptors.some((d) => matchesSearch(d.descriptionEn, d.descriptionNl))
                        ) && <EmptyState style={{ padding: 40 }} description={t('cefr.no_results')} />}
                    </>
                )}

                {/* ── Bloom's list ── */}
                {activeFramework === 'blooms' && (
                    <>
                        {BLOOM_LEVELS.map((level) => {
                            const filtered = level.descriptors.filter((d) =>
                                matchesSearch(d.descriptionEn, d.descriptionNl)
                            );
                            if (filtered.length === 0) return null;
                            const levelLabel = lang === 'nl' ? level.labelNl : level.labelEn;
                            const verbs = lang === 'nl' ? level.verbsNl : level.verbsEn;
                            return (
                                <CategorySection
                                    key={level.id}
                                    color={level.color}
                                    label={`${level.order}. ${levelLabel}`}
                                    hint={`${verbs.slice(0, 4).join(', ')}…`}
                                    linkedCount={filtered.filter((d) => linkedFrameworkIds.has(d.id)).length}
                                    expanded={expandedSections.has(level.id)}
                                    onToggle={() => toggleSection(level.id)}
                                >
                                    {filtered.map((descriptor) => (
                                        <DescriptorRow
                                            key={descriptor.id}
                                            isLinked={linkedFrameworkIds.has(descriptor.id)}
                                            text={lang === 'nl' ? descriptor.descriptionNl : descriptor.descriptionEn}
                                            sublabel={`Bloom's — ${levelLabel}`}
                                            onClick={() =>
                                                toggleFramework({
                                                    descriptorId: descriptor.id,
                                                    framework: 'blooms',
                                                    categoryId: level.id,
                                                    categoryLabelEn: level.labelEn,
                                                    categoryLabelNl: level.labelNl,
                                                    categoryColor: level.color,
                                                    descriptionEn: descriptor.descriptionEn,
                                                    descriptionNl: descriptor.descriptionNl,
                                                })
                                            }
                                        />
                                    ))}
                                </CategorySection>
                            );
                        })}
                        {BLOOM_LEVELS.every(
                            (level) => !level.descriptors.some((d) => matchesSearch(d.descriptionEn, d.descriptionNl))
                        ) && <EmptyState style={{ padding: 40 }} description={t('cefr.no_results')} />}
                    </>
                )}

                {/* ── Grammar list ── */}
                {activeFramework === 'grammar' &&
                    (() => {
                        const visibleCategories = GRAMMAR_CATEGORIES.map((cat) => {
                            const categoryMatches = matchesSearch(cat.labelEn, cat.labelNl);
                            return {
                                cat,
                                items: cat.items.filter(
                                    (item) =>
                                        (!selectedLevel || item.level === selectedLevel) &&
                                        (categoryMatches || matchesSearch(item.labelEn, item.labelNl))
                                ),
                            };
                        }).filter((g) => g.items.length > 0);

                        if (visibleCategories.length === 0) {
                            return <EmptyState style={{ padding: 40 }} description={t('cefr.no_results')} />;
                        }

                        return visibleCategories.map(({ cat, items }) => {
                            const catLabel = lang === 'nl' ? cat.labelNl : cat.labelEn;
                            return (
                                <CategorySection
                                    key={cat.id}
                                    color={cat.color}
                                    label={catLabel}
                                    linkedCount={items.filter((i) => linkedFrameworkIds.has(i.id)).length}
                                    expanded={expandedSections.has(cat.id)}
                                    onToggle={() => toggleSection(cat.id)}
                                >
                                    {items.map((item) => (
                                        <DescriptorRow
                                            key={item.id}
                                            isLinked={linkedFrameworkIds.has(item.id)}
                                            text={lang === 'nl' ? item.labelNl : item.labelEn}
                                            sublabel={`${catLabel} · ${item.level}`}
                                            onClick={() =>
                                                toggleFramework({
                                                    descriptorId: item.id,
                                                    framework: 'grammar',
                                                    categoryId: cat.id,
                                                    categoryLabelEn: cat.labelEn,
                                                    categoryLabelNl: cat.labelNl,
                                                    categoryColor: cat.color,
                                                    descriptionEn: item.labelEn,
                                                    descriptionNl: item.labelNl,
                                                    level: item.level,
                                                })
                                            }
                                        />
                                    ))}
                                </CategorySection>
                            );
                        });
                    })()}

                {/* ── Vocabulary themes list ── */}
                {activeFramework === 'vocab' &&
                    (() => {
                        if (vocabCategories.every((cat) => cat.items.length === 0)) {
                            return <EmptyState style={{ padding: 40 }} description={t('framework.vocab_empty')} />;
                        }
                        const visibleCategories = vocabCategories
                            .map((cat) => {
                                const categoryMatches = matchesSearch(cat.labelEn, cat.labelNl);
                                return {
                                    cat,
                                    items: cat.items.filter(
                                        (item) => categoryMatches || matchesSearch(item.labelEn, item.labelNl)
                                    ),
                                };
                            })
                            .filter((g) => g.items.length > 0);

                        if (visibleCategories.length === 0) {
                            return <EmptyState style={{ padding: 40 }} description={t('cefr.no_results')} />;
                        }

                        return visibleCategories.map(({ cat, items }) => {
                            const catLabel = lang === 'nl' ? cat.labelNl : cat.labelEn;
                            return (
                                <CategorySection
                                    key={cat.id}
                                    color={cat.color}
                                    label={catLabel}
                                    linkedCount={items.filter((i) => linkedFrameworkIds.has(i.id)).length}
                                    expanded={expandedSections.has(cat.id)}
                                    onToggle={() => toggleSection(cat.id)}
                                >
                                    {items.map((item) => (
                                        <DescriptorRow
                                            key={item.id}
                                            isLinked={linkedFrameworkIds.has(item.id)}
                                            text={lang === 'nl' ? item.labelNl || item.labelEn : item.labelEn}
                                            sublabel={catLabel}
                                            onClick={() => toggleFramework(vocabThemeToFrameworkDescriptor(cat, item))}
                                        />
                                    ))}
                                </CategorySection>
                            );
                        });
                    })()}

                {/* ── SLO kerndoelen list ── */}
                {activeFramework === 'slo' &&
                    (() => {
                        const visibleKerndoelen = SLO_KERNDOELEN.filter(
                            (kd) => !selectedSloPhase || kd.phase === selectedSloPhase
                        )
                            .map((kd) => {
                                const kerndoelMatches = matchesSearch(
                                    `${kd.labelEn} ${kd.titleEn}`,
                                    `${kd.labelNl} ${kd.titleNl}`
                                );
                                return {
                                    kd,
                                    goals: kd.goals.filter(
                                        (goal) =>
                                            kerndoelMatches ||
                                            matchesSearch(
                                                `${goal.code} ${goal.descriptionEn}`,
                                                `${goal.code} ${goal.descriptionNl}`
                                            )
                                    ),
                                };
                            })
                            .filter((g) => g.goals.length > 0);

                        if (visibleKerndoelen.length === 0) {
                            return <EmptyState style={{ padding: 40 }} description={t('cefr.no_results')} />;
                        }

                        return visibleKerndoelen.map(({ kd, goals }) => {
                            const kdLabel = lang === 'nl' ? kd.labelNl : kd.labelEn;
                            return (
                                <CategorySection
                                    key={kd.id}
                                    color={kd.color}
                                    label={kdLabel}
                                    hint={lang === 'nl' ? kd.titleNl : kd.titleEn}
                                    linkedCount={goals.filter((g) => linkedFrameworkIds.has(g.id)).length}
                                    expanded={expandedSections.has(kd.id)}
                                    onToggle={() => toggleSection(kd.id)}
                                >
                                    {goals.map((goal) => (
                                        <DescriptorRow
                                            key={goal.id}
                                            isLinked={linkedFrameworkIds.has(goal.id)}
                                            text={`${goal.code} — ${lang === 'nl' ? goal.descriptionNl : goal.descriptionEn}`}
                                            sublabel={`SLO — ${kdLabel}`}
                                            onClick={() => toggleFramework(sloGoalToFrameworkDescriptor(kd, goal))}
                                        />
                                    ))}
                                </CategorySection>
                            );
                        });
                    })()}
            </div>

            {/* Footer */}
            <div
                style={{
                    padding: '12px 20px',
                    borderTop: '1px solid var(--border)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                }}
            >
                <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                    {totalLinked > 0 ? t('framework.selected_count', { count: totalLinked }) : t('cefr.none_selected')}
                </span>
                <button className="btn btn-primary btn-sm" onClick={onClose}>
                    {t('common.save')}
                </button>
            </div>
        </Modal>
    );
}

interface CategorySectionProps {
    color: string;
    label: string;
    /** Muted text after the label, e.g. Bloom's verbs or a kerndoel's statement. */
    hint?: string;
    linkedCount: number;
    expanded: boolean;
    onToggle: () => void;
    children: React.ReactNode;
}

function CategorySection({ color, label, hint, linkedCount, expanded, onToggle, children }: CategorySectionProps) {
    return (
        <div>
            <button
                type="button"
                aria-expanded={expanded}
                style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '8px 20px',
                    background: 'var(--bg-elevated)',
                    border: 'none',
                    cursor: 'pointer',
                    textAlign: 'left',
                    borderLeft: `4px solid ${color}`,
                }}
                onClick={onToggle}
            >
                <span style={{ fontWeight: 700, fontSize: 13, color: textOnTheme(color), flex: hint ? undefined : 1 }}>
                    {label}
                </span>
                {hint && (
                    <span
                        style={{
                            fontSize: 11,
                            color: 'var(--text-muted)',
                            flex: 1,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                        }}
                    >
                        {hint}
                    </span>
                )}
                {linkedCount > 0 && (
                    <span
                        style={{
                            background: 'var(--accent)',
                            color: '#fff',
                            borderRadius: 10,
                            padding: '1px 7px',
                            fontSize: 11,
                            fontWeight: 600,
                        }}
                    >
                        {linkedCount}
                    </span>
                )}
                {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
            {expanded && children}
        </div>
    );
}

interface DescriptorRowProps {
    isLinked: boolean;
    text: string;
    sublabel: string;
    onClick: () => void;
}

function DescriptorRow({ isLinked, text, sublabel, onClick }: DescriptorRowProps) {
    return (
        <button
            style={{
                width: '100%',
                display: 'flex',
                alignItems: 'flex-start',
                gap: 12,
                padding: '10px 20px 10px 44px',
                background: isLinked ? 'color-mix(in srgb, var(--accent) 8%, transparent)' : 'transparent',
                border: 'none',
                cursor: 'pointer',
                textAlign: 'left',
                borderBottom: '1px solid var(--border)',
            }}
            onClick={onClick}
        >
            <div
                style={{
                    width: 20,
                    height: 20,
                    borderRadius: 4,
                    border: `2px solid ${isLinked ? 'var(--accent)' : 'var(--border)'}`,
                    background: isLinked ? 'var(--accent)' : 'transparent',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    marginTop: 1,
                }}
            >
                {isLinked && <Check size={12} color="#fff" />}
            </div>
            <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--text)' }}>{text}</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{sublabel}</div>
            </div>
        </button>
    );
}
