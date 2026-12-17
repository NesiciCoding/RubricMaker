import { BackupRestoreCard, SampleDataCard } from '../Settings/BackupCards';
import { RoleReferenceCard } from '../Settings/RoleReferenceCard';
import { resolveUserRole } from '../../utils/userRole';
import { useSettings } from '../../context/AppContext';

/**
 * Backup and restore, sample data in development builds, and what each role may do: the
 * administration that used to sit in Settings → Administration (#1527).
 */
export default function BackupTab() {
    const { settings } = useSettings();
    return (
        <>
            <BackupRestoreCard />
            {import.meta.env.DEV && <SampleDataCard />}
            <RoleReferenceCard current={resolveUserRole(settings.userRole)} />
        </>
    );
}
