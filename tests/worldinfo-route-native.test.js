import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@jest/globals';

test('Node loads the native TypeScript World Info router without a loader', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emberdesk-worldinfo-route-native-'));
    try {
        const config = path.join(root, 'config.jsonc');
        fs.writeFileSync(config, JSON.stringify({ port: 8000 }));
        const result = spawnSync(process.execPath, [fileURLToPath(new URL('./fixtures/worldinfo-route-native.probe.mjs', import.meta.url)), config, root], {
            encoding: 'utf8', timeout: 10_000,
        });
        expect({ status: result.status, stderr: result.status === 0 ? '' : result.stderr })
            .toEqual({ status: 0, stderr: '' });
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});
