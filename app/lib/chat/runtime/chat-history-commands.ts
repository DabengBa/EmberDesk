import { getChatMessageUiPorts } from '../messages/ui-ports.ts';
import { Popup } from '../../dialogs/popup.ts';
import { loader } from '../../dom/action-loader.ts';
import toastr from '../../notifications.ts';
import { t } from '../../i18n/runtime.ts';
import { getRequestHeaders } from '../../request-context.ts';
import { delay, download } from '../../utils/index.ts';
import {
    deleteHistoryChat,
    createHistoryRenameCommand,
    exportHistoryChat as exportHistoryFile,
    runHistoryMenuAction,
    importHistoryFiles as importHistoryFileList,
} from '../../history-panel-service.ts';

export interface ChatHistoryTarget {
    account?: string | null;
    avatar?: string | null;
    chat?: string | null;
    session?: number | string | null;
}

export interface ChatHistoryCommandsDeps {
    openHistory: () => void;
    closeHistory: () => void;
    closeOptionsMenu: () => void;
    getTarget: () => ChatHistoryTarget;
    hasCharacter: () => boolean;
    isSending: () => boolean;
    getAnimationDuration: () => number;
    getUserName: () => string;
    delChat: (fileName: string) => Promise<unknown>;
    openCharacterChat: (fileName: string) => Promise<unknown>;
    renameChat: (oldName: string, newName: string) => Promise<boolean>;
    saveChatConditional: () => Promise<unknown>;
    suspendCurrentChatSaveForDelete?: (identity: { avatar: string; chat: string }) => ((restore?: boolean) => void) | undefined;
    displayPastChats: (importedNames?: string[]) => Promise<unknown>;
    renderTemplateAsync: (name: string) => Promise<string>;
    renderTemplateFragment: (name: string) => Promise<DocumentFragment | Node>;
    doNewChat: (options: { deleteCurrentChat: boolean }) => Promise<unknown>;
    createNewChatPath: () => Promise<string | null | undefined>;
    continueLastReply: () => Promise<unknown> | unknown;
    canRegenerateLastReply: () => boolean;
    openMessageDelete: () => void;
    regenerateLastReply: () => Promise<unknown>;
    closeCurrentChat: () => Promise<unknown> | unknown;
    newAssistantChat: () => Promise<unknown> | unknown;
    openChatMemoryPanel: () => void;
    openWireLogPanel: () => void;
    backToMainChat: () => Promise<unknown>;
    openFileAttachmentPicker: () => void;
    importCharacterChat: (formData: FormData, options?: { refresh?: boolean }) => Promise<string[]>;
}

export function createChatHistoryCommands({
    openHistory, closeHistory, closeOptionsMenu, getTarget,
    hasCharacter, isSending, getAnimationDuration, getUserName,
    delChat, openCharacterChat, renameChat, saveChatConditional, suspendCurrentChatSaveForDelete, displayPastChats,
    renderTemplateAsync, renderTemplateFragment, doNewChat, createNewChatPath, continueLastReply, canRegenerateLastReply,
    openMessageDelete, regenerateLastReply, closeCurrentChat, newAssistantChat,
    openChatMemoryPanel, openWireLogPanel, backToMainChat, openFileAttachmentPicker, importCharacterChat,
}: ChatHistoryCommandsDeps) {
    function captureCurrentTarget(): () => boolean {
        const target = getTarget();
        return () => {
            const current = getTarget();
            return current.account === target.account
                && current.avatar === target.avatar
                && current.chat === target.chat
                && current.session === target.session;
        };
    }

    async function deleteChatByFileName(deleteFileName: string): Promise<unknown> {
        const target = getTarget();
        const isCurrent = captureCurrentTarget();
        const releaseSaveSuspension = target?.avatar && target?.chat === deleteFileName
            ? suspendCurrentChatSaveForDelete?.({ avatar: target.avatar, chat: deleteFileName })
            : undefined;
        let removeInvoked = false;
        try {
            return await deleteHistoryChat(deleteFileName, false, {
                isCurrent,
                confirm: async () => {
                    const content = document.createElement('div');
                    const title = document.createElement('h3');
                    title.textContent = t`Delete the Chat File?`;
                    const file = document.createElement('p');
                    file.className = 'chat-file-name';
                    file.textContent = deleteFileName;
                    content.append(title, file);
                    const uiPorts = getChatMessageUiPorts();
                    const result = await uiPorts.callGenericPopup(
                        content,
                        uiPorts.POPUP_TYPE.CONFIRM,
                        '',
                        {
                            okButton: t`Delete chat`,
                            cancelButton: t`Cancel`,
                            defaultResult: uiPorts.POPUP_RESULT.NEGATIVE,
                        },
                    );
                    return result === uiPorts.POPUP_RESULT.AFFIRMATIVE;
                },
                close: closeHistory,
                showLoader: () => loader.show({ slug: 'chat-delete', title: t`Delete Chat`, message: t`Deleting chat…`, toastMode: loader.ToastMode.STATIC }),
                remove: (file: string) => {
                    removeInvoked = true;
                    return delChat(file);
                },
                hideMenu: closeOptionsMenu,
                reopen: () => { void runOptionsMenuCommand('option_select_chat'); },
                schedule: (callback: () => void) => setTimeout(callback, 2000),
            });
        } finally {
            releaseSaveSuspension?.(!removeInvoked);
        }
    }

    async function openHistoryChat(fileName: string, closeAfterLoad = true): Promise<void> {
        if (!fileName) {
            return;
        }

        const loaderHandle = loader.show({
            slug: 'chat-load',
            title: t`Chat History`,
            message: t`Loading chat…`,
            toastMode: loader.ToastMode.STATIC,
        });

        try {
            await openCharacterChat(fileName);
        } finally {
            await loaderHandle.hide();
        }

        if (closeAfterLoad) closeHistory();
    }

    async function renameHistoryChat(oldFileName: string): Promise<void> {
        const target = getTarget();
        const isCurrent = captureCurrentTarget();
        let renamed = false;
        const popupText = document.createElement('div');
        popupText.append(await renderTemplateFragment('chatRename'));
        const errorText = document.createElement('p');
        errorText.setAttribute('role', 'alert');
        errorText.className = 'chat-rename-error';
        errorText.hidden = true;
        popupText.append(errorText);
        let currentPopup: Popup | undefined;
        const rename = createHistoryRenameCommand(oldFileName, {
            isCurrent,
            invalid: () => {
                errorText.textContent = t`Enter a chat name.`;
                errorText.hidden = false;
                currentPopup?.mainInput?.setAttribute('aria-invalid', 'true');
                currentPopup?.mainInput?.focus();
            },
            busy: (value: boolean) => {
                if (value) currentPopup?.dlg?.setAttribute('aria-busy', 'true');
                else currentPopup?.dlg?.removeAttribute('aria-busy');
                if (currentPopup?.mainInput) currentPopup.mainInput.disabled = value;
                currentPopup?.buttonControls?.querySelectorAll('button').forEach((button: HTMLButtonElement) => { button.disabled = value; });
                if (!value) currentPopup?.mainInput?.focus();
            },
            rename: async (name: string) => { renamed = await renameChat(oldFileName, name); return renamed; },
            failed: () => { errorText.textContent = t`Chat was not renamed. Check the name and connection, then try again.`; errorText.hidden = false; },
        });
        const uiPorts = getChatMessageUiPorts();
        const result = await uiPorts.callGenericPopup(popupText, uiPorts.POPUP_TYPE.INPUT, oldFileName, {
            okButton: t`Rename chat`,
            cancelButton: t`Cancel`,
            onClosing: async (popup: Popup) => {
                currentPopup = popup;
                return rename(popup.result === uiPorts.POPUP_RESULT.AFFIRMATIVE, popup.mainInput?.value ?? '');
            },
        });
        const current = getTarget();
        if (
            (isCurrent() || (renamed && current.account === target.account && current.avatar === target.avatar))
            && result !== uiPorts.POPUP_RESULT.CANCELLED
            && result !== uiPorts.POPUP_RESULT.NEGATIVE
        ) {
            await displayPastChats();
        }
    }

    async function exportHistoryChat(filename: string, format: 'txt' | 'jsonl' | 'zip' = 'txt', alreadySaved = false): Promise<unknown> {
        const { avatar } = getTarget();
        return exportHistoryFile(format, alreadySaved, {
            save: saveChatConditional,
            request: async () => {
                console.log(`exporting ${filename} in ${format} format`);
                const body = { avatar_url: avatar, file: `${filename}.jsonl`, exportfilename: `${filename}.${format}`, format };
                console.log(body);
                const response = await fetch('/api/chats/export', { method: 'POST', body: JSON.stringify(body), headers: getRequestHeaders() });
                if (response.ok && format === 'zip') {
                    return { ok: true, data: { message: t`Chat archive exported.`, result: await response.blob() } };
                }
                return { ok: response.ok, data: await response.json() };
            },
            wait: () => delay(250),
            log: (data: unknown) => console.log(data),
            success: (data: { message?: string }) => toastr.success(data.message ?? ''),
            failure: (message: string) => toastr.error(`Error: ${message}`),
            download: (data: Blob | string, mime: string) => download(data, `${filename}.${format}`, mime),
        });
    }

    const historyRowCommands: Record<string, (...args: any[]) => Promise<unknown>> = {
        close: async () => { closeHistory(); },
        newChat: async () => {
            await doNewChat({ deleteCurrentChat: false });
            closeHistory();
        },
        openChat: openHistoryChat,
        renameChat: renameHistoryChat,
        exportChat: exportHistoryChat,
        deleteChat: deleteChatByFileName,
        importFiles: importHistoryFiles,
    };

    async function runOptionsMenuCommand(id: string): Promise<unknown> {
        if (id === 'option_continue') {
            closeOptionsMenu();
            return continueLastReply();
        }
        return runHistoryMenuAction(id, false, {
            hasCharacter: () => hasCharacter(),
            isSending: () => isSending(),
            canRegenerate: canRegenerateLastReply,
            history: async () => {
                await displayPastChats();
                console.log('displaying shadow');
                openHistory();
            },
            confirmNew: async () => {
                const uiPorts = getChatMessageUiPorts();
                const isCurrent = captureCurrentTarget();
                let deleteCurrentChat = false;
                const result = await Popup.show.confirm(t`Start new chat?`, await renderTemplateAsync('newChatConfirm'), {
                    okButton: t`Start new chat`,
                    cancelButton: t`Cancel`,
                    customButtons: [{ text: t`Start in a new window`, result: uiPorts.POPUP_RESULT.CUSTOM1, beforeCancel: true }],
                    onClosing: async (popup: Popup) => {
                        if (popup.result !== uiPorts.POPUP_RESULT.CUSTOM1) return true;
                        if (!isCurrent() || isSending()) return false;
                        // Reserve the tab before awaiting the chat save, while the click still has user activation.
                        const tab = window.open('about:blank', '_blank');
                        if (!tab) {
                            toastr.warning(t`Allow pop-ups to start a chat in a new window.`);
                            return false;
                        }
                        tab.opener = null;
                        let navigated = false;
                        try {
                            const path = await createNewChatPath();
                            if (!path) return false;
                            tab.location.replace(new URL(path, window.location.origin).href);
                            navigated = true;
                            return true;
                        } finally {
                            if (!navigated) tab.close();
                        }
                    },
                    onClose: () => {
                        const checkbox = document.getElementById('del_chat_checkbox') as HTMLInputElement | null;
                        deleteCurrentChat = Boolean(checkbox?.checked);
                    },
                });
                if (result === uiPorts.POPUP_RESULT.CUSTOM1) closeOptionsMenu();
                return result === uiPorts.POPUP_RESULT.AFFIRMATIVE ? deleteCurrentChat : null;
            },
            newChat: async (deleteCurrentChat: boolean) => { await doNewChat({ deleteCurrentChat }); },
            newAssistant: async () => { await newAssistantChat(); },
            deleteMessages: () => { setTimeout(() => openMessageDelete(), getAnimationDuration()); },
            regenerate: () => { void regenerateLastReply(); },
            closeChat: async () => { await closeCurrentChat(); },
            memory: openChatMemoryPanel,
            wireLog: openWireLogPanel,
            backToMain: () => { void backToMainChat(); },
            attachFile: () => openFileAttachmentPicker(),
            closeMenu: closeOptionsMenu,
        });
    }

    async function importHistoryFiles(targetElement: EventTarget | null): Promise<void> {
        const formElement = document.getElementById('form_import_chat');
        if (!(targetElement instanceof HTMLInputElement) || !(formElement instanceof HTMLFormElement)) {
            return;
        }

        await importHistoryFileList(targetElement.files ?? [], {
            invalid: () => toastr.warning(t`Only JSON, JSONL, and chat ZIP files are supported for chat imports.`),
            importFile: (file: File, format: string) => {
                const formData = new FormData(formElement);
                formData.set('file_type', format);
                formData.set('avatar', file);
                formData.set('user_name', getUserName());
                return importCharacterChat(formData, { refresh: false });
            },
            complete: async (names: string[]) => {
                if (names.length > 0) toastr.success(t`Successfully imported ${names.length} chat(s).`);
                await displayPastChats(names);
            },
        });

        targetElement.value = '';
    }

    return {
        runHistoryRowCommand(command: string, ...args: any[]): Promise<unknown> {
            if (!Object.hasOwn(historyRowCommands, command)) throw new Error(`History command unavailable: ${command}`);
            return historyRowCommands[command](...args);
        },
        runOptionsMenuCommand,
    };
}
