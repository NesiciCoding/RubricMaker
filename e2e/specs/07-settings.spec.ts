import { test, expect } from '../fixtures/app.fixture';
import { SettingsPage } from '../pages/SettingsPage';

test.describe('Settings persistence', () => {
    test('theme selection persists across page reload', async ({ appPage }) => {
        const settings = new SettingsPage(appPage);
        await settings.goto();

        await settings.selectTheme('dark');
        await appPage.reload();
        await appPage.locator('.main-area').waitFor();

        await settings.goto();
        expect(await settings.getThemeValue()).toBe('dark');
    });

    test('switching theme to light persists', async ({ appPage }) => {
        const settings = new SettingsPage(appPage);
        await settings.goto();

        await settings.selectTheme('dark');
        await appPage.reload();
        await settings.goto();

        await settings.selectTheme('light');
        await appPage.reload();
        await settings.goto();
        expect(await settings.getThemeValue()).toBe('light');
    });

    test('settings page loads without error', async ({ appPage }) => {
        const settings = new SettingsPage(appPage);
        await settings.goto();
        await expect(appPage.locator('#setting-theme')).toBeVisible();
    });
});

test.describe('Data on this device', () => {
    test("the Teaching tab says whether the browser keeps the app's data", async ({ appPage }) => {
        await appPage.goto('/#/settings?tab=teaching');
        const card = appPage.getByTestId('device-storage-card');
        await expect(card.getByRole('heading', { name: 'Data on this device' })).toBeVisible({ timeout: 15_000 });
        await expect(card.getByRole('status')).toHaveText(/keep the app's data|clear the app's data/);
    });
});
