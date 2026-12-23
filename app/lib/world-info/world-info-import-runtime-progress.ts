/** Progress toast feedback for a World Info batch import. */
export function createWorldInfoImportProgress(state: any, { t, toastr, escapeHtml, setNotificationHtml, showLocalDialog }: Record<string, any>) {
    function buildWorldInfoBatchProgressHtml(index: any, total: any, file: any, { status = 'importing' } = {}) {
        const isCheckingTarget = status === 'checking-target';
        const percent = total > 0 ? Math.round(((isCheckingTarget ? index - 1 : index) / total) * 100) : 0;
        const statusText = isCheckingTarget
            ? t`Checking import target for file ${index} of ${total}`
            : t`Importing file ${index} of ${total}`;
        return `
            <div>${statusText}</div>
            <div><strong>${escapeHtml(file?.name ?? t`Unknown file`)}</strong></div>
            <div>${t`Progress`}: ${percent}%</div>
            <button type="button" class="menu_button world-info-batch-cancel" aria-label="${escapeHtml(t`Cancel remaining World Info imports`)}">${t`Cancel remaining`}</button>
        `;
    }

    async function waitForWorldInfoBatchCancelPrompt(batchState: any) {
        while (batchState.cancelPromptOpen) {
            await new Promise(resolve => setTimeout(resolve, 100));
        }
    }

    function updateWorldInfoBatchProgress(batchState: any, index: any, total: any, file: any, { status = 'importing' } = {}) {
        const progressIndex = index + 1;
        const progressHtml = buildWorldInfoBatchProgressHtml(progressIndex, total, file, { status });
        const progressTitle = status === 'checking-target' ? t`Preparing World Info Import` : t`Importing World Info`;

        if (!state.getImportToast()) {
            state.setImportToast(toastr.info(progressHtml, progressTitle, {
                timeOut: 0,
                extendedTimeOut: 0,
                tapToDismiss: false,
                progressBar: true,
                escapeHtml: false,
                html: true,
            }));
        } else {
            const toast = state.getImportToast()?.nodeType ? state.getImportToast() : state.getImportToast()?.[0];
            const title = toast?.querySelector('.toast-title');
            if (title) title.textContent = progressTitle;
            const message = toast?.querySelector('.toast-message');
            if (message) setNotificationHtml(message, progressHtml);
        }

        const toast = state.getImportToast()?.nodeType ? state.getImportToast() : state.getImportToast()?.[0];
        const message = toast?.querySelector('.toast-message');
        message?.setAttribute('role', 'status');
        message?.setAttribute('aria-live', 'polite');
        message?.setAttribute('aria-atomic', 'true');

        const percent = total > 0 ? Math.round((progressIndex / total) * 100) : 0;
        const progress = toast?.querySelector('.toast-progress');
        if (progress) progress.style.width = `${percent}%`;
        toast?.querySelector('.world-info-batch-cancel')?.addEventListener('click', async (event: any) => {
            const button = event.currentTarget;
            button.disabled = true;
            batchState.cancelPromptOpen = true;
            try {
                const confirmed = await showLocalDialog({ scope: 'world-info', title: t`Cancel remaining imports?`, message: t`The current file will finish. Files still waiting in the batch will be skipped.`, actions: [{ id: 'stop', label: t`Cancel remaining`, variant: 'destructive' }, { id: 'keep', label: t`Keep importing` }], initialFocus: 'keep' });
                if (confirmed?.action === 'stop') {
                    batchState.cancelRequested = true;
                    button.textContent = t`Cancelling...`;
                } else {
                    button.disabled = false;
                }
            } finally {
                batchState.cancelPromptOpen = false;
            }
        });
    }

    return { waitForWorldInfoBatchCancelPrompt, updateWorldInfoBatchProgress };
}
