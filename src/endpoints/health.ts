/**
 * Health check endpoint
 * 用于测试 API 连接和 React dev server 代理
 */

import fs from 'node:fs';
import type { Express } from 'express';

const { version: packageVersion } = JSON.parse(
    fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
) as { version: string };

export function setupHealthEndpoint(app: Express) {
    app.get('/api/ping', (_request, response) => {
        response.json({
            status: 'ok',
            message: 'EmberDesk API is running',
            timestamp: new Date().toISOString(),
            version: packageVersion,
        });
    });
}
