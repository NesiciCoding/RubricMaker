import type { Step } from 'react-joyride';
import type { TFunction } from 'i18next';
import { getPageTourSteps, type TourActionMap } from './PageTourSteps';

export function getGradingTourSteps(t: TFunction): Step[] {
    return getPageTourSteps(t, 'grading');
}

export function getRubricBuilderTourSteps(t: TFunction): Step[] {
    return getPageTourSteps(t, 'rubricbuilder');
}

export function getExportTourSteps(t: TFunction, actions?: TourActionMap): Step[] {
    return getPageTourSteps(t, 'export', actions);
}

export function getStatisticsTourSteps(t: TFunction, actions?: TourActionMap): Step[] {
    return getPageTourSteps(t, 'statistics', actions);
}

export function getComparativeTourSteps(t: TFunction): Step[] {
    return getPageTourSteps(t, 'comparative');
}

export function getEssayBuilderTourSteps(t: TFunction): Step[] {
    return getPageTourSteps(t, 'essaybuilder');
}

export function getTestBuilderTourSteps(t: TFunction): Step[] {
    return getPageTourSteps(t, 'testbuilder');
}

export function getActivityDashboardTourSteps(t: TFunction): Step[] {
    return getPageTourSteps(t, 'activity');
}

export function getCefrOverviewTourSteps(t: TFunction): Step[] {
    return getPageTourSteps(t, 'cefr');
}

export function getSpeakingTourSteps(t: TFunction): Step[] {
    return getPageTourSteps(t, 'speaking');
}

export function getStudentProfileTourSteps(t: TFunction): Step[] {
    return getPageTourSteps(t, 'studentprofile');
}

export function getStudentsTourSteps(t: TFunction): Step[] {
    return getPageTourSteps(t, 'students');
}

interface WelcomeTourOptions {
    includeDashboardSteps?: boolean;
}

export function getTutorialSteps(t: TFunction, { includeDashboardSteps = true }: WelcomeTourOptions = {}): Step[] {
    return [
        {
            target: 'body',
            title: t('tutorial.step_welcome_title'),
            content: t('tutorial.step_welcome_content'),
            placement: 'center',
            skipBeacon: true,
        },
        {
            target: '.nav-rail',
            title: t('tutorial.step_nav_title'),
            content: t('tutorial.step_nav_content'),
            placement: 'right',
            skipBeacon: true,
        },
        ...(includeDashboardSteps
            ? [
                  {
                      target: '[data-tour="dashboard-stats"]',
                      title: t('tutorial.step_overview_title'),
                      content: t('tutorial.step_overview_content'),
                      placement: 'bottom' as const,
                      skipBeacon: true,
                  },
                  {
                      target: '[data-tour="dashboard-needs-grading"]',
                      title: t('tutorial.step_grading_title'),
                      content: t('tutorial.step_grading_content'),
                      placement: 'bottom' as const,
                      skipBeacon: true,
                  },
              ]
            : []),
        {
            target: '[data-tour="/settings"]',
            title: t('tutorial.step_settings_title'),
            content: t('tutorial.step_settings_content'),
            placement: 'right',
            skipBeacon: true,
        },
        {
            target: '[data-tour="help"]',
            title: t('tutorial.step_help_title'),
            content: t('tutorial.step_help_content'),
            placement: 'right',
            skipBeacon: true,
        },
    ];
}

/** Steps that live inside the sidebar, which is an off-canvas drawer on mobile. */
export const SIDEBAR_TOUR_TARGETS = ['.nav-rail', '[data-tour="/settings"]', '[data-tour="help"]'];

const DRAWER_TRANSITION_MS = 350;

/** On mobile the sidebar is an off-canvas drawer, so it must be open while a step highlights it. */
export function withMobileDrawer(steps: Step[], setDrawerOpen: (open: boolean) => void): Step[] {
    return steps.map((step) => {
        const inDrawer = typeof step.target === 'string' && SIDEBAR_TOUR_TARGETS.includes(step.target);
        return {
            ...step,
            placement: step.target === '.nav-rail' ? 'center' : step.placement,
            before: async () => {
                setDrawerOpen(inDrawer);
                if (inDrawer) await new Promise((resolve) => setTimeout(resolve, DRAWER_TRANSITION_MS));
            },
        };
    });
}
