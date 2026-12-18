import notificationOwner, { setNotificationHtml } from '/react/login/workspace/notifications.js';
import { runWorldInfoFileImport, runWorldInfoBatchImport } from './world-info-import-command.js';
import { createWorldInfoImportResult, summarizeWorldInfoBatchImport } from './world-info-import-results.js';
import { createWorldInfoImportRuntime } from './world-info-import-runtime.js';

const toastr = notificationOwner.native ?? notificationOwner;

/** World Info import presentation and command adapters; editor state remains in the session. */
export function createWorldInfoImportUi(deps) {
    return createWorldInfoImportRuntime({
        ...deps,
        toastr,
        setNotificationHtml,
        runWorldInfoFileImport,
        runWorldInfoBatchImport,
        createWorldInfoImportResult,
        summarizeWorldInfoBatchImport,
    });
}
