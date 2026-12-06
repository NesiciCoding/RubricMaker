import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import {
    Edit2,
    Trash2,
    Archive,
    Copy,
    Users,
    GitCompare,
    Share2,
    Check,
    Layers,
    Link2,
    Users2,
    ExternalLink,
    UsersRound,
    BarChart3,
    Download,
    UserRoundCheck,
} from 'lucide-react';
import { Draggable } from '@hello-pangea/dnd';
import type { MaterialSharing, Rubric, Student } from '../../types';
import CefrBadge from '../CEFR/CefrBadge';
import FolderLocationBadge from '../Folders/FolderLocationBadge';
import SharingBadge from '../Sharing/SharingBadge';
import CardTile from '../ui/CardTile';
import CardGrip from '../ui/CardGrip';
import SpeakingStudentMenu from './SpeakingStudentMenu';
import { encodeRubricShareCode } from '../../utils/rubricImport';

export interface RubricCardActions {
    onEdit: (id: string) => void;
    onDuplicate: (id: string) => void;
    onDelete: (rubric: Rubric) => void;
    onArchive: (rubric: Rubric) => void;
    onDifferentiate: (id: string) => void;
    onCopyShareCode: (id: string) => void;
    onSharePreview: (id: string) => void;
    onOpenShareModal: (id: string, name: string) => void;
    onGradeStudents: (id: string) => void;
    onCompare: (id: string) => void;
    onGroupGrade: (rubric: Rubric) => void;
    onPeerReview: (id: string) => void;
    onStatistics: (id: string) => void;
    onExport: (id: string) => void;
    onSpeakingSelect: (rubricId: string, studentId: string) => void;
}

interface RubricCardProps {
    rubric: Rubric;
    index: number;
    reorderable: boolean;
    gradedCount: number;
    dbConnected: boolean;
    isCopied: boolean;
    isPreviewCopied: boolean;
    classStudents: Student[];
    hasActiveClass: boolean;
    actions: RubricCardActions;
    /**
     * The card's “Move to…” menu. A render prop rather than an element so the page can keep it a
     * stable callback — the card is memoised, and a fresh element per render would defeat that.
     */
    moveMenuFor?: (rubric: Rubric) => React.ReactNode;
    /** Full folder path (“Year 1 / Essays”); undefined when the rubric is unfiled. */
    folderLabel?: string;
    /** Effective sharing (own, folder or default); a badge shows when it is not private. */
    sharing?: MaterialSharing;
}

/** One rubric card in the grid view. Memoized so editing unrelated state on the page (search,
 *  copy-feedback on another card, modals) re-renders only the card whose own props actually
 *  changed, not every card in the list (#670). */
function RubricCard({
    rubric,
    index,
    reorderable,
    gradedCount,
    dbConnected,
    isCopied,
    isPreviewCopied,
    classStudents,
    hasActiveClass,
    actions,
    moveMenuFor,
    folderLabel,
    sharing,
}: RubricCardProps) {
    const { t } = useTranslation();

    return (
        <Draggable draggableId={rubric.id} index={index} isDragDisabled={!reorderable}>
            {(dragProvided) => (
                <CardTile
                    ref={dragProvided.innerRef}
                    {...dragProvided.draggableProps}
                    hoverable
                    style={{ cursor: 'pointer', ...dragProvided.draggableProps.style }}
                >
                    {/* The title gets its own full-width line so a long name wraps instead of
                        squeezing the action row off the card. */}
                    <div
                        style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 8,
                            marginBottom: 12,
                        }}
                    >
                        <div
                            style={{
                                display: 'flex',
                                alignItems: 'flex-start',
                                gap: 6,
                                minWidth: 0,
                            }}
                        >
                            {reorderable && (
                                <CardGrip {...dragProvided.dragHandleProps} label={t('rubricList.drag_to_reorder')} />
                            )}
                            <div style={{ minWidth: 0 }}>
                                <h2
                                    id={`rubric-card-name-${rubric.id}`}
                                    className="item-heading"
                                    title={rubric.name}
                                    style={{
                                        overflowWrap: 'anywhere',
                                        display: '-webkit-box',
                                        WebkitLineClamp: 2,
                                        WebkitBoxOrient: 'vertical',
                                        overflow: 'hidden',
                                    }}
                                >
                                    {rubric.name}
                                </h2>
                                {rubric.subject && (
                                    <div className="text-muted text-xs" style={{ marginTop: 2 }}>
                                        {rubric.subject}
                                    </div>
                                )}
                            </div>
                        </div>
                        <div
                            style={{
                                display: 'flex',
                                gap: 4,
                                justifyContent: 'flex-end',
                                // Wrap instead of overflowing: at the 44px AAA target the action row is
                                // wider than a 400px tile, and a nowrap row pushed the first buttons
                                // (share) out of the card and under the sidebar, where they cannot be clicked.
                                flexWrap: 'wrap',
                            }}
                        >
                            {dbConnected && (
                                <button
                                    className="btn btn-ghost btn-icon btn-sm"
                                    title={t('rubricList.action_share_colleague')}
                                    aria-label={t('rubricList.action_share_colleague')}
                                    aria-describedby={`rubric-card-name-${rubric.id}`}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        actions.onOpenShareModal(rubric.id, rubric.name);
                                    }}
                                >
                                    <Users2 size={14} />
                                </button>
                            )}
                            <button
                                className="btn btn-ghost btn-icon btn-sm"
                                title={t('tooltips.copy_share_code')}
                                aria-label={t('tooltips.copy_share_code')}
                                aria-describedby={`rubric-card-name-${rubric.id}`}
                                style={{
                                    color: isCopied ? 'var(--green, #22c55e)' : undefined,
                                }}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    actions.onCopyShareCode(rubric.id);
                                }}
                            >
                                {isCopied ? <Check size={14} /> : <Share2 size={14} />}
                            </button>
                            <button
                                className="btn btn-ghost btn-icon btn-sm"
                                title={t('tooltips.share_preview')}
                                aria-label={t('tooltips.share_preview')}
                                aria-describedby={`rubric-card-name-${rubric.id}`}
                                style={{
                                    color: isPreviewCopied ? 'var(--green, #22c55e)' : undefined,
                                }}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    actions.onSharePreview(rubric.id);
                                }}
                            >
                                {isPreviewCopied ? <Check size={14} /> : <Link2 size={14} />}
                            </button>
                            {import.meta.env.DEV && (
                                <a
                                    className="btn btn-ghost btn-icon btn-sm"
                                    title={t('rubricList.dev_open_preview')}
                                    aria-label={t('rubricList.dev_open_preview')}
                                    aria-describedby={`rubric-card-name-${rubric.id}`}
                                    href={`${window.location.origin}${window.location.pathname}#/preview/${encodeRubricShareCode(rubric)}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    onClick={(e) => e.stopPropagation()}
                                >
                                    <ExternalLink size={14} />
                                </a>
                            )}
                            {/* A tiered rubric already holds every tier, so a per-track copy has no use. */}
                            {!rubric.tiered && (
                                <button
                                    className="btn btn-ghost btn-icon btn-sm"
                                    title={t('voTrack.differentiate_title')}
                                    aria-label={t('voTrack.differentiate_title')}
                                    aria-describedby={`rubric-card-name-${rubric.id}`}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        actions.onDifferentiate(rubric.id);
                                    }}
                                >
                                    <Layers size={14} />
                                </button>
                            )}
                            {moveMenuFor?.(rubric)}
                            <button
                                className="btn btn-ghost btn-icon btn-sm"
                                title={t('rubricList.action_duplicate')}
                                aria-label={t('rubricList.action_duplicate')}
                                aria-describedby={`rubric-card-name-${rubric.id}`}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    actions.onDuplicate(rubric.id);
                                }}
                            >
                                <Copy size={14} />
                            </button>
                            <button
                                className="btn btn-ghost btn-icon btn-sm"
                                title={t('rubricList.action_edit')}
                                aria-label={t('rubricList.action_edit')}
                                aria-describedby={`rubric-card-name-${rubric.id}`}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    actions.onEdit(rubric.id);
                                }}
                            >
                                <Edit2 size={14} />
                            </button>
                            <button
                                className="btn btn-ghost btn-icon btn-sm"
                                title={t('rubricList.archive')}
                                aria-label={t('rubricList.archive')}
                                aria-describedby={`rubric-card-name-${rubric.id}`}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    actions.onArchive(rubric);
                                }}
                            >
                                <Archive size={14} />
                            </button>
                            <button
                                className="btn btn-ghost btn-icon btn-sm"
                                title={t('rubricList.action_delete')}
                                aria-label={t('rubricList.action_delete')}
                                aria-describedby={`rubric-card-name-${rubric.id}`}
                                style={{ color: 'var(--red-text)' }}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    actions.onDelete(rubric);
                                }}
                            >
                                <Trash2 size={14} />
                            </button>
                        </div>
                    </div>

                    <div
                        style={{
                            display: 'flex',
                            gap: 8,
                            flexWrap: 'wrap',
                            marginBottom: 14,
                        }}
                    >
                        {folderLabel && <FolderLocationBadge path={folderLabel} />}
                        {sharing && <SharingBadge sharing={sharing} />}
                        <span className="badge badge-blue">
                            {t('rubricList.criteria_badge', { count: rubric.criteria.length })}
                        </span>
                        <span className="badge badge-purple">
                            {t('rubricList.levels_badge', { count: rubric.criteria[0]?.levels.length ?? 0 })}
                        </span>
                        <span className="badge badge-green">
                            {t('rubricList.students_graded_badge', { count: gradedCount })}
                        </span>
                        {rubric.cefrTargetLevel && <CefrBadge level={rubric.cefrTargetLevel} size="sm" />}
                    </div>

                    {rubric.description && (
                        <p className="text-muted text-sm truncate" style={{ marginBottom: 14 }}>
                            {rubric.description}
                        </p>
                    )}

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <button className="btn btn-primary btn-sm" onClick={() => actions.onEdit(rubric.id)}>
                            <Edit2 size={14} /> {t('rubricList.edit_rubric')}
                        </button>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            <button
                                className="btn btn-secondary btn-sm"
                                style={{ flex: '1 1 auto' }}
                                onClick={() => actions.onGradeStudents(rubric.id)}
                            >
                                <Users size={14} /> {t('rubricList.grade_students')}
                            </button>
                            <button
                                className="btn btn-secondary btn-sm compare-btn-tutorial"
                                style={{ flex: '1 1 auto' }}
                                title={
                                    hasActiveClass
                                        ? t('rubricList.compare_title_start')
                                        : t('rubricList.compare_title_choose_class')
                                }
                                onClick={() => actions.onCompare(rubric.id)}
                            >
                                <GitCompare size={14} /> {t('rubricList.action_compare')}
                            </button>
                            <button
                                className="btn btn-secondary btn-sm"
                                style={{ flex: '1 1 auto' }}
                                onClick={() => actions.onGroupGrade(rubric)}
                            >
                                <UsersRound size={14} /> {t('rubricList.action_group_grade')}
                            </button>
                            {/* Speaking session launcher */}
                            {classStudents.length > 0 && (
                                <SpeakingStudentMenu
                                    rubricId={rubric.id}
                                    students={classStudents}
                                    onSelect={actions.onSpeakingSelect}
                                />
                            )}
                            <button
                                className="btn btn-ghost btn-icon btn-sm"
                                title={t('rubricList.action_peer_review')}
                                aria-label={t('rubricList.action_peer_review')}
                                aria-describedby={`rubric-card-name-${rubric.id}`}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    actions.onPeerReview(rubric.id);
                                }}
                            >
                                <UserRoundCheck size={14} />
                            </button>
                            <button
                                className="btn btn-ghost btn-icon btn-sm"
                                title={t('rubricList.action_statistics')}
                                aria-label={t('rubricList.action_statistics')}
                                aria-describedby={`rubric-card-name-${rubric.id}`}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    actions.onStatistics(rubric.id);
                                }}
                            >
                                <BarChart3 size={14} />
                            </button>
                            <button
                                className="btn btn-ghost btn-icon btn-sm"
                                title={t('rubricList.action_export')}
                                aria-label={t('rubricList.action_export')}
                                aria-describedby={`rubric-card-name-${rubric.id}`}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    actions.onExport(rubric.id);
                                }}
                            >
                                <Download size={14} />
                            </button>
                        </div>
                    </div>
                </CardTile>
            )}
        </Draggable>
    );
}

export default memo(RubricCard);
