import { expect } from '@playwright/test';

// Exercise the real SPA's portal outlet without running the workspace controllers.
export async function openWorkspacePanelFixture(page, markup = '') {
    await page.route(url => url.pathname === '/', async route => {
        const app = await page.request.get('/login');
        await route.fulfill({ response: app });
    });
    await page.goto('/');
    await expect.poll(() => page.evaluate(async () => {
        if (!window.__emberDeskTest) return false;
        const { loadWorkspacePanelsModule } = await window.__emberDeskTest.load('workspace-panels-react-bridge');
        return loadWorkspacePanelsModule().then(() => true, () => false);
    }), { timeout: 20_000 }).toBe(true);

    await page.evaluate(markup => {
        // Keep the React root mounted for its providers and outlet. Remove only
        // duplicate IDs so native fixture controllers find their own hosts.
        const app = document.getElementById('root');
        const fixture = document.createElement('template');
        fixture.innerHTML = markup;
        for (const { id } of fixture.content.querySelectorAll('[id]')) {
            app.querySelector(`#${CSS.escape(id)}`)?.removeAttribute('id');
        }
        app.hidden = true;
        document.body.append(fixture.content);
    }, markup);
}
