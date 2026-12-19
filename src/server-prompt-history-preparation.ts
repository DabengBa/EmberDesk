import { randomUUID } from 'node:crypto';
import { createChatMemoryCore } from '../app/lib/chat/memory/chat-memory-shared.js';
import { stripPipelineMarkup } from '../app/lib/chat/memory/pipeline-markup.js';
import { array, record, ServerPromptError, string, type RecordView, type ServerPromptSnapshot } from './server-prompt/snapshot.ts';
import type { Role } from './server-prompt/world-info.ts';
import type { ServerPromptRuntime } from './server-prompt.ts';

type Preparation = {
    snapshot: ServerPromptSnapshot; runtime: ServerPromptRuntime; rows: RecordView[];
    local: RecordView; settings: RecordView; pipelineHistory: boolean;
    sourceKeys: Map<RecordView, string>; name1: string;
    substitute: (value: string) => string;
    regex: (value: string, placement: number, depth?: number) => string;
};
const regexPlacement = { userInput: 1, aiOutput: 2 } as const;
const invalid = (message: string): never => { throw new ServerPromptError('invalid_config', message); };

export function preparePromptHistory({ snapshot, runtime, rows, local, settings, pipelineHistory, sourceKeys, name1, substitute, regex }: Preparation) {
    const history = rows.filter(row => !row.is_system || record(row.extra).type === 'narrator' || array(record(row.extra).tool_invocations).length);
    const metadata = record(record(snapshot.chat[0]).chat_metadata);
    const memory = record(metadata.chat_memory);
    const memoryEnabled = typeof memory.disabled === 'boolean' ? !memory.disabled : Boolean(local.chat_memory_enabled ?? true);
    const hasSummaries = array(memory.summaries).some(item => string(record(item).text).trim());
    let core: readonly RecordView[] = history;
    if (memoryEnabled && hasSummaries) {
        if (runtime.projectMemory) {
            core = runtime.projectMemory(history, snapshot);
        } else {
            if (!runtime.translateMemory) invalid('Chat memory projection requires a server memory translator');
            const memoryCore = createChatMemoryCore(runtime.translateMemory, Symbol.for('ignore'));
            const memorySettings = memoryCore.resolveChatMemorySettings(local, metadata);
            memoryCore.ensureChatMessageIds(rows, randomUUID);
            const normalized = memoryCore.getChatMemoryMetadata(metadata);
            const reconciliation = memoryCore.reconcileChatMemory(rows, normalized, memorySettings.keepTurns);
            core = memoryCore.applySummariesToCoreChat(history, reconciliation.activeSummaries, {
                role: memorySettings.role,
                wrap: memorySettings.wrap,
                name1,
                name2: string(snapshot.character.name ?? record(snapshot.character.data).name),
                includeTurns: pipelineHistory,
            }).items.map(record);
        }
    }
    const prepared = core.map((row, index) => {
        const extra = record(row.extra);
        const role: Role = extra.type === 'narrator' ? 'system' : row.is_user ? 'user' : 'assistant';
        const files = array(extra.files).map(record).map(file => string(file.text) || runtime.resolveFile?.(string(file.url))).filter(Boolean);
        const message = (files.length ? `${files.join('\n\n')}\n\n` : '') + string(row.mes);
        const prepareText = (value: string) => regex(substitute(value).replace(/\r/g, ''), role === 'user' ? regexPlacement.userInput : regexPlacement.aiOutput, core.length - index - 1);
        const content = prepareText(message);
        const text = stripPipelineMarkup(content, array(extra.tool_invocations).map(record));
        const name = string(row.name);
        const displayName = role !== 'system' && name && (settings.names_behavior === 2 || (settings.names_behavior ?? 0) === 0 && row.force_avatar && name !== name1);
        const summary = record(extra.chatMemorySummary);
        const summaryTurns = pipelineHistory ? array(summary.turns).map(record) : [];
        const summaryText = pipelineHistory && extra.chatMemorySummary
            ? (summaryTurns.length ? summaryTurns.map(turn => prepareText(string(turn.text))) : [text]).filter(chunk => chunk.trim()).join('\n\n')
            : undefined;
        return { row, role, text: displayName ? `${name}: ${text}` : text, name: settings.names_behavior === 1 ? name.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 64) : undefined,
            sourceKey: sourceKeys.get(row) ?? (string(summary.turnKey ?? summary.summaryId) || `projected:${index}`),
            summaryText,
        };
    });
    return prepared;
}
