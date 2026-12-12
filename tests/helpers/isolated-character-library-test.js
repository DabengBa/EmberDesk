import { createIsolatedServerTest, expect } from './isolated-e2e-server.js';

export function isolatedCharacterLibraryTest({ lazy }) {
    return createIsolatedServerTest({ scope: 'test', lazy });
}

export { expect };
