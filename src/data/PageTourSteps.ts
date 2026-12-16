import type { Step } from 'react-joyride';
import type { TFunction } from 'i18next';

export type TourActionMap = Partial<Record<string, () => void>>;

export interface TourStepDef {
    target: string;
    placement?: Step['placement'];
    prepare?: string;
    titleKey?: string;
    contentKey?: string;
    isFixed?: boolean;
}

export interface TourCatalogEntry {
    id: PageTourId;
    titleKey: string;
    descKey: string;
    path?: string;
}

const step = (target: string, extra: Partial<TourStepDef> = {}): TourStepDef => ({ target, ...extra });

export const PAGE_TOURS = {
    rubrics: [
        step('rl-filters'),
        step('rl-folders', {
            titleKey: 'tutorial.pt_rubrics_3_title',
            contentKey: 'tutorial.pt_rubrics_3_content',
        }),
        step('rl-new', {
            titleKey: 'tutorial.pt_rubrics_2_title',
            contentKey: 'tutorial.pt_rubrics_2_content',
        }),
        step('rl-import', {
            titleKey: 'tutorial.pt_rubrics_4_title',
            contentKey: 'tutorial.pt_rubrics_4_content',
        }),
    ],
    tests: [
        step('tl-filters'),
        step('tl-folders', {
            titleKey: 'tutorial.pt_tests_3_title',
            contentKey: 'tutorial.pt_tests_3_content',
        }),
        step('tl-tools', {
            titleKey: 'tutorial.pt_tests_4_title',
            contentKey: 'tutorial.pt_tests_4_content',
        }),
        step('tl-new', {
            titleKey: 'tutorial.pt_tests_2_title',
            contentKey: 'tutorial.pt_tests_2_content',
        }),
    ],
    essays: [
        step('el-filters'),
        step('el-tabs', {
            titleKey: 'tutorial.pt_essays_3_title',
            contentKey: 'tutorial.pt_essays_3_content',
        }),
        step('el-folders', {
            titleKey: 'tutorial.pt_essays_4_title',
            contentKey: 'tutorial.pt_essays_4_content',
        }),
        step('el-new', {
            titleKey: 'tutorial.pt_essays_2_title',
            contentKey: 'tutorial.pt_essays_2_content',
        }),
    ],
    flashcards: [
        step('fc-new', {
            titleKey: 'tutorial.pt_flashcards_1_title',
            contentKey: 'tutorial.pt_flashcards_1_content',
        }),
        step('fc-folders', {
            titleKey: 'tutorial.pt_flashcards_3_title',
            contentKey: 'tutorial.pt_flashcards_3_content',
        }),
        step('fc-content', {
            titleKey: 'tutorial.pt_flashcards_2_title',
            contentKey: 'tutorial.pt_flashcards_2_content',
        }),
    ],
    comments: [
        step('cb-manager'),
        step('cb-search', {
            titleKey: 'tutorial.pt_comments_2_title',
            contentKey: 'tutorial.pt_comments_2_content',
        }),
        step('cb-new', {
            titleKey: 'tutorial.pt_comments_3_title',
            contentKey: 'tutorial.pt_comments_3_content',
        }),
        step('cb-list', {
            titleKey: 'tutorial.pt_comments_4_title',
            contentKey: 'tutorial.pt_comments_4_content',
        }),
    ],
    attachments: [
        step('att-dropzone'),
        step('att-rubric'),
        step('att-student', {
            titleKey: 'tutorial.pt_attachments_3_title',
            contentKey: 'tutorial.pt_attachments_3_content',
        }),
        step('att-list', {
            titleKey: 'tutorial.pt_attachments_4_title',
            contentKey: 'tutorial.pt_attachments_4_content',
        }),
    ],
    questions: [
        step('qb-manager'),
        step('qb-tools', {
            titleKey: 'tutorial.pt_questions_2_title',
            contentKey: 'tutorial.pt_questions_2_content',
        }),
        step('qb-filters', {
            titleKey: 'tutorial.pt_questions_3_title',
            contentKey: 'tutorial.pt_questions_3_content',
        }),
        step('qb-list', {
            titleKey: 'tutorial.pt_questions_4_title',
            contentKey: 'tutorial.pt_questions_4_content',
        }),
    ],
    settings: [
        step('set-tabs'),
        step('set-display', { prepare: 'settings-general' }),
        step('set-teaching', {
            prepare: 'settings-teaching',
            titleKey: 'tutorial.pt_settings_4_title',
            contentKey: 'tutorial.pt_settings_4_content',
        }),
        step('set-standards', {
            prepare: 'settings-teaching',
            titleKey: 'tutorial.pt_settings_5_title',
            contentKey: 'tutorial.pt_settings_5_content',
        }),
        step('set-admin', {
            prepare: 'settings-administration',
            titleKey: 'tutorial.pt_settings_6_title',
            contentKey: 'tutorial.pt_settings_6_content',
        }),
        step('set-tutorial', {
            prepare: 'settings-general',
            titleKey: 'tutorial.pt_settings_3_title',
            contentKey: 'tutorial.pt_settings_3_content',
        }),
    ],
    messages: [
        step('msg-content', {
            titleKey: 'tutorial.pt_messages_2_title',
            contentKey: 'tutorial.pt_messages_2_content',
        }),
        step('msg-filters', {
            titleKey: 'tutorial.pt_messages_3_title',
            contentKey: 'tutorial.pt_messages_3_content',
        }),
        step('msg-new', {
            titleKey: 'tutorial.pt_messages_1_title',
            contentKey: 'tutorial.pt_messages_1_content',
        }),
        step('msg-threads', {
            titleKey: 'tutorial.pt_messages_4_title',
            contentKey: 'tutorial.pt_messages_4_content',
        }),
    ],
    vocab: [
        step('voc-views'),
        step('voc-filters'),
        step('voc-detail', {
            titleKey: 'tutorial.pt_vocab_3_title',
            contentKey: 'tutorial.pt_vocab_3_content',
        }),
        step('voc-drill', {
            titleKey: 'tutorial.pt_vocab_4_title',
            contentKey: 'tutorial.pt_vocab_4_content',
        }),
    ],
    moderation: [
        step('mod-threshold'),
        step('mod-queue', {
            titleKey: 'tutorial.pt_moderation_2_title',
            contentKey: 'tutorial.pt_moderation_2_content',
        }),
        step('mod-actions', {
            titleKey: 'tutorial.pt_moderation_3_title',
            contentKey: 'tutorial.pt_moderation_3_content',
        }),
    ],
    news: [
        step('nf-new'),
        step('nf-list', {
            titleKey: 'tutorial.pt_news_3_title',
            contentKey: 'tutorial.pt_news_3_content',
        }),
        step('nf-content', {
            titleKey: 'tutorial.pt_news_2_title',
            contentKey: 'tutorial.pt_news_2_content',
        }),
    ],
    market: [
        step('mp-intro'),
        step('mp-filters', {
            titleKey: 'tutorial.pt_market_3_title',
            contentKey: 'tutorial.pt_market_3_content',
        }),
        step('mp-list', {
            titleKey: 'tutorial.pt_market_4_title',
            contentKey: 'tutorial.pt_market_4_content',
        }),
        step('mp-publish', {
            titleKey: 'tutorial.pt_market_2_title',
            contentKey: 'tutorial.pt_market_2_content',
        }),
    ],
    scefr: [step('scefr-header'), step('scefr-grid')],
    lpath: [step('slp-header'), step('slp-recs')],
    tresults: [step('tr-summary'), step('tr-integrity'), step('tr-questions')],
    monitor: [
        step('lm-controls'),
        step('lm-sort'),
        step('lm-grid', {
            titleKey: 'tutorial.pt_monitor_3_title',
            contentKey: 'tutorial.pt_monitor_3_content',
        }),
    ],
    admin: [
        step('admin-tabs'),
        step('admin-content'),
        step('admin-settings-link', {
            titleKey: 'tutorial.pt_admin_3_title',
            contentKey: 'tutorial.pt_admin_3_content',
        }),
    ],
    peerreview: [step('pr-header'), step('pr-rounds')],
    selfassess: [step('sa-header'), step('sa-instructions'), step('sa-descriptors')],
    peeranalytics: [
        step('pa-header'),
        step('pa-heatmap'),
        step('pa-reviewers', {
            titleKey: 'tutorial.pt_peeranalytics_3_title',
            contentKey: 'tutorial.pt_peeranalytics_3_content',
        }),
        step('pa-trends', {
            titleKey: 'tutorial.pt_peeranalytics_4_title',
            contentKey: 'tutorial.pt_peeranalytics_4_content',
        }),
    ],
    deck: [
        step('fd-settings'),
        step('fd-style', {
            titleKey: 'tutorial.pt_deck_3_title',
            contentKey: 'tutorial.pt_deck_3_content',
        }),
        step('fd-cards', {
            titleKey: 'tutorial.pt_deck_2_title',
            contentKey: 'tutorial.pt_deck_2_content',
        }),
        step('fd-tools', {
            titleKey: 'tutorial.pt_deck_4_title',
            contentKey: 'tutorial.pt_deck_4_content',
        }),
    ],
    studyflash: [step('sf-header'), step('sf-progress'), step('sf-session')],
    rubricqueue: [
        step('queue-modes', {
            titleKey: 'tutorial.pt_rubricqueue_4_title',
            contentKey: 'tutorial.pt_rubricqueue_4_content',
        }),
        step('rq-summary', {
            titleKey: 'tutorial.pt_rubricqueue_1_title',
            contentKey: 'tutorial.pt_rubricqueue_1_content',
        }),
        step('rq-classes', {
            titleKey: 'tutorial.pt_rubricqueue_2_title',
            contentKey: 'tutorial.pt_rubricqueue_2_content',
        }),
        step('rq-filters', {
            titleKey: 'tutorial.pt_rubricqueue_3_title',
            contentKey: 'tutorial.pt_rubricqueue_3_content',
        }),
    ],
    testqueue: [step('tq-views'), step('tq-groups'), step('tq-detail'), step('tq-keys')],
    scoresheet: [
        step('ss-controls'),
        step('ss-norm', { prepare: 'scoresheet-sheet' }),
        step('ss-grid', { prepare: 'scoresheet-sheet' }),
    ],
    grammar: [step('go-filters'), step('go-matrix'), step('go-reteach')],
    livelist: [step('lwl-new'), step('lwl-sessions')],
    livesession: [step('lws-setup'), step('lws-actions'), step('lws-join'), step('lws-projector')],
    peerroster: [
        step('prr-assign', {
            titleKey: 'tutorial.pt_peerroster_3_title',
            contentKey: 'tutorial.pt_peerroster_3_content',
        }),
        step('prr-table', {
            titleKey: 'tutorial.pt_peerroster_1_title',
            contentKey: 'tutorial.pt_peerroster_1_content',
        }),
        step('prr-analytics', {
            titleKey: 'tutorial.pt_peerroster_2_title',
            contentKey: 'tutorial.pt_peerroster_2_content',
        }),
    ],
    tograde: [step('tg-summary'), step('tg-sections'), step('tg-moderation')],
    studentgrammar: [step('sg-header'), step('sg-stats'), step('sg-categories')],
    markedessays: [step('sm-header'), step('sm-docs')],
    studentpeerreview: [step('spr-intro'), step('spr-criteria'), step('spr-overall'), step('spr-submit')],
    studenttest: [step('st-progress'), step('st-question'), step('st-submit')],
    studentessay: [step('se-prompt'), step('se-editor'), step('se-actions')],
    studentlivewrite: [step('sl-join'), step('sl-editor'), step('sl-actions')],
    studentfeedback: [step('sfb-header'), step('sfb-criteria'), step('sfb-overall')],
    grading: [
        step('grading-criteria', {
            placement: 'top',
            titleKey: 'tutorial.grading_step_criteria_title',
            contentKey: 'tutorial.grading_step_criteria_content',
        }),
        step('grading-level-btn', {
            placement: 'top',
            titleKey: 'tutorial.grading_step_level_title',
            contentKey: 'tutorial.grading_step_level_content',
        }),
        step('grading-comment', {
            placement: 'top',
            titleKey: 'tutorial.grading_step_comment_title',
            contentKey: 'tutorial.grading_step_comment_content',
        }),
        step('grading-modifier', {
            placement: 'top',
            titleKey: 'tutorial.grading_step_modifier_title',
            contentKey: 'tutorial.grading_step_modifier_content',
        }),
        step('grading-footer', {
            placement: 'top',
            titleKey: 'tutorial.grading_step_footer_title',
            contentKey: 'tutorial.grading_step_footer_content',
        }),
    ],
    rubricbuilder: [
        step('rb-meta', { titleKey: 'tutorial.rb_step_meta_title', contentKey: 'tutorial.rb_step_meta_content' }),
        step('rb-scoring-mode', {
            placement: 'top',
            titleKey: 'tutorial.rb_step_scoring_title',
            contentKey: 'tutorial.rb_step_scoring_content',
        }),
        step('rb-criteria-section', {
            placement: 'top',
            titleKey: 'tutorial.rb_step_criteria_title',
            contentKey: 'tutorial.rb_step_criteria_content',
        }),
        step('rb-view-modes', { titleKey: 'tutorial.rb_step_view_title', contentKey: 'tutorial.rb_step_view_content' }),
        step('rb-save', {
            placement: 'bottom',
            isFixed: true,
            titleKey: 'tutorial.rb_step_save_title',
            contentKey: 'tutorial.rb_step_save_content',
        }),
    ],
    export: [
        step('export-types', {
            titleKey: 'tutorial.export_step_types_title',
            contentKey: 'tutorial.export_step_types_content',
        }),
        step('export-rubric', {
            prepare: 'export-rubric',
            titleKey: 'tutorial.export_step_rubric_title',
            contentKey: 'tutorial.export_step_rubric_content',
        }),
        step('export-template', {
            prepare: 'export-rubric',
            titleKey: 'tutorial.export_step_template_title',
            contentKey: 'tutorial.export_step_template_content',
        }),
        step('export-grades', {
            placement: 'top',
            prepare: 'export-rubric',
            titleKey: 'tutorial.export_step_grades_title',
            contentKey: 'tutorial.export_step_grades_content',
        }),
        step('export-rubric-students', {
            titleKey: 'tutorial.export_step_students_title',
            contentKey: 'tutorial.export_step_students_content',
        }),
        step('export-reports', {
            prepare: 'export-reports',
            titleKey: 'tutorial.export_step_reports_title',
            contentKey: 'tutorial.export_step_reports_content',
        }),
        step('export-exam-booklet', {
            prepare: 'export-exam',
            titleKey: 'tutorial.export_step_exam_title',
            contentKey: 'tutorial.export_step_exam_content',
        }),
        step('export-essays', {
            prepare: 'export-essays',
            titleKey: 'tutorial.export_step_essays_title',
            contentKey: 'tutorial.export_step_essays_content',
        }),
    ],
    statistics: [
        step('stats-controls', {
            titleKey: 'tutorial.stats_step_controls_title',
            contentKey: 'tutorial.stats_step_controls_content',
        }),
        step('stats-distribution', {
            prepare: 'stats-rubric',
            titleKey: 'tutorial.stats_step_distribution_title',
            contentKey: 'tutorial.stats_step_distribution_content',
        }),
        step('stats-criterion-chart', {
            placement: 'top',
            prepare: 'stats-rubric',
            titleKey: 'tutorial.stats_step_criterion_title',
            contentKey: 'tutorial.stats_step_criterion_content',
        }),
        step('stats-customize', {
            titleKey: 'tutorial.stats_step_customize_title',
            contentKey: 'tutorial.stats_step_customize_content',
        }),
        step('stats-query', {
            prepare: 'stats-query',
            titleKey: 'tutorial.stats_step_query_title',
            contentKey: 'tutorial.stats_step_query_content',
        }),
    ],
    comparative: [
        step('cg-header', { titleKey: 'tutorial.cg_step_header_title', contentKey: 'tutorial.cg_step_header_content' }),
        step('cg-center', { titleKey: 'tutorial.cg_step_center_title', contentKey: 'tutorial.cg_step_center_content' }),
        step('cg-compare', {
            placement: 'top',
            titleKey: 'tutorial.cg_step_compare_title',
            contentKey: 'tutorial.cg_step_compare_content',
        }),
        step('cg-save', {
            placement: 'top',
            titleKey: 'tutorial.cg_step_save_title',
            contentKey: 'tutorial.cg_step_save_content',
        }),
    ],
    essaybuilder: [
        step('eb-prompt', { titleKey: 'tutorial.eb_step_prompt_title', contentKey: 'tutorial.eb_step_prompt_content' }),
        step('eb-rubric', {
            placement: 'top',
            titleKey: 'tutorial.eb_step_rubric_title',
            contentKey: 'tutorial.eb_step_rubric_content',
        }),
        step('eb-assign', {
            placement: 'top',
            titleKey: 'tutorial.eb_step_assign_title',
            contentKey: 'tutorial.eb_step_assign_content',
        }),
        step('eb-monitor', {
            placement: 'top',
            titleKey: 'tutorial.eb_step_monitor_title',
            contentKey: 'tutorial.eb_step_monitor_content',
        }),
    ],
    testbuilder: [
        step('tb-details', {
            titleKey: 'tutorial.tb_step_details_title',
            contentKey: 'tutorial.tb_step_details_content',
        }),
        step('tb-settings', {
            placement: 'top',
            titleKey: 'tutorial.tb_step_settings_title',
            contentKey: 'tutorial.tb_step_settings_content',
        }),
        step('tb-sections', {
            placement: 'top',
            titleKey: 'tutorial.tb_step_sections_title',
            contentKey: 'tutorial.tb_step_sections_content',
        }),
        step('tb-add-question', {
            placement: 'top',
            titleKey: 'tutorial.tb_step_questions_title',
            contentKey: 'tutorial.tb_step_questions_content',
        }),
    ],
    activity: [
        step('ad-summary', {
            placement: 'top',
            titleKey: 'tutorial.ad_step_summary_title',
            contentKey: 'tutorial.ad_step_summary_content',
        }),
        step('ad-filters', {
            placement: 'bottom',
            titleKey: 'tutorial.ad_step_filters_title',
            contentKey: 'tutorial.ad_step_filters_content',
        }),
        step('ad-grid', {
            placement: 'top',
            titleKey: 'tutorial.ad_step_grid_title',
            contentKey: 'tutorial.ad_step_grid_content',
        }),
        step('ad-activity', {
            placement: 'right',
            titleKey: 'tutorial.ad_step_activity_title',
            contentKey: 'tutorial.ad_step_activity_content',
        }),
        step('ad-cell', {
            placement: 'left',
            titleKey: 'tutorial.ad_step_cell_title',
            contentKey: 'tutorial.ad_step_cell_content',
        }),
    ],
    cefr: [
        step('cefr-controls', {
            titleKey: 'tutorial.cefr_step_controls_title',
            contentKey: 'tutorial.cefr_step_controls_content',
        }),
        step('cefr-view', { titleKey: 'tutorial.cefr_step_view_title', contentKey: 'tutorial.cefr_step_view_content' }),
        step('cefr-heatmap', {
            placement: 'top',
            titleKey: 'tutorial.cefr_step_heatmap_title',
            contentKey: 'tutorial.cefr_step_heatmap_content',
        }),
    ],
    speaking: [
        step('sp-timer', { titleKey: 'tutorial.sp_step_timer_title', contentKey: 'tutorial.sp_step_timer_content' }),
        step('sp-pronunciation', {
            placement: 'top',
            titleKey: 'tutorial.sp_step_pronunciation_title',
            contentKey: 'tutorial.sp_step_pronunciation_content',
        }),
        step('sp-recordings', {
            placement: 'top',
            titleKey: 'tutorial.sp_step_recordings_title',
            contentKey: 'tutorial.sp_step_recordings_content',
        }),
        step('sp-scoring', {
            placement: 'top',
            titleKey: 'tutorial.sp_step_scoring_title',
            contentKey: 'tutorial.sp_step_scoring_content',
        }),
    ],
    studentprofile: [
        step('sprofile-student-tabs', {
            titleKey: 'tutorial.sprofile_step_student_tabs_title',
            contentKey: 'tutorial.sprofile_step_student_tabs_content',
        }),
        step('sprofile-header', {
            titleKey: 'tutorial.sprofile_step_header_title',
            contentKey: 'tutorial.sprofile_step_header_content',
        }),
        step('sprofile-tabs', {
            titleKey: 'tutorial.sprofile_step_tabs_title',
            contentKey: 'tutorial.sprofile_step_tabs_content',
        }),
        step('sprofile-speaking', {
            titleKey: 'tutorial.sprofile_step_speaking_title',
            contentKey: 'tutorial.sprofile_step_speaking_content',
        }),
    ],
    students: [
        step('students-roster', {
            placement: 'top',
            titleKey: 'tutorial.students_step_roster_title',
            contentKey: 'tutorial.students_step_roster_content',
        }),
        step('students-add', {
            titleKey: 'tutorial.students_step_add_title',
            contentKey: 'tutorial.students_step_add_content',
        }),
        step('students-import', {
            titleKey: 'tutorial.students_step_import_title',
            contentKey: 'tutorial.students_step_import_content',
        }),
    ],
    portal: [
        step('body', {
            placement: 'center',
            titleKey: 'studentPortal.tour_welcome_title',
            contentKey: 'studentPortal.tour_welcome_content',
        }),
        step('portal-header-actions', {
            titleKey: 'studentPortal.tour_copy_link_title',
            contentKey: 'studentPortal.tour_copy_link_content',
        }),
        step('portal-tabs', {
            titleKey: 'studentPortal.tour_tabs_title',
            contentKey: 'studentPortal.tour_tabs_content',
        }),
        step('portal-stats', {
            titleKey: 'studentPortal.tour_stats_title',
            contentKey: 'studentPortal.tour_stats_content',
        }),
        step('portal-content', {
            titleKey: 'studentPortal.tour_content_title',
            contentKey: 'studentPortal.tour_content_content',
        }),
        step('portal-content', {
            prepare: 'portal-assignments',
            titleKey: 'studentPortal.tour_assignments_title',
            contentKey: 'studentPortal.tour_assignments_content',
        }),
        step('portal-content', {
            prepare: 'portal-feedback',
            titleKey: 'studentPortal.tour_feedback_title',
            contentKey: 'studentPortal.tour_feedback_content',
        }),
        step('portal-content', {
            prepare: 'portal-progress',
            titleKey: 'studentPortal.tour_progress_title',
            contentKey: 'studentPortal.tour_progress_content',
        }),
    ],
} satisfies Record<string, TourStepDef[]>;

export type PageTourId = keyof typeof PAGE_TOURS;

const CATALOG_PATHS: Partial<Record<PageTourId, string>> = {
    rubrics: '/rubrics',
    tests: '/tests',
    essays: '/essays',
    flashcards: '/flashcards',
    comments: '/library?tab=comments',
    attachments: '/library?tab=attachments',
    questions: '/library?tab=questions',
    settings: '/settings',
    messages: '/messages',
    vocab: '/progress?tab=vocabulary',
    moderation: '/second-marking',
    news: '/news-flashes',
    market: '/marketplace',
    admin: '/admin',
    grammar: '/progress?tab=grammar',
    livelist: '/live',
    livesession: '/live/new',
    tograde: '/to-grade',
    export: '/export',
    statistics: '/statistics',
    rubricbuilder: '/rubrics/new',
    essaybuilder: '/essays/new',
    testbuilder: '/tests/new',
    students: '/students',
    cefr: '/progress?tab=cefr',
};

export const TOUR_CATALOG: TourCatalogEntry[] = (Object.keys(PAGE_TOURS) as PageTourId[]).map((id) => ({
    id,
    titleKey: PAGE_TOURS[id][0].titleKey ?? `tutorial.pt_${id}_1_title`,
    descKey: PAGE_TOURS[id][0].contentKey ?? `tutorial.pt_${id}_1_content`,
    path: CATALOG_PATHS[id],
}));

const DELAY_MS = 120;

export function getPageTourSteps(t: TFunction, id: PageTourId, actions?: TourActionMap): Step[] {
    return PAGE_TOURS[id].map((def, i) => {
        const action = def.prepare ? actions?.[def.prepare] : undefined;
        const titleKey = def.titleKey ?? `tutorial.pt_${id}_${i + 1}_title`;
        const contentKey = def.contentKey ?? `tutorial.pt_${id}_${i + 1}_content`;
        return {
            target: def.target === 'body' ? 'body' : `[data-tour="${def.target}"]`,
            title: t(titleKey),
            content: t(contentKey),
            placement: def.placement ?? 'bottom',
            skipBeacon: true,
            ...(def.isFixed ? { isFixed: true } : {}),
            ...(action
                ? {
                      before: async () => {
                          action();
                          await new Promise((resolve) => setTimeout(resolve, DELAY_MS));
                      },
                  }
                : {}),
        };
    });
}
