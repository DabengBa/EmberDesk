import {
    captureWorkspaceWorldRuntime as captureWorkspaceWorldRuntimeWithPorts,
    extension_prompts,
    findRegenerateTurnStart,
} from '/react/login/workspace/generation-compat.js';
import { name1, getExtensionPromptByName } from '/react/login/workspace/prompt-runtime.js';
import { hasPendingFileAttachment } from '../chat/pending-attachment.ts';
import { chat } from '/react/login/workspace/chat-state.js';

import toastr from '../../compat/workspace-notifications.js';
import { createWorkspacePreparation } from './runtime-preparation.js';

export function createWorkspacePreparationBridge(ports) {
    const {
        workspaceState, workspaceGeneration, workspaceGenerationRequest, getComposerSnapshot, getComposerValue,
        getWorkspaceGenerationTarget, queueWorkspaceGenerationScroll,
    } = ports;
    const captureWorkspaceWorldRuntime = activations => captureWorkspaceWorldRuntimeWithPorts(activations, extension_prompts, getExtensionPromptByName);
    function ownsWorkspaceComposer(snapshot) {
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
        preview: body => workspaceGenerationRequest('/preview', body),
        userName: () => name1,
        clearViewport: () => { workspaceState.sendViewport = null; },
        beginViewport(action, requestId, composer) {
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
        error: error => toastr.error(error.message),
    });
}
