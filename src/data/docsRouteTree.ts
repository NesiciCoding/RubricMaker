import type { TFunction } from 'i18next';

export interface RouteNode {
    path: string;
    label: string;
    description: string;
    color: string;
    children?: RouteNode[];
    badge?: 'public' | 'student' | 'admin';
}

export function getRouteTree(t: TFunction): RouteNode[] {
    return [
        {
            path: '/',
            label: t('docs.route_dashboard_label'),
            description: t('docs.route_dashboard_desc'),
            color: '#6366f1',
        },
        {
            path: '/rubrics',
            label: t('docs.route_rubrics_label'),
            description: t('docs.route_rubrics_desc'),
            color: '#3b82f6',
            children: [
                {
                    path: '/rubrics/new',
                    label: t('docs.route_rubrics_new_label'),
                    description: t('docs.route_rubrics_new_desc'),
                    color: '#3b82f6',
                },
                {
                    path: '/rubrics/import/:code',
                    label: t('docs.route_rubric_import_label'),
                    description: t('docs.route_rubric_import_desc'),
                    color: '#3b82f6',
                },
                {
                    path: '/rubrics/:id',
                    label: t('docs.route_rubric_builder_label'),
                    description: t('docs.route_rubric_builder_desc'),
                    color: '#3b82f6',
                    children: [
                        {
                            path: '/rubrics/:rubricId/grade',
                            label: t('docs.route_rubric_queue_label'),
                            description: t('docs.route_rubric_queue_desc'),
                            color: '#8b5cf6',
                        },
                        {
                            path: '/rubrics/:rubricId/grade/:studentId',
                            label: t('docs.route_grade_student_label'),
                            description: t('docs.route_grade_student_desc'),
                            color: '#8b5cf6',
                        },
                        {
                            path: '/rubrics/:rubricId/peer-review',
                            label: t('docs.route_peer_review_roster_label'),
                            description: t('docs.route_peer_review_roster_desc'),
                            color: '#8b5cf6',
                        },
                        {
                            path: '/rubrics/:rubricId/peer-review/:studentId',
                            label: t('docs.route_peer_review_label'),
                            description: t('docs.route_peer_review_desc'),
                            color: '#8b5cf6',
                            badge: 'student',
                        },
                        {
                            path: '/rubrics/:rubricId/peer-analytics',
                            label: t('docs.route_peer_analytics_label'),
                            description: t('docs.route_peer_analytics_desc'),
                            color: '#8b5cf6',
                        },
                        {
                            path: '/rubrics/:rubricId/self-assess/:studentId',
                            label: t('docs.route_self_assess_label'),
                            description: t('docs.route_self_assess_desc'),
                            color: '#8b5cf6',
                            badge: 'student',
                        },
                        {
                            path: '/rubrics/:rubricId/compare',
                            label: t('docs.route_comparative_grading_label'),
                            description: t('docs.route_comparative_grading_desc'),
                            color: '#06b6d4',
                            children: [
                                {
                                    path: '/rubrics/:rubricId/compare/:classId',
                                    label: t('docs.route_comparative_class_label'),
                                    description: t('docs.route_comparative_class_desc'),
                                    color: '#06b6d4',
                                },
                            ],
                        },
                        {
                            path: '/rubrics/:rubricId/speaking/:studentId',
                            label: t('docs.route_speaking_session_label'),
                            description: t('docs.route_speaking_session_desc'),
                            color: '#f59e0b',
                        },
                    ],
                },
            ],
        },
        {
            path: '/marketplace',
            label: t('docs.route_marketplace_label'),
            description: t('docs.route_marketplace_desc'),
            color: '#3b82f6',
        },
        {
            path: '/tests',
            label: t('docs.route_tests_label'),
            description: t('docs.route_tests_desc'),
            color: '#3b82f6',
            children: [
                {
                    path: '/tests/new',
                    label: t('docs.route_tests_new_label'),
                    description: t('docs.route_tests_new_desc'),
                    color: '#3b82f6',
                },
                {
                    path: '/tests/:testId',
                    label: t('docs.route_test_builder_label'),
                    description: t('docs.route_test_builder_desc'),
                    color: '#3b82f6',
                },
                {
                    path: '/tests/:testId/results/:studentTestId',
                    label: t('docs.route_test_results_label'),
                    description: t('docs.route_test_results_desc'),
                    color: '#3b82f6',
                },
                {
                    path: '/tests/:testId/grade',
                    label: t('docs.route_test_queue_label', { defaultValue: 'Test grading queue' }),
                    description: t('docs.route_test_queue_desc', {
                        defaultValue: 'Grade open-ended test answers, then continue to the next student.',
                    }),
                    color: '#3b82f6',
                },
                {
                    path: '/tests/:testId/monitor',
                    label: t('docs.route_test_monitor_label'),
                    description: t('docs.route_test_monitor_desc'),
                    color: '#3b82f6',
                },
                {
                    path: '/tests/:testId/scores',
                    label: t('docs.route_test_scores_label'),
                    description: t('docs.route_test_scores_desc'),
                    color: '#3b82f6',
                },
            ],
        },
        {
            path: '/essays',
            label: t('docs.route_essays_label'),
            description: t('docs.route_essays_desc'),
            color: '#6366f1',
            children: [
                {
                    path: '/essays/new',
                    label: t('docs.route_essays_new_label'),
                    description: t('docs.route_essays_new_desc'),
                    color: '#6366f1',
                },
                {
                    path: '/essays/:teacherKey',
                    label: t('docs.route_essay_builder_label'),
                    description: t('docs.route_essay_builder_desc'),
                    color: '#6366f1',
                    children: [
                        {
                            path: '/essays/:teacherKey/monitor',
                            label: t('docs.route_essay_monitor_label'),
                            description: t('docs.route_essay_monitor_desc'),
                            color: '#8b5cf6',
                            children: [
                                {
                                    path: '/essays/:teacherKey/monitor/project/:studentId',
                                    label: t('docs.route_essay_projector_label'),
                                    description: t('docs.route_essay_projector_desc'),
                                    color: '#8b5cf6',
                                },
                            ],
                        },
                    ],
                },
            ],
        },
        {
            path: '/live',
            label: t('docs.route_live_label'),
            description: t('docs.route_live_desc'),
            color: 'var(--purple-text)',
            children: [
                {
                    path: '/live/new',
                    label: t('docs.route_live_new_label', { defaultValue: 'New live writing session' }),
                    description: t('docs.route_live_new_desc', {
                        defaultValue: 'Create a draft live writing session.',
                    }),
                    color: 'var(--purple-text)',
                },
                {
                    path: '/live/:sessionId',
                    label: t('docs.route_live_session_label'),
                    description: t('docs.route_live_session_desc'),
                    color: 'var(--purple-text)',
                },
                {
                    path: '/live/:sessionId/project',
                    label: t('docs.route_live_project_label'),
                    description: t('docs.route_live_project_desc'),
                    color: 'var(--purple-text)',
                },
            ],
        },
        {
            path: '/join',
            label: t('docs.route_join_entry_label', { defaultValue: 'Join a live session' }),
            description: t('docs.route_join_entry_desc', {
                defaultValue: 'Enter a live writing code without an account.',
            }),
            color: 'var(--purple-text)',
            badge: 'public',
            children: [
                {
                    path: '/join/:code',
                    label: t('docs.route_join_label'),
                    description: t('docs.route_join_desc'),
                    color: 'var(--purple-text)',
                    badge: 'student',
                },
            ],
        },
        {
            path: '/students',
            label: t('docs.route_students_label'),
            description: t('docs.route_students_desc'),
            color: '#10b981',
            children: [
                {
                    path: '/students/:id',
                    label: t('docs.route_student_profile_label'),
                    description: t('docs.route_student_profile_desc'),
                    color: '#10b981',
                    children: [
                        {
                            path: '/students/:id/cefr-overview',
                            label: t('docs.route_student_cefr_overview_label'),
                            description: t('docs.route_student_cefr_overview_desc'),
                            color: '#10b981',
                        },
                        {
                            path: '/students/:id/learning-path',
                            label: t('docs.route_learning_path_label'),
                            description: t('docs.route_learning_path_desc'),
                            color: '#10b981',
                        },
                        {
                            path: '/students/:id/grammar-overview',
                            label: t('docs.route_student_grammar_overview_label'),
                            description: t('docs.route_student_grammar_overview_desc'),
                            color: '#10b981',
                        },
                    ],
                },
            ],
        },
        {
            path: '/cefr-overview',
            label: t('docs.route_cefr_overview_label'),
            description: t('docs.route_cefr_overview_desc'),
            color: '#f59e0b',
        },
        {
            path: '/grammar-overview',
            label: t('docs.route_grammar_overview_label'),
            description: t('docs.route_grammar_overview_desc'),
            color: '#f59e0b',
        },
        {
            path: '/vocabulary',
            label: t('docs.route_vocabulary_label'),
            description: t('docs.route_vocabulary_desc'),
            color: '#f59e0b',
        },
        {
            path: '/flashcards',
            label: t('docs.route_flashcards_label'),
            description: t('docs.route_flashcards_desc'),
            color: '#f59e0b',
            children: [
                {
                    path: '/flashcards/:id',
                    label: t('docs.route_flashcard_deck_label'),
                    description: t('docs.route_flashcard_deck_desc'),
                    color: '#f59e0b',
                },
            ],
        },
        {
            path: '/news-flashes',
            label: t('docs.route_news_flashes_label'),
            description: t('docs.route_news_flashes_desc'),
            color: '#f59e0b',
        },
        {
            path: '/portal/:studentId',
            label: t('docs.route_student_portal_label'),
            description: t('docs.route_student_portal_desc'),
            color: '#06b6d4',
            badge: 'public',
            children: [
                {
                    path: '/portal/:studentId/marks',
                    label: t('docs.route_student_marks_label'),
                    description: t('docs.route_student_marks_desc'),
                    color: '#ef4444',
                    badge: 'student',
                },
                {
                    path: '/portal/:studentId/flashcards/:deckId',
                    label: t('docs.route_flashcard_study_label'),
                    description: t('docs.route_flashcard_study_desc'),
                    color: '#06b6d4',
                    badge: 'student',
                },
                {
                    path: '/portal/:studentId/peer-review/:assignmentId',
                    label: t('docs.route_portal_peer_review_label'),
                    description: t('docs.route_portal_peer_review_desc'),
                    color: '#06b6d4',
                    badge: 'student',
                },
            ],
        },
        {
            path: '/feedback/:code',
            label: t('docs.route_feedback_label'),
            description: t('docs.route_feedback_desc'),
            color: '#06b6d4',
            badge: 'student',
        },
        {
            path: '/preview/:code',
            label: t('docs.route_preview_label'),
            description: t('docs.route_preview_desc'),
            color: '#06b6d4',
            badge: 'public',
        },
        {
            path: '/essay/:code',
            label: t('docs.route_essay_take_label'),
            description: t('docs.route_essay_take_desc'),
            color: '#06b6d4',
            badge: 'student',
        },
        {
            path: '/test/:code',
            label: t('docs.route_take_test_label'),
            description: t('docs.route_take_test_desc'),
            color: '#06b6d4',
            badge: 'student',
        },
        {
            path: '/attachments',
            label: t('docs.route_attachments_label'),
            description: t('docs.route_attachments_desc'),
            color: '#64748b',
        },
        {
            path: '/comments',
            label: t('docs.route_comments_label'),
            description: t('docs.route_comments_desc'),
            color: '#64748b',
        },
        {
            path: '/question-bank',
            label: t('docs.route_question_bank_label'),
            description: t('docs.route_question_bank_desc'),
            color: '#64748b',
        },
        {
            path: '/statistics',
            label: t('docs.route_statistics_label'),
            description: t('docs.route_statistics_desc'),
            color: '#64748b',
        },
        {
            path: '/activity-dashboard',
            label: t('docs.route_activity_dashboard_label'),
            description: t('docs.route_activity_dashboard_desc'),
            color: '#0ea5e9',
        },
        {
            path: '/to-grade',
            label: t('docs.route_to_grade_label'),
            description: t('docs.route_to_grade_desc'),
            color: '#f59e0b',
        },
        {
            path: '/moderation',
            label: t('docs.route_moderation_label'),
            description: t('docs.route_moderation_desc'),
            color: '#f59e0b',
        },
        {
            path: '/messages',
            label: t('docs.route_messages_label'),
            description: t('docs.route_messages_desc'),
            color: '#f59e0b',
        },
        {
            path: '/notifications',
            label: t('docs.route_notifications_label'),
            description: t('docs.route_notifications_desc'),
            color: '#f59e0b',
        },
        {
            path: '/export',
            label: t('docs.route_export_label'),
            description: t('docs.route_export_desc'),
            color: '#64748b',
        },
        {
            path: '/settings',
            label: t('docs.route_settings_label'),
            description: t('docs.route_settings_desc'),
            color: '#64748b',
        },
        {
            path: '/admin',
            label: t('docs.route_admin_label'),
            description: t('docs.route_admin_desc'),
            color: '#ef4444',
            badge: 'admin',
        },
        {
            path: '/privacy',
            label: t('docs.route_privacy_label'),
            description: t('docs.route_privacy_desc'),
            color: '#94a3b8',
            badge: 'public',
        },
        {
            path: '/docs',
            label: t('docs.route_docs_label', { defaultValue: 'Docs' }),
            description: t('docs.route_docs_desc', {
                defaultValue: 'This documentation — route map and guides for every page.',
            }),
            color: '#94a3b8',
        },
    ];
}

export function getDocsRoutePaths(t: TFunction): string[] {
    const out: string[] = [];
    const walk = (nodes: RouteNode[]) => {
        for (const n of nodes) {
            out.push(n.path);
            if (n.children) walk(n.children);
        }
    };
    walk(getRouteTree(t));
    return out;
}
