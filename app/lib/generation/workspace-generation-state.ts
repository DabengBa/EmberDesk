/**
 * Transient subscription state machine for the currently selected workspace
 * generation run. Split from the shell-facing preparation and transport helpers
 * so each module owns one responsibility.
 */
type Run = { id: string; status: string; temporary?: boolean; kind?: string; requestId?: string; step?: Step } & Record<string, unknown>;
type Step = { id: string } & Record<string, unknown>;
type Target = { temporary?: boolean } & Record<string, unknown>;
type Command = { action: string; text?: string; requestId: string } & Record<string, unknown>;
type Discovery = { discovered: boolean; reconciledChatVersion?: unknown };
type View = { target: Target; kind?: string; text: string; pendingText: string; requestId?: string; run?: Run; stepId?: string; detach?: () => void; waitTimer?: ReturnType<typeof setTimeout>; waiting?: boolean; invocations?: unknown[]; discovered?: boolean; reconciling?: boolean; preparing?: boolean; creating?: boolean; cancellation?: Promise<Run>; stopRequested?: boolean; reconnecting?: boolean; reconnectTimer?: ReturnType<typeof setTimeout>; reconnectAttempt?: number };
type RunningView = View & { run: Run };
type Event = { type: string; text: string; reset?: boolean; run: Run; invocations?: unknown[]; invocation: unknown; step?: Step };
interface Ports {
    request: (route: string, body?: unknown, options?: { keepalive?: boolean }) => Promise<Run | null | undefined>;
    subscribe: (id: string, listener: (event: Event) => void) => () => void;
    changed: () => void;
    finished: (run: Run, discovery?: Discovery) => Promise<unknown> | void;
    executeStep?: (step: Step) => Promise<unknown>;
    stepFailed?: (error: unknown) => void;
    lockStep?: (id: string, run: () => Promise<void>) => Promise<void>;
}


export function createWorkspaceGeneration({
    request,
    subscribe,
    changed,
    finished,
    executeStep,
    stepFailed,
    lockStep = (_id, run) => run(),
    reconnectBaseDelayMs = 1000,
    reconnectMaxDelayMs = 10_000,
}: Ports & { reconnectBaseDelayMs?: number; reconnectMaxDelayMs?: number }) {
    let selection: View | undefined;
    const results = new Map<string | undefined, Promise<unknown>>();

    function clearReconnect(view: View | undefined) {
        if (!view) return;
        clearTimeout(view.reconnectTimer);
        view.reconnectTimer = undefined;
        view.reconnecting = false;
        view.reconnectAttempt = 0;
    }

    async function runTemporaryStep(view: RunningView, route: string, step: Step) {
        if (view.stepId === step.id) return;
        view.stepId = step.id;
        try {
            // handleStep only dispatches temporary steps when executeStep is installed.
            const result = await (executeStep as NonNullable<typeof executeStep>)(step);
            if (selection === view) await request(`${route}/step`, { stepId: step.id, result });
        } catch (error) {
            if (selection !== view || view.run.status !== 'running') return;
            try {
                stepFailed?.(error);
            } finally {
                await request(`${route}/cancel`, {});
            }
        }
    }

    async function handleStep(view: RunningView, step: Step | undefined) {
        if (!step || !executeStep) return;
        await lockStep(step.id, async () => {
            if (selection !== view) return;
            const route = `/${view.run.id}`;
            // The run-detail endpoint returns the current run, including its pending step.
            const current = await request(route, undefined) as Run;
            if (selection !== view || current.step?.id !== step.id) {
                if (current.step?.id !== step.id) results.delete(step.id);
                return;
            }
            if (view.target.temporary) return runTemporaryStep(view, route, current.step);
            if (!results.has(step.id)) results.set(step.id, Promise.resolve(executeStep(current.step)));
            view.stepId = step.id;
            const result = await results.get(step.id);
            await request(`${route}/step`, { stepId: step.id, result });
            results.delete(step.id);
        });
    }
    function detach() {
        const view = selection;
        selection = undefined;
        view?.detach?.();
        clearTimeout(view?.waitTimer);
        clearReconnect(view);

        changed();
    }

    function leaveTemporary() {
        const view = selection;
        if (!view?.target.temporary) return false;
        detach();
        if (view.creating || view.run?.status === 'running' || view.run?.status === 'interrupted') {
            // The request ID exists even before /create returns a run ID.
            void request('/cancel', { temporary: true, requestId: view.requestId }, { keepalive: true }).catch(() => {});
        }
        return true;
    }

    const close = () => {
        if (!leaveTemporary()) detach();
    };

    const current = () => selection?.run?.status === 'running' ? selection : null;
    const pending = () => selection && (selection.preparing || selection.creating) && !selection.run;
    const busy = () => Boolean(selection?.preparing || selection?.creating || selection?.reconciling || current());

    function startWaiting(view: View) {
        if (view.kind !== 'send' || view.waitTimer !== undefined || view.waiting) return;
        view.waitTimer = setTimeout(() => {
            if (selection !== view || view.text) return;
            view.waiting = true;
            changed();
        }, 250);
    }

    function settle(view: RunningView, discovery?: Discovery) {
        results.delete(view.stepId);
        view.detach?.();
        view.detach = undefined;
        clearTimeout(view.waitTimer);
        clearReconnect(view);
        view.waiting = false;
        const reconcile = finished(view.run, discovery);
        if (!discovery && !view.run.temporary && reconcile && (view.kind === 'send' || view.run.status === 'completed')) {
            view.reconciling = true;
            const release = () => { if (selection === view) detach(); };
            void reconcile.then(release, release);
        } else if (view.kind === 'regenerate' && !['failed', 'interrupted'].includes(view.run.status) && selection === view) {
            selection = undefined;
        }
        changed();
    }

    function connectSubscription(runningView: RunningView) {
        runningView.detach?.();
        runningView.detach = undefined;
        clearTimeout(runningView.reconnectTimer);
        runningView.reconnectTimer = undefined;
        runningView.detach = subscribe(runningView.run.id, event => {
            if (selection !== runningView) return;
            if (event.type === 'ping') {
                if (runningView.reconnecting) {
                    runningView.reconnecting = false;
                    runningView.reconnectAttempt = 0;
                    changed();
                }
                return;
            }
            if (event.type === 'disconnected') {
                if (runningView.run.temporary) {
                    runningView.run = { ...runningView.run, status: 'interrupted' };
                    settle(runningView);
                    return;
                }
                runningView.detach?.();
                runningView.detach = undefined;
                runningView.reconnecting = true;
                runningView.reconnectAttempt = (runningView.reconnectAttempt ?? 0) + 1;
                const delayMs = Math.min(reconnectBaseDelayMs * (2 ** (runningView.reconnectAttempt - 1)), reconnectMaxDelayMs);
                runningView.reconnectTimer = setTimeout(() => {
                    runningView.reconnectTimer = undefined;
                    if (selection === runningView && runningView.run.status === 'running') {
                        connectSubscription(runningView);
                    }
                }, delayMs);
                changed();
                return;
            }
            runningView.reconnecting = false;
            runningView.reconnectAttempt = 0;
            if (event.type === 'snapshot') {
                runningView.text = event.text;
                runningView.run = event.run;
                runningView.invocations = event.invocations;
            } else if (event.type === 'delta') {
                runningView.text = event.reset ? event.text : runningView.text + event.text;
            } else if (event.type === 'invocation') {
                (runningView.invocations ??= []).push(event.invocation);
            } else if (event.type === 'terminal') {
                runningView.run = event.run;
            }
            if (runningView.run.status !== 'running') {
                settle(runningView);
                return;
            }
            if (runningView.text) clearTimeout(runningView.waitTimer);
            if (runningView.run.status === 'running' && (event.type === 'step' || event.type === 'snapshot')) {
                // A reconnect repeats the pending step but never an accepted result.
                void handleStep(runningView, event.step).catch(() => {});
            }
            changed();
        });
    }

    function attach(view: View, run: Run, discovery?: Discovery) {
        view.run = run;
        const runningView = view as RunningView;
        view.kind = run.kind ?? view.kind;
        view.discovered = Boolean(discovery);
        if (run.status !== 'running') {
            settle(runningView, discovery);
            return;
        }
        startWaiting(view);
        changed();
        connectSubscription(runningView);
    }

    function begin(target: Target, { action, text = '', requestId }: Command) {
        close();
        const view: View = { target, kind: action, text: '', pendingText: text, requestId };
        selection = view;
        return view;
    }

    function cancelRun(view: View, run: Run) {
        if (run.status !== 'running') return run;
        // The per-run cancellation endpoint returns the resulting run.
        return view.cancellation ??= (request(`/${run.id}/cancel`, {}) as Promise<Run>).catch(error => {
            view.cancellation = undefined;
            throw error;
        });
    }

    async function select(target: Target | null | undefined, reconciledChatVersion?: unknown) {
        close();
        if (!target) return;
        const view: View = { target, text: '', pendingText: '' };
        selection = view;
        const run = await request('/find', target);
        if (selection === view && run) attach(view, run, { discovered: true, reconciledChatVersion });
    }

    return {
        current,
        display: () => current() ?? (pending() || selection?.reconciling ? selection : null),
        failedReply: () => selection?.run?.status === 'failed' ? selection.run : undefined,
        canStop: () => Boolean(current() || pending()),
        busy,
        reconnecting: () => Boolean(selection?.reconnecting),
        close,
        leaveTemporary,
        async resync(target?: Target | null, reconciledChatVersion?: unknown) {
            if (selection && selection.run?.status === 'running' && !selection.target.temporary) {
                connectSubscription(selection as RunningView);
                return true;
            }
            if (!busy() && target && !target.temporary) {
                await select(target, reconciledChatVersion);
                return true;
            }
            return false;
        },
        prepare(target: Target, command: Command) {
            const view = begin(target, command);
            view.preparing = true;
            startWaiting(view);
            changed();
            return view;
        },
        ownsPreparation: (view: View) => selection === view && view.preparing,
        releasePreparation(view?: View) {
            if (view && selection === view && view.preparing) detach();
        },
        select,
        async create(target: Target, command: Command, prepared?: View) {
            if (prepared && selection !== prepared) return;
            const view = prepared ?? begin(target, command);
            view.preparing = false;
            view.creating = true;
            changed();
            try {
                // The create endpoint returns the created run.
                let run = await request('/create', { ...target, ...command }) as Run;
                if (view.stopRequested) {
                    try {
                        run = await cancelRun(view, run);
                    } catch (error) {
                        if (selection === view) attach(view, run);
                        throw error;
                    }
                }
                view.creating = false;
                if (selection === view) attach(view, run);
                else if (target.temporary) return;
                return run;
            } catch (error) {
                const networkLike = error instanceof TypeError || (error as { name?: string })?.name === 'AbortError';
                if (!target.temporary && selection === view && !view.run && !view.stopRequested && networkLike) {
                    const discovered = await request('/find', target).catch(() => null);
                    if (selection === view && discovered?.requestId === command.requestId) {
                        view.creating = false;
                        attach(view, discovered);
                        return discovered;
                    }
                }
                if (selection === view || !target.temporary) throw error;
            } finally {
                view.creating = false;
                if (selection === view && !view.run) detach();
            }
        },
        async cancel() {
            // Both branches below are entered only when the selected view exists.
            const view = selection as View;
            if (current()) {
                await cancelRun(view, (view as RunningView).run);
            } else if (pending()) {
                if (view.preparing) return detach();
                if (view.stopRequested) return;
                view.stopRequested = true;
                try {
                    if (view.target.temporary) {
                        await request('/cancel', { temporary: true, requestId: view.requestId });
                        return;
                    }
                    const run = await request('/find', view.target);
                    if (run?.requestId !== view.requestId) return;
                    // Keep the existing request-ID comparison and cancellation behavior.
                    const terminal = await cancelRun(view, run as Run);
                    if (selection === view && !view.run) {
                        view.creating = false;
                        attach(view, terminal);
                    }
                } catch (error) {
                    if (selection === view && !view.run) view.stopRequested = false;
                    throw error;
                }
            }
        },
    };
}
