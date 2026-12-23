/**
 * A simple mutex class to prevent concurrent updates.
 */
export class SimpleMutex<TArgs extends unknown[] = unknown[]> {
    isBusy = false;
    callback: (...args: TArgs) => unknown;

    constructor(callback: (...args: TArgs) => unknown) {
        this.callback = callback;
    }

    async update(...args: TArgs): Promise<void> {
        // Don't touch me I'm busy...
        if (this.isBusy) {
            return;
        }

        // I'm free. Let's update!
        try {
            this.isBusy = true;
            await this.callback(...args);
        } finally {
            this.isBusy = false;
        }
    }
}
