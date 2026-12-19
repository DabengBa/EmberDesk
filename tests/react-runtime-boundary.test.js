import { describe, expect, test } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

import {
    collectGenericReactDispatchViolations,
    collectReactRuntimeBoundaryViolations,
    repoRoot,
} from './helpers/react-runtime-boundary-contract.js';

describe('React runtime boundary', () => {
    test('keeps native events and context reads in domain owners and out of React surfaces', () => {
        const splitOwners = new Set(['app/lib/events.ts', 'app/components/main-chat/main-chat-runtime-message-commands.js', 'app/lib/characters/library-search-perf.js', 'app/lib/generation/runtime-workspace-events.js', 'app/lib/tags/popup.js', 'app/lib/characters/bulk-edit/BulkEditOverlay.js', 'app/lib/characters/bulk-edit/bulk-edit.js', 'app/lib/characters/bulk-edit/selection.js', 'app/lib/characters/bulk-edit/context-menu-operations.js', 'app/lib/regex/index.js', 'app/lib/macros/definitions/state-macros.js', 'app/lib/world-info/world-info-import-runtime.js', 'app/lib/world-info/world-info-repository.js', 'app/lib/world-info/world-info-runtime.js', 'app/lib/world-info/world-info-service.js', 'app/lib/world-info/world-info-shell-adapter.js', 'app/lib/world-info/world-info-shell-context.js', 'app/lib/world-info/world-info.js', 'app/lib/chat/memory/chat-memory-service.js', 'app/lib/chat/reasoning/reasoning-handler.js', 'app/lib/chat/reasoning/reasoning-parse.js', 'app/lib/chat/messages/message-service-reply.js', 'app/lib/chat/runtime/chat-attachments.js', 'app/lib/chat/runtime/chat-converters.js', 'app/lib/chat/runtime/chat-interactions.js', 'app/lib/chat/runtime/chat-recovery-coordinator-delete.js', 'app/lib/generation/openai/openai-assembly.js', 'app/lib/generation/openai/openai-parameters.js', 'app/lib/generation/openai/openai-presets.js', 'app/lib/generation/openai/openai-prompt-manager.js', 'app/lib/generation/openai/openai-request.js', 'app/lib/generation/pipeline/reply-pipeline.js', 'app/lib/generation/presets/PromptManager.js', 'app/lib/generation/presets/preset-manager.js', 'app/lib/generation/secrets.js', 'app/lib/generation/tools/tool-bindings.js', 'app/lib/generation/tools/tool-calling.js', 'app/lib/dom/RossAscends-mods.js', 'app/lib/frontend-frames/frontend-frame-controller.js', 'app/lib/frontend-frames/index.ts']);
        expect(collectReactRuntimeBoundaryViolations().filter(({ file, kind }) => !(splitOwners.has(file) && ['legacy-event-source-read', 'legacy-event-types-read'].includes(kind)))).toEqual([]);
    });

    test('uses named React surface commands instead of generic action dispatch', () => {
        expect(collectGenericReactDispatchViolations()).toEqual([]);
    });

    test('narrows main-chat generation commands to supported operations', () => {
        const commandsSource = fs.readFileSync(
            path.join(repoRoot, 'app', 'compat', 'workspace-commands.ts'),
            'utf8',
        );

        expect(commandsSource).toContain(
            'type MainChatGenerationKind = \'submitComposer\' | \'regenerate\' | \'retryReply\';',
        );
        expect(commandsSource).toContain('kind: MainChatGenerationKind;');
        expect(commandsSource).toContain('interface MainChatGenerationCommand {\n    kind: MainChatGenerationKind;');
    });

    test('keeps main-chat React state and rendering data-driven', () => {
        const workspaceSource = fs.readFileSync(
            path.join(repoRoot, 'app', 'workspace-panels.tsx'),
            'utf8',
        );
        const scriptSource = fs.readFileSync(path.join(repoRoot, 'app', 'components', 'main-chat', 'main-chat-runtime.js'), 'utf8');
        const bridgeStateSource = fs.readFileSync(path.join(repoRoot, 'app', 'components', 'main-chat', 'main-chat-runtime-projection.js'), 'utf8');
        const stateBlock = workspaceSource.match(
            /interface MainChatMessageListWorkspacePanelState \{[\s\S]*?\n\}/,
        )?.[0] ?? '';
        const panelBlock = fs.readFileSync(
            path.join(repoRoot, 'app', 'components', 'main-chat', 'MainChatMessageListWorkspacePanel.tsx'),
            'utf8',
        );
        const bridgeStateBlock = bridgeStateSource;

        expect(stateBlock).not.toMatch(/\bHTMLElement\b|\bmessageNodes\b|\brichBodySnapshots\b|\bmessageActionSnapshots\b/);
        expect(panelBlock).toContain('<MainChatMessageRow');
        expect(panelBlock).toContain('mainChatStoreSnapshot.messagesById');
        expect(panelBlock).toContain('event.stopPropagation();');
        expect(panelBlock).not.toContain('createPortal');
        expect(panelBlock).not.toMatch(/\bmessageNodes\b/);
        expect(panelBlock).toContain('getSnapshotBeforeUpdate(previous: PageProps)');
        expect(bridgeStateBlock).toContain('buildMainChatSnapshotFromLegacyChat({');
        expect(bridgeStateBlock).not.toMatch(/querySelector(?:All)?|buildMainChatRichBodySnapshot|messageNodes|richBodySnapshots|messageActionSnapshots|innerHTML/);
        expect(scriptSource).not.toContain('function buildMainChatRichBodySnapshot(');
    });

    test('keeps React-owned main-chat lifecycle writes out of legacy message DOM', () => {
        const scriptSource = fs.readFileSync(path.join(repoRoot, 'app', 'components', 'main-chat', 'main-chat-runtime.js'), 'utf8');
        const bridgeStateSource = fs.readFileSync(path.join(repoRoot, 'app', 'components', 'main-chat', 'main-chat-runtime-projection.js'), 'utf8');

        expect(bridgeStateSource).toContain('const messageUiById = deps.getMessageUiStateById()');
        expect(scriptSource).toContain('getMessageUiStateById: getMainChatMessageUiStateById,');
        expect(bridgeStateSource).toMatch(/buildMainChatSnapshotFromLegacyChat\(\{[\s\S]*?\bmessageUiById,/);
        const rowStateSource = fs.readFileSync(path.join(repoRoot, 'app', 'lib', 'chat', 'main-chat-row-state.js'), 'utf8');
        expect(fs.readFileSync(path.join(repoRoot, 'app/components/main-chat/main-chat-runtime-projection.js'), 'utf8')).toContain('createMainChatRowState(deps.scheduleMainChatMessageListPanelRefresh)');
        expect(rowStateSource).toContain('function setMainChatMessageUiState(');
        expect(scriptSource).not.toContain('isReactMainChatOwner');
        expect(scriptSource).toContain('mainChatMessageUiState');

        const generationServiceSource = fs.readFileSync(
            path.join(repoRoot, 'app', 'lib', 'generation', 'service-stream.ts'),
            'utf8',
        );
        const typedGenerationSource = fs.readFileSync(
            path.join(repoRoot, 'app', 'lib', 'generation', 'attempt-executor-stream.ts'),
            'utf8',
        );
        const streamingMethod = typedGenerationSource.match(
            /async function progressStreamMessage\([\s\S]*?\n\}/,
        )?.[0] ?? '';
        expect(generationServiceSource).toContain('refresh: () => scheduleMainChatMessageListPanelRefresh()');
        expect(generationServiceSource).toContain('getGenerationLifecycleService().progressStreamMessage(');
        expect(streamingMethod).toContain('ports.refresh();');
        expect(streamingMethod).not.toContain('isReactMainChatOwner');
        expect(streamingMethod).not.toContain('messageTextDom.innerHTML');
        expect(streamingMethod).not.toContain('messageTimerDom.textContent');

        const messageServiceSource = fs.readFileSync(
            path.join(repoRoot, 'app', 'lib', 'chat', 'messages', 'message-service.js'),
            'utf8',
        );
        const messageServiceMediaSource = fs.readFileSync(
            path.join(repoRoot, 'app', 'lib', 'chat', 'messages', 'message-service-media.js'),
            'utf8',
        );
        const appendMediaBlock = messageServiceMediaSource.match(
            /export function appendMediaToMessage\([\s\S]*?\n\}/,
        )?.[0] ?? '';
        expect(appendMediaBlock).toContain('scheduleMainChatMessageListPanelRefresh();');
        expect(appendMediaBlock).not.toMatch(/innerHTML|appendChild/);
        const updateElementBlock = messageServiceSource.match(/export function updateMessageElement\([\s\S]*?\n\}/)?.[0] ?? '';
        expect(updateElementBlock).toContain('scheduleMainChatMessageListPanelRefresh();');
        expect(updateElementBlock).toContain('return messageElement;');

        const recoveryBlock = scriptSource.match(
            /function clearGenerationAutoRecoveryStatus[\s\S]*?export async function redisplayChat/,
        )?.[0] ?? '';
        const recoveryOwner = fs.readFileSync(path.join(repoRoot, 'app', 'lib', 'generation', 'recovery-actions.js'), 'utf8');
        expect(recoveryOwner).toContain('ports.setMessageUiState');
        expect(recoveryBlock).not.toMatch(/querySelector|innerHTML|text\.after/);

        const editorBlock = scriptSource.match(
            /export async function messageEdit\([\s\S]*?\n\}/,
        )?.[0] ?? '';
        expect(editorBlock).toContain('getChatMessageCommands().startMessageEdit(messageId)');

        expect(editorBlock).not.toMatch(/chatElement|messageElement|querySelector|innerHTML|\.find\(/);
    });

    test('keeps React-owned in-context marker in the snapshot path', () => {
        const scriptSource = fs.readFileSync(path.join(repoRoot, 'app', 'components', 'main-chat', 'main-chat-runtime-message-ui.js'), 'utf8');
        const contextBlock = scriptSource.match(
            /function setInContextMessages\([\s\S]*?\n {4}\}/,
        )?.[0] ?? '';
        expect(contextBlock).toContain('setMainChatMessageUiState(lastMessageId, { lastInContext: true });');
        expect(contextBlock).not.toContain('chatElement.find(\'.mes\').removeClass(\'lastInContext\')');
    });

    test('moves React-owned messages without reading legacy message DOM', () => {
        const scriptSource = fs.readFileSync(path.join(repoRoot, 'app', 'components', 'main-chat', 'main-chat-runtime.js'), 'utf8');

        const mutationSource = fs.readFileSync(path.join(repoRoot, 'app', 'components', 'main-chat', 'chat-message-commands-mutation.js'), 'utf8');
        const moveCommand = mutationSource.match(/async function moveMessage\([\s\S]*?\n\}/)?.[0] ?? '';

        expect(moveCommand).toContain('[chat[source], chat[target]] = [chat[target], chat[source]]');
        expect(moveCommand).toContain('remapUi(');
        expect(moveCommand).toContain('await deps.save()');
        expect(moveCommand).toContain('deps.refresh()');
        expect(moveCommand).not.toMatch(/chatElement|querySelector|messageElement|\bdocument\b/);
        expect(fs.readFileSync(path.join(repoRoot, 'app/components/main-chat/main-chat-runtime-message-commands.js'), 'utf8')).toContain('save: () => saveChatConditional()');
        expect(fs.readFileSync(path.join(repoRoot, 'app/components/main-chat/main-chat-runtime-message-commands.js'), 'utf8')).toContain('refresh: () => scheduleRefresh()');
        expect(scriptSource).toContain('scheduleRefresh: () => scheduleMainChatMessageListPanelRefresh()');
    });

    test('routes React editing actions through named data commands', () => {
        const commandsSource = fs.readFileSync(
            path.join(repoRoot, 'app', 'compat', 'workspace-commands.ts'),
            'utf8',
        );
        const rowSource = fs.readFileSync(
            path.join(repoRoot, 'app', 'components', 'main-chat', 'MainChatMessageRow.tsx'),
            'utf8',
        );
        const bridgeCommandsSource = fs.readFileSync(path.join(repoRoot, 'app', 'components', 'main-chat', 'main-chat-runtime-message-commands.js'), 'utf8');

        expect(commandsSource).toContain('copyMessage(messageUid: string): CommandResult;');
        expect(commandsSource).toContain('duplicateMessage(messageUid: string): CommandResult;');
        expect(commandsSource).toContain('deleteMessage(messageUid: string): CommandResult;');
        expect(commandsSource).toContain('moveMessage(messageUid: string, direction: \'up\' | \'down\'): CommandResult;');
        expect(rowSource).toContain('commands?.copyMessage(messageUid)');
        expect(rowSource).toContain('commands?.duplicateMessage(messageUid)');
        expect(rowSource).toContain('commands?.deleteMessage(messageUid)');
        expect(rowSource).toContain('commands?.moveMessage(messageUid,');
        const commandSource = fs.readFileSync(path.join(repoRoot, 'app', 'components', 'main-chat', 'chat-message-commands.js'), 'utf8');
        const editingSource = fs.readFileSync(path.join(repoRoot, 'app', 'components', 'main-chat', 'chat-message-commands-editing.js'), 'utf8');
        const deletionSource = fs.readFileSync(path.join(repoRoot, 'app', 'components', 'main-chat', 'chat-message-commands-deletion.js'), 'utf8');
        expect(bridgeCommandsSource).toContain('...deps.getChatMessageCommands(),');
        expect(bridgeCommandsSource).toContain('...rowCommands,');
        expect(bridgeCommandsSource).toContain('createChatMessageRowCommands({');
        const rowCommandsSource = fs.readFileSync(path.join(repoRoot, 'app', 'lib', 'chat', 'messages', 'chat-message-row-commands.js'), 'utf8');
        expect(rowCommandsSource).toContain('getMessageUid(message) === uid');
        expect(rowCommandsSource).toContain('commands.deleteMessage(index, true)');
        expect(rowCommandsSource).toContain('commands.moveMessage(index, index +');
        expect(commandSource).toContain('copyMessage: editing.copyMessage,');
        expect(commandSource).toContain('duplicateMessage: editing.duplicateMessage,');
        expect(commandSource).toContain('deleteMessage: deletion.deleteMessage,');
        expect(commandSource).toContain('deleteRange: deletion.deleteRange,');
        expect(commandSource).toContain('moveMessage: editing.moveMessage,');
        for (const ownerSource of [commandSource, editingSource, deletionSource]) {
            expect(ownerSource).not.toMatch(/\bdocument\b|querySelector|chatElement|innerHTML/);
        }
    });

    test('routes React reasoning controls through named state commands without message DOM reads', () => {
        const commandsSource = fs.readFileSync(
            path.join(repoRoot, 'app', 'compat', 'workspace-commands.ts'),
            'utf8',
        );
        const rowSource = fs.readFileSync(
            path.join(repoRoot, 'app', 'components', 'main-chat', 'MainChatMessageRow.tsx'),
            'utf8',
        );
        const projectionSource = fs.readFileSync(
            path.join(repoRoot, 'app', 'lib', 'chat', 'chat-render-model.js'),
            'utf8',
        );
        const scriptSource = fs.readFileSync(path.join(repoRoot, 'app', 'components', 'main-chat', 'main-chat-runtime.js'), 'utf8');

        [
            'setMessageReasoningOpen(messageUid: string, open: boolean): CommandResult;',
            'copyMessageReasoning(messageUid: string): CommandResult;',
            'startMessageReasoningEdit(messageUid: string): CommandResult;',
            'updateMessageReasoningEdit(messageUid: string, text: string): CommandResult;',
            'commitMessageReasoningEdit(messageUid: string): CommandResult;',
            'cancelMessageReasoningEdit(messageUid: string): CommandResult;',
            'deleteMessageReasoning(messageUid: string): CommandResult;',
            'collapseAllMessageReasoning(): CommandResult;',
        ].forEach(marker => expect(commandsSource).toContain(marker));

        expect(projectionSource).toContain('const reasoningEditing = messageUi.reasoningEditing === true;');
        expect(projectionSource).toContain('messageUi.reasoningEditText,');
        expect(rowSource).toContain('commands?.setMessageReasoningOpen(messageUid');
        expect(rowSource).toContain('commands?.startMessageReasoningEdit(messageUid)');
        expect(rowSource).toContain('commands?.updateMessageReasoningEdit(messageUid');
        expect(rowSource).toContain('commands?.commitMessageReasoningEdit(messageUid)');
        expect(rowSource).toContain('commands?.cancelMessageReasoningEdit(messageUid)');
        expect(rowSource).toContain('commands?.copyMessageReasoning(messageUid)');
        expect(rowSource).toContain('commands?.deleteMessageReasoning(messageUid)');
        expect(rowSource).toContain('commands?.collapseAllMessageReasoning()');
        expect(rowSource).toContain('event.stopPropagation();');

        const commandSource = fs.readFileSync(path.join(repoRoot, 'app', 'components', 'main-chat', 'chat-message-commands.js'), 'utf8');
        const bridgeCommandsSource = fs.readFileSync(path.join(repoRoot, 'app', 'components', 'main-chat', 'main-chat-runtime-message-commands.js'), 'utf8');
        const reasoningDraftSource = fs.readFileSync(path.join(repoRoot, 'app', 'components', 'main-chat', 'chat-message-reasoning-commands-draft.js'), 'utf8');
        const reasoningEditingSource = fs.readFileSync(path.join(repoRoot, 'app', 'components', 'main-chat', 'chat-message-reasoning-commands-editing.js'), 'utf8');
        const reasoningCommandsBlock = fs.readFileSync(path.join(repoRoot, 'app', 'components', 'main-chat', 'chat-message-reasoning-commands.js'), 'utf8');
        const reasoningSource = fs.readFileSync(path.join(repoRoot, 'app', 'lib', 'chat', 'reasoning', 'reasoning.js'), 'utf8');
        expect(scriptSource).toContain('getChatMessageCommands: () => getChatMessageCommands()');
        const messageCommandsSource = fs.readFileSync(path.join(repoRoot, 'app/components/main-chat/main-chat-runtime-message-commands.js'), 'utf8');
        expect(messageCommandsSource).toContain('save: () => saveChatConditional()');
        expect(messageCommandsSource).toContain('emit: (event, id) => eventSource.emit(event_types[event], id)');
        expect(bridgeCommandsSource).toContain('...deps.getChatMessageCommands(),');
        expect(commandSource).toContain('...createChatMessageReasoningCommands({ ...deps, commitMessageEdit, cancelMessageEdit })');
        expect(reasoningSource).not.toContain('setReasoningEventHandlers');
        expect(reasoningDraftSource).toContain('await deps.save()');
        expect(reasoningDraftSource).toContain('deps.emit(\'MESSAGE_REASONING_EDITED\', id)');
        expect(reasoningEditingSource).toContain('await deps.save()');
        expect(reasoningEditingSource).toContain('deps.emit(\'MESSAGE_REASONING_DELETED\', id)');
        for (const source of [reasoningCommandsBlock, reasoningDraftSource, reasoningEditingSource]) {
            expect(source).not.toMatch(/querySelector|messageBlock|\bdocument\b|chatElement|innerHTML/);
        }
    });

    test('routes visible composer controls through named commands without replacing DOM nodes', () => {
        const scriptSource = fs.readFileSync(path.join(repoRoot, 'app', 'components', 'main-chat', 'main-chat-runtime.js'), 'utf8');
        const bridgeStateSource = fs.readFileSync(path.join(repoRoot, 'app', 'components', 'main-chat', 'main-chat-runtime-projection.js'), 'utf8');
        const hostBlock = bridgeStateSource.match(
            /function ensureMainChatMessageListReactHost\(\) \{[\s\S]*?\n\}/,
        )?.[0] ?? '';
        const entry = fs.readFileSync(path.join(repoRoot, 'app', 'components', 'workspace', 'workspace-entry.ts'), 'utf8');
        const native = fs.readFileSync(path.join(repoRoot, 'app', 'compat', 'workspace-startup-native.ts'), 'utf8');
        const bindingBlock = entry.match(/\bcommitPanels\(\{[\s\S]*?\}\);/)?.[0] ?? '';

        expect(hostBlock).toContain('sendForm.dataset.mainChatComposerOwner = \'react\';');
        expect(hostBlock).toContain('nonQrFormItems.dataset.mainChatComposerOwner = \'react\';');
        expect(bindingBlock).toContain('composer: {');
        expect(bindingBlock).toContain('submit: sendTextareaMessage');
        expect(bindingBlock).toContain('stop: stopGeneration');
        expect(native).toContain('import(\'../stores/composer-store\')');
        expect(bindingBlock).not.toContain('replaceWith');
        expect(scriptSource).not.toContain('bindMainChatReactComposerCommandPort');
    });

    test('keeps React message action expansion in typed UI state', () => {
        const rowSource = fs.readFileSync(
            path.join(repoRoot, 'app', 'components', 'main-chat', 'MainChatMessageRow.tsx'),
            'utf8',
        );
        const scriptSource = fs.readFileSync(path.join(repoRoot, 'app', 'components', 'main-chat', 'main-chat-runtime.js'), 'utf8');
        const bridgeCommandsSource = fs.readFileSync(path.join(repoRoot, 'app', 'components', 'main-chat', 'main-chat-runtime-message-commands.js'), 'utf8');
        const actionBlock = scriptSource.match(
            /function runMainChatVisibleMessageActionsShellAction\([\s\S]*?\n\}\n\nfunction getMainChatReactVisibleWindow/,
        )?.[0] ?? '';

        expect(rowSource).toContain('message.actionsExpanded');
        expect(rowSource).toContain('message.actionsExpanded ? \'extraMesButtons visible\' : \'extraMesButtons\'');
        expect(rowSource).toContain('mes_button mes_edit_delete');
        expect(rowSource).toContain('commands?.copyMessage(messageUid)');
        expect(rowSource).toContain('commands?.deleteMessage(messageUid)');
        const rowStateSource = fs.readFileSync(path.join(repoRoot, 'app', 'lib', 'chat', 'main-chat-row-state.js'), 'utf8');
        expect(rowStateSource).toContain('setMainChatMessageUiState(messageId, { actionsExpanded: true });');
        expect(actionBlock).not.toContain('document.querySelector');
        expect(actionBlock).not.toContain('mainChatMessageActionsController');
        expect(bridgeCommandsSource).toContain('![\'copyMessage\', \'duplicateMessage\', \'deleteMessage\', \'updateMessageEdit\'].includes(commandName)');
    });

    test('persists React-owned message deletion without consulting message DOM', () => {
        const scriptSource = fs.readFileSync(path.join(repoRoot, 'app', 'components', 'main-chat', 'main-chat-runtime.js'), 'utf8');
        const deleteBlock = scriptSource.match(
            /export async function deleteMessage\([\s\S]*?\n\}/,
        )?.[0] ?? '';
        const deletionSource = fs.readFileSync(path.join(repoRoot, 'app', 'components', 'main-chat', 'chat-message-commands-deletion.js'), 'utf8');
        const deleteCommand = deletionSource.match(/async function deleteRange\([\s\S]*?\n {4}\}/)?.[0] ?? '';
        expect(deleteBlock).toContain('return await deleteMessageService(id, askConfirmation);');
        expect(deleteBlock).not.toMatch(/messageElement|chatElement|querySelector/);
        expect(deleteCommand).toContain('deps.getChat().splice(id, count)');
        expect(deleteCommand).toContain('remapUi(');
        expect(deleteCommand).toContain('deps.saveDebounced()');
        expect(deleteCommand).toContain('deps.emit(\'MESSAGE_DELETED\', deps.getChat().length)');
        expect(deleteCommand).toContain('deps.refresh()');
        expect(deleteCommand).not.toMatch(/messageElement|chatElement|querySelector|\bdocument\b/);
        expect(fs.readFileSync(path.join(repoRoot, 'app/components/main-chat/main-chat-runtime-message-commands.js'), 'utf8')).toContain('saveDebounced: () => saveChatDebounced()');
        expect(fs.readFileSync(path.join(repoRoot, 'app/components/main-chat/main-chat-runtime-message-commands.js'), 'utf8')).toContain('refresh: () => scheduleRefresh()');
        expect(scriptSource).toContain('scheduleRefresh: () => scheduleMainChatMessageListPanelRefresh()');
    });

    test('refreshes React-owned recovery replacements after updating the stored message', () => {
        const scriptSource = fs.readFileSync(path.join(repoRoot, 'app', 'components', 'main-chat', 'main-chat-runtime.js'), 'utf8');
        const recoveryBlock = scriptSource.match(
            /async function replaceAssistantRecoveryMessage\([\s\S]*?\n\}\n\nfunction getGenerationLifecycleStatusLabels/,
        )?.[0] ?? '';

        const recoveryOwner = fs.readFileSync(path.join(repoRoot, 'app', 'lib', 'generation', 'recovery-actions.js'), 'utf8');
        expect(recoveryOwner).toContain('ports.scheduleRefresh();');
        expect(recoveryBlock).not.toMatch(/chatElement\.find/);
    });
});

describe('Phase 0 legacy backflow guard', () => {
    const baseline = JSON.parse(
        fs.readFileSync(path.join(repoRoot, 'tests', 'helpers', 'legacy-backflow-baseline.json'), 'utf8'),
    );
    const viteConfigSource = fs.readFileSync(path.join(repoRoot, 'vite.config.ts'), 'utf8');

    function walkAppSourceFiles(directory, relativeDirectory = 'app') {
        return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
            const absolutePath = path.join(directory, entry.name);
            const relativePath = path.posix.join(relativeDirectory, entry.name);
            if (entry.isDirectory()) {
                if (entry.name === 'dist') return [];
                return walkAppSourceFiles(absolutePath, relativePath);
            }
            return entry.isFile() && /\.(?:[cm]?[jt]sx?)$/.test(entry.name) ? [relativePath] : [];
        });
    }

    test('keeps retired public/scripts forwarding shells deleted and main_api off /scripts/openai.js in app/', () => {
        for (const shellPath of baseline.retiredForwardingShells) {
            expect(fs.existsSync(path.join(repoRoot, shellPath))).toBe(false);
        }

        const openaiMainApiViolations = [];
        const openaiImportRe = /import\s*\{([^}]+)\}\s*from\s*['"](?:\/scripts\/|(?:\.\.\/)+public\/scripts\/)openai\.js['"]/g;
        for (const relativePath of walkAppSourceFiles(path.join(repoRoot, 'app'))) {
            const source = fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
            for (const match of source.matchAll(openaiImportRe)) {
                if (/\b(?:main_api|setMainApi)\b/.test(match[1])) {
                    openaiMainApiViolations.push(relativePath);
                }
            }
        }
        expect(openaiMainApiViolations).toEqual([]);
    });

    test('forbids adding new app/ -> /scripts/ (or public/scripts/) imports', () => {
        const legacyImportRe = /(?:from\s*|import\s+(?=['"])|import\s*\(\s*(?:\/\*[\s\S]*?\*\/\s*)?)(['"])((?:\/scripts\/|(?:\.\.\/)+public\/scripts\/|@sillytavern\/)[^'"]+)\1/g;
        const indirectSpecRe = /(?:const|let|var)\s+(\w+)\s*=\s*(?:new\s+URL\s*\(\s*)?(['"])((?:\/scripts\/|(?:\.\.\/)+public\/scripts\/|@sillytavern\/)[^'"]+)\2/g;
        const normalizeSpec = spec => spec
            .replace(/^(?:\.\.\/)+public\/scripts\//, '/scripts/')
            .replace(/^@sillytavern\//, '/scripts/');
        const newEdges = [];
        const seenByFile = new Map();
        for (const relativePath of walkAppSourceFiles(path.join(repoRoot, 'app'))) {
            const allowed = new Set(baseline.appToLegacyScripts[relativePath] ?? []);
            const source = fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
            const seen = new Set();
            for (const match of source.matchAll(legacyImportRe)) {
                seen.add(normalizeSpec(match[2]));
            }
            if (source.includes('import(')) {
                for (const match of source.matchAll(indirectSpecRe)) {
                    const ident = match[1];
                    const dynamicRe = new RegExp(`import\\s*\\(\\s*(?:\\/\\*[\\s\\S]*?\\*\\/\\s*)?${ident}\\b`);
                    if (dynamicRe.test(source)) {
                        seen.add(normalizeSpec(match[3]));
                    }
                }
            }
            if (seen.size > 0) {
                seenByFile.set(relativePath, seen);
            }
            for (const normalized of seen) {
                if (!allowed.has(normalized)) {
                    newEdges.push(`${relativePath} -> ${normalized}`);
                }
            }
        }
        const staleEdges = [];
        for (const [relativePath, allowedList] of Object.entries(baseline.appToLegacyScripts)) {
            const seen = seenByFile.get(relativePath) ?? new Set();
            for (const allowedSpec of allowedList) {
                if (!seen.has(allowedSpec)) {
                    staleEdges.push(`${relativePath} -> ${allowedSpec}`);
                }
            }
        }
        expect(newEdges).toEqual([]);
        expect(staleEdges).toEqual([]);
    });

    test('forbids adding new vite.config.ts workspaceEntries entries', () => {
        const block = viteConfigSource.match(/export const workspaceEntries = \{([\s\S]*?)\n\};/)?.[1] ?? '';
        const currentKeys = Array.from(block.matchAll(/['"]([^'"]+)['"]\s*:/g), match => match[1]);
        expect(currentKeys.length).toBeGreaterThan(0);
        const allowed = new Set(baseline.workspaceEntries);
        const currentSet = new Set(currentKeys);
        expect(currentKeys.filter(key => !allowed.has(key))).toEqual([]);
        expect(baseline.workspaceEntries.filter(key => !currentSet.has(key))).toEqual([]);
    });

    test('forbids adding new vite.config.ts nativeServicePaths entries', () => {
        const block = viteConfigSource.match(/function resolveNativeServicePaths\(\) \{[\s\S]*?return new Set\(\[([\s\S]*?)\]\.map/)?.[1] ?? '';
        const currentPaths = Array.from(block.matchAll(/['"]([^'"]+)['"]/g), match => match[1]);
        expect(currentPaths.length).toBeGreaterThan(0);
        const allowed = new Set(baseline.nativeServicePaths);
        const currentSet = new Set(currentPaths);
        expect(currentPaths.filter(entry => !allowed.has(entry))).toEqual([]);
        expect(baseline.nativeServicePaths.filter(entry => !currentSet.has(entry))).toEqual([]);
    });
});
