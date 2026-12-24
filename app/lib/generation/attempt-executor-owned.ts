// Cohesive responsibility module split from attempt-executor.ts.




import { type OpenAIRequestPorts, assembleOpenAIRequest, assembleUserInput, cancelStaleSubmission, createRequestEntry, prepareComposer, prepareGenerationEntry, prepareGenerationPreflight, preparePromptPolicy, prepareRegeneration, selectPromptHistory } from './attempt-executor.ts';
import { toSafeString } from '../utils/string.ts';
export interface OwnedSubmission { value: string; contextKey: unknown; contextRevision: number }
export type OwnedEntry<Submission extends OwnedSubmission> = ReturnType<typeof createRequestEntry<Submission>>;
export type OwnedPromptContext = ReturnType<typeof createPromptContext>;

export interface CorePromptMessage { mes: string; is_user?: boolean }

export function clonePromptData(value: unknown, seen = new WeakMap<object, object>()): unknown {
    if (value === null || typeof value !== 'object') return value;
    const prototype = Object.getPrototypeOf(value);
    if (!Array.isArray(value) && prototype !== Object.prototype && prototype !== null) return value;
    const existing = seen.get(value);
    if (existing) return existing;
    const copy: object = Array.isArray(value) ? [] : Object.create(prototype);
    seen.set(value, copy);
    for (const key of Reflect.ownKeys(value)) {
        const descriptor = Object.getOwnPropertyDescriptor(value, key)!;
        if ('value' in descriptor) descriptor.value = clonePromptData(descriptor.value, seen);
        Object.defineProperty(copy, key, descriptor);
    }
    return copy;
}

export function createPromptContext(ports: {
    globalPrompts(): Record<string, unknown>;
    isolated?: boolean;
    set(key: string, value: unknown, position: number, depth: number, scan: boolean | undefined, role: number | undefined, filter: (() => boolean | Promise<boolean>) | null | undefined, target: Record<string, unknown>): void;
}) {
    const local: Record<string, unknown> = Object.create(null);
    let isolatedPrompts: Record<string, unknown> | undefined;
    function snapshotPrompts(): Record<string, unknown> {
        const descriptors: PropertyDescriptorMap = Object.create(null);
        for (const source of [ports.globalPrompts(), local]) {
            for (const key of Reflect.ownKeys(source)) {
                const descriptor = Object.getOwnPropertyDescriptor(source, key)!;
                if (!descriptor.enumerable) continue;
                descriptor.configurable = true;
                if ('value' in descriptor) descriptor.writable = true;
                Object.defineProperty(descriptors, key, { value: descriptor, configurable: true, enumerable: true, writable: true });
            }
        }
        return clonePromptData(Object.defineProperties({}, descriptors)) as Record<string, unknown>;
    }
    return {
        setWorldInfoScanPrompt(key: string, value: unknown, position: number, depth: number, scan?: boolean, role?: number, filter?: (() => boolean | Promise<boolean>) | null): void {
            ports.set(key, value, position, depth, scan, role, filter, isolatedPrompts ?? local);
        },
        requestPrompts(): Record<string, unknown> | undefined {
            if (!ports.isolated) return undefined;
            if (!isolatedPrompts) isolatedPrompts = snapshotPrompts();
            return isolatedPrompts;
        },
        scanPrompts(): Record<string, unknown> | undefined {
            if (ports.isolated) {
                if (!isolatedPrompts) isolatedPrompts = snapshotPrompts();
                return isolatedPrompts;
            }
            return Object.keys(local).length ? { ...ports.globalPrompts(), ...local } : undefined;
        },
    };
}

export async function prepareGenerationBase<Card, History>(ports: {
    ownsRun: () => boolean;
    card: () => Card;
    depth(card: Card): void;
    history(): Promise<History | null>;
    maxTokens: () => number;
}): Promise<{ card: Card; history: History; maxTokens: number } | null> {
    if (!ports.ownsRun()) return null;
    const card = ports.card();
    if (!ports.ownsRun()) return null;
    ports.depth(card);
    if (!ports.ownsRun()) return null;
    const history = await ports.history();
    if (history === null || !ports.ownsRun()) return null;
    return { card, history, maxTokens: ports.maxTokens() };
}

export async function prepareGenerationFoundation<Card extends { charDepthPrompt?: string | null }, Message extends PromptHistoryMessage, Summary, Placement, Role>(ports: {
    ownsRun: () => boolean;
    card: () => Card;
    clearDepth(): void;
    depthSettings(): { depth?: number | null; role?: string | null; defaultDepth: number; defaultRole: string };
    resolveRole(role: string): Role;
    setDepth(text: string, depth: number, role: Role): void;
    historyInput(): Parameters<typeof assemblePromptHistory<Message, Summary, Placement>>[0];
    historyPorts: Omit<Parameters<typeof assemblePromptHistory<Message, Summary, Placement>>[1], 'ownsRun'>;
    maxTokens: () => number;
}) {
    return prepareGenerationBase({
        ownsRun: ports.ownsRun,
        card: ports.card,
        depth: card => {
            ports.clearDepth();
            if (!ports.ownsRun()) return;
            const settings = ports.depthSettings();
            const role = ports.resolveRole(settings.role ?? settings.defaultRole);
            if (!ports.ownsRun()) return;
            ports.setDepth(card.charDepthPrompt || '', settings.depth ?? settings.defaultDepth, role);
        },
        history: () => assemblePromptHistory(ports.historyInput(), { ...ports.historyPorts, ownsRun: ports.ownsRun }),
        maxTokens: ports.maxTokens,
    });
}

export async function prepareOwnedGeneration<Submission extends OwnedSubmission, Message, Snapshot, Identity>(input: {
    type: string; dryRun: boolean; depth: number; preview: unknown; regenerate: boolean;
    signal?: AbortSignal; composerSubmission?: Submission; quietPrompt?: string | null; automatic?: boolean;
}, ports: {
    entry: Parameters<typeof createRequestEntry<Submission>>[1];
    promptContext: Omit<Parameters<typeof createPromptContext>[0], 'isolated'>;
    identity(): Identity; chat(): unknown; currentComposer(): Submission; ownsRun(): boolean;
    unblock: () => void; characterName(): unknown; chatId(): unknown; start(): void;
    preparation(entry: OwnedEntry<Submission>, context: OwnedPromptContext, stale: () => boolean): Parameters<typeof prepareGenerationEntry>[1];
    preflight: Parameters<typeof prepareGenerationPreflight>[1];
    composer: Parameters<typeof prepareComposer<Submission>>[1];
    deactivate: () => void; remove: (signal?: AbortSignal) => Snapshot | null;
    bias(text: string, type: string): { messageBias: string; promptBias: string };
    userInput(stale: () => boolean, entry: OwnedEntry<Submission>): Parameters<typeof assembleUserInput<Message>>[1];
    isOpenAI(): boolean;
    policy: Parameters<typeof preparePromptPolicy>[1];
}): Promise<{ kind: 'ready'; entry: OwnedEntry<Submission>; promptContext: OwnedPromptContext; requestIdentity: Identity;
    requestTrace: { type: string; chatId: unknown; charName: unknown; regenerate: boolean };
    quietPrompt: string | null | undefined; regenerateSnapshot: Snapshot | null; promptBias: string;
    pending: Message | null; warnings: string[]; policy: Extract<ReturnType<typeof preparePromptPolicy>, { canPerformTools: boolean }>;
} | { kind: 'terminal'; value: unknown } | null> {
    const entry = createRequestEntry(input, ports.entry);
    const promptContext = createPromptContext({ ...ports.promptContext, isolated: entry.isPreview });
    const requestIdentity = ports.identity();
    const submittedChat = ports.chat();
    const stale = () => {
        const isComposer = Boolean(entry.composerSubmission && !entry.dryRun);
        return cancelStaleSubmission({
            composerSubmission: entry.composerSubmission, dryRun: entry.dryRun, submittedChat,
            currentChat: ports.chat(), current: isComposer ? ports.currentComposer() : null,
            ownsRun: isComposer ? true : ports.ownsRun(), submissionAborted: Boolean(entry.submissionSignal?.aborted),
            externalAborted: Boolean(input.signal?.aborted),
        }, ports.unblock);
    };
    const requestTrace = { type: input.type, chatId: ports.chatId(), charName: ports.characterName(), regenerate: entry.isRegenerate };
    if (!entry.isPreview) ports.start();
    if (!(await prepareGenerationEntry({ dryRun: entry.dryRun, executeCommands: entry.executeCommands }, ports.preparation(entry, promptContext, stale)))) return null;
    const preflight = prepareGenerationPreflight({ quietPrompt: input.quietPrompt, dryRun: entry.dryRun }, ports.preflight);
    if (!preflight) return null;
    const composer = prepareComposer({ type: input.type, depth: input.depth, dryRun: entry.dryRun, preview: entry.isPreview, regenerate: entry.isRegenerate, submission: entry.composerSubmission }, ports.composer);
    if (!composer) return null;
    if (!entry.dryRun) ports.deactivate();
    const regenerateSnapshot = prepareRegeneration({ isRegenerate: entry.isRegenerate, dryRun: entry.dryRun, signal: input.signal }, { remove: ports.remove });
    const { messageBias, promptBias } = ports.bias(composer.text, input.type);
    const userInput = await assembleUserInput({
        text: composer.text, type: input.type, bias: messageBias, automatic: Boolean(input.automatic), dryRun: entry.dryRun,
        depth: input.depth, regenerate: entry.isRegenerate, preview: entry.isPreview, isOpenAI: ports.isOpenAI(),
    }, ports.userInput(stale, entry));
    if (!userInput || stale()) return null;
    const policy = preparePromptPolicy({ preview: entry.isPreview, isOpenAI: ports.isOpenAI(), dryRun: entry.dryRun, type: input.type, depth: input.depth, warnings: userInput.warnings }, ports.policy);
    if ('terminal' in policy) return { kind: 'terminal', value: policy.terminal };
    return { kind: 'ready', entry, promptContext, requestIdentity, requestTrace, quietPrompt: preflight.quietPrompt,
        regenerateSnapshot, promptBias, pending: userInput.pending, warnings: userInput.warnings, policy };
}

export async function runOwnedRequest<State, Assembly extends { stages: { kind: 'terminal'; value: unknown } | { kind: 'dispatch' } | null }, Result>(ports: {
    ownsRun: () => boolean;
    prepare(): Promise<{ kind: 'ready'; state: State } | { kind: 'terminal'; value: unknown } | null>;
    assemble(state: State): Promise<Assembly>;
    dispatch(state: State, assembly: Assembly): Promise<Result>;
    cancelled?(state: State): void;
}): Promise<unknown> {
    const prepared = await ports.prepare();
    if (!prepared) return;
    if (prepared.kind === 'terminal') return prepared.value;
    if (!ports.ownsRun()) { ports.cancelled?.(prepared.state); return; }
    const assembly = await ports.assemble(prepared.state);
    if (!ports.ownsRun()) { ports.cancelled?.(prepared.state); return; }
    if (!assembly.stages) return;
    if (assembly.stages.kind === 'terminal') return assembly.stages.value;
    return ports.dispatch(prepared.state, assembly);
}

export async function assembleRequestPrompt<History, Prepared, Messages, Data, Completion>(input: {
    isOpenAI: boolean; dryRun: boolean;
}, ports: {
    ownsRun: () => boolean;
    formatHistory(): Promise<History>;
    makeOpenAIMessages(): Messages;
    prepareText(history: History): Promise<Prepared>;
    combine(prepared: Prepared): Promise<string>;
    afterCombine(prompt: string): Promise<string>;
    assembleOpenAI(messages: Messages): Promise<{ generateData: Data; chatCompletion: Completion }>;
    setOpenAIContext: () => void;
}): Promise<{ prompt: string; generateData: Data | undefined; chatCompletion: Completion | null } | null> {
    if (!ports.ownsRun()) return null;
    const history = await ports.formatHistory();
    if (!ports.ownsRun()) return null;
    const openAIMessages = input.isOpenAI ? ports.makeOpenAIMessages() : undefined;
    const prepared = await ports.prepareText(history);
    if (!ports.ownsRun()) return null;
    const combined = await ports.combine(prepared);
    if (!ports.ownsRun()) return null;
    const prompt = await ports.afterCombine(combined);
    if (!ports.ownsRun()) return null;
    if (!input.isOpenAI) return { prompt, generateData: undefined, chatCompletion: null };
    const result = await ports.assembleOpenAI(openAIMessages as Messages);
    if (!ports.ownsRun()) return null;
    if (!input.dryRun) ports.setOpenAIContext();
    return { prompt, generateData: result.generateData, chatCompletion: result.chatCompletion };
}

export interface PromptContentInput<Message, WorldInfo, Image> {
    type: string; isOpenAI: boolean; dryRun: boolean; isPreview: boolean; round: number;
    messages: Message[]; maxContext: number; storyString: string; description: string; system: string;
    character: string; user: string; worldInfo: WorldInfo; beforeScenarioAnchor: string; afterScenarioAnchor: string;
    quietPrompt: string; quietToLoud: boolean; quietImage: Image; forceName: boolean; promptBias: string;
    api: string;
}

export interface PromptContentRequest<Messages, WorldInfo, PromptMap, Image> {
    name2: string; charDescription: string; worldInfo: WorldInfo; extensionPrompts: PromptMap;
    bias: string; type: string; quietPrompt: string; quietImage: Image; messages: Messages;
}

export async function assemblePromptContent<Message extends CorePromptMessage, WorldInfo, PromptMap, Image, Messages, Step, Prompt, Completion>(
    input: PromptContentInput<Message, WorldInfo, Image>,
    ports: {
        ownsRun: () => boolean; inject: (messages: Message[]) => Promise<number[]>; format: (message: Message) => string;
        presetModel: () => string; assemblyModel: (model: string) => string; setMessages: (messages: Message[], model: string) => Messages;
        separator: (text: string) => string; countInitial: (text: string) => Promise<number>; countHistory: (text: string) => Promise<number>;
        setContext: (count: number) => void; setSending: () => void;
        before: (data: CombinedPromptEvent<WorldInfo>) => Promise<unknown>;
        after(data: { prompt: string; dryRun: boolean }): Promise<unknown>;
        extensionPrompts(): PromptMap;
        openAI: OpenAIRequestPorts<PromptContentRequest<Messages, WorldInfo, PromptMap, Image>, Step, Prompt, Completion>;
        setOpenAIContext: () => void;
    },
) {
    return assembleRequestPrompt({ isOpenAI: input.isOpenAI, dryRun: input.dryRun }, {
        ownsRun: ports.ownsRun,
        formatHistory: () => formatPromptHistory(input.messages, input.isOpenAI, { inject: ports.inject, format: ports.format }),
        makeOpenAIMessages: () => ports.setMessages(input.messages, ports.assemblyModel(ports.presetModel())),
        prepareText: history => prepareTextPrompt({
            history: history.messages, injectedIndices: history.injectedIndices, story: input.storyString,
            maxContext: input.maxContext, isOpenAI: input.isOpenAI, dryRun: input.dryRun,
            tail: { quiet: input.quietPrompt, quietToLoud: input.quietToLoud, forceName: input.forceName, character: input.character },
        }, {
            separator: ports.separator, countInitial: ports.countInitial, countHistory: ports.countHistory,
            setContext: ports.setContext, setSending: ports.setSending, ownsRun: ports.ownsRun,
        }),
        combine: prepared => prepared ? combinePrompt({
            isOpenAI: input.isOpenAI, messages: prepared.messages, promptBias: input.promptBias,
            injectedIndices: prepared.injectedIndices, storyString: input.storyString, combinedStoryString: input.storyString,
            exampleString: '', generatedPromptCache: '', api: input.api, description: input.description,
            character: input.character, user: input.user, worldInfo: input.worldInfo,
            beforeScenarioAnchor: input.beforeScenarioAnchor, afterScenarioAnchor: input.afterScenarioAnchor, system: input.system,
        }, { before: ports.before, separator: ports.separator }) : Promise.resolve(''),
        afterCombine: async prompt => {
            const data = { prompt, dryRun: input.dryRun };
            await ports.after(data);
            return data.prompt;
        },
        assembleOpenAI: messages => assembleOpenAIRequest({
            type: input.type, isPreview: input.isPreview, round: input.round, dryRun: input.dryRun,
            request: { name2: input.character, charDescription: input.description, worldInfo: input.worldInfo,
                extensionPrompts: ports.extensionPrompts(), bias: input.promptBias, type: input.type,
                quietPrompt: input.quietPrompt, quietImage: input.quietImage, messages },
        }, ports.openAI),
        setOpenAIContext: ports.setOpenAIContext,
    });
}

export async function formatPromptHistory<Message extends CorePromptMessage>(messages: Message[], isOpenAI: boolean, ports: {
    inject: (messages: Message[]) => Promise<number[]>; format: (message: Message) => string;
}): Promise<{ messages: string[]; userIndices: number[]; injectedIndices: number[] }> {
    const injectedIndices = isOpenAI ? [] : await ports.inject(messages);
    const result: string[] = [];
    const userIndices: number[] = [];
    for (let i = messages.length - 1, j = 0; i >= 0; i--, j++) {
        const item = messages[j];
        result[i] = isOpenAI ? item.mes : ports.format(item);
        if (!isOpenAI && item.is_user) userIndices.push(i);
    }
    return { messages: result, userIndices, injectedIndices };
}

export interface PromptSegment { message: string; extensionPrompts: string[]; injected?: boolean }

export interface PromptTail { quiet: string; quietToLoud: boolean; forceName: boolean; character: string }

export function modifyLastPromptLine(last: string, input: PromptTail): string {
    if (input.quiet && input.quiet.length) {
        last += `\n${input.quiet}`;
        if (!input.quietToLoud) return last;
    }
    if (input.forceName) {
        if (!last.endsWith('\n')) last += '\n';
        last += `${input.character}:`;
    }
    return last;
}

export function buildTextPromptMessages(messages: string[], isOpenAI: boolean): PromptSegment[] {
    if (isOpenAI) return [];
    const chronological = [...messages].reverse();
    const result = chronological.map((message, index) => ({
        message: index === chronological.length - 1 ? message.replace(/\n?$/, '') : message,
        extensionPrompts: [] as string[],
    }));
    return result;
}

export async function prepareTextPrompt(input: {
    history: string[]; injectedIndices: number[]; story: string; maxContext: number;
    isOpenAI: boolean; dryRun: boolean; tail: PromptTail;
}, ports: {
    separator: (text: string) => string; countInitial: (text: string) => Promise<number>;
    countHistory: (text: string) => Promise<number>; setContext: (count: number) => void; setSending: () => void;
    ownsRun?: () => boolean;
}): Promise<{ messages: PromptSegment[]; injectedIndices: number[] } | null> {
    if (ports.ownsRun && !ports.ownsRun()) return null;
    const history = input.history.length ? input.history : [''];
    const initialText = [input.story, '', ports.separator(''), modifyLastPromptLine('', input.tail)].join('').replace(/\r/gm, '');
    const initialTokens = await ports.countInitial(initialText);
    if (ports.ownsRun && !ports.ownsRun()) return null;
    const selected = await selectPromptHistory({
        messages: history, injectedIndices: input.injectedIndices,
        initialTokens, maxContext: input.maxContext, isOpenAI: input.isOpenAI,
    }, ports.countHistory);
    if (ports.ownsRun && !ports.ownsRun()) return null;
    if (!input.isOpenAI) ports.setContext(selected.messages.length - selected.injectedIndices.length);
    if (!input.dryRun) ports.setSending();
    const messages = buildTextPromptMessages(selected.messages, input.isOpenAI);
    if (!input.isOpenAI && messages.length) {
        const last = messages[messages.length - 1];
        last.message = modifyLastPromptLine(last.message, input.tail);
    }
    return { messages, injectedIndices: selected.injectedIndices };
}

export interface CombinedPromptInput<WorldInfo> {
    isOpenAI: boolean; messages: PromptSegment[]; promptBias: string; injectedIndices: number[];
    storyString: string; combinedStoryString: string; exampleString: string; generatedPromptCache: string;
    api: string; description: string; character: string; user: string; worldInfo: WorldInfo;
    beforeScenarioAnchor: string; afterScenarioAnchor: string; system: string;
}

export interface CombinedPromptEvent<WorldInfo> {
    api: string; combinedPrompt: string | null; description: string; char: string; user: string; worldInfo: WorldInfo;
    beforeScenarioAnchor: string; afterScenarioAnchor: string; storyString: string; mesExmString: string;
    mesSendString: string; finalMesSend: PromptSegment[]; generatedPromptCache: string; main: string;
}

export async function combinePrompt<WorldInfo>(input: CombinedPromptInput<WorldInfo>, ports: {
    before: (data: CombinedPromptEvent<WorldInfo>) => Promise<unknown>; separator(text: string): string;
}): Promise<string> {
    if (input.isOpenAI) return '';
    const finalMesSend = structuredClone(input.messages);
    if (input.promptBias.trim().length !== 0) {
        const last = finalMesSend[finalMesSend.length - 1];
        last.message += /\s/.test(last.message.slice(-1)) ? input.promptBias.trimStart() : ` ${input.promptBias.trimStart()}`;
    }
    finalMesSend.forEach((item, index) => { item.injected = input.injectedIndices.includes(finalMesSend.length - index - 1); });
    const data: CombinedPromptEvent<WorldInfo> = {
        api: input.api, combinedPrompt: null, description: input.description, char: input.character, user: input.user,
        worldInfo: input.worldInfo, beforeScenarioAnchor: input.beforeScenarioAnchor, afterScenarioAnchor: input.afterScenarioAnchor,
        storyString: input.storyString, mesExmString: input.exampleString, mesSendString: '', finalMesSend,
        generatedPromptCache: input.generatedPromptCache, main: input.system,
    };
    await ports.before(data);
    if (data.combinedPrompt) return data.combinedPrompt;
    const messages = ports.separator(finalMesSend.map(item => `${item.extensionPrompts.join('')}${item.message}`).join(''));
    return [input.combinedStoryString, input.exampleString, messages, input.generatedPromptCache].join('').replace(/\r/gm, '');
}

export interface PromptHistoryMessage {
    mes: string;
    is_user?: boolean;
    is_system?: boolean;
    extra?: { tool_invocations?: unknown; reasoning?: unknown; reasoning_duration?: number; title?: string; append_title?: boolean; media?: { title?: string; append_title?: boolean }[] };
}

export async function assemblePromptHistory<Message extends PromptHistoryMessage, Summary, Placement>(input: {
    chat: Message[]; preview: boolean; pending?: Message | null; canUseTools: boolean;
    userPlacement: Placement; assistantPlacement: Placement; reasoningPlacement: Placement;
}, ports: {
    ownsRun?(): boolean;
    substitute(message: string): string;
    project(messages: Message[], chat: Message[]): { items: Message[]; summarized: Summary };
    regex(message: string, placement: Placement, depth: number): string;
    appendFile(message: Message, text: string): Promise<string>;
    addReasoning(message: string, reasoning: string, duration: number | undefined): string;
    reasoningLimitReached(): boolean;
}): Promise<{ items: (Message & { index: number })[]; summarized: Summary } | null> {
    if (ports.ownsRun && !ports.ownsRun()) return null;
    const chat = input.preview ? (input.pending ? [...input.chat, input.pending] : input.chat.slice()) : input.chat;
    if (chat.length) {
        if (input.preview) chat[0] = { ...chat[0], mes: ports.substitute(chat[0].mes) };
        else chat[0].mes = ports.substitute(chat[0].mes);
    }
    const filtered = chat.filter(item => !item.is_system || (input.canUseTools && Array.isArray(item.extra?.tool_invocations)));
    const projection = ports.project(filtered, chat);
    const source = projection.items;
    const items = await Promise.all(source.map(async (item, index) => {
        let message = ports.regex(item.mes, item.is_user ? input.userPlacement : input.assistantPlacement, source.length - index - 1);
        message = await ports.appendFile(item, message);
        const titles: string[] = [];
        if (item.extra?.append_title && item.extra.title) titles.push(item.extra.title);
        if (Array.isArray(item.extra?.media)) {
            for (const media of item.extra.media) if (media.title && media.append_title) titles.push(media.title);
        }
        if (titles.length) message = `${message}\n\n${titles.join('\n\n')}`;
        return { ...item, mes: message, index };
    }));
    if (ports.ownsRun && !ports.ownsRun()) return null;
    for (let i = items.length - 1; i >= 0; i--) {
        if (ports.ownsRun && !ports.ownsRun()) return null;
        const item = items[i];
        const reasoning = ports.regex(toSafeString(item.extra?.reasoning ?? ''), input.reasoningPlacement, items.length - i - 1);
        items[i] = { ...item, mes: ports.addReasoning(item.mes, reasoning, item.extra?.reasoning_duration) };
        if (ports.ownsRun && !ports.ownsRun()) return null;
        if (ports.reasoningLimitReached()) break;
    }
    return { items, summarized: projection.summarized };
}
