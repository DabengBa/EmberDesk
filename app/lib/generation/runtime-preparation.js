import { WorldInfoBuffer } from '../world-info/world-info-service.js';
import { settingsLifecycle } from '../settings/runtime.js';
import { readStoredUiLocale } from '../i18n/ui-locale.ts';
import { populateFileAttachment } from '../chat/runtime/chats.js';
import { createWorkspaceGenerationPreparation } from '/react/login/workspace/generation-compat.js';

export function createWorkspacePreparation(ports) {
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
            const input = globalThis.document.getElementById('file_form_input');
            const selected = Array.from(input.files);
            const message = { extra: {} };
            await populateFileAttachment(message, 'file_form_input', { isCurrent: ownsPreparation, reset: false });
            if (!ownsPreparation()) return null;
            const attachments = message.extra;
            if ((attachments.files?.length ?? 0) + (attachments.media?.length ?? 0) !== selected.length) return null;
            return { attachments, clearFiles() {
                if (isCurrent() && selected.length === input.files.length && selected.every((file, index) => file === input.files[index])) {
                    globalThis.document.getElementById('file_form')?.reset();
                }
            } };
        },
        async stageAttachments(isCurrent) {
            const files = [];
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
