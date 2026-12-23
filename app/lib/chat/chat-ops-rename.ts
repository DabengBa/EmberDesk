import toastr from '../notifications.ts';
import { getRequestHeaders, state, publishChatEvent, compressRequest, equalsIgnoreCaseAndAccents, getCurrentChatId, t } from './chat-ops-shell.ts';
import { createOrEditCharacter } from '../characters/character-lifecycle-service.js';
import { renameComposerDraftContext } from '../../stores/composer-store.ts';
import { reloadCurrentChat } from './chat-ops-service.ts';
import { chatSessionVersion, chatVersions, chatSaveKey } from './chat-ops-session.ts';
import { serializeChatWrite, sendChatWrite, withCurrentChatDeleteVersion } from './chat-ops-writes.ts';
import { getPastCharacterChats } from './chat-ops-history.ts';

export async function renamePastChats(oldAvatar: string, newAvatar: string, newName: string): Promise<void> {
    const pastChats = await getPastCharacterChats();

    for (const { file_name } of pastChats) {
        try {
            const fileNameWithoutExtension = file_name.replace('.jsonl', '');
            const getChatResponse = await fetch('/api/chats/get', {
                method: 'POST',
                headers: getRequestHeaders(),
                body: JSON.stringify({
                    ch_name: newName,
                    file_name: fileNameWithoutExtension,
                    avatar_url: newAvatar,
                }),
                cache: 'no-cache',
            });

            if (getChatResponse.ok) {
                const currentChat = await getChatResponse.json();
                const version = getChatResponse.headers.get('X-Chat-Version');
                if (!version || !Array.isArray(currentChat)) throw new Error('Past chat version is unavailable');

                for (const message of currentChat) {
                    if (message.is_user || message.is_system || message.extra?.type == state.system_message_types.NARRATOR) {
                        continue;
                    }

                    if (message.name !== undefined) {
                        message.name = newName;
                    }
                }

                await publishChatEvent('CHARACTER_RENAMED_IN_PAST_CHAT', currentChat, oldAvatar, newAvatar);

                const saveChatRequest = await compressRequest({
                    method: 'POST',
                    headers: getRequestHeaders(),
                    body: JSON.stringify({
                        ch_name: newName,
                        file_name: fileNameWithoutExtension,
                        chat: currentChat,
                        avatar_url: newAvatar,
                        version,
                        operationId: crypto.randomUUID(),
                    }),
                    cache: 'no-cache',
                });
                const key = chatSaveKey(newAvatar, fileNameWithoutExtension);
                await serializeChatWrite(key, async () => {
                    // Do this inside the queue, before the request: even an
                    // ambiguous network failure must not leave the old token
                    // available to a queued save of the in-memory chat.
                    const loaded = chatVersions.get(key);
                    if (loaded) loaded.conflicted = true;
                    const response = await sendChatWrite(saveChatRequest);
                    if (!response.ok) throw new Error('Could not save chat');
                    const result = await response.json();
                    if (typeof result?.version !== 'string' || !result.version) throw new Error('Chat save response is missing its version');
                });
            } else {
                throw new Error('Past chat could not be loaded');
            }
        } catch (error) {
            toastr.error(t`Past chat could not be updated: ${file_name}`);
            console.error(error);
        }
    }
}

export interface RenameCharacterChatParams {
    characterId?: string | number;
    oldFileName: string;
    newFileName: string;
    loader?: boolean;
}

/**
 * Renames a character chat.
 */
export async function renameCharacterChat({ characterId, oldFileName, newFileName, loader: showLoader }: RenameCharacterChatParams): Promise<boolean | undefined> {
    const currentChatId = getCurrentChatId();
    const character = characterId !== undefined ? state.characters[characterId] : undefined;
    const activeCharacter = state.characters[state.this_chid];
    const activeName = activeCharacter?.chat;
    const chatReference = state.chat;
    const session = chatSessionVersion;
    const isTargetCurrent = () => state.characters[state.this_chid] === character && character?.chat === oldFileName;
    const wasCurrent = isTargetCurrent();

    const body = {
        avatar_url: character?.avatar as string | undefined,
        original_file: `${oldFileName}.jsonl`,
        renamed_file: `${newFileName.trim()}.jsonl`,
    };

    if (body.original_file === body.renamed_file) {
        return;
    }
    if (equalsIgnoreCaseAndAccents(body.original_file, body.renamed_file)) {
        toastr.warning(t`Name not accepted, as it is the same as before (ignoring case and accents).`, t`Rename Chat`);
        return;
    }

    const loaderHandle = showLoader ? state.loader.show({
        slug: 'chat-rename',
        title: t`Rename Chat`,
        message: t`Renaming chat…`,
        toastMode: state.loader.ToastMode.STATIC,
    }) : null;

    try {
        const rename = async (version: string) => await sendChatWrite({
            method: 'POST', headers: getRequestHeaders(),
            body: JSON.stringify({ ...body, version, operationId: crypto.randomUUID() }),
        }, '/api/chats/rename');
        const response = wasCurrent
            ? await withCurrentChatDeleteVersion({ avatar: body.avatar_url ?? '', chat: oldFileName }, rename, { suspendConditionalSaves: false })
            : await serializeChatWrite(chatSaveKey(body.avatar_url, oldFileName), async () => {
                if (isTargetCurrent()) throw new Error('Chat became current before rename');
                return await renamePastChat(body, character, oldFileName, isTargetCurrent, rename);
            });

        if (!response.ok) {
            throw new Error('Unsuccessful request.');
        }

        const data = await response.json();

        if (data.error || !data.version) {
            throw new Error('Server returned an error.');
        }

        if (state.characters[state.this_chid] !== activeCharacter || activeCharacter?.chat !== activeName
            || state.chat !== chatReference || chatSessionVersion !== session) {
            // The server may have renamed the file; do not modify or reload a
            // different chat after the request completes.
            return true;
        }

        if (data.sanitizedFileName) {
            newFileName = data.sanitizedFileName;
        }

        // Move the draft before the reload publishes CHAT_CHANGED for the new name.
        renameComposerDraftContext(oldFileName, newFileName, body.avatar_url);

        if (characterId !== undefined && String(characterId) === String(state.this_chid) && state.characters[characterId]?.chat === oldFileName) {
            state.characters[characterId].chat = newFileName;
            const selectedChatInput = globalThis.document?.getElementById('selected_chat_pole') as HTMLInputElement | null;
            if (selectedChatInput) selectedChatInput.value = state.characters[characterId].chat ?? '';
            await createOrEditCharacter();
        }

        if (currentChatId) {
            await reloadCurrentChat();
        }

        const eventData = { avatarId: body.avatar_url, oldFileName: body.original_file, newFileName: body.renamed_file };
        await publishChatEvent('CHAT_RENAMED', eventData);
        return true;
    } catch {
        toastr.error(t`Chat was not renamed. Check the name and connection, then try again.`);
        return false;
    } finally {
        await loaderHandle?.hide();
    }
}

async function renamePastChat(
    body: { avatar_url?: string; original_file: string; renamed_file: string },
    character: Record<string, any> | undefined,
    oldFileName: string,
    isTargetCurrent: () => boolean,
    rename: (version: string) => Promise<Response>,
): Promise<Response> {
    const read = await fetch('/api/chats/get', {
        method: 'POST', headers: getRequestHeaders(),
        body: JSON.stringify({ avatar_url: body.avatar_url, file_name: oldFileName, ch_name: character?.name }),
    });
    const version = read.headers.get('X-Chat-Version');
    if (!read.ok || !version || isTargetCurrent()) throw new Error('Chat version unavailable for rename');
    const record = chatVersions.get(chatSaveKey(body.avatar_url, oldFileName));
    if (record) record.conflicted = true;
    return await rename(version);
}
