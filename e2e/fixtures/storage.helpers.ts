import type { Page } from '@playwright/test';

export async function readLocalStorage<T>(page: Page, key: string): Promise<T | null> {
    return page.evaluate((k) => {
        const raw = localStorage.getItem(k);
        return raw ? (JSON.parse(raw) as T) : null;
    }, key);
}
