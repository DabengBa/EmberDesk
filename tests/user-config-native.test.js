import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@jest/globals';

test.each([false, true])('native Node preserves config and account behavior (accounts=%s)', enabled => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emberdesk-user-config-native-'));
    const config = path.join(root, 'config.jsonc');
    fs.writeFileSync(config, JSON.stringify({
        enableUserAccounts: enabled,
        port: 4321,
        disableThumbnails: true,
        cookieSecret: 'legacy-cookie-secret',
        sso: {
            autheliaAuth: true,
            trustedProxies: ['127.0.0.1'],
        },
        backups: {
            chat: {
                enabled: false,
            },
        },
    }));
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('EMBERDESK_')));
    try {
        const result = spawnSync(process.execPath, [fileURLToPath(new URL('./fixtures/user-config-native.probe.mjs', import.meta.url)), root, String(enabled)], {
            cwd: root,
            env,
            encoding: 'utf8',
            timeout: 10_000,
        });
        expect({ status: result.status, error: result.error?.message, stderr: result.status === 0 ? '' : result.stderr })
            .toEqual({ status: 0, error: undefined, stderr: '' });
        expect(result.stdout).toContain(`native-user-config-ok:${enabled}`);
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});
