// Character card target / replacement / export / external-import operations,
// extracted from the classic composition root (`public/script.js`). Pure
// orchestration over injected ports; the pending replacement-file target and
// the external-import singleton live in this closure, not in script.js.

/**
 * Creates the character card operations over injected ports.
 * @param {object} ports Live-shell ports.
 * @returns {object} The card operations.
 */
export function createCharacterCardOperations(ports) {
    const {
        toastr,
        t,
        console: consoleRef = console,
        fetch,
        getRequestHeaders,
        document: doc = document,
        escapeHtml,
        POPUP_RESULT,
        Popup,
        replaceCharacterCard,
        importFromExternalUrl,
        openCharacterChat,
        closeCharacterExportPopup,
        getOptionsMenuModuleRef,
        getCardTarget,
        getThisChid,
        getCharactersList,
        getSelectedAvatar,
        processDroppedFiles,
        openCharacterFilePicker,
        loadWorkspacePanelsModule,
    } = ports;

    let replacementFileTarget;

    function cancelCharacterReplacementFile() {
        replacementFileTarget = undefined;
    }

    async function chooseCharacterReplacement(target, source) {
        if (!target.avatar) return;
        const sourceNote = source ? `<p>${t`This character was downloaded from: ${escapeHtml(source)}`}</p>` : '';
        const result = await Popup.show.confirm(t`Replace Character`,
            `<p>${t`Choose a new character card to replace this character with.`}</p>${sourceNote}` +
            `<p>${t`All chats, assets and group memberships will be preserved, but local changes to the character data will be lost.`}<br />${t`Proceed?`}</p>`,
            {
                okButton: false,
                customButtons: [
                    { text: t`Replace with URL`, result: POPUP_RESULT.CUSTOM1, classes: ['popup-button-ok'] },
                    { text: t`Replace with File`, result: POPUP_RESULT.CUSTOM2, classes: ['popup-button-ok'] },
                ],
                defaultResult: source ? POPUP_RESULT.CUSTOM1 : POPUP_RESULT.CUSTOM2,
            });
        if (result === POPUP_RESULT.CUSTOM1) {
            const url = await Popup.show.input(t`Replace Character from URL`,
                `<p>${t`Enter the URL of the character card to replace this character with.`}</p>${sourceNote}`, source);
            if (url) await replaceCharacterCard(target, async avatar => await importFromExternalUrl(url, { preserveFileName: avatar }) === 'character', getCardTarget, openCharacterChat);
        } else if (result === POPUP_RESULT.CUSTOM2) {
            const input = doc.getElementById('character_replace_file');
            if (!input) return;
            replacementFileTarget = target;
            input.addEventListener('cancel', cancelCharacterReplacementFile, { once: true });
            input.click();
        }
    }

    async function replaceCharacterFromFile(file) {
        const target = replacementFileTarget;
        replacementFileTarget = undefined;
        if (!file || !target) return;
        try {
            await replaceCharacterCard(target, async avatar => (await processDroppedFiles([file], new Map([[file, avatar]]))).length > 0, getCardTarget, openCharacterChat);
        } catch {
            toastr.error('Failed to replace the character card.', 'Something went wrong');
        }
    }

    async function runCharacterExportCommand(format, { avatar, presaved } = {}) {
        if (!avatar || getSelectedAvatar() !== avatar) {
            closeCharacterExportPopup({ restoreFocus: false });
            return;
        }
        return getOptionsMenuModuleRef().exportCharacter(format, {
            close: closeCharacterExportPopup,
            save: presaved ? async () => {} : ports.createOrEditCharacter,
            request: async format => {
                const body = { format, avatar_url: avatar };
                const response = await fetch('/api/characters/export', {
                    method: 'POST',
                    headers: getRequestHeaders(),
                    body: JSON.stringify(body),
                });
                if (!response.ok) return { ok: false, data: null };
                const filename = avatar.replace('.png', `.${format}`);
                return { ok: true, data: { filename, blob: await response.blob() } };
            },
            download: ({ filename, blob }) => {
                const a = doc.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.setAttribute('download', filename);
                doc.body.appendChild(a);
                toastr.success(t`Character export download started.`, t`Export and Download`);
                a.click();
                URL.revokeObjectURL(a.href);
                doc.body.removeChild(a);
            },
            failure: error => {
                if (error) consoleRef.error('Character export failed', error);
                toastr.error(t`Could not download file`, t`Export and Download`);
            },
        });
    }

    let externalImportOpen = false;
    async function openExternalCharacterImport() {
        if (externalImportOpen) return;
        externalImportOpen = true;
        const previousFocus = doc.activeElement;
        const host = doc.createElement('div');
        let unmount;
        const close = () => {
            externalImportOpen = false;
            try { unmount?.(); } finally { host.remove(); }
            if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
        };
        const fail = error => {
            close();
            consoleRef.error('Could not open external import:', error);
            toastr.error(t`Import failed`);
        };
        try {
            const { mountExternalImportDialog } = await loadWorkspacePanelsModule();
            doc.body.append(host);
            unmount = mountExternalImportDialog(host, url => importFromExternalUrl(url, { showDownloadErrors: false }), close,
                openCharacterFilePicker, fail);
        } catch (error) {
            fail(error);
        }
    }

    return {
        cancelCharacterReplacementFile,
        chooseCharacterReplacement,
        replaceCharacterFromFile,
        runCharacterExportCommand,
        openExternalCharacterImport,
        isReplacementFileTargetPending: () => replacementFileTarget !== undefined,
    };
}
