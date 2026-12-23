import notificationOwner, { setNotificationHtml } from '../notifications.ts';
import { runWorldInfoFileImport, runWorldInfoBatchImport } from './world-info-import-command.ts';
import { createWorldInfoImportResult, summarizeWorldInfoBatchImport } from './world-info-import-results.ts';
import { createWorldInfoImportRuntime } from './world-info-import-runtime.ts';

const toastr = notificationOwner.native ?? notificationOwner;

/** World Info import presentation and command adapters; editor state remains in the session. */
export function createWorldInfoImportUi(deps: any) {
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
