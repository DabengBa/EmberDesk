import { isolatedWorkerServerTest } from '../helpers/isolated-e2e-server.js';
import { testSetup } from './frontent-test-utils.js';

export const test = isolatedWorkerServerTest.extend({
    enginePage: [async ({ browser, isolatedServer }, use) => {
        const page = await browser.newPage({ baseURL: isolatedServer });
        try {
            await testSetup.awaitST({ page });
            await page.evaluate(async () => {
                const { MacroRegistry } = await window.__emberDeskTest.load('macros/engine/MacroRegistry');
                window.__emberDeskBaselineMacros = new Set(MacroRegistry.getAllMacros().map(def => def.name));
            });
            page.__emberDeskReady = true;
            await use(page);
        } finally {
            page.__emberDeskReady = false;
            await page.close();
        }
    }, { scope: 'worker' }],
});

// Only use for evaluations without persistent provider or built-in macro overwrites.
export const evaluation = {
    page: async ({ enginePage }, use) => {
        await enginePage.evaluate(async () => {
            const { getContext } = await window.__emberDeskTest.load('st-context');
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
            await enginePage.evaluate(async () => {
                const baseline = window.__emberDeskBaselineMacros;
                if (!baseline) return;
                const { MacroRegistry } = await window.__emberDeskTest.load('macros/engine/MacroRegistry');
                for (const def of MacroRegistry.getAllMacros()) {
                    if (!baseline.has(def.name)) {
                        MacroRegistry.unregisterMacro(def.name);
                    }
                }
            });
        }
    },
};
