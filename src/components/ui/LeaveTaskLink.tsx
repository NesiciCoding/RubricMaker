import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { portalReturnPath } from '../../utils/portalReturn';

/**
 * The way out of a student task page (#1526): back to the portal tab that opened it, otherwise the
 * start page, which is the portal for a signed-in student and the landing page for anyone else.
 */
export function LeaveTaskLink({ portalOnly = false }: { portalOnly?: boolean }) {
    const { t } = useTranslation();
    const [params] = useSearchParams();
    const portal = portalReturnPath(params);
    if (!portal && portalOnly) return null;
    return (
        <Link className="btn btn-secondary" to={portal ?? '/'}>
            {portal ? t('sharedPages.back_to_portal') : t('sharedPages.go_start')}
        </Link>
    );
}
