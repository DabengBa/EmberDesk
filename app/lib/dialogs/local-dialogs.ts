import type { LocalDialogRequest, LocalDialogResult } from '../../components/local-dialogs/LocalDialog.tsx';
import { registerWorldInfoUiPorts } from '../world-info/ui-ports.ts';

function loadWorkspacePanelsModule() {
    return import('../../components/local-dialogs/LocalDialog.tsx');
}

interface PendingDialogEntry {
    scope: string | undefined;
    ticket: number;
    cancel: () => void;
}

const pending = new Set<PendingDialogEntry>();
const ticketKey = Symbol.for('emberdesk.local-dialog.ticket');
const disposeKey = Symbol.for('emberdesk.local-dialog.dispose');

type LocalDialogGlobalStore = typeof globalThis & {
    [key: symbol]: unknown;
};

const dialogGlobal = globalThis as LocalDialogGlobalStore;

function nextTicket(): number {
    const prev = typeof dialogGlobal[ticketKey] === 'number' ? dialogGlobal[ticketKey] : 0;
    const ticket = prev + 1;
    dialogGlobal[ticketKey] = ticket;
    return ticket;
}

/** Cancel pending and mounted requests, optionally only for one panel scope. */
export function disposeLocalDialogs(scope?: string, cutoff = Infinity): void {
    for (const entry of pending) {
        if ((!scope || entry.scope === scope) && entry.ticket <= cutoff) {
            entry.cancel();
        }
    }
}
dialogGlobal[disposeKey] = disposeLocalDialogs;

/** Tie a multi-step operation to the same lifetime as its panel's dialogs. */
export function beginLocalDialogOperation(scope?: string): { signal: AbortSignal; release: () => boolean } {
    const controller = new AbortController();
    const entry: PendingDialogEntry = { scope, ticket: nextTicket(), cancel: () => controller.abort() };
    pending.add(entry);
    return { signal: controller.signal, release: () => pending.delete(entry) };
}

window.addEventListener('pagehide', () => disposeLocalDialogs());

export function showLocalDialog(request: LocalDialogRequest): Promise<LocalDialogResult> {
    return new Promise((resolve, reject) => {
        let settled = false;
        let host: HTMLDivElement | undefined;
        let unmount: (() => void) | undefined;
        const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        const finish = (result: LocalDialogResult, error?: unknown, failed = false): void => {
            if (settled) return;
            settled = true;
            pending.delete(entry);
            request.signal?.removeEventListener('abort', cancel);
            const restore = host?.contains(document.activeElement);
            try {
                unmount?.();
            } catch (cleanupError) {
                if (!failed) {
                    error = cleanupError;
                    failed = true;
                }
            } finally {
                host?.remove();
            }
            if (restore && previousFocus?.isConnected) previousFocus.focus();
            if (failed) reject(error); else resolve(result);
        };
        const cancel = () => finish(null);
        const ticket = nextTicket();
        const entry: PendingDialogEntry = { scope: request.scope, ticket, cancel };
        pending.add(entry);
        request.signal?.addEventListener('abort', cancel, { once: true });
        if (request.signal?.aborted) { cancel(); return; }
        loadWorkspacePanelsModule().then(module => {
            if (settled) return;
            try {
                host = document.createElement('div');
                host.dataset.localDialogHost = '';
                document.body.append(host);
                unmount = module.mountLocalDialog(host, request, result => finish(result), error => finish(null, error, true));
            } catch (error) { finish(null, error, true); }
        }, error => finish(null, error, true));
    });
}

registerWorldInfoUiPorts({ showLocalDialog, beginLocalDialogOperation });
