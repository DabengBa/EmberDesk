/** Final toast feedback for a World Info batch import. */
export function createWorldInfoImportSummary({ t, toastr }: Record<string, any>) {
    function formatWorldInfoImportBatchSummary(summary: any) {
        return [
            ...(summary.successCount > 0 ? [t`${summary.successCount} imported`] : []),
            ...(summary.failedCount > 0 ? [t`${summary.failedCount} failed`] : []),
            ...(summary.skippedCount > 0 ? [t`${summary.skippedCount} skipped`] : []),
            ...(summary.unprocessedCount > 0 ? [t`${summary.unprocessedCount} unprocessed`] : []),
        ].join(', ');
    }

    function showWorldInfoBatchImportSummary(summary: any) {
        const detail = formatWorldInfoImportBatchSummary(summary);
        const total = t`${summary.totalCount} total`;
        const clean = summary.successCount > 0 && summary.failedCount === 0 && summary.skippedCount === 0 && summary.unprocessedCount === 0;
        const partial = summary.successCount > 0;
        const message = clean
            ? t`World Info batch import complete: ${detail} (${total}).`
            : partial
                ? t`World Info batch import partially complete: ${detail} (${total}).`
                : t`World Info batch import finished with no new World Info imported: ${detail} (${total}).`;
        (clean ? toastr.success : toastr.warning)(message);
    }

    return { showWorldInfoBatchImportSummary };
}
