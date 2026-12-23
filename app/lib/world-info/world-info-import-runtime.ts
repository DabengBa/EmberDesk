import { createWorldInfoImportConflicts } from './world-info-import-runtime-conflicts.ts';
import { createWorldInfoImportFormatting } from './world-info-import-runtime-formatting.ts';
import { createWorldInfoImportProgress } from './world-info-import-runtime-progress.ts';
import { createWorldInfoImportQueue, WORLD_INFO_IMPORT_BATCH_FILE_LIMIT } from './world-info-import-runtime-queue.ts';
import { createWorldInfoImportState } from './world-info-import-runtime-state.ts';
import { createWorldInfoImportSummary } from './world-info-import-runtime-summary.ts';

/** Stateful World Info import pipeline, shared by the native facade and React commands. */
export function createWorldInfoImportRuntime({ getWorldNames, deleteWorldInfo, updateWorldInfoList, selectWorldInfoEditorName, eventSource, event_types, getSanitizedFilename, equalsIgnoreCaseAndAccents, checkOverwriteExistingData, escapeHtml, parseJsonFile, getFileBuffer, extractDataFromPng, getRequestHeaders, t, translate, showLocalDialog, beginLocalDialogOperation, runDestructiveOperation, toastr, setNotificationHtml, runWorldInfoFileImport, runWorldInfoBatchImport, createWorldInfoImportResult, summarizeWorldInfoBatchImport }: Record<string, any>) {
    const state = createWorldInfoImportState({ toastr, t });
    const formatting = createWorldInfoImportFormatting({ t, translate, escapeHtml });
    const progress = createWorldInfoImportProgress(state, { t, toastr, escapeHtml, setNotificationHtml, showLocalDialog });
    const summary = createWorldInfoImportSummary({ t, toastr });
    const queue = createWorldInfoImportQueue({ getWorldNames, getSanitizedFilename, equalsIgnoreCaseAndAccents, createWorldInfoImportResult });
    const conflicts = createWorldInfoImportConflicts({
        t, toastr, escapeHtml, showLocalDialog, checkOverwriteExistingData, getWorldNames, deleteWorldInfo,
        findExistingWorldInfoName: queue.findExistingWorldInfoName, formatting,
    });

    async function importWorldInfoFiles(files: any) {
        const operation = beginLocalDialogOperation('world-info');
        try {
            return await runWorldInfoBatchImport(files, {
                signal: operation.signal,
                prepare: queue.prepareWorldInfoImportQueue,
                isBusy: state.isWorldInfoImportBusy,
                setBusy: (busy: any) => state.setWorldImportBusy(busy, { showToast: false }),
                warnUnsupported: (count: any) => toastr.warning(t`${count} unsupported file(s) skipped. Supported formats: .json, .lorebook, .png.`, t`World Info Import`),
                warnOverflow: (count: any) => toastr.warning(t`Only the first ${WORLD_INFO_IMPORT_BATCH_FILE_LIMIT} World Info files will be imported. ${count} extra file(s) were skipped.`, t`World Info Import`),
                warnPrescan: () => toastr.warning(t`Conflict pre-scan failed. EmberDesk will ask about overwrites one file at a time.`, t`World Info Import`),
                findConflicts: queue.getWorldInfoBatchImportConflicts,
                chooseConflicts: (chosen: any) => conflicts.showWorldInfoBatchConflictPopup(chosen, operation.signal),
                waitForCancelPrompt: progress.waitForWorldInfoBatchCancelPrompt,
                progress: progress.updateWorldInfoBatchProgress,
                importFile: importWorldInfo,
                summarize: summarizeWorldInfoBatchImport,
                showSummary: summary.showWorldInfoBatchImportSummary,
                notifySuccess: () => { void eventSource.emit(event_types.WORLDINFO_SETTINGS_UPDATED); },
            });
        } finally { operation.release(); }
    }

    /** Imports World Info from a file. */
    async function importWorldInfo(file: any, options = {}) {
        return runWorldInfoFileImport(file, options, {
            parseJsonFile, getFileBuffer, extractDataFromPng, getWorldInfoImportBaseName: queue.getWorldInfoImportBaseName,
            getSanitizedFilename, prepareWorldInfoImportOverwrite: conflicts.prepareWorldInfoImportOverwrite, getRequestHeaders, runDestructiveOperation,
            getImportTargetNames: (name: any) => [...new Set([name, queue.findExistingWorldInfoName(name)].filter(Boolean))],
            fetch, FormData, t, toastr,
            onImported: async (name: any, metadata: any) => {
                await updateWorldInfoList();
                if (getWorldNames().includes(name)) await selectWorldInfoEditorName(name);
                toastr.success(formatting.buildWorldInfoImportSuccessMessage(name, metadata));
            },
        });
    }

    return { importWorldInfo, importWorldInfoFiles, isWorldInfoImportBusy: state.isWorldInfoImportBusy };
}
