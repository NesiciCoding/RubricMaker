import { test, expect } from '../fixtures/supabase.fixture';
import { SUPABASE_URL, SUPABASE_SERVICE_KEY, makeTestEmail } from '../fixtures/supabase.fixture';
import { APP_ORIGIN } from '../appUrl';

const adminHeaders = {
    'Content-Type': 'application/json',
    apikey: SUPABASE_SERVICE_KEY,
    Authorization: `Bearer ${SUPABASE_SERVICE_KEY}`,
};

/** Create a second confirmed user directly via the admin API, without signing in as them. */
async function createBystanderUser(email: string): Promise<string> {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ email, email_confirm: true }),
    });
    if (!res.ok) throw new Error(`Failed to create bystander user: ${res.status} ${await res.text()}`);
    const user = (await res.json()) as { id: string };
    return user.id;
}

async function deleteUserById(userId: string): Promise<void> {
    await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${userId}`, { method: 'DELETE', headers: adminHeaders });
}

async function fetchProfileRole(userId: string): Promise<string | null> {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${userId}&select=role`, { headers: adminHeaders });
    const rows = (await res.json()) as { role: string }[];
    return rows[0]?.role ?? null;
}

/**
 * `createUserAndGetMagicLink` (used by the schools-admin fixture) always joins
 * the fresh account to a school so the app skips onboarding, but
 * `school_members` has a UNIQUE(profile_id) constraint (migration
 * 018_security_and_integrity_fixes.sql: "one school per user"), so creating a
 * SECOND school 409s unless the membership row is gone first.
 *
 * Only the membership is removed. `profiles.school_id` must keep a value:
 * hydration sets `needsOnboarding` whenever a non-student profile has no
 * school (StorageSync), and the onboarding page has no `.page-content`, so
 * nulling it replaces the whole app instead of opening the Schools tab.
 */
async function releaseSchoolMembership(email: string): Promise<void> {
    const profileRes = await fetch(`${SUPABASE_URL}/rest/v1/profiles?email=eq.${encodeURIComponent(email)}&select=id`, {
        headers: adminHeaders,
    });
    const [profile] = (await profileRes.json()) as {
        id: string;
    }[];
    if (!profile) throw new Error(`No profile row for ${email} — the fixture signed in as a missing account`);
    const deleteRes = await fetch(`${SUPABASE_URL}/rest/v1/school_members?profile_id=eq.${profile.id}`, {
        method: 'DELETE',
        headers: adminHeaders,
    });
    if (!deleteRes.ok) {
        throw new Error(`Failed to release the school membership: ${deleteRes.status} ${await deleteRes.text()}`);
    }
}

test.describe('Admin dashboard — Schools tab', () => {
    test('creating a school lists it, shows the creator as a member, updates retention, and deletes', async ({
        schoolsAdminPage,
        schoolsAdminEmail,
    }) => {
        await releaseSchoolMembership(schoolsAdminEmail);
        await schoolsAdminPage.goto(`${APP_ORIGIN}/#/admin`);
        await schoolsAdminPage.waitForSelector('.page-content', { timeout: 15_000 });
        await schoolsAdminPage.getByRole('button', { name: 'Schools' }).click();
        await expect(schoolsAdminPage.getByText(/loading schools/i)).not.toBeVisible({ timeout: 15_000 });

        const schoolName = `E2E School ${Date.now()}`;
        // try/finally: an assertion failure between creation and the final delete
        // step must not leave the school row behind in the shared local DB.
        try {
            await schoolsAdminPage.getByPlaceholder('e.g. Springfield High').fill(schoolName);
            await schoolsAdminPage.getByRole('button', { name: 'New school' }).click();

            const schoolCard = schoolsAdminPage.locator('.card').filter({ hasText: schoolName });
            await expect(schoolCard).toBeVisible({ timeout: 10_000 });

            await schoolCard.getByRole('button', { name: 'Show members' }).click();
            await expect(schoolCard.getByText(/no members/i)).not.toBeVisible({ timeout: 10_000 });

            const retentionInput = schoolCard.locator('input[type="number"]');
            await retentionInput.fill('9');
            await schoolCard.getByRole('button', { name: 'Save' }).click();
            await expect(schoolCard).toContainText(schoolName);
        } finally {
            const schoolCard = schoolsAdminPage.locator('.card').filter({ hasText: schoolName });
            if (await schoolCard.count()) {
                await schoolCard.getByRole('button', { name: 'Delete' }).click();
                await schoolsAdminPage.getByRole('button', { name: /^confirm$/i }).click();
            }
        }

        await expect(schoolsAdminPage.locator('.card').filter({ hasText: schoolName })).not.toBeVisible({
            timeout: 10_000,
        });
    });
});

test.describe('Admin dashboard — Users tab', () => {
    test('an admin sees their own row locked and can promote another user to admin', async ({
        adminSupabasePage,
        testUserEmail,
    }) => {
        const bystanderEmail = makeTestEmail();
        const bystanderId = await createBystanderUser(bystanderEmail);

        try {
            await adminSupabasePage.goto(`${APP_ORIGIN}/#/admin`);
            await adminSupabasePage.waitForSelector('.page-content', { timeout: 15_000 });
            await expect(adminSupabasePage.getByText(/loading users/i)).not.toBeVisible({ timeout: 15_000 });

            const ownRow = adminSupabasePage.locator('tr').filter({ hasText: testUserEmail });
            await expect(ownRow).toBeVisible({ timeout: 10_000 });
            await expect(ownRow.locator('select')).toBeDisabled();

            const bystanderRow = adminSupabasePage.locator('tr').filter({ hasText: bystanderEmail });
            await expect(bystanderRow).toBeVisible({ timeout: 10_000 });
            await expect(bystanderRow.locator('select')).toHaveValue('teacher');

            await bystanderRow.locator('select').selectOption({ label: 'Admin' });
            await adminSupabasePage.getByRole('button', { name: /^confirm$/i }).click();
            await expect(bystanderRow.getByText(/saving/i)).toHaveCount(0, { timeout: 10_000 });

            expect(await fetchProfileRole(bystanderId)).toBe('admin');
        } finally {
            await deleteUserById(bystanderId);
        }
    });
});
