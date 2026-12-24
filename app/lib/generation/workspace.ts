import { createWorkspaceGeneration } from './workspace-generation-state.ts';
import { toSafeString } from '../utils/string.ts';

export { createWorkspaceGeneration } from './workspace-generation-state.ts';

type Target = { temporary?: boolean } & Record<string, unknown>;

type WorldActivation = {
    world?: unknown; uid?: unknown; content?: unknown; position?: unknown; depth?: unknown;
    role?: unknown; order?: unknown; useProbability?: unknown; probability?: unknown;
};

/** Capture the active world entries and scan-enabled extension prompts for a request. */
export async function captureWorkspaceWorldRuntime(
    activations: Iterable<readonly [unknown, WorldActivation]>,
    extensionPrompts: Record<string, { scan?: unknown }>,
    getPrompt: (key: string, prompts: Record<string, { scan?: unknown }>) => Promise<string>,
) {
    const worldInfo = Array.from(activations, ([, { world, uid, content, position, depth, role, order, useProbability, probability }]) =>
        ({ world, uid, content, position, depth, role, order, useProbability, probability }));
    const promptMap = { ...extensionPrompts };
    const scanPrompts: string[] = [];
    for (const key of Object.keys(promptMap)) {
        if (!promptMap[key].scan) continue;
        const text = await getPrompt(key, promptMap);
        if (text) scanPrompts.push(text);
    }
    return { worldInfo, scanPrompts };
}

/** Subscribe to generation events and detect a stalled event stream. */
export function subscribeWorkspaceGenerationEvents(
    id: string,
    listener: (event: any) => void,
    { open, notifyDisconnect, closedState }: { open: (url: string) => EventSource; notifyDisconnect: () => void; closedState: number },
) {
    const source = open(`/api/chats/generation/${encodeURIComponent(id)}/events`);
    let watchdog: ReturnType<typeof setTimeout> | undefined;
    let closed = false;
    const stopWatchdog = () => {
        if (watchdog !== undefined) {
            clearTimeout(watchdog);
            watchdog = undefined;
        }
    };
    const resetWatchdog = () => {
        stopWatchdog();
        if (closed) return;
        watchdog = setTimeout(() => {
            if (closed) return;
            closed = true;
            source.close();
            notifyDisconnect();
            listener({ type: 'disconnected' });
        }, 45_000);
    };
    resetWatchdog();
    source.addEventListener('ping', () => {
        resetWatchdog();
        listener({ type: 'ping' });
    });
    for (const type of ['snapshot', 'delta', 'step', 'invocation', 'terminal']) {
        source.addEventListener(type, event => {
            resetWatchdog();
            listener(JSON.parse((event as MessageEvent).data));
        });
    }
    source.addEventListener('error', () => {
        if (!closed && source.readyState === closedState) {
            closed = true;
            stopWatchdog();
            notifyDisconnect();
            listener({ type: 'disconnected' });
        }
    });
    return () => {
        closed = true;
        stopWatchdog();
        source.close();
    };
}

/** Transport for workspace generation; the shell supplies its current request headers. */
export function createWorkspaceGenerationRequest(getRequestHeaders: () => HeadersInit, fetchImpl: typeof fetch = fetch) {
    return async function workspaceGenerationRequest(route: string, body?: unknown, { keepalive = false, signal }: { keepalive?: boolean; signal?: AbortSignal } = {}) {
        const response = await fetchImpl(`/api/chats/generation${route}`, {
            method: body === undefined ? 'GET' : 'POST', headers: getRequestHeaders(), body: JSON.stringify(body), keepalive, signal,
        });
        if (response.status === 204) return;
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? 'Generation request failed');
        return result;
    };
}

type ComposerSnapshot = { contextKey: string; contextRevision: unknown };
type Activation = readonly [unknown, WorldActivation];
type AttachmentCapture = { attachments: unknown; clearFiles(): void };
type PreviewMessage = {
    role: string;
    content?: unknown;
    tool_calls?: Array<{ function?: { name?: unknown } }>;
};
type PreviewResponse = {
    connection: {
        model: unknown;
        temperature?: number;
        topP?: number;
        frequencyPenalty?: number;
        presencePenalty?: number;
    };
    messages: PreviewMessage[];
    budget: { responseTokens: number; contextTokens: number; promptTokens: number };
    tools?: unknown[]; toolChoice?: unknown; maxTokens?: number; reasoningEffort?: unknown; previewPipeline?: unknown;
};
type HistoryMessage = { is_system?: boolean; is_user?: boolean; mes?: unknown; extra?: { api?: unknown; type?: unknown; files?: unknown; media?: unknown; tool_invocations?: unknown } };

/** Snapshot the temporary-chat history while leaving persistent target lookup in the shell. */
export function getWorkspaceGenerationTargetSnapshot(ports: {
    characterSelected: boolean; characterName: string; neutralName: string; preview: boolean;
    hasDraft(): boolean; history: HistoryMessage[]; current(): Target | null | undefined;
}) {
    if (!ports.characterSelected && (ports.characterName === ports.neutralName || (ports.preview && ports.hasDraft()))) {
        return { temporary: true, history: ports.history.map(({ is_user, is_system, mes, extra }) => ({
            is_user: is_user === true, is_system, mes: toSafeString(mes ?? ''), extra: { api: extra?.api, type: extra?.type, files: extra?.files, media: extra?.media, tool_invocations: extra?.tool_invocations },
        })) };
    }
    return ports.current();
}

interface PreparationPorts {
    generation: ReturnType<typeof createWorkspaceGeneration>;
    target(options?: { preview?: boolean }): Target | null | undefined;
    snapshot(): ComposerSnapshot;
    ownsComposer(snapshot: ComposerSnapshot): boolean;
    text(): string;
    requestId(): string;
    activations(): Activation[];
    captureWorld(activations: Activation[]): ReturnType<typeof captureWorkspaceWorldRuntime>;
    consumeActivations(activations: Activation[]): void;
    hasAttachments(): boolean;
    captureAttachments(owns: () => boolean, isCurrent: () => boolean): Promise<AttachmentCapture | null>;
    stageAttachments(isCurrent: () => boolean): Promise<unknown[]>;
    flushSettings(): Promise<unknown>;
    locale(): string;
    preview(body: unknown): Promise<PreviewResponse>;
    userName(): string;
    clearViewport(): void;
    beginViewport(action: string, requestId: string, composer: ComposerSnapshot): void;
    scrollForPreparation(): void;
    missingTarget(): void;
    error(error: unknown): void;
}

type ShapedPreview = {
    connection: PreviewResponse['connection'];
    messages: PreviewMessage[];
    budget: PreviewResponse['budget'];
    tools?: unknown[]; toolChoice?: unknown; maxTokens?: number; reasoningEffort?: unknown;
    previewPipeline?: unknown;
    hasPendingInput: boolean;
    send: boolean;
    text: string;
    userName: string;
};

/** Shape the transport request, pending-entry markers and budget of a preview response. */
function shapeWorkspacePreviewResult(prepared: ShapedPreview, action: string) {
    const { connection, messages, budget, tools, toolChoice, maxTokens, reasoningEffort, previewPipeline, hasPendingInput, send, text, userName } = prepared;
    let pendingIndex = -1;
    if (hasPendingInput) {
        for (let index = messages.length - 1; index >= 0; index--) {
            if (messages[index].role === 'user') { pendingIndex = index; break; }
        }
    }
    const pendingEntryIdentifier = pendingIndex >= 0 ? 'pending-user-input' : null;
    const entries = pendingEntryIdentifier
        ? messages.map((message, index) => (index === pendingIndex
            ? { index, collection: null, identifier: pendingEntryIdentifier, role: message.role, content: message.content ?? null, name: null, tokens: null }
            : null))
        : [];
    return {
        kind: 'prompt-preview', type: send ? 'normal' : action, model: connection.model, stream: true,
        request: {
            model: connection.model, messages, max_tokens: maxTokens ?? budget.responseTokens, stream: true,
            ...(connection.temperature !== undefined ? { temperature: connection.temperature } : {}),
            ...(connection.topP !== undefined ? { top_p: connection.topP } : {}),
            ...(connection.frequencyPenalty !== undefined ? { frequency_penalty: connection.frequencyPenalty } : {}),
            ...(connection.presencePenalty !== undefined ? { presence_penalty: connection.presencePenalty } : {}),
            ...(tools?.length ? { tools, tool_choice: toolChoice } : {}),
            ...(reasoningEffort ? { reasoning_effort: reasoningEffort } : {}),
        },
        entries, dropped: [], summarized: [], pipeline: previewPipeline ?? null, warnings: [],
        pendingMessage: text ? { name: userName, mes: text } : null, pendingEntryIdentifier,
        messagesInContext: messages.filter(message => ['user', 'assistant'].includes(message.role)).length,
        budget: { context: budget.contextTokens, response: budget.responseTokens, used: budget.promptTokens,
            remaining: budget.contextTokens - budget.responseTokens - budget.promptTokens, totalTokens: budget.promptTokens + budget.responseTokens },
    };
}

/** Prepare sends and previews against shell state without owning it. */
export function createWorkspaceGenerationPreparation(ports: PreparationPorts) {
    const { generation } = ports;
    async function start(action: string, text?: string) {
        if (generation.busy()) return false;
        const target = ports.target();
        if (!target) { ports.missingTarget(); return false; }
        const activations = ports.activations();
        const composer = ports.snapshot();
        const isCurrent = () => ports.ownsComposer(composer);
        const requestId = ports.requestId();
        ports.clearViewport();
        const prepared = generation.prepare(target, { action, text, requestId });
        ports.beginViewport(action, requestId, composer);
        const ownsPreparation = () => Boolean(isCurrent() && generation.ownsPreparation(prepared));
        if (action !== 'send') ports.scrollForPreparation();
        let creating = false;
        try {
            let attachmentCapture: AttachmentCapture | undefined;
            if (action === 'send' && ports.hasAttachments()) {
                const captured = await ports.captureAttachments(ownsPreparation, isCurrent);
                if (!captured) return false;
                attachmentCapture = captured;
            }
            const worldRuntime = await ports.captureWorld(activations);
            if (!ownsPreparation()) return false;
            await ports.flushSettings();
            if (!ownsPreparation()) return false;
            creating = true;
            const run = await generation.create(target, { action, text, attachments: attachmentCapture?.attachments, ...worldRuntime, requestId, locale: ports.locale() }, prepared);
            if (!run) return false;
            attachmentCapture?.clearFiles();
            ports.consumeActivations(activations);
            return true;
        } catch (error) {
            if (ownsPreparation() || (creating && isCurrent())) ports.error(error);
            return false;
        } finally {
            generation.releasePreparation(prepared);
        }
    }
    async function preview(round = 0, action = 'send') {
        const send = action === 'send';
        const target = ports.target({ preview: send });
        if (!target) return { kind: 'prompt-preview-empty', reason: 'No chat selected', warnings: [] };
        const text = send ? ports.text() : '';
        const composer = ports.snapshot();
        const draftAttachments = send && ports.hasAttachments() ? await ports.stageAttachments(() => ports.ownsComposer(composer)) : [];
        const worldRuntime = await ports.captureWorld(ports.activations());
        if (!ports.ownsComposer(composer)) return { kind: 'prompt-preview-empty', reason: 'Selected chat changed', warnings: [] };
        await ports.flushSettings();
        if (!ports.ownsComposer(composer)) return { kind: 'prompt-preview-empty', reason: 'Selected chat changed', warnings: [] };
        const shaped = await ports.preview({
            ...target, action, text: text || undefined, locale: ports.locale(), round,
            ...worldRuntime, ...(draftAttachments.length ? { draftAttachments } : {}),
        });
        const hasPendingInput = send && (text.trim().length > 0 || draftAttachments.length > 0);
        return shapeWorkspacePreviewResult({ ...shaped, previewPipeline: shaped.previewPipeline, hasPendingInput, send, text, userName: text ? ports.userName() : '' }, action);
    }
    return { start, preview };
}
