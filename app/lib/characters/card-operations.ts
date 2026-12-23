// Character card target / replacement / export operations,
// extracted from the classic composition root (`public/script.js`). Pure
// orchestration over injected ports; the pending replacement-file target
// lives in this closure, not in script.js.

/**
 * Creates the character card operations over injected ports.
 */
export function createCharacterCardOperations(ports: Record<string, any>) {
    const {
        toastr,
        t,
        document: doc = document,
        escapeHtml,
        POPUP_RESULT,
        Popup,
        replaceCharacterCard,
        importFromExternalUrl,
        openCharacterChat,
        getCardTarget,
        processDroppedFiles,
    } = ports;

    let replacementFileTarget: { avatar?: string } | undefined;

    function cancelCharacterReplacementFile() {
        replacementFileTarget = undefined;
    }

    async function chooseCharacterReplacement(target: { avatar?: string }, source?: string) {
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
            if (url) await replaceCharacterCard(target, async (avatar: string) => await importFromExternalUrl(url, { preserveFileName: avatar }) === 'character', getCardTarget, openCharacterChat);
        } else if (result === POPUP_RESULT.CUSTOM2) {
            const input = doc.getElementById('character_replace_file');
            if (!input) return;
            replacementFileTarget = target;
            input.addEventListener('cancel', cancelCharacterReplacementFile, { once: true });
            input.click();
        }
    }

    async function replaceCharacterFromFile(file: File | null | undefined) {
        const target = replacementFileTarget;
        replacementFileTarget = undefined;
        if (!file || !target) return;
        try {
            await replaceCharacterCard(target, async (avatar: string) => (await processDroppedFiles([file], new Map([[file, avatar]]))).length > 0, getCardTarget, openCharacterChat);
        } catch (error) {
            toastr.error('Failed to replace the character card.', 'Something went wrong');
            console.error('Failed to replace the character card.', error);
        }
    }

    return {
        cancelCharacterReplacementFile,
        chooseCharacterReplacement,
        replaceCharacterFromFile,
        isReplacementFileTargetPending: () => replacementFileTarget !== undefined,
    };
}

export function createCharacterExportCommand(ports: Record<string, any>) {
    const {
        toastr, t, console: consoleRef = console, fetch, getRequestHeaders,
        document: doc = document, closeCharacterExportPopup, exportCharacter, getSelectedAvatar,
    } = ports;

    return async function runCharacterExportCommand(format: string, { avatar, presaved }: { avatar?: string; presaved?: boolean } = {}) {
        if (!avatar || getSelectedAvatar() !== avatar) {
            closeCharacterExportPopup({ restoreFocus: false });
            return;
        }
        return exportCharacter(format, {
            close: closeCharacterExportPopup,
            save: presaved ? async () => {} : ports.createOrEditCharacter,
            request: async (fmt: string) => {
                const body = { format: fmt, avatar_url: avatar };
                const response = await fetch('/api/characters/export', {
                    method: 'POST',
                    headers: getRequestHeaders(),
                    body: JSON.stringify(body),
                });
                if (!response.ok) return { ok: false, data: null };
                const filename = avatar.replace('.png', `.${fmt}`);
                return { ok: true, data: { filename, blob: await response.blob() } };
            },
            download: ({ filename, blob }: { filename: string; blob: Blob }) => {
                const a = doc.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.setAttribute('download', filename);
                doc.body.appendChild(a);
                toastr.success(t`Character export download started.`, t`Export and Download`);
                a.click();
                URL.revokeObjectURL(a.href);
                doc.body.removeChild(a);
            },
            failure: (error: unknown) => {
                if (error) consoleRef.error('Character export failed', error);
                toastr.error(t`Could not download file`, t`Export and Download`);
            },
        });
    };
}
