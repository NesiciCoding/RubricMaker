import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link2, Plus, Trash2, Unlink } from 'lucide-react';
import { builderTargetTiles, builderUnitOf } from '../../../supabase/functions/_shared/testScoring';
import type { TestQuestion } from '../../types';
import {
    canBuildFromTiles,
    canSpellFromTiles,
    hasUnbalancedBrackets,
    joinTiles,
    splitTile,
} from '../../utils/sentenceBuilderGroups';
import HelpPopover from './HelpPopover';
import LineListTextarea from './LineListTextarea';
import RawTextToggle from './RawTextToggle';
import { CHIP_STYLES } from './testEditorStyles';

const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((item, i) => item === b[i]);

interface Props {
    question: TestQuestion;
    update: (patch: Partial<TestQuestion>) => void;
}

export default function SentenceBuilderFields({ question, update }: Props) {
    const { t } = useTranslation();
    const targets = question.sentenceTargets ?? [];
    const id = question.id;
    const unit = builderUnitOf(question);
    // Tiles come from the first target only, so an alternative must reuse those tiles: every one of them
    // for a sentence, or a subset for a variant spelling (color from the tiles of colour).
    const tiles = builderTargetTiles(question, targets[0] ?? '');
    const buildable = (target: string) =>
        unit === 'word' ? canBuildFromTiles(target, tiles) : canSpellFromTiles(target, tiles, unit);
    const unbuildable = targets.map((target, i) => (i > 0 && !buildable(target) ? i + 1 : 0)).filter(Boolean);
    const unbalanced =
        unit === 'word'
            ? targets.map((sentence, i) => (hasUnbalancedBrackets(sentence) ? i + 1 : 0)).filter(Boolean)
            : [];
    const setFirst = (first: string) => update({ sentenceTargets: [first, ...targets.slice(1)] });
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label htmlFor={`builder-unit-${id}`}>{t('tests.builder_unit_label')}</label>
            <select
                id={`builder-unit-${id}`}
                value={unit}
                onChange={(e) =>
                    update({
                        builderUnit:
                            e.target.value === 'word' ? undefined : (e.target.value as TestQuestion['builderUnit']),
                    })
                }
                style={{ width: 'auto' }}
                aria-describedby={unit === 'word' ? undefined : `builder-unit-hint-${id}`}
            >
                <option value="word">{t('tests.builder_unit_word')}</option>
                <option value="letter">{t('tests.builder_unit_letter')}</option>
                <option value="syllable">{t('tests.builder_unit_syllable')}</option>
            </select>
            {unit !== 'word' && (
                <p id={`builder-unit-hint-${id}`} className="text-muted text-xs" style={{ margin: 0 }}>
                    {t(unit === 'letter' ? 'tests.builder_unit_letter_hint' : 'tests.builder_unit_syllable_hint')}
                </p>
            )}
            <span>
                {t(unit === 'word' ? 'tests.builder_targets_label' : 'tests.builder_words_label')}{' '}
                <HelpPopover title={t('tests.help.sentence_builder_teacher_title')}>
                    {t('tests.help.sentence_builder_teacher_body')}
                </HelpPopover>
            </span>
            <RawTextToggle
                visual={
                    <SentenceCards
                        id={id}
                        spelling={unit !== 'word'}
                        placeholder={t(
                            unit === 'letter'
                                ? 'tests.builder_word_placeholder'
                                : unit === 'syllable'
                                  ? 'tests.builder_syllable_placeholder'
                                  : 'tests.builder_target_placeholder'
                        )}
                        targets={targets}
                        mismatched={unbuildable}
                        onChange={(next) => update({ sentenceTargets: next.length ? next : undefined })}
                    />
                }
                raw={
                    <LineListTextarea
                        id={`builder-targets-${id}`}
                        value={targets}
                        onChange={(next) => update({ sentenceTargets: next.length ? next : undefined })}
                        placeholder={t('tests.builder_targets_placeholder')}
                    />
                }
            />
            {unbalanced.length > 0 && (
                <p role="alert" className="text-xs" style={{ margin: 0, color: 'var(--red-text)' }}>
                    {t('tests.builder_unbalanced_brackets', { lines: unbalanced.join(', ') })}
                </p>
            )}
            {unbuildable.length > 0 && (
                <p role="alert" className="text-xs" style={{ margin: 0, color: 'var(--red-text)' }}>
                    {t(unit === 'word' ? 'tests.builder_alt_mismatch' : 'tests.builder_alt_spelling_mismatch', {
                        lines: unbuildable.join(', '),
                    })}
                </p>
            )}
            <TilePreview
                tiles={tiles}
                groupable={unit === 'word'}
                onJoin={(i) => setFirst(joinTiles(targets[0], i))}
                onSplit={(i) => setFirst(splitTile(targets[0], i))}
            />
            <label htmlFor={`builder-scoring-${id}`}>{t('tests.builder_scoring_label')}</label>
            <select
                id={`builder-scoring-${id}`}
                value={question.builderScoring ?? 'longest-run'}
                onChange={(e) => update({ builderScoring: e.target.value as TestQuestion['builderScoring'] })}
                style={{ width: 'auto' }}
            >
                <option value="longest-run">{t('tests.builder_scoring_longest_run')}</option>
                <option value="all-or-nothing">{t('tests.builder_scoring_all_or_nothing')}</option>
            </select>
        </div>
    );
}

function TilePreview({
    tiles,
    groupable,
    onJoin,
    onSplit,
}: {
    tiles: string[];
    /** Word tiles can be joined into groups and split again; letters and syllables cannot. */
    groupable: boolean;
    onJoin: (index: number) => void;
    onSplit: (index: number) => void;
}) {
    const { t } = useTranslation();
    return (
        <div>
            <style>{CHIP_STYLES}</style>
            <p className="text-muted text-xs" style={{ margin: '0 0 4px' }}>
                {t('tests.builder_tile_count', { count: tiles.length })}
            </p>
            {/* role=group makes the label legal on a container and names the tile set (#697). */}
            <div
                role="group"
                style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 4 }}
                aria-label={t('tests.builder_tiles_label')}
            >
                {tiles.map((tile, i) => (
                    <span key={`${tile}-${i}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <span className="te-chip te-chip-plain" style={{ paddingRight: tile.includes(' ') ? 4 : 10 }}>
                            {tile}
                            {groupable && tile.includes(' ') && (
                                <button
                                    type="button"
                                    aria-label={t('tests.builder_split_tile', { tile })}
                                    title={t('tests.builder_split_tile', { tile })}
                                    onClick={() => onSplit(i)}
                                >
                                    <Unlink size={12} />
                                </button>
                            )}
                        </span>
                        {groupable && i < tiles.length - 1 && (
                            <button
                                type="button"
                                className="btn btn-ghost btn-icon btn-sm"
                                aria-label={t('tests.builder_join_tiles', { left: tile, right: tiles[i + 1] })}
                                title={t('tests.builder_join_tiles', { left: tile, right: tiles[i + 1] })}
                                onClick={() => onJoin(i)}
                                style={{ padding: 2, color: 'var(--text-muted)' }}
                            >
                                <Link2 size={12} />
                            </button>
                        )}
                    </span>
                ))}
            </div>
            {groupable && tiles.length > 0 && (
                <p className="text-muted text-xs" style={{ margin: '4px 0 0' }}>
                    {t('tests.builder_groups_hint')}
                </p>
            )}
        </div>
    );
}

function SentenceCards({
    id,
    spelling,
    placeholder,
    targets,
    mismatched,
    onChange,
}: {
    id: string;
    /** Letter or syllable tiles: the targets are words (one spelling each), not sentences. */
    spelling: boolean;
    placeholder: string;
    targets: string[];
    mismatched: number[];
    onChange: (targets: string[]) => void;
}) {
    const { t } = useTranslation();
    // Local so a freshly added, still-empty alternative survives until it is typed.
    const [rows, setRows] = useState<string[]>(() => (targets.length ? targets : ['']));
    const [lastTargets, setLastTargets] = useState(targets);
    // Joining or splitting tiles rewrites the first sentence from outside these cards.
    if (!sameList(targets, lastTargets)) {
        setLastTargets(targets);
        const filled = rows.filter((r) => r.trim());
        if (!sameList(targets, filled)) setRows(targets.length ? targets : ['']);
    }
    const commit = (next: string[]) => {
        setRows(next);
        onChange(next.filter((r) => r.trim()));
    };
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <style>{CHIP_STYLES}</style>
            {rows.map((row, i) => (
                <div key={i} className="te-card">
                    <label className="text-muted text-xs" htmlFor={`builder-row-${id}-${i}`}>
                        {i === 0
                            ? t(spelling ? 'tests.builder_target_word' : 'tests.builder_target_sentence')
                            : t('tests.builder_alternative', { number: i })}
                    </label>
                    <div style={{ display: 'flex', gap: 8 }}>
                        <input
                            id={`builder-row-${id}-${i}`}
                            type="text"
                            value={row}
                            placeholder={i === 0 ? placeholder : undefined}
                            aria-invalid={mismatched.includes(i + 1) || undefined}
                            onChange={(e) => commit(rows.map((r, j) => (j === i ? e.target.value : r)))}
                            style={{ flex: 1 }}
                        />
                        {i > 0 && (
                            <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                aria-label={t('tests.builder_remove_alternative', { number: i })}
                                onClick={() => commit(rows.filter((_, j) => j !== i))}
                            >
                                <Trash2 size={14} />
                            </button>
                        )}
                    </div>
                </div>
            ))}
            <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ alignSelf: 'flex-start' }}
                onClick={() => setRows([...rows, ''])}
            >
                <Plus size={14} /> {t('tests.builder_add_alternative')}
            </button>
        </div>
    );
}
