import { scheduleRuby } from '../ruby-service.ts';
import path from 'node:path';
import { canonicalSqliteManager } from '../canonical-sqlite.ts';
import { readSecret, SECRET_KEYS } from './secrets.ts';
import { createWireLogRecorder, normalizeWireLogOptions } from '../wire-log-recorder.ts';
import { createServerGenerationService, ServerGenerationExecutionError } from '../server-generation-service.ts';
import { applyGenerationOutputRegex, ServerPromptError, type ServerPromptSnapshot } from '../server-prompt.ts';
import { prepareServerGeneration, runGenerationRound, runServerPipeline } from '../server-generation-pipeline.ts';
import { array, record, string } from '../server-prompt/snapshot.ts';
import { promptRuntime, type Directories, type WorldRuntime } from './chat-generation-routes-support.ts';

type GenerationPrompt = { snapshot: ServerPromptSnapshot; directories: Directories; handle: string; locale: string; worldRuntime: WorldRuntime; chatName?: string };

export const service = createServerGenerationService<GenerationPrompt>({
    afterCommit(db, chat, prompt) {
        if (record(record(record(prompt.snapshot.character.data).extensions).RubyAnalyzer).presets) {
            scheduleRuby({ db, locator: chat.locator, handle: prompt.handle, directories: prompt.directories });
        }
    },
    async execute({ chat, prompt, ...ports }) {
        const db = canonicalSqliteManager.open({ handle: prompt.handle, directories: prompt.directories, featureFlags: { enabled: true } });
        if (!db) throw new Error('canonical_chat_unavailable');
        const { snapshot } = prompt;
        const command = { action: chat.kind, temporary: ports.run.temporary };
        const runtime = promptRuntime(db, prompt.directories, prompt.locale, prompt.worldRuntime);
        try {
            const prepared = await prepareServerGeneration(snapshot, command, runtime);
            const { messages, connection } = prepared.prompt;
            const apiKey = readSecret(prompt.directories, SECRET_KEYS.OPENAI) || undefined;
            const wireOptions = normalizeWireLogOptions(record(snapshot.settings.feature_settings).wire_log ?? record(snapshot.settings.extension_settings).wire_log);
            const recorder = createWireLogRecorder({ ...wireOptions, captureBody: !prepared.pipeline && wireOptions.captureBody,
                storeRoot: path.join(prompt.directories.root, 'wire-logs') });
            const pipeline = prepared.pipeline ? await runServerPipeline({ prepared, snapshot, runtime, apiKey, recorder, ...ports }) : null;
            const text = pipeline?.text ?? await runGenerationRound({ ...connection, messages, maxTokens: connection.responseTokens,
                apiKey, signal: ports.signal, emit: ports.emit,
                diagnostics: { recorder, mode: 'standard', context: { type: chat.kind === 'send' ? 'normal' : chat.kind,
                    source: 'openai', chatId: ports.run.chatId || undefined, chatName: prompt.chatName, charName: string(snapshot.character.name),
                    regenerate: chat.kind === 'regenerate' } } }, snapshot, () => ports.emit('', true));
            const original = record(chat.original);
            const output = applyGenerationOutputRegex(snapshot, text, connection.model);
            if (chat.kind === 'continue') {
                const extra = record(original.extra);
                return { ...original, mes: `${string(original.mes)}${output}`, ...(pipeline ? {
                    extra: { ...extra, tool_invocations: [...array(extra.tool_invocations), ...pipeline.invocations] },
                } : {}) };
            }
            return { name: string(snapshot.character.name), is_user: false, send_date: Date.now(), mes: output,
                ...(pipeline ? { extra: { tool_invocations: pipeline.invocations } } : {}) };
        } catch (error) {
            if (error instanceof ServerPromptError) throw new ServerGenerationExecutionError(error.code);
            throw error;
        }
    },
});

export type GenerationService = typeof service;
