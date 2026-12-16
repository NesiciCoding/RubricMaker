import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { LogOut } from 'lucide-react';
import { portalReturnPath } from '../../utils/portalReturn';
import { buildSebQuitUrl, isRunningInSEB, quitSafeExamBrowser } from '../../utils/sebConfig';

/**
 * The way out of a student task page (#1526): back to the portal tab that opened it, otherwise the
 * start page, which is the portal for a signed-in student and the landing page for anyone else.
 */
export function LeaveTaskLink({ portalOnly = false }: { portalOnly?: boolean }) {
    const { t } = useTranslation();
    const [params] = useSearchParams();
    // The exam config lets Safe Exam Browser open any page of the app but never quit on its own, so
    // a link into the app would strand the student in the kiosk. Quitting is the only way out.
    if (isRunningInSEB()) {
        if (portalOnly) return null;
        return (
            <button
                type="button"
                className="btn btn-secondary"
                onClick={() => quitSafeExamBrowser(buildSebQuitUrl())}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
                <LogOut size={14} aria-hidden="true" /> {t('tests.taking.seb_quit')}
            </button>
        );
    }
    const portal = portalReturnPath(params);
    if (!portal && portalOnly) return null;
    return (
        <Link className="btn btn-secondary" to={portal ?? '/'}>
            {portal ? t('sharedPages.back_to_portal') : t('sharedPages.go_start')}
        </Link>
    );
}
