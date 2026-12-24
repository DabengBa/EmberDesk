import { WorldInfoBuffer } from '../world-info/world-info-service.ts';
import { settingsLifecycle } from '../settings/runtime.ts';
import { readStoredUiLocale } from '../i18n/ui-locale.ts';
import { populateFileAttachment } from '../chat/runtime/chats.ts';
import {
    captureWorkspaceWorldRuntime as captureWorkspaceWorldRuntimeWithPorts,
    createWorkspaceGenerationPreparation,
    extension_prompts,
    findRegenerateTurnStart,
} from './facade.ts';
import { name1, getExtensionPromptByName } from './prompt-runtime.ts';
import { hasPendingFileAttachment } from '../chat/pending-attachment.ts';
import { chat } from '../../stores/chat-store.ts';
import toastr from '../notifications.ts';

function createWorkspacePreparation(ports: any) {
    const {
        generation, target, snapshot, ownsComposer, text, requestId,
        captureWorld, hasAttachments, preview, userName,
        clearViewport, beginViewport, scrollForPreparation, missingTarget, error,
    } = ports;

    return createWorkspaceGenerationPreparation({
        generation,
        target,
        snapshot,
        ownsComposer,
        text,
        requestId,
        activations: () => WorldInfoBuffer.snapshotExternalActivations(),
        captureWorld,
        consumeActivations: activations => WorldInfoBuffer.consumeExternalActivations(activations),
        hasAttachments,
        async captureAttachments(ownsPreparation, isCurrent) {
            const input = globalThis.document.getElementById('file_form_input') as HTMLInputElement | null;
            const selected = Array.from(input?.files ?? []);
            const message: Record<string, any> = { extra: {} };
            await populateFileAttachment(message, 'file_form_input', { isCurrent: ownsPreparation, reset: false });
            if (!ownsPreparation()) return null;
            const attachments = message.extra;
            if ((attachments.files?.length ?? 0) + (attachments.media?.length ?? 0) !== selected.length) return null;
            return { attachments, clearFiles() {
                if (isCurrent() && input?.files && selected.length === input.files.length && selected.every((file, index) => file === input.files?.[index])) {
                    (globalThis.document.getElementById('file_form') as HTMLFormElement | null)?.reset();
                }
            } };
        },
        async stageAttachments(isCurrent) {
            const files: any[] = [];
            await populateFileAttachment({ extra: {} }, 'file_form_input', {
                reset: false, isCurrent, stageFile: file => String(files.push(file)),
            });
            return files;
        },
        flushSettings: () => settingsLifecycle.flushSettings(),
        locale: readStoredUiLocale,
        preview,
        userName,
        clearViewport,
        beginViewport,
        scrollForPreparation,
        missingTarget,
        error,
    });
}

export function createWorkspacePreparationBridge(ports: any) {
    const {
        workspaceState, workspaceGeneration, workspaceGenerationRequest, getComposerSnapshot, getComposerValue,
        getWorkspaceGenerationTarget, queueWorkspaceGenerationScroll,
    } = ports;
    const captureWorkspaceWorldRuntime = (activations: any) => captureWorkspaceWorldRuntimeWithPorts(activations, extension_prompts as any, getExtensionPromptByName);
    function ownsWorkspaceComposer(snapshot: any) {
        const current = getComposerSnapshot();
        return current.contextKey === snapshot.contextKey && current.contextRevision === snapshot.contextRevision;
    }
    return createWorkspacePreparation({
        generation: workspaceGeneration,
        target: getWorkspaceGenerationTarget,
        snapshot: getComposerSnapshot,
        ownsComposer: ownsWorkspaceComposer,
        text: getComposerValue,
        requestId: () => globalThis.crypto.randomUUID(),
        captureWorld: captureWorkspaceWorldRuntime,
        hasAttachments: hasPendingFileAttachment,
        preview: (body: any) => workspaceGenerationRequest('/preview', body),
        userName: () => name1,
        clearViewport: () => { workspaceState.sendViewport = null; },
        beginViewport(action: any, requestId: any, composer: any) {
            if (action === 'send') {
                workspaceState.sendViewport = { requestId, contextKey: composer.contextKey, questionIndex: chat.length,
                    replyStart: chat.length + 1, completed: null, reconciled: false };
            } else if (action === 'regenerate') {
                const replyStart = findRegenerateTurnStart(chat);
                const questionIndex = replyStart > 0 && chat[replyStart - 1]?.is_user === true ? replyStart - 1 : replyStart;
                workspaceState.sendViewport = { requestId, contextKey: composer.contextKey, questionIndex, replyStart,
                    completed: null, reconciled: false };
            } else {
                workspaceState.sendViewport = null;
            }
            if (workspaceState.sendViewport) workspaceState.scroll = null;
        },
        scrollForPreparation: () => { if (!workspaceState.sendViewport) queueWorkspaceGenerationScroll(true); },
        missingTarget: () => toastr.warning('Load or finish saving this chat before generating.'),
        error: (error: any) => toastr.error(error.message),
    });
}
