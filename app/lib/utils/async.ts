import { debounce_timeout } from '../constants.ts';

export const debounceMap = new WeakMap<Function, ReturnType<typeof setTimeout>>();

export function debounce<T extends (...args: any[]) => any>(
    this: unknown,
    func: T,
    timeout: number = debounce_timeout.standard,
): (...args: Parameters<T>) => void {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const fn = (...args: Parameters<T>) => {
        clearTimeout(timer);
        timer = setTimeout(() => { func.apply(this, args); }, timeout);
        debounceMap.set(func, timer);
        debounceMap.set(fn, timer);
    };

    return fn;
}

export function cancelDebounce(func: Function): void {
    if (debounceMap.has(func)) {
        clearTimeout(debounceMap.get(func));
        debounceMap.delete(func);
    }
}

export function throttle<T extends (...args: any[]) => any>(
    this: unknown,
    func: T,
    limit = 300,
): (...args: Parameters<T>) => void {
    let lastCall: number | undefined;
    return (...args: Parameters<T>) => {
        const now = Date.now();
        if (!lastCall || (now - lastCall) >= limit) {
            lastCall = now;
            func.apply(this, args);
        }
    };
}

export function delay(ms: number): Promise<void> {
    return new Promise((res) => setTimeout(res, ms));
}

export function createTimeout(ms: number, errorMessage = ''): Promise<never> {
    const message = errorMessage ?? `Operation timed out after ${ms}ms.`;
    return new Promise((_, reject) => {
        setTimeout(() => reject(new Error(message)), ms);
    });
}

export async function waitUntilCondition(
    condition: () => boolean,
    timeout = 1000,
    interval = 100,
    options: { rejectOnTimeout?: boolean } = {},
): Promise<void> {
    const { rejectOnTimeout = true } = options;

    return new Promise((resolve, reject) => {
        const timeoutId = setTimeout(() => {
            clearInterval(intervalId);
            if (rejectOnTimeout) {
                reject(new Error('Timed out waiting for condition to be true'));
            } else {
                resolve();
            }
        }, timeout);

        const intervalId = setInterval(() => {
            if (condition()) {
                clearTimeout(timeoutId);
                clearInterval(intervalId);
                resolve();
            }
        }, interval);
    });
}

export class Stopwatch {
    interval: number;
    lastAction: number;

    constructor(interval: number) {
        if (isNaN(interval) || !isFinite(interval) || interval <= 0) {
            console.warn('Invalid interval for Stopwatch, setting to 1');
            interval = 1;
        }

        this.interval = interval;
        this.lastAction = Date.now();
    }

    async tick(action: () => unknown): Promise<void> {
        const passed = Date.now() - this.lastAction;
        if (passed < this.interval) {
            return;
        }

        await action();
        this.lastAction = Date.now();
    }
}
