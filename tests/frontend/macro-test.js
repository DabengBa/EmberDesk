import { expect } from '@playwright/test';
import { createIsolatedServerTest } from '../helpers/isolated-e2e-server.js';
import { testSetup } from './frontent-test-utils.js';

export { expect };

export const test = createIsolatedServerTest().extend({
    enginePage: [async ({ browser, isolatedServer }, use) => {
        const page = await browser.newPage({ baseURL: isolatedServer });
        try {
            await testSetup.awaitST({ page });
            await use(page);
        } finally {
            await page.close();
        }
    }, { scope: 'worker' }],
});

// Only use for evaluations without persistent provider or registry changes.
export const evaluation = {
    page: async ({ enginePage }, use) => {
        await enginePage.evaluate(async () => {
            const { getContext } = await import('/scripts/st-context.js');
            const context = getContext();
            context.chatMetadata.variables = {};
            context.featureSettings.variables.global = {};
        });
        const listeners = new Set(enginePage.listeners('console'));
        try {
            await use(enginePage);
        } finally {
            for (const listener of enginePage.listeners('console')) {
                if (!listeners.has(listener)) enginePage.off('console', listener);
            }
        }
    },
};
