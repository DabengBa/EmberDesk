/** Labels and formatted metadata used across World Info import feedback. */
export function createWorldInfoImportFormatting({ t, translate, escapeHtml }: Record<string, any>) {
    function formatWorldInfoEntryCount(entryCount: any) {
        if (!Number.isFinite(entryCount)) return '';
        return entryCount === 1 ? t`1 entry` : t`${entryCount} entries`;
    }

    function formatWorldInfoImportSummary(metadata: any) {
        if (!metadata?.formatLabel) return '';
        const formatLabel = translate(metadata.formatLabel);
        const entryCount = formatWorldInfoEntryCount(metadata.entryCount);
        return entryCount ? `${formatLabel}, ${entryCount}` : formatLabel;
    }

    function buildWorldInfoImportContextHtml(metadata: any) {
        const summary = formatWorldInfoImportSummary(metadata);
        return summary ? `<p>${t`Detected import`}: ${escapeHtml(summary)}</p>` : '';
    }

    function buildWorldInfoOverwriteButtonLabel(metadata: any) {
        const entryCount = formatWorldInfoEntryCount(metadata?.entryCount);
        return entryCount ? `${t`Overwrite and Import`} (${entryCount})` : t`Overwrite and Import`;
    }

    function buildWorldInfoImportSuccessMessage(name: any, metadata: any) {
        const summary = formatWorldInfoImportSummary(metadata);
        const summaryText = summary ? ` (${summary})` : '';
        return `${t`World Info "${name}" imported successfully!`}${summaryText} ${t`Switched to the imported World Info.`}`;
    }

    return {
        formatWorldInfoEntryCount,
        formatWorldInfoImportSummary,
        buildWorldInfoImportContextHtml,
        buildWorldInfoOverwriteButtonLabel,
        buildWorldInfoImportSuccessMessage,
    };
}
