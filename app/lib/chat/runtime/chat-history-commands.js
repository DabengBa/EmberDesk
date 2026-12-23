import { getChatMessageUiPorts } from '../messages/ui-ports.js';
import { Popup } from '../../dialogs/popup.ts';
import { loader } from '../../dom/action-loader.ts';
import toastr from '../../notifications.ts';
import { t } from '../../i18n/runtime.ts';
import { getRequestHeaders } from '../../request-context.ts';
import { delay, download } from '../../utils/index.ts';
import { deleteHistoryChat, createHistoryRenameCommand, exportHistoryChat as exportHistoryFile, runHistoryMenuAction, importHistoryFiles as importHistoryFileList } from '../../history-panel-service.ts';

export function createChatHistoryCommands({
    openHistory, closeHistory, closeOptionsMenu, getTarget,
    hasCharacter, isSending, getAnimationDuration, getUserName,
    delChat, openCharacterChat, renameChat, saveChatConditional, suspendCurrentChatSaveForDelete, displayPastChats,
    renderTemplateAsync, renderTemplateFragment, doNewChat, createNewChatPath, continueLastReply, canRegenerateLastReply,
    openMessageDelete, regenerateLastReply, closeCurrentChat, newAssistantChat,
    openChatMemoryPanel, openWireLogPanel, backToMainChat, openFileAttachmentPicker, importCharacterChat,
}) {
    function captureCurrentTarget() {
        const target = getTarget();
        return () => {
            const current = getTarget();
            return current.account === target.account && current.avatar === target.avatar && current.chat === target.chat && current.session === target.session;
        };
    }

    async function deleteChatByFileName(deleteFileName) {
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
                    const result = await getChatMessageUiPorts().callGenericPopup(content, getChatMessageUiPorts().POPUP_TYPE.CONFIRM, '', { okButton: t`Delete chat`, cancelButton: t`Cancel`, defaultResult: getChatMessageUiPorts().POPUP_RESULT.NEGATIVE });
                    return result === getChatMessageUiPorts().POPUP_RESULT.AFFIRMATIVE;
                },
                close: closeHistory,
                showLoader: () => loader.show({ slug: 'chat-delete', title: t`Delete Chat`, message: t`Deleting chat…`, toastMode: loader.ToastMode.STATIC }),
                remove: file => {
                    removeInvoked = true;
                    return delChat(file);
                },
                hideMenu: closeOptionsMenu,
                reopen: () => { void runOptionsMenuCommand('option_select_chat'); },
                schedule: callback => setTimeout(callback, 2000),
            });
        } finally {
            releaseSaveSuspension?.(!removeInvoked);
        }
    }


    async function openHistoryChat(fileName, closeAfterLoad = true) {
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

    async function renameHistoryChat(oldFileName) {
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
        let currentPopup;
        const rename = createHistoryRenameCommand(oldFileName, {
            isCurrent,
            invalid: () => {
                errorText.textContent = t`Enter a chat name.`;
                errorText.hidden = false;
                currentPopup.mainInput.setAttribute('aria-invalid', 'true');
                currentPopup.mainInput.focus();
            },
            busy: value => {
                if (value) currentPopup.dlg.setAttribute('aria-busy', 'true');
                else currentPopup.dlg.removeAttribute('aria-busy');
                currentPopup.mainInput.disabled = value;
                currentPopup.buttonControls.querySelectorAll('button').forEach(button => { button.disabled = value; });
                if (!value) currentPopup.mainInput.focus();
            },
            rename: async name => { renamed = await renameChat(oldFileName, name); return renamed; },
            failed: () => { errorText.textContent = t`Chat was not renamed. Check the name and connection, then try again.`; errorText.hidden = false; },
        });
        const result = await getChatMessageUiPorts().callGenericPopup(popupText, getChatMessageUiPorts().POPUP_TYPE.INPUT, oldFileName, {
            okButton: t`Rename chat`,
            cancelButton: t`Cancel`,
            onClosing: async popup => {
                currentPopup = popup;
                return rename(popup.result === getChatMessageUiPorts().POPUP_RESULT.AFFIRMATIVE, popup.mainInput.value);
            },
        });
        const current = getTarget();
        if ((isCurrent() || (renamed && current.account === target.account && current.avatar === target.avatar))
            && result !== getChatMessageUiPorts().POPUP_RESULT.CANCELLED && result !== getChatMessageUiPorts().POPUP_RESULT.NEGATIVE) await displayPastChats();
    }

    async function exportHistoryChat(filename, format = 'txt', alreadySaved = false) {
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
            log: data => console.log(data),
            success: data => toastr.success(data.message),
            failure: message => toastr.error(`Error: ${message}`),
            download: (data, mime) => download(data, `${filename}.${format}`, mime),
        });
    }

    const historyRowCommands = {
        close: closeHistory,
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


    async function runOptionsMenuCommand(id) {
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
                const isCurrent = captureCurrentTarget();
                let deleteCurrentChat = false;
                const result = await Popup.show.confirm(t`Start new chat?`, await renderTemplateAsync('newChatConfirm'), {
                    okButton: t`Start new chat`,
                    cancelButton: t`Cancel`,
                    customButtons: [{ text: t`Start in a new window`, result: getChatMessageUiPorts().POPUP_RESULT.CUSTOM1, beforeCancel: true }],
                    onClosing: async popup => {
                        if (popup.result !== getChatMessageUiPorts().POPUP_RESULT.CUSTOM1) return true;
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
                    onClose: () => { deleteCurrentChat = Boolean(document.getElementById('del_chat_checkbox')?.checked); },
                });
                if (result === getChatMessageUiPorts().POPUP_RESULT.CUSTOM1) closeOptionsMenu();
                return result === getChatMessageUiPorts().POPUP_RESULT.AFFIRMATIVE ? deleteCurrentChat : null;
            },
            newChat: deleteCurrentChat => doNewChat({ deleteCurrentChat }),
            newAssistant: newAssistantChat,
            deleteMessages: () => { setTimeout(() => openMessageDelete(), getAnimationDuration()); },
            regenerate: () => { void regenerateLastReply(); },
            closeChat: closeCurrentChat,
            memory: openChatMemoryPanel,
            wireLog: openWireLogPanel,
            backToMain: () => { void backToMainChat(); },
            attachFile: () => openFileAttachmentPicker(),
            closeMenu: closeOptionsMenu,
        });
    }


    async function importHistoryFiles(targetElement) {
        const formElement = document.getElementById('form_import_chat');
        if (!(targetElement instanceof HTMLInputElement) || !(formElement instanceof HTMLFormElement)) {
            return;
        }

        await importHistoryFileList(targetElement.files, {
            invalid: () => toastr.warning(t`Only JSON, JSONL, and chat ZIP files are supported for chat imports.`),
            importFile: (file, format) => {
                const formData = new FormData(formElement);
                formData.set('file_type', format);
                formData.set('avatar', file);
                formData.set('user_name', getUserName());
                return importCharacterChat(formData, { refresh: false });
            },
            complete: async names => {
                if (names.length > 0) toastr.success(t`Successfully imported ${names.length} chat(s).`);
                await displayPastChats(names);
            },
        });

        targetElement.value = '';
    }

    return {
        runHistoryRowCommand(command, ...args) {
            if (!Object.hasOwn(historyRowCommands, command)) throw new Error(`History command unavailable: ${command}`);
            return historyRowCommands[command](...args);
        },
        runOptionsMenuCommand,
    };
}
