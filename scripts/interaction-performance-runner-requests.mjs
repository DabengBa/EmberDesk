/* global document, fetch, requestAnimationFrame */

export async function markChatStatsDirty(page, csrfToken, avatar) {
    await page.evaluate(async ({ token, targetAvatar }) => {
        const dirtyTimestamp = '2026-05-10T00:00:00.000Z';
        const headers = { 'Content-Type': 'application/json', 'X-CSRF-Token': token };
        const current = await fetch('/api/chats/get', {
            method: 'POST', credentials: 'same-origin', headers,
            body: JSON.stringify({ avatar_url: targetAvatar, file_name: 'interaction-perf-dirty' }),
        });
        if (!current.ok) {
            throw new Error(`Chat dirty lookup failed with status ${current.status}`);
        }
        const version = current.headers.get('X-Chat-Version');
        const payload = await current.json();
        if (!version && Array.isArray(payload)) {
            throw new Error('Chat dirty lookup returned a chat without a version');
        }
        const response = await fetch('/api/chats/save', {
            method: 'POST',
            credentials: 'same-origin',
            headers,
            body: JSON.stringify({
                avatar_url: targetAvatar,
                file_name: 'interaction-perf-dirty',
                ...(version ? { version } : { create: true }),
                operationId: crypto.randomUUID(),
                chat: [
                    {
                        user_name: 'User',
                        character_name: targetAvatar.replace(/\.png$/i, ''),
                        create_date: dirtyTimestamp,
                        chat_metadata: {
                            source: 'interaction-perf-runner',
                        },
                    },
                    {
                        name: 'User',
                        is_user: true,
                        mes: 'Dirty the chat stats for the next list read.',
                        send_date: dirtyTimestamp,
                    },
                ],
            }),
        });

        if (!response.ok) {
            throw new Error(`Chat dirty mutation failed with status ${response.status}: ${await response.text()}`);
        }
    }, { token: csrfToken, targetAvatar: avatar });
}

export async function invokeScenarioRequest(page, csrfToken, scenarioName, avatar) {
    if (scenarioName.startsWith('characters_all')) {
        return await page.evaluate(async ({ token }) => {
            const startedAt = performance.now();
            const response = await fetch('/api/characters/all', {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRF-Token': token,
                },
                body: JSON.stringify({}),
            });
            const browserMs = performance.now() - startedAt;
            const payload = await response.json();

            return {
                browserMs,
                path: response.headers.get('X-EmberDesk-Interaction-Path'),
                serverTiming: response.headers.get('Server-Timing'),
                characterIndexStatus: response.headers.get('X-EmberDesk-Character-Index-Status'),
                payload,
            };
        }, { token: csrfToken });
    }

    if (scenarioName.startsWith('characters_get')) {
        return await page.evaluate(async ({ token, targetAvatar }) => {
            const startedAt = performance.now();
            const response = await fetch('/api/characters/get', {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRF-Token': token,
                },
                body: JSON.stringify({
                    avatar_url: targetAvatar,
                }),
            });
            const browserMs = performance.now() - startedAt;
            const payload = await response.json();

            return {
                browserMs,
                path: response.headers.get('X-EmberDesk-Interaction-Path'),
                serverTiming: response.headers.get('Server-Timing'),
                characterIndexStatus: response.headers.get('X-EmberDesk-Character-Index-Status'),
                payload,
            };
        }, { token: csrfToken, targetAvatar: avatar });
    }

    throw new Error(`Unsupported scenario request: ${scenarioName}`);
}

export async function invokeDeleteRefreshScenario(page, avatar) {
    return await page.evaluate(async ({ targetAvatar }) => {
        const { getContext } = await globalThis.__emberDeskTest.load('st-context');
        const context = getContext();
        const perfHooks = globalThis.__emberDeskPerf;
        if (!context) {
            throw new Error('Workspace context is unavailable on the app page.');
        }
        if (!perfHooks) {
            throw new Error('EmberDesk perf hooks are unavailable on the app page.');
        }

        const targetCharacter = Array.isArray(context.characters)
            ? context.characters.find(item => item?.avatar === targetAvatar)
            : null;
        if (!targetCharacter) {
            throw new Error(`Character ${targetAvatar} not found in the active character list.`);
        }

        const accountStorage = context.accountStorage;
        accountStorage?.setItem?.('Characters_PerPage', '1000');

        const pageLoadedEvents = [];
        const pageLoadedListener = () => {
            pageLoadedEvents.push(performance.now());
        };
        context.eventSource.on(context.eventTypes.CHARACTER_PAGE_LOADED, pageLoadedListener);

        perfHooks.interactionTrace = {
            metrics: {
                preDeleteChatLookupMs: null,
                deleteRequestMs: null,
                characterPrintMs: null,
                deleteFlowMs: null,
                removeCharacterFromUIMs: null,
            },
        };

        const deleteCharacter = perfHooks.deleteCharacter;
        if (typeof deleteCharacter !== 'function') {
            throw new Error('deleteCharacter is unavailable on globalThis.');
        }

        const characterCountBefore = Array.isArray(context.characters) ? context.characters.length : 0;
        const startedAt = performance.now();

        try {
            const deleted = await deleteCharacter(targetAvatar, { deleteChats: true });
            if (!deleted) {
                throw new Error(`deleteCharacter(${targetAvatar}) returned false.`);
            }
        } finally {
            context.eventSource.removeListener(context.eventTypes.CHARACTER_PAGE_LOADED, pageLoadedListener);
        }

        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

        const browserMs = performance.now() - startedAt;
        const traceMetrics = perfHooks.interactionTrace?.metrics ?? {};
        const listElement = document.querySelector('#rm_print_characters_block');
        const renderedCharacterCount = listElement ? listElement.querySelectorAll('.character_select').length : 0;
        const lastCharacterPageLoadedAt = pageLoadedEvents.length ? pageLoadedEvents[pageLoadedEvents.length - 1] : null;
        perfHooks.interactionTrace = null;

        return {
            browserMs,
            path: null,
            serverTiming: null,
            payload: {
                deletedAvatar: targetAvatar,
                characterCountBefore,
                characterCountAfter: Array.isArray(context.characters) ? context.characters.length : 0,
                renderedCharacterCount,
                metrics: {
                    deleteFlowMs: traceMetrics.deleteFlowMs ?? browserMs,
                    deleteRequestMs: traceMetrics.deleteRequestMs,
                    preDeleteChatLookupMs: traceMetrics.preDeleteChatLookupMs,
                    characterPrintMs: traceMetrics.characterPrintMs,
                    removeCharacterFromUIMs: traceMetrics.removeCharacterFromUIMs,
                    characterPageLoadedLagMs: lastCharacterPageLoadedAt === null
                        ? null
                        : lastCharacterPageLoadedAt - startedAt,
                },
            },
        };
    }, { targetAvatar: avatar });
}
