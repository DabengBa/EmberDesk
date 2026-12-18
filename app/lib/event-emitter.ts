export type EventListenerFn = (...args: any[]) => unknown;
export type EventDiagnostics = Pick<Console, 'debug' | 'trace' | 'error'>;

function reportDispatch(diagnostics: EventDiagnostics, event: string, args: unknown[]): void {
    const message = 'Event emitted: ' + event;
    if (typeof localStorage !== 'undefined' && localStorage.getItem('eventTracing') === 'true') {
        diagnostics.trace(message, args);
    } else {
        diagnostics.debug(message);
    }
}

function reportListenerFailure(diagnostics: EventDiagnostics, error: unknown): void {
    diagnostics.error(error);
    diagnostics.trace('Error in event listener');
}

/**
 * Creates an event emitter with optional auto-fire-after-emit replay.
 */
export class EventEmitter {
    diagnostics: EventDiagnostics;
    events: Record<string, EventListenerFn[]>;
    autoFireLastArgs: Map<string, unknown[]>;
    autoFireAfterEmit: Set<string>;

    constructor(autoFireAfterEmit: string[] = [], diagnostics: EventDiagnostics = console) {
        this.diagnostics = diagnostics;
        this.events = {};
        this.autoFireLastArgs = new Map();
        this.autoFireAfterEmit = new Set(autoFireAfterEmit);
    }

    on(event: string | undefined, listener: EventListenerFn): void {
        if (event === undefined) {
            this.diagnostics.trace('EventEmitter: Cannot listen to undefined event');
            return;
        }

        if (typeof this.events[event] !== 'object') {
            this.events[event] = [];
        }

        this.events[event].push(listener);

        if (this.autoFireAfterEmit.has(event) && this.autoFireLastArgs.has(event)) {
            listener.apply(this, this.autoFireLastArgs.get(event) ?? []);
        }
    }

    makeLast(event: string, listener: EventListenerFn): void {
        if (typeof this.events[event] !== 'object') {
            this.events[event] = [];
        }

        const events = this.events[event];
        const idx = events.indexOf(listener);

        if (idx > -1) {
            events.splice(idx, 1);
        }

        events.push(listener);

        if (this.autoFireAfterEmit.has(event) && this.autoFireLastArgs.has(event)) {
            listener.apply(this, this.autoFireLastArgs.get(event) ?? []);
        }
    }

    makeFirst(event: string, listener: EventListenerFn): void {
        if (typeof this.events[event] !== 'object') {
            this.events[event] = [];
        }

        const events = this.events[event];
        const idx = events.indexOf(listener);

        if (idx > -1) {
            events.splice(idx, 1);
        }

        events.unshift(listener);

        if (this.autoFireAfterEmit.has(event) && this.autoFireLastArgs.has(event)) {
            listener.apply(this, this.autoFireLastArgs.get(event) ?? []);
        }
    }

    removeListener(event: string, listener: EventListenerFn): void {
        if (typeof this.events[event] === 'object') {
            const idx = this.events[event].indexOf(listener);
            if (idx > -1) {
                this.events[event].splice(idx, 1);
            }
        }
    }

    async emit(event: string, ...args: unknown[]): Promise<void> {
        reportDispatch(this.diagnostics, event, args);

        if (typeof this.events[event] === 'object') {
            const listeners = this.events[event].slice();
            for (let i = 0; i < listeners.length; i++) {
                try {
                    await listeners[i].apply(this, args);
                } catch (err) {
                    reportListenerFailure(this.diagnostics, err);
                }
            }
        }

        if (this.autoFireAfterEmit.has(event)) {
            this.autoFireLastArgs.set(event, args);
        }
    }

    emitAndWait(event: string, ...args: unknown[]): void {
        reportDispatch(this.diagnostics, event, args);

        if (typeof this.events[event] === 'object') {
            const listeners = this.events[event].slice();
            for (let i = 0; i < listeners.length; i++) {
                try {
                    listeners[i].apply(this, args);
                } catch (err) {
                    reportListenerFailure(this.diagnostics, err);
                }
            }
        }

        if (this.autoFireAfterEmit.has(event)) {
            this.autoFireLastArgs.set(event, args);
        }
    }

    once(event: string, listener: EventListenerFn): void {
        const self = this;
        this.on(event, function g(...args: unknown[]) {
            self.removeListener(event, g);
            listener.apply(self, args);
        });
    }
}
