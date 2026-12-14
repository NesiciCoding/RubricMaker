import { useLocation } from 'react-router-dom';
import { ListPageSkeleton } from './Skeleton';
import { ROUTE_SKELETON_RULES, STUDENT_TAB_SKELETONS } from './routeSkeletonRules';

export default function RouteSkeleton() {
    const { pathname, search } = useLocation();
    const tabShape = /^\/students\/[^/]+\/?$/.test(pathname)
        ? STUDENT_TAB_SKELETONS[new URLSearchParams(search).get('tab') ?? '']
        : undefined;
    const match = ROUTE_SKELETON_RULES.find(([re]) => re.test(pathname));
    const Shape = tabShape ?? (match ? match[1] : ListPageSkeleton);
    return <Shape />;
}
