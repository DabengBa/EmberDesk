import { notice, record } from '../runtime-log.ts';
import path from 'node:path';
import fs from 'node:fs';
import type { RequestHandler } from 'express';
import { getIpAddress } from '../express-common.ts';
import { color, getConfigValue } from '../util.ts';

const enableAccessLog = getConfigValue('logging.enableAccessLog', true, 'boolean');

const knownIPs = new Set();

export const getAccessLogPath = () => path.join(globalThis.DATA_ROOT, 'access.log');

export function migrateAccessLog() {
    try {
        if (!fs.existsSync('access.log')) {
            return;
        }
        const logPath = getAccessLogPath();
        if (fs.existsSync(logPath)) {
            return;
        }
        fs.renameSync('access.log', logPath);
        notice(`${color.yellow('Migrated access.log to new location:')} ${logPath}`);
    } catch (e) {
        console.error('Failed to migrate access log:', e);
        record('access', 'Please move access.log to the data directory manually.');
    }
}

/**
 * Creates middleware for logging access and new connections
 * @returns {import('express').RequestHandler}
 */
export default function accessLoggerMiddleware(): RequestHandler {
    return function (req, res, next) {
        const clientIp = getIpAddress(req, true);
        const userAgent = req.headers['user-agent'];

        if (!knownIPs.has(clientIp)) {
            knownIPs.add(clientIp);

            // Write to access log if enabled
            if (enableAccessLog) {
                record('access', color.yellow(`New connection from ${clientIp}; User Agent: ${userAgent}`));
                const logPath = getAccessLogPath();
                const timestamp = new Date().toISOString();
                const log = `${timestamp} ${clientIp} ${userAgent}\n`;

                fs.appendFile(logPath, log, (err) => {
                    if (err) {
                        console.error('Failed to write access log:', err);
                    }
                });
            }
        }

        next();
    };
}
