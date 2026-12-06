import { expect, test } from '@playwright/test';


for (const viewport of [
    { width: 1440, height: 900, label: 'wide desktop' },
    { width: 390, height: 844, label: 'narrow mobile' },
]) {
    test(`workspace toolbar stays outside chat and drawer bounds at ${viewport.label}`, async ({ page }) => {
        await page.setViewportSize(viewport);
        const csrf = await page.request.get('/csrf-token');
        expect(csrf.ok()).toBe(true);
        const { token } = await csrf.json();
        const signedIn = await page.request.post('/api/users/login', {
            data: {
                handle: process.env.PLAYWRIGHT_USER ?? 'playwright-e2e',
                password: process.env.PLAYWRIGHT_PASSWORD ?? 'playwright',
            },
            headers: { 'x-csrf-token': token },
        });
        expect(signedIn.ok()).toBe(true);
        await page.goto('/');
        const toolbar = page.locator('[data-react-workspace-shell-chrome] nav');
        await expect(toolbar).toBeVisible({ timeout: 15_000 });
        await toolbar.getByRole('button', { name: /Character Library|角色库/ }).click();
        await expect(page.locator('#right-nav-panel')).toHaveClass(/openDrawer/);
        await expect.poll(() => page.locator('#right-nav-panel').evaluate(element => getComputedStyle(element).transform))
            .toBe('matrix(1, 0, 0, 1, 0, 0)');

        const geometry = await page.evaluate(() => {
            const rect = (selector) => {
                const element = document.querySelector(selector);
                if (!element) return null;
                const { x, y, right, bottom, width, height } = element.getBoundingClientRect();
                return { x, y, right, bottom, width, height };
            };
            const intersects = (first, second) => Boolean(first && second
                && first.left < second.right && first.right > second.left
                && first.top < second.bottom && first.bottom > second.top);
            const nav = document.querySelector('[data-react-workspace-shell-chrome] nav').getBoundingClientRect();
            const chat = document.querySelector('#chat').getBoundingClientRect();
            const openDrawer = document.querySelector('#right-nav-panel.openDrawer').getBoundingClientRect();
            const toEdges = box => ({ left: box.left, top: box.top, right: box.right, bottom: box.bottom });
            return {
                host: rect('#emberdesk-react-workspace-shell-chrome-host'),
                chrome: rect('[data-react-workspace-shell-chrome]'),
                nav: rect('[data-react-workspace-shell-chrome] nav'),
                chat: rect('#chat'),
                drawer: rect('#right-nav-panel.openDrawer'),
                navOverlapsChat: intersects(toEdges(nav), toEdges(chat)),
                navOverlapsDrawer: intersects(toEdges(nav), toEdges(openDrawer)),
            };
        });

        expect(geometry.host.height).toBe(42);
        expect(geometry.nav.bottom).toBeLessThanOrEqual(geometry.chat.y);
        expect(geometry.navOverlapsChat, JSON.stringify(geometry)).toBe(false);
        expect(geometry.navOverlapsDrawer, JSON.stringify(geometry)).toBe(false);
    });
}
