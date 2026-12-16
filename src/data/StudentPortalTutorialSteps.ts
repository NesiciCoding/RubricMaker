import type { Step } from 'react-joyride';
import type { TFunction } from 'i18next';
import { getPageTourSteps, type TourActionMap } from './PageTourSteps';

export function getStudentPortalTutorialSteps(t: TFunction, actions?: TourActionMap): Step[] {
    return getPageTourSteps(t, 'portal', actions);
}
