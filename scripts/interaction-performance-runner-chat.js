globalThis.measureChat = async function measureChat({ targetScenario, targetAvatar, targetProfile, streamMarker }) {
    const { getContext } = await import('/scripts/st-context.js');
    const context = getContext();
    if (!context) {
        throw new Error('Workspace context is unavailable on the app page.');
    }

    const { getGenerationShellContext } = await import('/scripts/generation-shell-context.js');
    const { loadEarlierChatMessages } = await import('/react/login/workspace/chat-ops.js');
    const { changeMainApi, getWorkspaceSettingsOwner } = await import('/react/login/workspace/settings.js');
    const { syncWorkspaceSessionOnlineStatus } = await import('/react/login/workspace/route-bridge.js');
    const { validateDisabledSamplers } = await import('/scripts/samplerSelect.js');
    const { setupChatCompletionPromptManager } = await import('/scripts/openai.js');
    const { forceCharacterEditorTokenize } = await import('/scripts/power-user.js');
    const { eventSource, event_types } = await import('/react/login/workspace/foundation.js');
    const applyOnlineStatus = (value) => {
        const nextStatus = String(value ?? 'no_connection');
        const previousStatus = settingsOwnerRef.getOnlineStatus();
        settingsOwnerRef.setOnlineStatus(nextStatus);
        syncWorkspaceSessionOnlineStatus(nextStatus);

        void shellContext.mountReactMainChatMessageListPanel();
        if (previousStatus !== nextStatus) {
            void eventSource.emitAndWait(event_types.ONLINE_STATUS_CHANGED, nextStatus);
        }
    };
    const settingsOwnerRef = getWorkspaceSettingsOwner();
    const shellContext = getGenerationShellContext();
    const normalizeActiveChatFields = () => normalizeFields(getContext());
    const { selectTargetCharacter, openMainChat, basePayload } = chatSession({ context, getContext, targetAvatar, targetProfile, normalizeActiveChatFields });
    const enableOpenAiStreaming = () => {
        context.powerUserSettings.stream_fade_in = false;
        context.powerUserSettings.streaming_fps = 60;
        context.chatCompletionSettings.chat_completion_source = 'openai';
        context.chatCompletionSettings.openai_model = 'gpt-4o-mini';
        context.chatCompletionSettings.stream_openai = true;
        context.chatCompletionSettings.n = 1;
        context.chatCompletionSettings.send_if_empty = '';
        const settingsOwner = getWorkspaceSettingsOwner();
        changeMainApi({
            document: window.document,
            getMainApi: () => settingsOwner.getMainApi(),
            setMainApi: value => settingsOwner.setMainApi(value),
            setOnlineStatus: value => applyOnlineStatus(value),
            validateDisabledSamplers: () => validateDisabledSamplers(),
            setupChatCompletionPromptManager: () => setupChatCompletionPromptManager(),
            forceCharacterEditorTokenize: () => forceCharacterEditorTokenize(),
            oaiSettings: context.chatCompletionSettings,
        }, 'openai');
        applyOnlineStatus('Valid');
        getGenerationShellContext().activateSendButtons();
    };
    const startGeneration = prompt => {
        normalizeActiveChatFields();
        assertGenerationFieldsAreStrings(getContext(), getGenerationShellContext);
        const textarea = document.querySelector('#send_textarea');
        textarea.value = prompt;
        textarea.dispatchEvent(new Event('input', { bubbles: true }));
        return context.generate('normal', { automatic_trigger: false });
    };
    const characterName = await selectTargetCharacter();
    const session = { characterName, openMainChat, basePayload, getGenerationShellContext, streamMarker, enableOpenAiStreaming, startGeneration, loadEarlierChatMessages };
    if (targetScenario === 'main_chat_warm_open_first_readable') return measureReadable(session);
    if (targetScenario === 'main_chat_send_local_echo') return measureEcho(session);
    if (targetScenario === 'main_chat_stream_first_token') return measureFirstToken(session);
    if (targetScenario === 'main_chat_stream_stop_to_usable') return measureStop(session);
    if (targetScenario === 'main_chat_long_load_more') return measureHistory(session);
    throw new Error(`Unsupported main-chat scenario: ${targetScenario}`);
};

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const nextFrame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
const waitForCondition = async (predicate, timeoutMs = 120000) => {
    const startedAt = performance.now();
    while (performance.now() - startedAt < timeoutMs) {
        const value = predicate();
        if (value) {
            return value;
        }
        await sleep(25);
    }
    return null;
};

function normalizeFields(latestContext) {
    latestContext.chatMetadata.system_prompt = typeof latestContext.chatMetadata.system_prompt === 'string'
        ? latestContext.chatMetadata.system_prompt
        : '';
    latestContext.chatMetadata.mes_example = typeof latestContext.chatMetadata.mes_example === 'string'
        ? latestContext.chatMetadata.mes_example
        : '';
    latestContext.chatMetadata.scenario = typeof latestContext.chatMetadata.scenario === 'string'
        ? latestContext.chatMetadata.scenario
        : '';

    const activeCharacter = latestContext.characters?.[latestContext.characterId];
    if (activeCharacter && typeof activeCharacter === 'object') {
        activeCharacter.description = typeof activeCharacter.description === 'string'
            ? activeCharacter.description
            : '';
        activeCharacter.scenario = typeof activeCharacter.scenario === 'string'
            ? activeCharacter.scenario
            : '';
        activeCharacter.mes_example = typeof activeCharacter.mes_example === 'string'
            ? activeCharacter.mes_example
            : '';
        activeCharacter.first_mes = typeof activeCharacter.first_mes === 'string'
            ? activeCharacter.first_mes
            : '';
    }
    if (activeCharacter?.data && typeof activeCharacter.data === 'object') {
        activeCharacter.data.system_prompt = typeof activeCharacter.data.system_prompt === 'string'
            ? activeCharacter.data.system_prompt
            : '';
        activeCharacter.data.post_history_instructions = typeof activeCharacter.data.post_history_instructions === 'string'
            ? activeCharacter.data.post_history_instructions
            : '';
        activeCharacter.data.creator_notes = typeof activeCharacter.data.creator_notes === 'string'
            ? activeCharacter.data.creator_notes
            : '';
        activeCharacter.data.alternate_greetings = Array.isArray(activeCharacter.data.alternate_greetings)
            ? activeCharacter.data.alternate_greetings
            : [];
        activeCharacter.data.extensions ??= {};
        activeCharacter.data.extensions.depth_prompt ??= {};
        activeCharacter.data.extensions.depth_prompt.prompt = typeof activeCharacter.data.extensions.depth_prompt.prompt === 'string'
            ? activeCharacter.data.extensions.depth_prompt.prompt
            : '';
    }
}

function chatSession({ context, getContext, targetAvatar, targetProfile, normalizeActiveChatFields }) {
    const selectTargetCharacter = async () => {
        const characterId = Array.isArray(context.characters)
            ? context.characters.findIndex(item => item?.avatar === targetAvatar)
            : -1;
        if (characterId < 0) {
            throw new Error(`Character ${targetAvatar} not found in the active character list.`);
        }
        await context.selectCharacterById(characterId, { switchMenu: false });
        const selected = await waitForCondition(() => {
            const latestContext = getContext();
            return String(latestContext?.characterId) === String(characterId) ? latestContext : null;
        }, 5000);
        if (!selected) {
            throw new Error(`Timed out selecting character ${targetAvatar}.`);
        }
        normalizeActiveChatFields();
        return selected.characters[characterId]?.name ?? '';
    };
    const openMainChat = async ({ truncation = null } = {}) => {
        if (truncation !== null) {
            context.powerUserSettings.chat_truncation = truncation;
        }
        const startedAt = performance.now();
        await context.openCharacterChat('Session 1');
        normalizeActiveChatFields();
        const firstReadable = await waitForCondition(() => {
            return Array.from(document.querySelectorAll('#chat > .mes[mesid] .mes_text'))
                .find(element => element.textContent.trim().length > 0) ?? null;
        }, 30000);
        if (!firstReadable) {
            throw new Error('Timed out waiting for a readable main-chat message.');
        }
        await nextFrame();
        return performance.now() - startedAt;
    };
    const basePayload = (characterName, extra = {}) => ({
        characterName,
        profile: targetProfile,
        messageCount: Array.isArray(context.chat) ? context.chat.length : 0,
        ...rowStats(),
        localEchoPresent: false,
        firstTokenPresent: false,
        finalTextPresent: false,
        stopRestoredUsable: false,
        loadMoreBeforeMesid: 0,
        loadMoreAfterMesid: 0,
        ...extra,
    });
    return { selectTargetCharacter, openMainChat, basePayload };
}

const rowStats = () => {
    const rows = Array.from(document.querySelectorAll('#chat > .mes[mesid]'));
    const firstRow = rows[0] ?? null;
    const lastRow = rows[rows.length - 1] ?? null;
    return {
        renderedMessageCount: rows.length,
        firstMesid: Number(firstRow?.getAttribute('mesid') ?? 0),
        lastMesid: Number(lastRow?.getAttribute('mesid') ?? 0),
        firstReadableMessageText: firstRow?.querySelector('.mes_text')?.textContent?.trim() ?? '',
    };
};

const createStreamingBody = (chunks, delayMs, keepOpenAfterChunks, init) => {
    const encoder = new TextEncoder();
    const body = new ReadableStream({
        async start(controller) {
            const abort = () => {
                globalThis.__emberdeskPerfAbortCount += 1;
                try {
                    controller.error(new DOMException('Aborted', 'AbortError'));
                } catch {
                    // The stream may already be closed.
                }
            };

            init.signal?.addEventListener('abort', abort, { once: true });
            try {
                for (const chunk of chunks) {
                    if (init.signal?.aborted) {
                        abort();
                        return;
                    }
                    controller.enqueue(encoder.encode(`data: ${JSON.stringify({
                        choices: [{
                            index: 0,
                            delta: { content: chunk },
                            finish_reason: null,
                        }],
                    })}\n\n`));
                    await sleep(delayMs);
                }

                if (keepOpenAfterChunks) {
                    await waitForAbort(init.signal);
                    return;
                }

                controller.enqueue(encoder.encode('data: [DONE]\n\n'));
                controller.close();
            } finally {
                init.signal?.removeEventListener('abort', abort);
            }
        },
    });
    return body;
};
const installStreamingStub = ({ chunks, delayMs = 40, keepOpenAfterChunks = false }) => {
    globalThis.__emberdeskPerfOriginalFetch ??= globalThis.fetch.bind(globalThis);
    globalThis.__emberdeskPerfAbortCount = 0;
    globalThis.fetch = async (input, init = {}) => {
        const url = typeof input === 'string' ? input : input.url;
        if (!String(url).endsWith('/api/backends/chat-completions/generate')) {
            return globalThis.__emberdeskPerfOriginalFetch(input, init);
        }

        const body = createStreamingBody(chunks, delayMs, keepOpenAfterChunks, init);

        return new Response(body, {
            status: 200,
            headers: { 'Content-Type': 'text/event-stream' },
        });
    };
};

function waitForAbort(signal) {
    return new Promise(resolve => {
        if (signal?.aborted) return resolve();
        signal?.addEventListener('abort', resolve, { once: true });
    });
}

function assertGenerationFieldsAreStrings(latestContext, getGenerationShellContext) {
    const activeCharacter = latestContext.characters?.[latestContext.characterId];
    const types = {
        chatMetadataSystemPrompt: typeof latestContext.chatMetadata?.system_prompt,
        characterSystemPrompt: typeof activeCharacter?.data?.system_prompt,
        characterPostHistoryInstructions: typeof activeCharacter?.data?.post_history_instructions,
        characterCreatorNotes: typeof activeCharacter?.data?.creator_notes,
        characterMesExample: typeof activeCharacter?.mes_example,
        characterScenario: typeof activeCharacter?.scenario,
    };
    try {
        getGenerationShellContext().getCharacterCardFields();
    } catch (error) {
        throw new Error(`Main-chat perf generation field check failed: ${JSON.stringify(types)}: ${error?.message ?? error}`);
    }
}

const waitForGenerationToSettle = async (generation, timeoutMs = 5000) => {
    try {
        await Promise.race([
            generation,
            sleep(timeoutMs).then(() => {
                throw new Error(`Generation did not settle within ${timeoutMs}ms.`);
            }),
        ]);
    } catch (error) {
        const message = String(error?.message ?? error);
        if (!message.includes('Generation was aborted')) {
            throw error;
        }
    }
};

async function measureReadable({ characterName, openMainChat, basePayload }) {
    const firstReadableMessageMs = await openMainChat();
    return {
        browserMs: firstReadableMessageMs,
        path: null,
        serverTiming: null,
        payload: basePayload(characterName, {
            metrics: { firstReadableMessageMs },
        }),
    };
}

async function measureEcho({ characterName, openMainChat, basePayload, getGenerationShellContext }) {
    await openMainChat();
    const startedAt = performance.now();
    const message = await getGenerationShellContext().sendMessageAsUser(`Perf local echo ${Date.now()}.`, '', null, false);
    const localEcho = await waitForCondition(() => {
        const lastRow = document.querySelector('#chat > .mes[is_user="true"][mesid]:last-of-type .mes_text');
        return lastRow?.textContent?.includes(message.mes) ? lastRow : null;
    }, 5000);
    await nextFrame();
    const sendToLocalEchoMs = performance.now() - startedAt;

    return {
        browserMs: sendToLocalEchoMs,
        path: null,
        serverTiming: null,
        payload: basePayload(characterName, {
            localEchoPresent: Boolean(localEcho),
            metrics: { sendToLocalEchoMs },
        }),
    };
}

async function measureFirstToken({ characterName, openMainChat, basePayload, streamMarker, enableOpenAiStreaming, startGeneration }) {
    await openMainChat();
    installStreamingStub({ chunks: [streamMarker, 'final.'], delayMs: 35 });
    enableOpenAiStreaming();
    const startedAt = performance.now();
    const generation = startGeneration('Measure first streamed token.');
    const firstTokenElement = await waitForCondition(() => {
        return Array.from(document.querySelectorAll('#chat > .mes[is_user="false"][is_system="false"][mesid] .mes_text'))
            .find(element => element.textContent.includes(streamMarker)) ?? null;
    }, 10000);
    const firstTokenMs = performance.now() - startedAt;
    await generation;
    await nextFrame();

    return {
        browserMs: firstTokenMs,
        path: null,
        serverTiming: null,
        payload: basePayload(characterName, {
            firstTokenPresent: Boolean(firstTokenElement),
            finalTextPresent: document.querySelector('#chat')?.textContent?.includes(`${streamMarker}final.`) ?? false,
            metrics: { firstTokenMs },
        }),
    };
}

async function measureStop({ characterName, openMainChat, basePayload, enableOpenAiStreaming, startGeneration }) {
    await openMainChat();
    installStreamingStub({ chunks: ['Perf stopped partial.'], delayMs: 80, keepOpenAfterChunks: true });
    enableOpenAiStreaming();
    const generation = startGeneration('Measure stream stop recovery.');
    const stopButton = await waitForCondition(() => {
        const button = document.querySelector('#mes_stop');
        return button && globalThis.getComputedStyle(button).display !== 'none' ? button : null;
    }, 5000);
    if (!stopButton) {
        throw new Error('Timed out waiting for the Abort request button.');
    }
    const stopStartedAt = performance.now();
    stopButton.click();
    await waitForGenerationToSettle(generation);
    const stopped = await waitForCondition(() => document.body.getAttribute('data-generating') !== 'true', 5000);
    if (!stopped) {
        throw new Error('Timed out waiting for generating state to clear after stop.');
    }
    const textarea = document.querySelector('#send_textarea');
    const composerUsable = textarea instanceof HTMLTextAreaElement
        && textarea.disabled === false
        && document.body.getAttribute('data-generating') !== 'true';
    if (composerUsable) {
        textarea.value = 'Perf follow-up after stop.';
        textarea.dispatchEvent(new Event('input', { bubbles: true }));
        textarea.focus();
    }
    await nextFrame();
    const streamStopToUsableMs = performance.now() - stopStartedAt;

    return {
        browserMs: streamStopToUsableMs,
        path: null,
        serverTiming: null,
        payload: basePayload(characterName, {
            stopRestoredUsable: composerUsable,
            metrics: { streamStopToUsableMs },
        }),
    };
}

async function measureHistory({ characterName, openMainChat, basePayload, loadEarlierChatMessages }) {
    await openMainChat({ truncation: 25 });
    const beforeStats = rowStats();
    const showMoreButton = document.querySelector('#show_more_messages');
    if (!showMoreButton) {
        throw new Error('Long-chat load-more button is unavailable.');
    }
    const startedAt = performance.now();
    await loadEarlierChatMessages();
    await waitForCondition(() => {
        const currentStats = rowStats();
        return currentStats.firstMesid < beforeStats.firstMesid ? currentStats : null;
    }, 10000);
    await nextFrame();
    const loadMoreToStableMs = performance.now() - startedAt;
    const afterStats = rowStats();

    return {
        browserMs: loadMoreToStableMs,
        path: null,
        serverTiming: null,
        payload: basePayload(characterName, {
            ...afterStats,
            loadMoreBeforeMesid: beforeStats.firstMesid,
            loadMoreAfterMesid: afterStats.firstMesid,
            metrics: { loadMoreToStableMs },
        }),
    };
}
