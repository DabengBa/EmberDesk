import fs from 'node:fs';
import path from 'node:path';
import { notice } from './runtime-log.ts';
import { color } from './util.ts';
import type { CommandLineArguments } from './command-line.ts';

export function startHeartbeat(cli: CommandLineArguments, dataRoot: string): void {
    if (!(cli.heartbeatInterval > 0)) {
        return;
    }

    const intervalMs = cli.heartbeatInterval * 1000;
    const heartbeatPath = path.join(dataRoot, 'heartbeat.json');
    notice(`Heartbeat enabled. Updating ${color.green(heartbeatPath)} every ${cli.heartbeatInterval} seconds`);

    const writeHeartbeat = () => {
        try {
            fs.writeFileSync(heartbeatPath, JSON.stringify({ timestamp: Date.now() }));
        } catch (err) {
            console.error(`Failed to write heartbeat file at ${color.green(heartbeatPath)}:`, (err as Error).message);
        }
    };

    writeHeartbeat();
    setInterval(writeHeartbeat, intervalMs).unref();
}
