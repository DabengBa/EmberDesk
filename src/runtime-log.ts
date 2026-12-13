import { Console } from 'node:console';
import { LOG_LEVELS } from './constants.ts';

// A detached log consumer must not take down the server on EPIPE.
const terminal = new Console({ stdout: process.stdout, ignoreErrors: true });
let minimum = LOG_LEVELS.DEBUG;

export function setRuntimeLogLevel(level: number) {
    minimum = level;
}

/** CLI output and operator instructions must remain visible even in quiet mode. */
export function notice(...lines: string[]) {
    terminal.log(lines.join('\n'));
}

export function record(scope: string, message: string, level: 'info' | 'debug' = 'info') {
    if (minimum > (level === 'debug' ? LOG_LEVELS.DEBUG : LOG_LEVELS.INFO)) return;
    terminal.log(`${new Date().toISOString()} ${level.toUpperCase()} [${scope}] ${message}`);
}
