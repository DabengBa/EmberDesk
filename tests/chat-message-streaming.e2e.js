import { createServer } from 'node:http';

import { createIsolatedServerTest, expect } from './helpers/isolated-e2e-server.js';

import { testSetup } from './frontend/frontent-test-utils.js';

const characterName = 'Dev Character 001';
const seededChatName = 'Dev Character 001 Session 01';
const reactMainChatMessageListEnabled = true;
const generationFailureNotice = /^(?:Generation failed\. You can retry by sending a new message or keep chatting\.|生成失败。你可以重新发送一条消息重试，或继续聊天。)$/;
const mobileViewports = [
    { name: 'narrow phone', width: 390, height: 844 },
    { name: 'wide mobile', width: 768, height: 1024 },
];

const test = createIsolatedServerTest({ scope: 'worker' }).extend({
    seedProfile: 'small',
    openAiModel: async ({ page }, use) => {
        const requests = [];
        let model;
        let originalSettings;

        try {
            await use(async ({ content, streamOpenAi = true, keepOpen = false, finishAfter } = {}) => {
                model = createServer(async (request, response) => {
                    if (request.method === 'GET' && request.url === '/v1/models') {
                        response.writeHead(200, { 'Content-Type': 'application/json' });
                        response.end(JSON.stringify({ data: [{ id: 'gpt-4o-mini' }] }));
                        return;
                    }
                    if (request.method !== 'POST' || request.url !== '/v1/chat/completions') {
                        response.writeHead(404).end();
                        return;
                    }
                    let body = '';
                    for await (const chunk of request) body += chunk;
                    const data = JSON.parse(body);
                    requests.push(data);
                    if (!data.stream) {
                        response.writeHead(200, { 'Content-Type': 'application/json' });
                        response.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content } }] }));
                        return;
                    }
                    response.writeHead(200, { 'Content-Type': 'text/event-stream' });
                    response.write(`data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`);
                    if (!keepOpen) {
                        await finishAfter;
                        response.end('data: [DONE]\n\n');
                    }
                });
                await new Promise(resolve => model.listen(0, '127.0.0.1', resolve));
                const endpoint = `http://127.0.0.1:${model.address().port}/v1`;
                originalSettings = await page.evaluate(async ({ modelEndpoint, streamEnabled }) => {
                    const { getContext } = await window.__emberDeskTest.load('st-context');
                    const context = getContext();
                    const original = {
                        chatCompletionSource: context.chatCompletionSettings.chat_completion_source,
                        model: context.chatCompletionSettings.openai_model,
                        customUrl: context.chatCompletionSettings.custom_url,
                        streamOpenAi: context.chatCompletionSettings.stream_openai,
                        replyPipeline: context.chatCompletionSettings.reply_pipeline,
                        memoryEnabled: context.chatCompletionSettings.chat_memory_enabled,
                        fallbackProviderModel: context.chatCompletionSettings.fallback_provider_model,
                    };
                    context.chatCompletionSettings.chat_completion_source = 'openai';
                    context.chatCompletionSettings.openai_model = 'gpt-4o-mini';
                    context.chatCompletionSettings.custom_url = modelEndpoint;
                    context.chatCompletionSettings.stream_openai = streamEnabled;
                    context.chatCompletionSettings.fallback_provider_model = '';
                    context.chatCompletionSettings.reply_pipeline = { enabled: false };
                    context.chatCompletionSettings.chat_memory_enabled = false;
                    return original;
                }, { modelEndpoint: endpoint, streamEnabled: streamOpenAi });
                await enableOpenAiStreaming(page, { streamOpenAi });
                await page.evaluate(async () => {
                    const { saveSettings } = await window.__emberDeskTest.load('settings-runtime');
                    await saveSettings(0, { strict: true });
                });
                return requests;
            });
        } finally {
            if (originalSettings) {
                await page.evaluate(async original => {
                    const { getContext } = await window.__emberDeskTest.load('st-context');
                    const { saveSettings } = await window.__emberDeskTest.load('settings-runtime');
                    Object.assign(getContext().chatCompletionSettings, {
                        chat_completion_source: original.chatCompletionSource,
                        openai_model: original.model,
                        custom_url: original.customUrl,
                        stream_openai: original.streamOpenAi,
                        fallback_provider_model: original.fallbackProviderModel,
                        reply_pipeline: original.replyPipeline,
                        chat_memory_enabled: original.memoryEnabled,
                    });
                    await saveSettings(0, { strict: true });
                }, originalSettings).catch(() => {});
            }
            if (model) {
                model.closeAllConnections();
                await new Promise(resolve => model.close(resolve));
            }
        }
    },
});

async function selectCharacterByName(page, name, chatName = seededChatName) {
    await expect.poll(() => page.evaluate(async characterNameToSelect => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        return getContext().characters.some(character => character?.name === characterNameToSelect);
    }, name)).toBe(true);
    await expect.poll(() => page.evaluate(async characterNameToSelect => {
        const [{ getContext }, charactersModule] = await Promise.all([
            window.__emberDeskTest.load('st-context'),
            window.__emberDeskTest.load('characters'),
        ]);
        const context = getContext();
        const targetCharacterId = context.characters.findIndex(character => character?.name === characterNameToSelect);
        if (targetCharacterId < 0) return false;
        if (String(charactersModule.this_chid) === String(targetCharacterId)) return true;
        await context.selectCharacterById(targetCharacterId);
        return String(charactersModule.this_chid) === String(targetCharacterId);
    }, name)).toBe(true);
    if (chatName) {
        await page.evaluate(async (nextChatName) => {
            const { getContext } = await window.__emberDeskTest.load('st-context');
            const context = getContext();
            await context.openCharacterChat(nextChatName);
        }, chatName);
    }
    await expect.poll(() => page.evaluate(async ({ characterNameToSelect, nextChatName }) => {
        const [{ getContext }, { getComposerSnapshot }, charactersModule] = await Promise.all([
            window.__emberDeskTest.load('st-context'),
            window.__emberDeskTest.load('foundation'),
            window.__emberDeskTest.load('characters'),
        ]);
        const context = getContext();
        const this_chid = charactersModule.this_chid;
        const targetCharacterId = context.characters.findIndex(character => character?.name === characterNameToSelect);
        const avatar = targetCharacterId >= 0 ? context.characters[targetCharacterId].avatar : null;
        const chatId = typeof context.getCurrentChatId === 'function' ? context.getCurrentChatId() : undefined;
        const selectedCharacterReady = targetCharacterId >= 0 && String(this_chid) === String(targetCharacterId);
        const requestedChatReady = !nextChatName || chatId === nextChatName;
        const expectedKey = selectedCharacterReady && chatId
            ? JSON.stringify([avatar == null ? null : String(avatar), chatId])
            : null;
        return selectedCharacterReady
            && requestedChatReady
            && Boolean(expectedKey)
            && getComposerSnapshot().contextKey === expectedKey;
    }, { characterNameToSelect: name, nextChatName: chatName })).toBe(true);
}

async function selectCharacterInFreshChat(page, name) {
    // Keep the selected character's current chat until doNewChat replaces it.
    await selectCharacterByName(page, name, null);
    await page.evaluate(async () => {
        const script1 = await window.__emberDeskTest.load('chat-session-runtime');
        const script2 = await window.__emberDeskTest.load('foundation');
        await script1.doNewChat({ deleteCurrentChat: false });
        await script2.eventSource.emit(script2.event_types.CHAT_LOADED, { detail: { source: 'e2e-fresh-chat' } });
    });
    const greetingDialog = page.getByTestId('main-chat-greeting-picker').locator('dialog[open]');
    if (await greetingDialog.isVisible()) {
        await greetingDialog.getByRole('button', { name: '取消并关闭' }).click();
    }
    await resetStreamingTestGlobals(page);
}

async function resetStreamingTestGlobals(page) {
    await page.evaluate(() => {
        window.__emberdeskStreamingGeneration = null;
        window.__emberdeskStreamingGenerationResult = null;
        window.__emberdeskStreamingGenerationError = null;
        window.__emberdeskStreamingRequests = [];
        window.__emberdeskStreamingAbortCount = 0;
        window.__emberdeskStreamingMessageEvents = [];
        window.__emberdeskStreamingRenderedEvents = [];
        window.__emberdeskStreamingRecoveryStatuses = [];
    });
}

async function installStreamingFetchStub(page, { chunks, delayMs = 40, keepOpenAfterChunks = false, failAfterChunks = false }) {
    const responses = [{ chunks, delayMs, keepOpenAfterChunks, failAfterChunks }];
    await installStreamingFetchSequenceStub(page, { responses });
}

async function installStreamingFetchSequenceStub(page, { responses }) {
    await page.evaluate(({ streamResponses }) => {
        window.__emberdeskStreamingGeneration = null;
        window.__emberdeskStreamingGenerationResult = null;
        window.__emberdeskStreamingGenerationError = null;
        window.__emberdeskStreamingRequests = [];
        window.__emberdeskStreamingAbortCount = 0;
        window.__emberdeskStreamingOriginalFetch ??= window.fetch.bind(window);

        window.fetch = async (input, init = {}) => {
            const url = typeof input === 'string' ? input : input.url;
            if (!String(url).endsWith('/api/backends/chat-completions/generate')) {
                return window.__emberdeskStreamingOriginalFetch(input, init);
            }

            window.__emberdeskStreamingRequests.push(JSON.parse(String(init.body ?? '{}')));
            const responseConfig = streamResponses[Math.min(window.__emberdeskStreamingRequests.length - 1, streamResponses.length - 1)] ?? {};
            if (responseConfig.status) {
                return new Response(JSON.stringify({ error: { message: 'provider network failure' } }), { status: responseConfig.status, headers: { 'Content-Type': 'application/json' } });
            }
            const streamChunks = responseConfig.chunks ?? [];
            const streamDelayMs = responseConfig.delayMs ?? 40;
            const keepStreamOpen = Boolean(responseConfig.keepOpenAfterChunks);
            const shouldFailAfterChunks = Boolean(responseConfig.failAfterChunks);

            const encoder = new TextEncoder();
            const body = new ReadableStream({
                async start(controller) {
                    const abort = () => {
                        window.__emberdeskStreamingAbortCount += 1;
                        try {
                            controller.error(new DOMException('Aborted', 'AbortError'));
                        } catch {
                            // The stream may already be closed.
                        }
                    };

                    init.signal?.addEventListener('abort', abort, { once: true });

                    try {
                        for (const chunk of streamChunks) {
                            if (init.signal?.aborted) {
                                abort();
                                return;
                            }
                            controller.enqueue(encoder.encode(`data: ${JSON.stringify({
                                choices: [{
                                    index: 0,
                                    delta: typeof chunk === 'string' ? { content: chunk } : chunk,
                                    finish_reason: null,
                                }],
                            })}\n\n`));
                            await new Promise(resolve => setTimeout(resolve, streamDelayMs));
                        }

                        if (shouldFailAfterChunks) {
                            throw new Error('Deterministic provider failure');
                        }

                        if (keepStreamOpen) {
                            await new Promise(resolve => {
                                if (init.signal?.aborted) {
                                    resolve();
                                    return;
                                }
                                init.signal?.addEventListener('abort', resolve, { once: true });
                            });
                            return;
                        }

                        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
                        controller.close();
                    } finally {
                        init.signal?.removeEventListener('abort', abort);
                    }
                },
            });

            return new Response(body, {
                status: 200,
                headers: { 'Content-Type': 'text/event-stream' },
            });
        };
    }, { streamResponses: responses });
}

async function installNonStreamingFetchStub(page, { content, delayMs = 200 }) {
    await page.evaluate(({ responseContent, responseDelayMs }) => {
        window.__emberdeskStreamingGeneration = null;
        window.__emberdeskStreamingGenerationResult = null;
        window.__emberdeskStreamingGenerationError = null;
        window.__emberdeskStreamingRequests = [];
        window.__emberdeskStreamingAbortCount = 0;
        window.__emberdeskNonStreamingAborted = false;
        window.__emberdeskStreamingOriginalFetch ??= window.fetch.bind(window);

        window.fetch = async (input, init = {}) => {
            const url = typeof input === 'string' ? input : input.url;
            if (!String(url).endsWith('/api/backends/chat-completions/generate')) {
                return window.__emberdeskStreamingOriginalFetch(input, init);
            }

            window.__emberdeskStreamingRequests.push(JSON.parse(String(init.body ?? '{}')));

            return await new Promise((resolve, reject) => {
                let settled = false;
                const finish = (callback) => {
                    if (settled) {
                        return;
                    }
                    settled = true;
                    init.signal?.removeEventListener('abort', abort);
                    callback();
                };
                const abort = () => finish(() => {
                    window.__emberdeskStreamingAbortCount += 1;
                    window.__emberdeskNonStreamingAborted = true;
                    reject(new DOMException('Aborted', 'AbortError'));
                });
                const timer = window.setTimeout(() => finish(() => {
                    resolve(new Response(JSON.stringify({
                        choices: [{ message: { content: responseContent } }],
                    }), {
                        status: 200,
                        headers: { 'Content-Type': 'application/json' },
                    }));
                }), responseDelayMs);

                init.signal?.addEventListener('abort', abort, { once: true });
                if (init.signal?.aborted) {
                    window.clearTimeout(timer);
                    abort();
                }
            });
        };
    }, { responseContent: content, responseDelayMs: delayMs });
}

async function enableOpenAiStreaming(page, { chatCompletionSource = 'openai', streamOpenAi = true } = {}) {
    await page.evaluate(async ({ source, streamEnabled }) => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const context = getContext();
        context.powerUserSettings.stream_fade_in = false;
        context.powerUserSettings.streaming_fps = 60;
        context.chatCompletionSettings.chat_completion_source = source;
        context.chatCompletionSettings.openai_model = 'gpt-4o-mini';
        context.chatCompletionSettings.stream_openai = streamEnabled;
        context.chatCompletionSettings.fallback_provider_model = '';
        context.chatCompletionSettings.n = 1;
        context.chatCompletionSettings.send_if_empty = '';
    }, { source: chatCompletionSource, streamEnabled: streamOpenAi });
    await page.evaluate(() => {
        // Keep the browser-side import promise reachable while Playwright polls its result.
        window.__enableOpenAiStreaming = { status: 'pending' };
        window.__enableOpenAiStreaming.promise = Promise.all([
            window.__emberDeskTest.load('settings-runtime'),
            window.__emberDeskTest.load('generation-runtime'),
        ]).then(([settings, generation]) => {
            settings.changeMainAPI('openai');
            settings.setOnlineStatus('Valid');
            generation.activateSendButtons();
            window.__enableOpenAiStreaming.status = 'done';
        }).catch(error => {
            window.__enableOpenAiStreaming.status = `error: ${error?.stack ?? error}`;
        });
    });
    await expect.poll(() => page.evaluate(() => window.__enableOpenAiStreaming.status)).toBe('done');
}

async function enableFallbackProvider(page) {
    await page.evaluate(async () => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const context = getContext();
        // Four-field contract: a non-empty fallback model enables fallback and
        // the attempt reuses the primary URL and API key.
        context.chatCompletionSettings.fallback_provider_model = 'fallback-model';
    });
}

async function startGeneration(page, prompt) {
    await page.locator('#send_textarea').fill(prompt);
    await page.evaluate(async () => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const context = getContext();
        window.__emberdeskStreamingGeneration = context.generate('normal', { automatic_trigger: false })
            .then(result => {
                window.__emberdeskStreamingGenerationResult = String(result ?? '');
                return result;
            })
            .catch(error => {
                window.__emberdeskStreamingGenerationError = String(error?.message ?? error);
                throw error;
            });
    });
}

async function startQuietPromptGeneration(page, options = {}) {
    await page.evaluate(async (payload) => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const context = getContext();
        window.__emberdeskStreamingGeneration = context.generateQuietPrompt(payload)
            .then(result => {
                window.__emberdeskStreamingGenerationResult = String(result ?? '');
                return result;
            })
            .catch(error => {
                window.__emberdeskStreamingGenerationError = String(error?.message ?? error);
                throw error;
            });
    }, options);
}


async function triggerStopGeneration(page, { throughDom = false } = {}) {
    if (throughDom) {
        return page.evaluate(() => {
            const stopButton = document.getElementById('mes_stop');
            if (!(stopButton instanceof HTMLElement)) {
                return false;
            }
            stopButton.click();
            return true;
        });
    }

    return page.evaluate(async () => {
        const script = await window.__emberDeskTest.load('generation-runtime');
        return script.stopGeneration();
    });
}

async function waitForGeneration(page, { allowAbort = false, allowFailure = false } = {}) {
    await page.evaluate(async ({ acceptAbort, acceptFailure }) => {
        try {
            await window.__emberdeskStreamingGeneration;
        } catch (error) {
            const message = String(error?.message ?? error);
            const acceptedAbort = acceptAbort && message.includes('Generation was aborted');
            const acceptedFailure = acceptFailure && (
                message.includes('stream connection closed before completion')
                || message.includes('empty reply')
            );
            if (!acceptedAbort && !acceptedFailure) {
                throw error;
            }
        }
    }, { acceptAbort: allowAbort, acceptFailure: allowFailure });

    await expect.poll(async () => page.evaluate(async () => (await window.__emberDeskTest.load('st-context')).getContext().streamingProcessor === null)).toBe(true);
}

async function waitForVisibleSendButtonGeneration(page, finish = () => {}) {
    await expect.poll(() => page.evaluate(() => document.body.hasAttribute('data-workspace-generation-running'))).toBe(true);
    finish();
    await expect.poll(() => page.evaluate(() => document.body.hasAttribute('data-workspace-generation-running'))).toBe(false);
}

async function getLastVisibleMessageId(page) {
    const lastMessageId = await page.locator('#chat .mes[mesid]').last().getAttribute('mesid');
    return Number(lastMessageId ?? '-1');
}

function userMessageIdForGeneration(lastVisibleMessageIdBeforeGeneration) {
    return lastVisibleMessageIdBeforeGeneration + 1;
}

function assistantMessageIdForGeneration(lastVisibleMessageIdBeforeGeneration) {
    return lastVisibleMessageIdBeforeGeneration + 2;
}

function userRowForGeneration(page, lastVisibleMessageIdBeforeGeneration) {
    return page.locator(
        `#chat .mes[is_user="true"][mesid="${userMessageIdForGeneration(lastVisibleMessageIdBeforeGeneration)}"]`,
    );
}


async function installMessageEventCounters(page) {
    await page.evaluate(async () => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const script = await window.__emberDeskTest.load('foundation');
        const context = getContext();
        window.__emberdeskStreamingMessageEvents = [];
        window.__emberdeskStreamingRenderedEvents = [];
        context.eventSource.on(script.event_types.MESSAGE_RECEIVED, (messageId, type) => {
            window.__emberdeskStreamingMessageEvents.push({ messageId, type });
        });
        context.eventSource.on(script.event_types.CHARACTER_MESSAGE_RENDERED, (messageId, type) => {
            window.__emberdeskStreamingRenderedEvents.push({ messageId, type });
        });
    });
}

async function installRecoveryStatusRecorder(page) {
    await page.evaluate(() => {
        window.__emberdeskStreamingRecoveryStatuses = [];
        const recordStatuses = () => {
            for (const element of document.querySelectorAll('.generation_auto_recovery_status')) {
                const text = String(element.textContent ?? '').trim();
                if (text && !window.__emberdeskStreamingRecoveryStatuses.some(status => status.text === text)) {
                    const style = getComputedStyle(element);
                    const spinner = element.querySelector('.fa-circle-notch');
                    const spinnerStyle = spinner ? getComputedStyle(spinner) : null;
                    window.__emberdeskStreamingRecoveryStatuses.push({
                        text,
                        entranceAnimated: style.animationName !== 'none'
                            && style.animationDuration !== '0s'
                            && style.animationFillMode === 'both'
                            && element.getAnimations().some(animation => Number(animation.effect?.getComputedTiming().duration) > 0),
                        spinnerAnimated: Boolean(spinnerStyle
                            && spinnerStyle.animationName !== 'none'
                            && spinnerStyle.animationIterationCount === 'infinite'),
                    });
                }
            }
        };
        window.__emberdeskStreamingRecoveryStatusObserver?.disconnect?.();
        window.__emberdeskStreamingRecoveryStatusObserver = new MutationObserver(recordStatuses);
        window.__emberdeskStreamingRecoveryStatusObserver.observe(document.querySelector('#chat'), {
            childList: true,
            subtree: true,
            characterData: true,
        });
        recordStatuses();
    });
}

function assistantRowForGeneration(page, lastVisibleMessageIdBeforeGeneration) {
    return page.locator(
        `#chat .mes[is_user="false"][is_system="false"][mesid="${assistantMessageIdForGeneration(lastVisibleMessageIdBeforeGeneration)}"]`,
    );
}

async function expectReachableControlGeometry(page, selector, label) {
    const geometry = await page.locator(selector).evaluate(element => {
        const rect = element.getBoundingClientRect();
        return {
            width: rect.width,
            height: rect.height,
            bodyScrollWidth: document.documentElement.scrollWidth,
            viewportWidth: window.innerWidth,
        };
    });

    expect(geometry.bodyScrollWidth, `${label} horizontal overflow`).toBeLessThanOrEqual(geometry.viewportWidth + 1);
    expect(geometry.width, `${label} width`).toBeGreaterThanOrEqual(24);
    expect(geometry.height, `${label} height`).toBeGreaterThanOrEqual(24);
}

async function expectMainChatStreamingTransportState(page, expectations = {}) {
    if (!reactMainChatMessageListEnabled) {
        return;
    }

    const chat = page.locator('#chat');
    await expect(chat).toHaveCount(1);

    if (expectations.phase !== undefined) {
        const phases = Array.isArray(expectations.phase) ? expectations.phase : [expectations.phase];
        await expect.poll(async () => (
            await chat.getAttribute('data-main-chat-streaming-transport-phase')
        ) ?? '').toMatch(createExactValuePattern(phases));
    }

    if (expectations.tokenCountAtLeast !== undefined) {
        await expect.poll(async () => {
            const value = await chat.getAttribute('data-main-chat-streaming-transport-tokens');
            return Number(value ?? '-1');
        }).toBeGreaterThanOrEqual(expectations.tokenCountAtLeast);
    }

    if (expectations.generationPhase !== undefined) {
        const phases = Array.isArray(expectations.generationPhase) ? expectations.generationPhase : [expectations.generationPhase];
        await expect.poll(async () => (
            await chat.getAttribute('data-main-chat-generation-control-phase')
        ) ?? '').toMatch(createExactValuePattern(phases));
    }

    if (expectations.expectFallback !== undefined || expectations.messageId !== undefined) {
        if (expectations.messageId !== undefined) {
            await expect(chat).toHaveAttribute(
                'data-main-chat-streaming-transport-message-id',
                expectations.messageId === null ? '' : String(expectations.messageId),
            );
        }

        if (expectations.expectFallback !== undefined) {
            await expect(chat).toHaveAttribute('data-main-chat-streaming-transport-fallback', expectations.expectFallback ? 'true' : 'false');
        }
    }
}

async function expectMainChatTransportMarkersRetired(page) {
    if (!reactMainChatMessageListEnabled) {
        return;
    }

    const chat = page.locator('#chat');
    await expect(chat).toHaveCount(1);
    await expect(chat).not.toHaveAttribute('data-main-chat-visible-transport-owner', /.+/);
    await expect(chat).not.toHaveAttribute('data-main-chat-visible-transport-status', /.+/);
}

async function expectMainChatQuietTransportMarkersRetired(page) {
    if (!reactMainChatMessageListEnabled) {
        return;
    }

    const chat = page.locator('#chat');
    await expect(chat).toHaveCount(1);
    await expect(chat).not.toHaveAttribute('data-main-chat-quiet-transport-owner', /.+/);
    await expect(chat).not.toHaveAttribute('data-main-chat-quiet-transport-status', /.+/);
}

function createExactValuePattern(values) {
    return new RegExp(`^(?:${values.map(value => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})$`);
}

async function expectMainChatStreamingRendererStaysOnSameReactRow(page, messageId) {
    const row = page.locator(`#chat .mes[mesid="${messageId}"]`);
    await expect(row).toHaveCount(1);
    // React sole-owns the streaming/finalized row; must not remount as a second owner.
    await expect(row).toHaveAttribute('data-main-chat-message-row-owner', 'react');
    await expect(row).toHaveAttribute('data-main-chat-message-row', String(messageId));
    await expect(row).toHaveAttribute('data-main-chat-message-row-state', /^(?:streaming|finalized)$/);
}

async function expectMainChatComposerState(page, expectations = {}) {
    if (!reactMainChatMessageListEnabled) {
        return;
    }

    const chat = page.locator('#chat');
    await expect(chat).toHaveCount(1);

    if (expectations.length !== undefined) {
        await expect(chat).toHaveAttribute('data-main-chat-composer-length', String(expectations.length));
    }

    if (expectations.empty !== undefined) {
        await expect(chat).toHaveAttribute('data-main-chat-composer-empty', expectations.empty ? 'true' : 'false');
    }

    if (expectations.canSubmit !== undefined) {
        await expect(chat).toHaveAttribute('data-main-chat-composer-can-submit', expectations.canSubmit ? 'true' : 'false');
    }

    if (expectations.focused !== undefined) {
        await expect(chat).toHaveAttribute('data-main-chat-composer-focused', expectations.focused ? 'true' : 'false');
    }

    if (expectations.disabled !== undefined) {
        await expect(chat).toHaveAttribute('data-main-chat-composer-disabled', expectations.disabled ? 'true' : 'false');
    }

    if (expectations.generating !== undefined) {
        await expect(chat).toHaveAttribute('data-main-chat-composer-generating', expectations.generating ? 'true' : 'false');
    }

    if (expectations.context !== undefined) {
        await expect(chat).toHaveAttribute('data-main-chat-composer-context', expectations.context);
    }
}

async function expectMainChatComposerVisibleOwner(page, expectedOwned) {
    const sendForm = page.locator('#send_form');
    const nonQrFormItems = page.locator('#nonQRFormItems');

    await expect(sendForm).toHaveCount(1);
    await expect(nonQrFormItems).toHaveCount(1);

    if (!reactMainChatMessageListEnabled || !expectedOwned) {
        await expect(sendForm).not.toHaveAttribute('data-main-chat-composer-owner', 'react');
        await expect(nonQrFormItems).not.toHaveAttribute('data-main-chat-composer-owner', 'react');
        return;
    }

    await expect(sendForm).toHaveAttribute('data-main-chat-composer-owner', 'react');
    await expect(nonQrFormItems).toHaveAttribute('data-main-chat-composer-owner', 'react');
    await expect(page.locator('#send_textarea')).toHaveCount(1);
    await expect(page.locator('#send_but')).toHaveCount(1);
}


test('a failed settings panel request can retry without blocking chat generation', async ({ page }) => {
    await testSetup.awaitST({ page });
    await selectCharacterInFreshChat(page, characterName);
    await enableOpenAiStreaming(page);
    await installStreamingFetchStub(page, { chunks: ['Chat works ', 'while settings are unavailable.'] });

    let failPanel = true;
    await page.route('**/api/settings/get', route => failPanel
        ? route.fulfill({ status: 503, body: 'unavailable' })
        : route.continue());
    const settings = page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: /设置|Settings/i });
    await settings.click();
    const retry = page.locator('#SettingsPanel').getByRole('button', { name: /Reload settings|重新加载设置/ });
    await expect(retry).toBeVisible();
    await expect(page.locator('#workspace-startup')).toHaveCount(0);
    await expect(page.locator('#send_textarea')).toBeEditable();
    await startGeneration(page, 'Reply while settings cannot load.');
    await waitForGeneration(page);
    await expect(page.locator('#chat')).toContainText('Chat works while settings are unavailable.');
    await expect(retry).toBeVisible();

    failPanel = false;
    const settingsLoaded = page.waitForResponse(response => response.url().endsWith('/api/settings/get') && response.ok());
    await retry.click();
    await settingsLoaded;
    await expect(retry).toHaveCount(0);

});

test.describe('chat message streaming', () => {

    test('stop during prompt assembly restores the composer before any provider request', async ({ page }) => {
        await testSetup.awaitST({ page });
        await selectCharacterInFreshChat(page, characterName);
        await enableOpenAiStreaming(page);
        await installStreamingFetchStub(page, { chunks: ['must not send'] });
        await page.evaluate(async () => {
            const { eventSource, event_types } = await window.__emberDeskTest.load('foundation');
            window.__earlyStopEntered = false;
            window.__earlyStopListener = async () => {
                window.__earlyStopEntered = true;
                await new Promise(resolve => { window.__earlyStopRelease = resolve; });
            };
            eventSource.on(event_types.GENERATE_AFTER_DATA, window.__earlyStopListener);
        });
        await startGeneration(page, 'Stop before provider dispatch.');
        await expect.poll(() => page.evaluate(() => window.__earlyStopEntered)).toBe(true);
        await expect(page.locator('body')).toHaveAttribute('data-generating', 'true');
        await expect(page.locator('#mes_stop')).toBeVisible();
        await triggerStopGeneration(page, { throughDom: true });
        await page.evaluate(async () => {
            const { eventSource, event_types } = await window.__emberDeskTest.load('foundation');
            eventSource.removeListener(event_types.GENERATE_AFTER_DATA, window.__earlyStopListener);
            window.__earlyStopRelease();
        });
        await waitForGeneration(page, { allowAbort: true });
        expect(await page.evaluate(() => window.__emberdeskStreamingRequests.length)).toBe(0);
        await expect(page.locator('#mes_stop')).toBeHidden();
        await expect(page.locator('body')).not.toHaveAttribute('data-generating', 'true');
        await page.locator('#send_textarea').fill('Follow-up after early stop.');
        await expect(page.locator('#send_textarea')).toHaveValue('Follow-up after early stop.');
    });

    test('stopped generation cannot consume a later World Info activation', async ({ page }) => {
        await testSetup.awaitST({ page });
        await selectCharacterInFreshChat(page, characterName);
        await enableOpenAiStreaming(page);
        await installStreamingFetchStub(page, { chunks: ['must not send'] });
        await page.evaluate(async () => {
            const state = await window.__emberDeskTest.load('world-info-state');
            const scanner = await window.__emberDeskTest.load('world-info-service');
            const { eventSource, event_types } = await window.__emberDeskTest.load('foundation');
            const book = 'attempt28-world-scan';
            state.setSelectedWorldInfo([book]);
            state.worldInfoCache.set(book, { entries: { 1: { uid: 1, order: 1, content: 'matched', key: ['race'], position: 0 } } });
            window.__worldScanEntered = false;
            window.__worldActivationPublished = false;
            window.__worldScanRelease = null;
            window.__worldScanListener = async () => {
                window.__worldScanEntered = true;
                await new Promise(resolve => { window.__worldScanRelease = resolve; });
            };
            window.__worldActivationListener = () => { window.__worldActivationPublished = true; };
            eventSource.on(event_types.WORLDINFO_SCAN_DONE, window.__worldScanListener);
            eventSource.on(event_types.WORLD_INFO_ACTIVATED, window.__worldActivationListener);
            window.__worldScanner = scanner;
        });
        await startGeneration(page, 'race');
        await expect.poll(() => page.evaluate(() => window.__worldScanEntered)).toBe(true);
        await page.evaluate(async () => {
            const script = await window.__emberDeskTest.load('generation-runtime');
            script.stopGeneration();
            window.__worldScanner.WorldInfoBuffer.externalActivations.set('new.2', { uid: 2, world: 'new' });
            window.__worldScanRelease();
        });
        await waitForGeneration(page, { allowAbort: true });
        const outcome = await page.evaluate(async () => {
            const { eventSource, event_types } = await window.__emberDeskTest.load('foundation');
            const state = await window.__emberDeskTest.load('world-info-state');
            eventSource.removeListener(event_types.WORLDINFO_SCAN_DONE, window.__worldScanListener);
            eventSource.removeListener(event_types.WORLD_INFO_ACTIVATED, window.__worldActivationListener);
            state.setSelectedWorldInfo([]);
            const preserved = window.__worldScanner.WorldInfoBuffer.externalActivations.has('new.2');
            window.__worldScanner.WorldInfoBuffer.externalActivations.delete('new.2');
            return { preserved, published: window.__worldActivationPublished, requests: window.__emberdeskStreamingRequests.length };
        });
        expect(outcome).toEqual({ preserved: true, published: false, requests: 0 });
    });

    test('streams partial content into a stable message row and finalizes it', async ({ page }) => {
        await testSetup.awaitST({ page });
        await selectCharacterInFreshChat(page, characterName);
        await enableOpenAiStreaming(page);
        await installStreamingFetchStub(page, {
            chunks: ['Streaming ', 'proof ', 'complete.'],
            delayMs: 120,
        });

        const lastVisibleMessageIdBeforeGeneration = await getLastVisibleMessageId(page);
        await startGeneration(page, 'Start a deterministic streaming proof.');

        const streamingRow = assistantRowForGeneration(page, lastVisibleMessageIdBeforeGeneration);
        await expect(streamingRow.locator('.mes_text')).toContainText('Streaming');
        const messageId = await streamingRow.getAttribute('mesid');
        await expectMainChatStreamingRendererStaysOnSameReactRow(page, Number(messageId));
        await expectMainChatStreamingTransportState(page, {
            tokenCountAtLeast: 1,
            messageId: Number(messageId),
            expectFallback: false,
        });
        await expectMainChatTransportMarkersRetired(page);

        await expect(streamingRow.locator('.mes_text')).toContainText('Streaming proof complete.');
        await waitForGeneration(page);
        await expectMainChatStreamingTransportState(page, {
            phase: 'completed',
            generationPhase: ['completed', 'idle'],
            tokenCountAtLeast: 1,
            messageId: Number(messageId),
            expectFallback: false,
        });
        await expect(page.locator(`#chat .mes[mesid="${messageId}"]`)).toHaveCount(1);
        await expect(page.locator(`#chat .mes[mesid="${messageId}"]`).getByRole('button', { name: '消息操作' })).toBeVisible();
        await expect(page.getByRole('button', { name: '中止请求' })).toBeHidden();
        await expectMainChatTransportMarkersRetired(page);

        const request = await page.evaluate(() => window.__emberdeskStreamingRequests.at(-1));
        expect(request.stream).toBe(true);
        expect(request.chat_completion_source).toBe('openai');
    });

    test('streams through an OpenAI-compatible custom endpoint', async ({ page }) => {
        await testSetup.awaitST({ page });
        await selectCharacterInFreshChat(page, characterName);
        await enableOpenAiStreaming(page);
        await page.evaluate(async () => {
            const { getContext } = await window.__emberDeskTest.load('st-context');
            const settings = getContext().chatCompletionSettings;
            settings.custom_url = 'https://compatible.example/v1';
            settings.openai_model = 'compatible-model';
        });
        await installStreamingFetchStub(page, { chunks: ['Compatible endpoint reply.'] });
        const previousId = await getLastVisibleMessageId(page);
        await startGeneration(page, 'Use the compatible endpoint.');
        await expect(assistantRowForGeneration(page, previousId).locator('.mes_text')).toContainText('Compatible endpoint reply.');
        await waitForGeneration(page);
        const request = await page.evaluate(() => window.__emberdeskStreamingRequests.at(-1));
        expect(request.chat_completion_source).toBe('openai');
        expect(request.custom_url).toBe('https://compatible.example/v1');
        expect(request.model).toBe('compatible-model');
    });

    test('stop restores controls without duplicating the streaming row', async ({ page }) => {
        await testSetup.awaitST({ page });
        await selectCharacterInFreshChat(page, characterName);
        await enableOpenAiStreaming(page);
        await installMessageEventCounters(page);
        await installStreamingFetchStub(page, {
            chunks: ['Partial stop proof.'],
            delayMs: 120,
            keepOpenAfterChunks: true,
        });

        const lastVisibleMessageIdBeforeGeneration = await getLastVisibleMessageId(page);
        await startGeneration(page, 'Start a deterministic streaming stop proof.');

        const streamingRow = assistantRowForGeneration(page, lastVisibleMessageIdBeforeGeneration);
        await expect(streamingRow.locator('.mes_text')).toBeVisible();
        const messageId = await streamingRow.getAttribute('mesid');
        const textBeforeStop = await streamingRow.locator('.mes_text').textContent();
        expect(String(textBeforeStop ?? '').trim().length).toBeGreaterThan(0);
        await expect.poll(async () => page.evaluate(async () => (await window.__emberDeskTest.load('st-context')).getContext().streamingProcessor?.observedTokenCount ?? 0))
            .toBeGreaterThanOrEqual(1);
        await expectMainChatStreamingTransportState(page, {
            phase: ['streaming', 'completed'],
            generationPhase: ['streaming', 'completed', 'idle'],
            tokenCountAtLeast: 1,
            messageId: Number(messageId),
            expectFallback: false,
        });

        await expect(page.locator('#mes_stop')).toBeVisible();
        await page.getByRole('button', { name: '中止请求' }).click({ timeout: 5_000 });
        await expect(page.getByRole('button', { name: '中止请求' })).toBeHidden();
        await expectMainChatStreamingTransportState(page, {
            phase: 'stopped',
            messageId: Number(messageId),
            expectFallback: false,
        });

        await expect(page.locator('#mes_stop')).toBeHidden();
        await waitForGeneration(page, { allowAbort: true });
        await expectMainChatStreamingTransportState(page, {
            phase: ['stopped', 'idle'],
            generationPhase: ['stopped', 'idle'],
            tokenCountAtLeast: 1,
            messageId: Number(messageId),
            expectFallback: false,
        });
        await expect(page.locator('body')).not.toHaveAttribute('data-generating', 'true');
        await page.locator('#send_textarea').fill('Follow-up after stop.');
        await expect(page.locator('#send_textarea')).toHaveValue('Follow-up after stop.');
        await expectMainChatComposerState(page, {
            length: 'Follow-up after stop.'.length,
            empty: false,
            canSubmit: true,
            focused: true,
            generating: false,
            context: 'character',
        });
        const stoppedRow = page.locator(`#chat .mes[mesid="${messageId}"]`);
        await expect(stoppedRow).toHaveCount(1);
        const stoppedText = await stoppedRow.locator('.mes_text').textContent();
        expect(String(stoppedText ?? '').trim().length).toBeGreaterThan(0);
        await expect(page.locator(`#chat .mes[mesid="${messageId}"]`)).toHaveCount(1);

        const abortCount = await page.evaluate(() => window.__emberdeskStreamingAbortCount);
        expect(abortCount).toBeGreaterThanOrEqual(1);
        const requestCount = await page.evaluate(() => window.__emberdeskStreamingRequests.length);
        const messageEvents = await page.evaluate(() => window.__emberdeskStreamingMessageEvents);
        const renderedEvents = await page.evaluate(() => window.__emberdeskStreamingRenderedEvents);
        expect(requestCount).toBe(1);
        expect(messageEvents).toHaveLength(0);
        expect(renderedEvents).toHaveLength(0);
    });

    test('composer F7 preserves selection and ignores Ctrl+Enter during IME composition', async ({ page }) => {
        await testSetup.awaitST({ page });
        await selectCharacterInFreshChat(page, characterName);
        await enableOpenAiStreaming(page);
        await installStreamingFetchStub(page, { chunks: ['IME proof complete.'] });
        const composer = page.locator('#send_textarea');
        await composer.fill('abcdef');
        await composer.evaluate(textarea => {
            textarea.setSelectionRange(1, 4, 'forward');
            textarea.dispatchEvent(new Event('select', { bubbles: true }));
        });
        await composer.pressSequentially('X');
        await expect(composer).toHaveValue('aXef');
        await expect.poll(() => page.evaluate(async () => {
            const { getComposerSnapshot } = await window.__emberDeskTest.load('foundation');
            const snapshot = getComposerSnapshot();
            return [snapshot.selectionStart, snapshot.selectionEnd];
        })).toEqual([2, 2]);

        await composer.dispatchEvent('compositionstart', { data: '' });
        await composer.fill('输入法确认');
        await composer.dispatchEvent('keydown', { key: 'Enter', code: 'Enter', ctrlKey: true, keyCode: 229, isComposing: true });
        await composer.dispatchEvent('keydown', { key: 'Enter', code: 'Enter', ctrlKey: true });
        await expect(composer).toHaveValue('输入法确认');
        expect(await page.evaluate(() => window.__emberdeskStreamingRequests.length)).toBe(0);
        await composer.dispatchEvent('compositionend', { data: '输入法确认' });
        const created = page.waitForResponse(response => response.url().endsWith('/generation/create')
            && response.request().postDataJSON()?.action === 'send');
        await composer.press('Control+Enter');
        expect((await created).ok()).toBe(true);
        await expect(page.locator('#chat .mes[is_user="true"]').filter({ hasText: '输入法确认' })).toHaveCount(1);
    });

    test('composer F7 submits captured text and preserves typing during an awaited start', async ({ page, openAiModel }) => {
        await testSetup.awaitST({ page });
        await selectCharacterInFreshChat(page, characterName);
        const providerRequests = await openAiModel({ content: 'Captured submission complete.', streamOpenAi: true });
        const startReached = Promise.withResolvers();
        await page.exposeFunction('__emberdeskReleaseComposerStart', () => startReached.resolve());
        await page.route('**/generation/create', async route => {
            await page.evaluate(() => {
                window.__composerStartRelease = () => window.__emberdeskReleaseComposerStart();
            });
            await startReached.promise;
            await route.continue();
        });
        await enableOpenAiStreaming(page);
        const composer = page.locator('#send_textarea');
        await composer.fill('The submitted text.');
        const submission = page.locator('#send_but').click();
        await expect.poll(() => page.evaluate(() => typeof window.__composerStartRelease)).toBe('function');
        await composer.fill('The next draft.');
        await page.evaluate(() => window.__composerStartRelease());
        await submission;
        await waitForVisibleSendButtonGeneration(page);
        await expect(page.locator('#chat .mes[is_user="true"]').filter({ hasText: 'The submitted text.' })).toHaveCount(1);
        await expect(page.locator('#chat .mes[is_user="true"]').filter({ hasText: 'The next draft.' })).toHaveCount(0);
        await expect(composer).toHaveValue('The next draft.');
        await expect.poll(() => providerRequests).toHaveLength(1);
        await expect(page.locator('#chat .mes[is_user="false"]').filter({
            hasText: 'Captured submission complete.',
        })).toHaveCount(1);
    });

    test('composer F7 restores separate drafts across actual chat switches', async ({ page }) => {
        await testSetup.awaitST({ page });
        await selectCharacterByName(page, characterName);
        await enableOpenAiStreaming(page);
        const composer = page.locator('#send_textarea');
        await composer.fill('First chat draft.');
        await selectCharacterByName(page, 'Dev Character 002', 'Dev Character 002 Session 01');
        await expect(composer).toHaveValue('');
        await composer.fill('Second chat draft.');
        await selectCharacterByName(page, characterName);
        await expect(composer).toHaveValue('First chat draft.');
        await selectCharacterByName(page, 'Dev Character 002', 'Dev Character 002 Session 01');
        await expect(composer).toHaveValue('Second chat draft.');
    });

    test('composer F7 cancels an awaited submission after switching away and back', async ({ page, openAiModel }) => {
        await testSetup.awaitST({ page });
        await selectCharacterByName(page, characterName);
        await enableOpenAiStreaming(page);
        const providerRequests = await openAiModel({ content: 'Must not be requested.', streamOpenAi: true });
        const creationRequests = [];
        page.on('request', request => {
            if (new URL(request.url()).pathname === '/api/chats/generation/create') creationRequests.push(request);
        });
        await page.evaluate(async () => {
            const { getContext } = await window.__emberDeskTest.load('st-context');
            getContext().setExtensionPrompt('e2e-composer-switch', 'World scan fixture', 0, 0, true, 0, () =>
                new Promise(resolve => { window.__composerStartRelease = resolve; }));
        });
        const composer = page.locator('#send_textarea');
        await composer.fill('An old submission.');
        await expect.poll(() => page.evaluate(async () => {
            const { getCurrentChatGenerationTarget } = await window.__emberDeskTest.load('chat-ops');
            return getCurrentChatGenerationTarget()?.version;
        })).toBeTruthy();
        await page.evaluate(async () => {
            const script = await window.__emberDeskTest.load('generation-runtime');
            window.__staleComposerSubmission = script.sendTextareaMessage();
        });
        await expect.poll(() => page.evaluate(() => typeof window.__composerStartRelease)).toBe('function');
        expect(creationRequests).toHaveLength(0);
        await selectCharacterByName(page, 'Dev Character 002', 'Dev Character 002 Session 01');
        await composer.fill('Another chat draft.');
        await selectCharacterByName(page, characterName);
        await expect(composer).toHaveValue('An old submission.');
        await page.evaluate(async () => {
            window.__composerStartRelease();
            await window.__staleComposerSubmission;
        });
        await expect(composer).toHaveValue('An old submission.');
        await expect(page.locator('#chat .mes[is_user="true"]').filter({ hasText: 'An old submission.' })).toHaveCount(0);
        expect(creationRequests).toHaveLength(0);
        expect(providerRequests).toHaveLength(0);
    });

    test('visible composer owner keeps newline, send, clear, and empty-submit behavior', async ({ page, openAiModel }) => {
        await testSetup.awaitST({ page });
        await selectCharacterInFreshChat(page, characterName);
        const { promise, resolve: finish } = Promise.withResolvers();
        const providerRequests = await openAiModel({ content: 'Composer proof complete.', finishAfter: promise });

        const composer = page.locator('#send_textarea');
        const userRowCountBeforeSend = await page.locator('#chat .mes[is_user="true"]').count();

        await composer.click();
        await expect(composer).toBeFocused();
        await expectMainChatComposerState(page, {
            length: 0,
            empty: true,
            canSubmit: false,
            focused: true,
            disabled: false,
            generating: false,
            context: 'character',
        });
        await expectMainChatComposerVisibleOwner(page, true);

        await composer.pressSequentially('Line one');
        await composer.press('Shift+Enter');
        await composer.pressSequentially('Line two');
        await expect(composer).toHaveValue('Line one\nLine two');
        await expectMainChatComposerState(page, {
            length: 'Line one\nLine two'.length,
            empty: false,
            canSubmit: true,
            focused: true,
            context: 'character',
        });

        await page.locator('#send_but').click();
        await expect(composer).toHaveValue('');
        await expectMainChatComposerVisibleOwner(page, true);
        await expectMainChatComposerState(page, {
            length: 0,
            empty: true,
            canSubmit: false,
            context: 'character',
        });

        await waitForVisibleSendButtonGeneration(page, finish);
        await expect(page.locator('#chat .mes[is_user="false"]').filter({ hasText: 'Composer proof complete.' })).toHaveCount(1);
        expect(providerRequests).toHaveLength(1);
        await expectMainChatComposerVisibleOwner(page, true);
        await expect(composer).toBeFocused();
        await expectMainChatComposerState(page, {
            length: 0,
            empty: true,
            canSubmit: false,
            focused: true,
            generating: false,
            context: 'character',
        });
        await expect(page.locator('#chat .mes[is_user="true"]').filter({ hasText: 'Line one' })).toHaveCount(1);
        await expect(page.locator('#chat .mes[is_user="true"]').filter({ hasText: 'Line two' })).toHaveCount(1);
        await expect(page.locator('#chat .mes[is_user="true"]')).toHaveCount(userRowCountBeforeSend + 1);

        const userRowCountBeforeEmptyClick = await page.locator('#chat .mes[is_user="true"]').count();
        await page.locator('#send_but').click();
        await page.waitForTimeout(150);
        await expect(page.locator('#chat .mes[is_user="true"]')).toHaveCount(userRowCountBeforeEmptyClick);
        await expectMainChatComposerVisibleOwner(page, true);
        await expectMainChatComposerState(page, {
            length: 0,
            empty: true,
            canSubmit: false,
            focused: true,
            generating: false,
            context: 'character',
        });
    });

    test('visible composer owner serializes rapid submit clicks into one request', async ({ page, openAiModel }) => {
        test.skip(!reactMainChatMessageListEnabled, 'rapid submit regression requires the React composer');

        await testSetup.awaitST({ page });
        await selectCharacterInFreshChat(page, characterName);
        const providerRequests = await openAiModel({ content: 'Serialized submit proof complete.', streamOpenAi: false });

        const lastVisibleMessageIdBeforeGeneration = await getLastVisibleMessageId(page);
        const composer = page.locator('#send_textarea');
        await composer.focus();
        await composer.pressSequentially('Serialized submit proof.');
        await expectMainChatComposerVisibleOwner(page, true);
        await expectMainChatComposerState(page, {
            length: 'Serialized submit proof.'.length,
            empty: false,
            canSubmit: true,
            focused: true,
            generating: false,
            context: 'character',
        });

        await page.evaluate(() => {
            const sendButton = document.querySelector('#send_but');
            if (!(sendButton instanceof HTMLElement)) {
                throw new Error('Visible composer send button not found');
            }

            sendButton.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
            sendButton.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        });

        await expect(composer).toHaveValue('');
        await expect(assistantRowForGeneration(page, lastVisibleMessageIdBeforeGeneration).locator('.mes_text')).toContainText('Serialized submit proof complete.');
        expect(providerRequests).toHaveLength(1);
        await expectMainChatComposerVisibleOwner(page, true);
        await expect(page.locator('#chat .mes[is_user="true"]').filter({ hasText: 'Serialized submit proof.' })).toHaveCount(1);
    });

    test('visible composer dispatches a service-owned request while the streaming renderer retains its row', async ({ page, openAiModel }) => {
        test.skip(!reactMainChatMessageListEnabled, 'React composer proof requires the main-chat message-list panel flag');

        await testSetup.awaitST({ page });
        await selectCharacterInFreshChat(page, characterName);
        const providerRequests = await openAiModel({ content: 'Unified composer transport.', keepOpen: true });

        const composer = page.locator('#send_textarea');
        await composer.focus();
        await composer.pressSequentially('Unified composer transport proof.');
        await page.locator('#send_but').click();

        const streamingRow = page.locator('#chat .mes[is_user="false"][is_system="false"]').filter({ hasText: 'Unified composer transport.' });
        await expect(streamingRow).toHaveCount(1);
        const assistantMessageId = Number(await streamingRow.getAttribute('mesid'));
        await expectMainChatTransportMarkersRetired(page);

        await expectMainChatStreamingTransportState(page, {
            phase: 'streaming',
            generationPhase: 'streaming',
            tokenCountAtLeast: 1,
            messageId: assistantMessageId,
            expectFallback: false,
        });
        await expectMainChatStreamingRendererStaysOnSameReactRow(page, assistantMessageId);
        await expect(streamingRow.locator('.mes_text')).toContainText('Unified composer transport.');
        expect(providerRequests).toHaveLength(1);

        await page.getByRole('button', { name: '中止请求' }).click({ timeout: 5_000 });
        await expect(page.getByRole('button', { name: '中止请求' })).toBeHidden();
        await expect(page.locator('body')).not.toHaveAttribute('data-generating', 'true');
        await expectMainChatTransportMarkersRetired(page);
    });

    test('composer bridge follows legacy disconnect sendability', async ({ page }) => {
        await testSetup.awaitST({ page });
        await selectCharacterInFreshChat(page, characterName);
        await enableOpenAiStreaming(page);

        const composer = page.locator('#send_textarea');
        await composer.focus();
        await composer.pressSequentially('Disconnect sendability proof.');
        await expectMainChatComposerState(page, {
            length: 'Disconnect sendability proof.'.length,
            empty: false,
            canSubmit: true,
            focused: true,
            generating: false,
            context: 'character',
        });
        await expectMainChatComposerVisibleOwner(page, true);

        await page.evaluate(async () => {
            const script = await window.__emberDeskTest.load('settings-runtime');
            script.setOnlineStatus('no_connection');
        });

        await expect(page.locator('#send_but')).toBeHidden();
        await expectMainChatComposerState(page, {
            length: 'Disconnect sendability proof.'.length,
            empty: false,
            canSubmit: false,
            focused: true,
            generating: false,
            context: 'character',
        });
        await expectMainChatComposerVisibleOwner(page, true);
    });

    test('non-streaming stop does not reuse the previous assistant message id in transport state', async ({ page }) => {
        await testSetup.awaitST({ page });
        await selectCharacterInFreshChat(page, characterName);
        await enableOpenAiStreaming(page);
        await installStreamingFetchStub(page, {
            chunks: ['Previous assistant response.'],
            delayMs: 35,
        });

        const lastVisibleMessageIdBeforeSeedGeneration = await getLastVisibleMessageId(page);
        await startGeneration(page, 'Create an assistant row before the stop proof.');
        await waitForGeneration(page);

        const seededAssistantRow = assistantRowForGeneration(page, lastVisibleMessageIdBeforeSeedGeneration);
        const previousAssistantMessageId = Number(await seededAssistantRow.getAttribute('mesid'));
        expect(previousAssistantMessageId).toBeGreaterThanOrEqual(0);

        await enableOpenAiStreaming(page, { streamOpenAi: false });
        await installNonStreamingFetchStub(page, {
            content: 'This reply should never land because the request is aborted.',
            delayMs: 1500,
        });

        await startGeneration(page, 'Abort a non-streaming request before any assistant row is created.');
        await expect(page.locator('#mes_stop')).toBeVisible();
        // The stop button is shown during preparation too. Wait for the
        // transport itself so this test exercises an in-flight fetch abort.
        await expect.poll(() => page.evaluate(() => window.__emberdeskStreamingRequests.length)).toBe(1);
        const stopped = await triggerStopGeneration(page);
        expect(stopped).toBe(true);

        await expectMainChatStreamingTransportState(page, {
            phase: 'stopped',
            generationPhase: 'stopped',
            messageId: null,
            expectFallback: false,
        });

        const abortedMessage = await page.evaluate(async () => {
            try {
                await window.__emberdeskStreamingGeneration;
                return window.__emberdeskStreamingGenerationResult ?? null;
            } catch (error) {
                return String(error?.message ?? error);
            }
        });
        expect(String(abortedMessage ?? '')).toMatch(/Aborted|Generation was aborted/i);
        expect(await page.evaluate(() => window.__emberdeskStreamingAbortCount)).toBe(1);
        await expect(page.locator('#chat .mes').filter({ hasText: 'This reply should never land because the request is aborted.' })).toHaveCount(0);
        expect(await page.evaluate(() => window.__emberdeskNonStreamingAborted)).toBe(true);
        expect(await page.evaluate(() => window.__emberdeskStreamingRequests.length)).toBe(1);
        await expect(page.locator(`#chat .mes[mesid="${previousAssistantMessageId + 2}"]`)).toHaveCount(0);
        await expect(page.locator('body')).not.toHaveAttribute('data-generating', 'true');
        await expect(page.getByRole('button', { name: 'Retry generation' })).toHaveCount(0);
    });

    test('quiet helper generation returns text without a visible row or transport-owner marker', async ({ page }) => {
        await testSetup.awaitST({ page });
        await selectCharacterInFreshChat(page, characterName);
        await enableOpenAiStreaming(page, { streamOpenAi: false });
        await installNonStreamingFetchStub(page, {
            content: 'Quiet helper reply.',
            delayMs: 200,
        });

        const messageCountBefore = await page.locator('#chat .mes[mesid]').count();
        await startQuietPromptGeneration(page, {
            quietPrompt: 'Return only a deterministic helper sentence.',
        });

        await expectMainChatQuietTransportMarkersRetired(page);

        await waitForGeneration(page);
        await expectMainChatQuietTransportMarkersRetired(page);
        await expect(page.locator('#chat .mes[mesid]')).toHaveCount(messageCountBefore);

        const quietReply = await page.evaluate(() => window.__emberdeskStreamingGenerationResult);
        expect(quietReply).toBe('Quiet helper reply.');
    });

    test('background helper generation returns text without a visible row or transport-owner marker', async ({ page }) => {
        await testSetup.awaitST({ page });
        await selectCharacterInFreshChat(page, characterName);
        await enableOpenAiStreaming(page, { streamOpenAi: false });
        await installNonStreamingFetchStub(page, {
            content: 'Beach sunset',
            delayMs: 200,
        });

        const messageCountBefore = await page.locator('#chat .mes[mesid]').count();
        await startQuietPromptGeneration(page, {
            quietPrompt: 'Choose one background title only.',
            backgroundGeneration: true,
        });

        await expectMainChatQuietTransportMarkersRetired(page);

        await waitForGeneration(page);
        await expectMainChatQuietTransportMarkersRetired(page);
        await expect(page.locator('#chat .mes[mesid]')).toHaveCount(messageCountBefore);

        const quietReply = await page.evaluate(() => window.__emberdeskStreamingGenerationResult);
        expect(quietReply).toBe('Beach sunset');
    });

    test('slash-prefixed composer input is sent as ordinary chat text', async ({ page, openAiModel }) => {
        await testSetup.awaitST({ page });
        await selectCharacterInFreshChat(page, characterName);
        const providerRequests = await openAiModel({ content: 'Ordinary reply.' });
        const before = await getLastVisibleMessageId(page);
        const composer = page.locator('#send_textarea');
        await composer.fill('/echo text');
        await expect(page.locator('[data-main-chat-slash-ui-owner]')).toHaveCount(0);
        await page.locator('#send_but').click();
        await expect(userRowForGeneration(page, before).locator('.mes_text')).toHaveText('/echo text');
        await expect(assistantRowForGeneration(page, before).locator('.mes_text')).toContainText('Ordinary reply.');
        await expect.poll(() => providerRequests.length).toBe(1);
        const [request] = providerRequests;
        expect(JSON.stringify(request)).toContain('/echo text');
    });

    test('legacy script injection metadata survives reopening without restoring or injecting prompts', async ({ page }) => {
        await testSetup.awaitST({ page });
        await selectCharacterInFreshChat(page, characterName);
        const legacy = { value: 'RETIRED_SCRIPT_INJECT_SENTINEL', position: 0, depth: 0, scan: false, role: 0, filter: '/echo {{setvar::retirement_filter_proof::mutated}} | /return true' };
        await page.evaluate(async (entry) => {
            const { getContext } = await window.__emberDeskTest.load('st-context');
            const context = getContext();
            context.chatMetadata.variables = { ...context.chatMetadata.variables, retirement_filter_proof: 'unchanged' };
            context.chatMetadata.script_injects = { retirement_proof: entry };
            await context.saveMetadata();
            await context.openCharacterChat(context.chatId);
        }, legacy);
        const reopened = await page.evaluate(async () => {
            const { getContext } = await window.__emberDeskTest.load('st-context');
            const context = getContext();
            return { metadata: context.chatMetadata.script_injects, prompts: context.extensionPrompts, variable: context.chatMetadata.variables.retirement_filter_proof };
        });
        expect(reopened.metadata).toEqual({ retirement_proof: legacy });
        expect(reopened.variable).toBe('unchanged');
        expect(reopened.prompts).not.toHaveProperty('script_inject_retirement_proof');
        await enableOpenAiStreaming(page);
        await installStreamingFetchStub(page, { chunks: ['Reply without injection.'] });
        await startGeneration(page, 'Check retired metadata.');
        await waitForGeneration(page);
        const observed = await page.evaluate(async () => {
            const { getContext } = await window.__emberDeskTest.load('st-context');
            return ({
                requests: window.__emberdeskStreamingRequests,
                metadata: getContext().chatMetadata.script_injects,
                prompts: getContext().extensionPrompts,
                variable: getContext().chatMetadata.variables.retirement_filter_proof,
            });
        });
        expect(observed.requests).toHaveLength(1);
        expect(JSON.stringify(observed.requests)).not.toContain(legacy.value);
        expect(observed.metadata).toEqual({ retirement_proof: legacy });
        expect(observed.variable).toBe('unchanged');
        expect(observed.prompts).not.toHaveProperty('script_inject_retirement_proof');
    });

    test('pipeline incompatible model never retries or reaches fallback provider', async ({ page }) => {
        await testSetup.awaitST({ page });
        await selectCharacterInFreshChat(page, characterName);
        await enableOpenAiStreaming(page);
        await enableFallbackProvider(page);
        await page.evaluate(async () => {
            const { getContext } = await window.__emberDeskTest.load('st-context');
            const context = getContext();
            context.featureSettings.tool_bindings = [{ id: 'terminal_test', name: 'analyze', enabled: true, description: 'analyze', parameters: { type: 'object', properties: {} }, actionBody: 'return "ok";' }];
            context.chatCompletionSettings.reply_pipeline = { enabled: true, steps: [{ tool: 'analyze', model: 'o1' }] };
            const { syncPipelineToolBindings } = await window.__emberDeskTest.load('generation-runtime');
            syncPipelineToolBindings(['analyze'], { activate: true });
        });
        await installStreamingFetchSequenceStub(page, { responses: [{ chunks: ['must not send'] }] });
        await startGeneration(page, 'Incompatible pipeline model proof');
        await page.evaluate(async () => { try { await window.__emberdeskStreamingGeneration; } catch { /* reported by generation */ } });
        expect(await page.evaluate(() => window.__emberdeskStreamingRequests)).toHaveLength(0);
        await expect(page.locator('#toast-container')).toContainText('does not support tools');
    });

    test('pipeline streaming recovery records the successful fallback model on the reused row', async ({ page }) => {
        await testSetup.awaitST({ page });
        await selectCharacterInFreshChat(page, characterName);
        await enableOpenAiStreaming(page);
        await enableFallbackProvider(page);
        await page.evaluate(async () => {
            const { getContext } = await window.__emberDeskTest.load('st-context');
            const context = getContext();
            context.featureSettings.tool_bindings = [{ id: 'recovery_test', name: 'analyze', enabled: true, description: 'analyze', parameters: { type: 'object', properties: {} }, actionBody: 'return "ok";' }];
            context.chatCompletionSettings.reply_pipeline = { enabled: true, steps: [{ tool: 'analyze', model: 'gpt-4.1-mini' }] };
            const { syncPipelineToolBindings } = await window.__emberDeskTest.load('generation-runtime');
            syncPipelineToolBindings(['analyze'], { activate: true });
        });

        await installStreamingFetchSequenceStub(page, { responses: [
            { chunks: ['discarded partial'], failAfterChunks: true },
            { chunks: [] },
            { chunks: ['successful fallback'] },
        ] });
        await startGeneration(page, 'Pipeline recovery model proof');
        await waitForGeneration(page);
        const actual = await page.evaluate(async () => {
            const { getContext } = await window.__emberDeskTest.load('st-context');
            return ({
                requests: window.__emberdeskStreamingRequests.map(request => request.model),
                reply: getContext().chat.findLast(message => String(message.mes).includes('successful fallback')),
            });
        });
        expect(actual.requests).toEqual(['gpt-4.1-mini', 'gpt-4.1-mini', 'fallback-model']);
        expect(actual.reply?.extra?.model).toBe('fallback-model');
    });

    test('pipeline recovery keeps successful model on streamed text with tool call', async ({ page }) => {
        await testSetup.awaitST({ page });
        await selectCharacterInFreshChat(page, characterName);
        await enableOpenAiStreaming(page);
        await enableFallbackProvider(page);
        await page.evaluate(async () => {
            const { getContext } = await window.__emberDeskTest.load('st-context');
            const context = getContext();
            context.featureSettings.tool_bindings = [{ id: 'recovery_tool', name: 'analyze', enabled: true, description: 'analyze', parameters: { type: 'object', properties: {} }, actionBody: 'return "ok";' }];
            context.chatCompletionSettings.reply_pipeline = { enabled: true, steps: [{ tool: 'analyze', model: 'gpt-4.1-mini' }] };
            const { promptManager } = await window.__emberDeskTest.load('generation-runtime');
            const settings = context.chatCompletionSettings;
            settings.prompts.push({ identifier: 'attempt4_model', name: 'Attempt 4 model', role: 'system', content: 'ATTEMPT4 MODEL={{model}} {{setvar::attempt5_nested::{{model}}}}{{incvar::attempt5_count}}COUNT={{getvar::attempt5_count}} STORED={{getvar::attempt5_nested}} RANDOM={{random::alpha::beta::gamma}}', marker: false, system_prompt: false, injection_position: 0, injection_depth: 4, injection_order: 100, injection_trigger: ['pipeline:analyze'] });
            const { setLocalVariable } = await window.__emberDeskTest.load('generation-runtime');
            setLocalVariable('attempt5_count', 0);
            const characterId = promptManager.activeCharacter?.id ?? null;
            let order = settings.prompt_order.find(item => String(item.character_id) === String(characterId));
            if (!order) { order = { character_id: characterId, order: [] }; settings.prompt_order.push(order); }
            order.order.push({ identifier: 'attempt4_model', enabled: true });
            const { syncPipelineToolBindings } = await window.__emberDeskTest.load('generation-runtime');
            syncPipelineToolBindings(['analyze'], { activate: true });
            const { eventSource, event_types } = await window.__emberDeskTest.load('foundation');
            window.__attempt3Received = [];
            eventSource.on(event_types.MESSAGE_RECEIVED, id => {
                const message = context.chat[id];
                if (message?.mes?.includes('fallback intermediary')) window.__attempt3Received.push(structuredClone(message));
            });

        });
        await installStreamingFetchSequenceStub(page, { responses: [
            { chunks: ['discarded partial'], failAfterChunks: true },
            { chunks: [] },
            { chunks: ['provisional prose', { tool_calls: [{ index: 0, id: 'call_fallback', type: 'function', function: { name: 'analyze', arguments: '{"content":"fallback intermediary"}' } }] }] },
        ] });
        await startGeneration(page, 'Pipeline fallback tool provenance');
        await waitForGeneration(page);
        const observed = await page.evaluate(async () => ({ requests: window.__emberdeskStreamingRequests, received: window.__attempt3Received, count: (await window.__emberDeskTest.load('generation-runtime')).getLocalVariable('attempt5_count'), nested: (await window.__emberDeskTest.load('generation-runtime')).getLocalVariable('attempt5_nested') }));
        expect(observed.requests.slice(0, 3).map(request => request.model)).toEqual(['gpt-4.1-mini', 'gpt-4.1-mini', 'fallback-model']);
        expect(JSON.stringify(observed.requests[0].messages)).toContain('ATTEMPT4 MODEL=gpt-4.1-mini');
        expect(JSON.stringify(observed.requests[2].messages)).toContain('ATTEMPT4 MODEL=gpt-4.1-mini');
        expect(JSON.stringify(observed.requests[0].messages)).toContain('COUNT=1');
        expect(JSON.stringify(observed.requests[2].messages)).toContain('COUNT=1');
        expect(Number(observed.count)).toBe(1);
        expect(observed.nested).toBe('gpt-4.1-mini');
        expect(JSON.stringify(observed.requests[0].messages)).toContain('STORED=gpt-4.1-mini');
        expect(JSON.stringify(observed.requests[2].messages)).toContain('STORED=gpt-4.1-mini');
        expect(JSON.stringify(observed.requests)).not.toContain('PIPELINE_MODEL_');
        const firstRandom = JSON.stringify(observed.requests[0].messages).match(/RANDOM=(alpha|beta|gamma)/)?.[1];
        expect(firstRandom).toBeTruthy();
        expect(JSON.stringify(observed.requests[2].messages)).toContain(`RANDOM=${firstRandom}`);
        expect(observed.received).toHaveLength(1);
        expect(observed.received[0].mes).not.toContain('provisional prose');
        expect(observed.received[0].extra.model).toBe('fallback-model');
    });

    test('ordinary streaming tool continuation failure recovers through the parent attempt', async ({ page }) => {
        await testSetup.awaitST({ page });
        await selectCharacterInFreshChat(page, characterName);
        await enableOpenAiStreaming(page);
        await enableFallbackProvider(page);
        await page.evaluate(async () => {
            const { getContext } = await window.__emberDeskTest.load('st-context');
            const context = getContext();
            context.chatCompletionSettings.reply_pipeline = { enabled: true, steps: [] };
            context.featureSettings.tool_bindings = [{ id: 'ordinary_tool', name: 'analyze', enabled: true, description: 'analyze', parameters: { type: 'object', properties: {} }, actionBody: 'return "ordinary tool result";' }];
            const { syncPipelineToolBindings } = await window.__emberDeskTest.load('generation-runtime');
            syncPipelineToolBindings(['analyze'], { activate: true });
        });
        await installStreamingFetchSequenceStub(page, { responses: [
            { chunks: [{ tool_calls: [{ index: 0, id: 'ordinary_call', type: 'function', function: { name: 'analyze', arguments: '{}' } }] }] },
            { status: 503 }, { chunks: ['ordinary recovered'] },
        ] });
        await startGeneration(page, 'ordinary tool continuation recovery');
        await waitForGeneration(page);
        const actual = await page.evaluate(async () => ({ requests: window.__emberdeskStreamingRequests, chat: (await window.__emberDeskTest.load('st-context')).getContext().chat }));
        expect(actual.requests).toHaveLength(3);
        expect(JSON.stringify(actual.chat)).toContain('ordinary recovered');
    });

    test('pipeline switches stream consumption across preset o1 and fallback recovery', async ({ page }) => {

        await testSetup.awaitST({ page });
        await selectCharacterInFreshChat(page, characterName);
        await enableOpenAiStreaming(page);
        await enableFallbackProvider(page);
        await page.evaluate(async () => {
            const { getContext } = await window.__emberDeskTest.load('st-context');
            const context = getContext();
            context.chatCompletionSettings.openai_model = 'o1';
            context.featureSettings.tool_bindings = [{ id: 'stream_modes', name: 'analyze', enabled: true, description: 'analyze', parameters: { type: 'object', properties: {} }, actionBody: 'return JSON.stringify({ ok: true });' }];
            context.chatCompletionSettings.reply_pipeline = { enabled: true, steps: [{ tool: 'analyze', model: 'gpt-4o-mini' }], final: 'analyze' };
            const { syncPipelineToolBindings } = await window.__emberDeskTest.load('generation-runtime');
            syncPipelineToolBindings(['analyze'], { activate: true });
        });
        await installStreamingFetchSequenceStub(page, { responses: [
            { chunks: [{ tool_calls: [{ index: 0, id: 'call_modes', type: 'function', function: { name: 'analyze', arguments: '{"content":""}' } }] }] },
            { status: 500 }, { status: 500 }, { chunks: ['streaming fallback succeeded'] },
        ] });
        await startGeneration(page, 'Pipeline cross mode recovery');
        await waitForGeneration(page);
        const actual = await page.evaluate(async () => ({ requests: window.__emberdeskStreamingRequests, chat: (await window.__emberDeskTest.load('st-context')).getContext().chat, run: (await window.__emberDeskTest.load('generation-runtime')).getPipelineRunState() }));

        expect(actual.requests.map(request => [request.model, request.stream])).toEqual([
            ['gpt-4o-mini', true], ['o1', false], ['o1', false], ['fallback-model', true],
        ]);
        expect(actual.chat.findLast(message => String(message.mes).includes('streaming fallback succeeded'))?.extra?.model).toBe('fallback-model');
        for (const request of actual.requests.slice(1)) {
            expect(JSON.stringify(request.messages)).toContain('call_modes');
            expect(request.messages.filter(message => message.tool_call_id === 'call_modes')).toEqual([
                { role: 'tool', tool_call_id: 'call_modes', content: 'OK' },
            ]);
            expect(JSON.stringify(request.messages)).toContain('Do not call any tools');
        }
        expect(actual.requests[3].tool_choice).toBe('none');
        expect(actual.run).toBeNull();
    });

    test('pipeline retries the unfinished second step without replaying the completed story', async ({ page }) => {
        await testSetup.awaitST({ page });
        await selectCharacterInFreshChat(page, characterName);
        await enableOpenAiStreaming(page);
        await enableFallbackProvider(page);
        await page.evaluate(async () => {
            const { getContext } = await window.__emberDeskTest.load('st-context');
            const context = getContext();
            context.featureSettings.tool_bindings = ['analyze', 'review'].map(name => ({ id: name, name, enabled: true, description: name, parameters: { type: 'object', properties: {} }, actionBody: name === 'analyze' ? 'window.__completedToolCount = (window.__completedToolCount || 0) + 1; return "FIRST_RESULT";' : 'return "FINAL_RESULT";' }));
            context.chatCompletionSettings.reply_pipeline = { enabled: true, enforce_mode: 'forced', steps: [{ tool: 'analyze', model: 'gpt-4.1-mini' }, { tool: 'review', model: 'gpt-4.1' }], final: 'review' };
            const { promptManager } = await window.__emberDeskTest.load('generation-runtime');
            const settings = context.chatCompletionSettings;
            const characterId = promptManager.activeCharacter?.id ?? null;
            let order = settings.prompt_order.find(item => String(item.character_id) === String(characterId));
            if (!order) { order = { character_id: characterId, order: [] }; settings.prompt_order.push(order); }
            for (const step of ['analyze', 'review']) {
                const identifier = `attempt4_${step}`;
                settings.prompts.push({ identifier, name: identifier, role: 'system', content: `STEP_${step} MODEL={{model}}`, marker: false, system_prompt: false, injection_position: 0, injection_depth: 4, injection_order: 100, injection_trigger: [`pipeline:${step}`] });
                order.order.push({ identifier, enabled: true });
            }
            const { syncPipelineToolBindings } = await window.__emberDeskTest.load('generation-runtime');
            syncPipelineToolBindings(['analyze', 'review'], { activate: true });
        });
        await installStreamingFetchSequenceStub(page, { responses: [
            { chunks: [{ tool_calls: [{ index: 0, id: 'call_first', type: 'function', function: { name: 'analyze', arguments: '{"content":"FIRST_RESULT"}' } }] }] },
            { status: 500 }, { status: 500 },
            { chunks: [{ tool_calls: [{ index: 0, id: 'call_second', type: 'function', function: { name: 'review', arguments: '{"content":"FINAL_RESULT"}' } }] }] },
        ] });
        await startGeneration(page, 'Pipeline second step recovery');
        await waitForGeneration(page);
        const actual = await page.evaluate(async () => ({ requests: window.__emberdeskStreamingRequests, count: window.__completedToolCount, chat: (await window.__emberDeskTest.load('st-context')).getContext().chat, run: (await window.__emberDeskTest.load('generation-runtime')).getPipelineRunState() }));
        expect(actual.requests.map(request => request.model)).toEqual(['gpt-4.1-mini', 'gpt-4.1', 'gpt-4.1', 'fallback-model']);
        expect(actual.count ?? 0).toBe(0); // Story steps do not execute named tool actions.
        for (const request of actual.requests.slice(1)) {
            expect(JSON.stringify(request.messages)).toContain('FIRST_RESULT');
            expect(JSON.stringify(request.messages)).toContain('STEP_analyze MODEL=gpt-4.1-mini');
            expect(request.tool_choice).toBe('required');
            expect(request.tools.map(tool => tool.function.name)).toEqual(['review']);
            const completed = request.messages.flatMap(message => message.tool_calls ?? []).filter(call => call.id === 'call_first');
            expect(completed).toHaveLength(1);
            expect(completed[0].function).toEqual({ name: 'analyze', arguments: '{"content":"FIRST_RESULT"}' });
        }
        expect(JSON.stringify(actual.requests[1].messages)).toContain('STEP_review MODEL=gpt-4.1');
        expect(JSON.stringify(actual.requests[3].messages)).toContain('STEP_review MODEL=gpt-4.1');
        expect(JSON.stringify(actual.chat)).toContain('FINAL_RESULT');
        expect(actual.run).toBeNull();
    });

    test('pipeline clears its run after nested recovery is exhausted', async ({ page }) => {
        await testSetup.awaitST({ page });
        await selectCharacterInFreshChat(page, characterName);
        await enableOpenAiStreaming(page);
        await enableFallbackProvider(page);
        await page.evaluate(async () => {
            const { getContext } = await window.__emberDeskTest.load('st-context');
            const context = getContext();
            window.__completedToolCount = 0;
            context.eventSource.on(context.event_types.TOOL_CALLS_RENDERED, calls => {
                window.__completedToolCount += calls.filter(call => call.id === 'call_once').length;
            });
            context.chatCompletionSettings.reply_pipeline = { enabled: true, steps: [{ tool: 'analyze', model: 'gpt-4o-mini' }], final: 'analyze' };
            const { syncPipelineToolBindings } = await window.__emberDeskTest.load('generation-runtime');
            syncPipelineToolBindings(['analyze'], { activate: true });
        });
        await installStreamingFetchSequenceStub(page, { responses: [
            { chunks: [{ tool_calls: [{ index: 0, id: 'call_once', type: 'function', function: { name: 'analyze', arguments: '{"content":""}' } }] }] },
            { status: 500 }, { status: 500 }, { status: 500 },
        ] });
        await startGeneration(page, 'Pipeline exhausted recovery');
        await waitForGeneration(page).catch(() => {});
        const actual = await page.evaluate(async () => ({ requests: window.__emberdeskStreamingRequests, count: window.__completedToolCount, run: (await window.__emberDeskTest.load('generation-runtime')).getPipelineRunState() }));
        expect(actual.requests).toHaveLength(4);
        expect(actual.count).toBe(1);
        expect(actual.run).toBeNull();
    });

    test('auto retries primary failures once, switches to fallback, and keeps one assistant row', async ({ page }) => {
        await testSetup.awaitST({ page });
        await selectCharacterInFreshChat(page, characterName);
        await enableOpenAiStreaming(page);
        await enableFallbackProvider(page);
        await installMessageEventCounters(page);
        await installRecoveryStatusRecorder(page);
        await installStreamingFetchSequenceStub(page, {
            responses: [
                { chunks: ['Discarded primary partial.'], delayMs: 120, failAfterChunks: true },
                { chunks: [], delayMs: 120 },
                { chunks: ['Fallback recovery complete.'], delayMs: 120 },
            ],
        });

        const lastVisibleMessageIdBeforeGeneration = await getLastVisibleMessageId(page);
        await startGeneration(page, 'Start a deterministic fallback recovery proof.');
        const assistantRow = assistantRowForGeneration(page, lastVisibleMessageIdBeforeGeneration);
        await expectMainChatStreamingTransportState(page, {
            phase: ['streaming', 'completed'],
            generationPhase: ['recoveringFallback', 'completed', 'idle'],
            tokenCountAtLeast: 1,
            messageId: assistantMessageIdForGeneration(lastVisibleMessageIdBeforeGeneration),
            expectFallback: true,
        });

        await expect(assistantRow.locator('.mes_text')).toContainText('Fallback recovery complete.');
        await waitForGeneration(page);
        await expectMainChatStreamingTransportState(page, {
            phase: 'completed',
            generationPhase: ['completed', 'idle'],
            tokenCountAtLeast: 1,
            messageId: assistantMessageIdForGeneration(lastVisibleMessageIdBeforeGeneration),
            expectFallback: true,
        });
        const statusHistory = await page.evaluate(() => window.__emberdeskStreamingRecoveryStatuses);
        expect(statusHistory).toEqual(expect.arrayContaining([
            { text: '正在重试', entranceAnimated: true, spinnerAnimated: true },
            { text: '正在使用备用服务商', entranceAnimated: true, spinnerAnimated: true },
        ]));

        const userRows = page.locator('#chat .mes[is_user="true"]').filter({ hasText: 'Start a deterministic fallback recovery proof.' });
        await expect(userRows).toHaveCount(1);
        await expect(assistantRow).toHaveCount(1);
        await expect(assistantRow.locator('.mes_text')).not.toContainText('Discarded primary partial.');
        await expect(assistantRow.locator('.generation_auto_recovery_status')).toHaveCount(0);
        await expect(assistantRow.getByRole('button', { name: 'Retry generation' })).toHaveCount(0);

        const requests = await page.evaluate(() => window.__emberdeskStreamingRequests);
        expect(requests).toHaveLength(3);
        expect(requests[0].chat_completion_source).toBe('openai');
        expect(requests[1].chat_completion_source).toBe('openai');
        expect(requests[2].chat_completion_source).toBe('openai');
        expect(requests[2].model).toBe('fallback-model');
        // Model-only override: same endpoint and credential as the primary attempt.
        expect(requests[2].custom_url).toBe(requests[0].custom_url);
        expect(requests[2]).not.toHaveProperty('openai_secret_marker');
        expect(requests[2]).not.toHaveProperty('reverse_proxy');
        expect(requests[2]).not.toHaveProperty('proxy_password');

        const finalEvents = await page.evaluate(() => ({
            message: window.__emberdeskStreamingMessageEvents,
            rendered: window.__emberdeskStreamingRenderedEvents,
        }));
        expect(finalEvents.message).toEqual([{
            messageId: assistantMessageIdForGeneration(lastVisibleMessageIdBeforeGeneration),
            type: 'normal',
        }]);
        expect(finalEvents.rendered).toEqual([{
            messageId: assistantMessageIdForGeneration(lastVisibleMessageIdBeforeGeneration),
            type: 'normal',
        }]);
    });

    test('parses fallback stream with fallback source after primary failures', async ({ page }) => {
        await testSetup.awaitST({ page });
        await selectCharacterInFreshChat(page, characterName);
        await enableOpenAiStreaming(page);
        await enableFallbackProvider(page);
        await installStreamingFetchSequenceStub(page, {
            responses: [
                { chunks: [], delayMs: 30, failAfterChunks: true },
                { chunks: [], delayMs: 30, failAfterChunks: true },
                { chunks: ['Fallback OpenAI stream parsed.'], delayMs: 30 },
            ],
        });

        const lastVisibleMessageIdBeforeGeneration = await getLastVisibleMessageId(page);
        await startGeneration(page, 'Start a fallback parser proof.');
        const assistantRow = assistantRowForGeneration(page, lastVisibleMessageIdBeforeGeneration);

        await expect(assistantRow.locator('.mes_text')).toContainText('Fallback OpenAI stream parsed.');
        await waitForGeneration(page);

        const requests = await page.evaluate(() => window.__emberdeskStreamingRequests);
        expect(requests).toHaveLength(3);
        expect(requests[0].chat_completion_source).toBe('openai');
        expect(requests[1].chat_completion_source).toBe('openai');
        expect(requests[2].chat_completion_source).toBe('openai');
        expect(requests[2].model).toBe('fallback-model');
        expect(requests[2].custom_url).toBe(requests[0].custom_url);
        expect(requests[2]).not.toHaveProperty('openai_secret_marker');
    });

    test('stop does not enter the auto recovery chain', async ({ page }) => {
        await testSetup.awaitST({ page });
        await selectCharacterInFreshChat(page, characterName);
        await enableOpenAiStreaming(page);
        await enableFallbackProvider(page);
        await installStreamingFetchSequenceStub(page, {
            responses: [
                { chunks: ['Partial stop with fallback configured.'], delayMs: 120, keepOpenAfterChunks: true },
                { chunks: ['Unexpected retry.'], delayMs: 20 },
            ],
        });

        await startGeneration(page, 'Start a stop without retry proof.');
        await expect(page.locator('#mes_stop')).toBeVisible();
        await expect.poll(async () => page.evaluate(() => window.__emberdeskStreamingRequests.length)).toBe(1);

        const stopped = await triggerStopGeneration(page, { throughDom: true });
        expect(stopped).toBe(true);
        await waitForGeneration(page, { allowAbort: true });
        await expect(page.locator('#chat .mes[is_user="false"][is_system="false"][mesid]').filter({ hasText: 'Unexpected retry.' })).toHaveCount(0);
        await expect(page.locator('.generation_auto_recovery_status')).toHaveCount(0);

        const requestCount = await page.evaluate(() => window.__emberdeskStreamingRequests.length);
        expect(requestCount).toBe(1);
    });

    test('provider failure leaves a readable recovery path without duplicating rows', async ({ page, openAiModel }) => {
        await testSetup.awaitST({ page });
        await selectCharacterInFreshChat(page, characterName);
        // Simulate a persisted setting left by an earlier fallback-enabled session.
        await enableFallbackProvider(page);
        await enableOpenAiStreaming(page);
        await installStreamingFetchStub(page, {
            chunks: ['Failure path partial text.'],
            delayMs: 35,
            failAfterChunks: true,
        });

        const lastVisibleMessageIdBeforeGeneration = await getLastVisibleMessageId(page);
        await startGeneration(page, 'Start a deterministic provider failure proof.');
        await waitForGeneration(page, { allowFailure: true });
        await expectMainChatStreamingTransportState(page, {
            phase: 'error',
            generationPhase: 'error',
            messageId: assistantMessageIdForGeneration(lastVisibleMessageIdBeforeGeneration),
            expectFallback: false,
        });

        const userRow = userRowForGeneration(page, lastVisibleMessageIdBeforeGeneration);
        await expect(userRow.locator('.mes_text')).toContainText('Start a deterministic provider failure proof.');

        const assistantRowsAfterFailure = assistantRowForGeneration(page, lastVisibleMessageIdBeforeGeneration);
        await expect(assistantRowsAfterFailure).toHaveCount(1);
        await expect(assistantRowsAfterFailure.locator('.mes_text')).not.toContainText('Failure path partial text.');

        const recovery = page.locator('#send_but');
        await expect(recovery).toBeVisible();
        await expect(assistantRowsAfterFailure.locator('.generation_failure_notice')).toHaveText(generationFailureNotice);
        await page.locator('#send_textarea').fill('Follow-up after provider failure.');
        await expect(page.locator('#send_textarea')).toHaveValue('Follow-up after provider failure.');
        await expect(page.locator('body')).not.toHaveAttribute('data-generating', 'true');
        await expect.poll(async () => page.evaluate(async () => (await window.__emberDeskTest.load('st-context')).getContext().streamingProcessor === null)).toBe(true);
        await expectMainChatComposerState(page, {
            length: 'Follow-up after provider failure.'.length,
            empty: false,
            canSubmit: true,
            focused: true,
            generating: false,
            context: 'character',
        });
        await expect(page.locator(
            `#chat .mes[mesid="${assistantMessageIdForGeneration(lastVisibleMessageIdBeforeGeneration)}"]`,
        )).toHaveCount(1);
        const failedAttemptModels = await page.evaluate(() => window.__emberdeskStreamingRequests.map(request => request.model));
        expect(failedAttemptModels).toEqual(['gpt-4o-mini', 'gpt-4o-mini']);

        // The visible composer submits through the server, not the browser fetch stub.
        const retryRequests = await openAiModel({ content: 'Recovered retry text.' });
        await recovery.click();
        await expectMainChatTransportMarkersRetired(page);
        // The service replaces the transient failure notice with the follow-up turn.
        const recoveredRow = assistantRowForGeneration(page, lastVisibleMessageIdBeforeGeneration + 1);
        await expect(recoveredRow.locator('.mes_text')).toContainText('Recovered retry text.');
        await expect(page.locator('body')).not.toHaveAttribute('data-generating', 'true');
        await expect.poll(async () => page.evaluate(async () => (await window.__emberDeskTest.load('st-context')).getContext().streamingProcessor === null)).toBe(true);
        await expect(userRow).toHaveCount(1);
        await expect(assistantRowsAfterFailure).toHaveCount(0);
        await expect(userRowForGeneration(page, lastVisibleMessageIdBeforeGeneration + 1).locator('.mes_text')).toHaveText('Follow-up after provider failure.');
        await expect(page.locator('#chat .mes[mesid]')).toHaveCount(lastVisibleMessageIdBeforeGeneration + 4);
        await expect(page.locator('#chat .mes[is_user="true"]').filter({ hasText: 'Start a deterministic provider failure proof.' })).toHaveCount(1);
        expect(retryRequests).toHaveLength(1);
    });

    test('primary failure retries then fallback success reuses the same assistant row and clears partial text', async ({ page }) => {
        await testSetup.awaitST({ page });
        await selectCharacterInFreshChat(page, characterName);
        await enableOpenAiStreaming(page);
        await enableFallbackProvider(page);
        await installMessageEventCounters(page);
        await installStreamingFetchSequenceStub(page, {
            responses: [
                { chunks: ['Primary partial text.'], delayMs: 30, failAfterChunks: true },
                { chunks: [], delayMs: 30 },
                { chunks: ['Fallback final reply.'], delayMs: 30 },
            ],
        });

        const lastVisibleMessageIdBeforeGeneration = await getLastVisibleMessageId(page);
        await startGeneration(page, 'Start a deterministic fallback recovery proof.');
        await waitForGeneration(page);

        const userRow = userRowForGeneration(page, lastVisibleMessageIdBeforeGeneration);
        const assistantRow = assistantRowForGeneration(page, lastVisibleMessageIdBeforeGeneration);
        const duplicateAssistantRow = page.locator(
            `#chat .mes[is_user="false"][is_system="false"][mesid="${assistantMessageIdForGeneration(lastVisibleMessageIdBeforeGeneration) + 1}"]`,
        );

        await expect(userRow.locator('.mes_text')).toContainText('Start a deterministic fallback recovery proof.');
        await expect(assistantRow).toHaveCount(1);
        await expect(assistantRow.locator('.mes_text')).toContainText('Fallback final reply.');
        await expect(assistantRow.locator('.mes_text')).not.toContainText('Primary partial text.');
        await expect(duplicateAssistantRow).toHaveCount(0);
        await expect(assistantRow.getByRole('button', { name: 'Retry generation' })).toBeHidden();

        const requestBodies = await page.evaluate(() => window.__emberdeskStreamingRequests);
        expect(requestBodies).toHaveLength(3);
        expect(requestBodies[0].chat_completion_source).toBe('openai');
        expect(requestBodies[1].chat_completion_source).toBe('openai');
        expect(requestBodies[2].model).toBe('fallback-model');
        expect(requestBodies[2].custom_url).toBe(requestBodies[0].custom_url);
        expect(requestBodies[2]).not.toHaveProperty('openai_secret_marker');
        expect(requestBodies[2]).not.toHaveProperty('reverse_proxy');
        expect(requestBodies[2]).not.toHaveProperty('proxy_password');

        const messageEvents = await page.evaluate(() => window.__emberdeskStreamingMessageEvents);
        const renderedEvents = await page.evaluate(() => window.__emberdeskStreamingRenderedEvents);
        expect(messageEvents).toHaveLength(1);
        expect(renderedEvents).toHaveLength(1);
        expect(messageEvents[0].messageId).toBe(assistantMessageIdForGeneration(lastVisibleMessageIdBeforeGeneration));
        expect(renderedEvents[0].messageId).toBe(assistantMessageIdForGeneration(lastVisibleMessageIdBeforeGeneration));
    });

    test('provider failure before first token still restores composer recovery', async ({ page }) => {
        await testSetup.awaitST({ page });
        await selectCharacterInFreshChat(page, characterName);
        await enableOpenAiStreaming(page);
        await installStreamingFetchStub(page, {
            chunks: [],
            delayMs: 35,
            failAfterChunks: true,
        });

        const lastVisibleMessageIdBeforeGeneration = await getLastVisibleMessageId(page);
        await startGeneration(page, 'Start a deterministic pre-token provider failure proof.');
        await waitForGeneration(page, { allowFailure: true });

        const userRow = userRowForGeneration(page, lastVisibleMessageIdBeforeGeneration);
        await expect(userRow.locator('.mes_text')).toContainText('Start a deterministic pre-token provider failure proof.');

        const failedRow = assistantRowForGeneration(page, lastVisibleMessageIdBeforeGeneration);
        await expect(failedRow).toHaveCount(1);
        await expect(failedRow.locator('.generation_failure_notice')).toHaveText(generationFailureNotice);
        await page.locator('#send_textarea').fill('Follow-up after pre-token provider failure.');
        await expect(page.locator('#send_textarea')).toHaveValue('Follow-up after pre-token provider failure.');
        await expect(page.locator('body')).not.toHaveAttribute('data-generating', 'true');
        await expect.poll(async () => page.evaluate(async () => (await window.__emberDeskTest.load('st-context')).getContext().streamingProcessor === null)).toBe(true);
        await expectMainChatComposerState(page, {
            length: 'Follow-up after pre-token provider failure.'.length,
            empty: false,
            canSubmit: true,
            focused: true,
            generating: false,
            context: 'character',
        });
        const failedRequestCount = await page.evaluate(() => window.__emberdeskStreamingRequests.length);
        expect(failedRequestCount).toBe(2);
    });

    test('composer F7 keeps Enter as a newline on mobile', async ({ page }) => {
        await page.addInitScript(() => {
            Object.defineProperty(navigator, 'userAgent', {
                configurable: true,
                get: () => 'Mozilla/5.0 (Linux; Android 10; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
            });
        });
        await page.setViewportSize({ width: 390, height: 844 });
        await testSetup.awaitST({ page });
        await selectCharacterInFreshChat(page, characterName);
        await enableOpenAiStreaming(page);
        await installStreamingFetchStub(page, { chunks: ['Unexpected send.'] });
        const composer = page.locator('#send_textarea');
        await composer.fill('mobile draft');
        await composer.press('Enter');
        await expect(composer).toHaveValue('mobile draft\n');
        expect(await page.evaluate(() => window.__emberdeskStreamingRequests.length)).toBe(0);
    });

    test('keeps streaming stop and failure recovery reachable on mobile viewports', async ({ page }) => {
        await testSetup.awaitST({ page });
        await selectCharacterInFreshChat(page, characterName);
        await enableOpenAiStreaming(page);

        for (const viewport of mobileViewports) {
            await page.setViewportSize({ width: viewport.width, height: viewport.height });
            const composer = page.locator('#send_textarea');
            await expect(composer, `${viewport.name} composer`).toBeVisible();
            await expectReachableControlGeometry(page, '#send_textarea', `${viewport.name} composer`);
            await composer.focus();
            await expect(composer, `${viewport.name} composer focus`).toBeFocused();
            await expectMainChatComposerState(page, {
                length: 0,
                empty: true,
                canSubmit: false,
                focused: true,
                generating: false,
                context: 'character',
            });

            await installStreamingFetchStub(page, {
                chunks: [`${viewport.name} stop proof.`],
                delayMs: 120,
                keepOpenAfterChunks: true,
            });
            let lastVisibleMessageIdBeforeGeneration = await getLastVisibleMessageId(page);
            await startGeneration(page, `Start ${viewport.name} mobile stop proof.`);
            const streamingRow = assistantRowForGeneration(page, lastVisibleMessageIdBeforeGeneration);
            await expect(streamingRow.locator('.mes_text'), `${viewport.name} streaming row`).toBeVisible();
            await expect(page.locator('#mes_stop'), `${viewport.name} stop`).toBeVisible();
            await expectReachableControlGeometry(page, '#mes_stop', `${viewport.name} stop`);
            const stopped = await triggerStopGeneration(page, { throughDom: true });
            expect(stopped, `${viewport.name} stop trigger`).toBe(true);
            await waitForGeneration(page, { allowAbort: true });
            await expect(page.locator('body')).not.toHaveAttribute('data-generating', 'true');
            await expect(streamingRow, `${viewport.name} stopped row identity`).toHaveCount(1);

            await installStreamingFetchStub(page, {
                chunks: [`${viewport.name} failure recovery text.`],
                delayMs: 35,
                failAfterChunks: true,
            });
            lastVisibleMessageIdBeforeGeneration = await getLastVisibleMessageId(page);
            await startGeneration(page, `Start ${viewport.name} mobile provider failure proof.`);
            await waitForGeneration(page, { allowFailure: true });

            const failedRow = assistantRowForGeneration(page, lastVisibleMessageIdBeforeGeneration);
            await expect(failedRow.locator('.mes_text')).not.toContainText(`${viewport.name} failure recovery text.`);
            await expect(failedRow.locator('.generation_failure_notice')).toContainText(/生成失败|Generation failed/);
            const failedRequestCount = await page.evaluate(() => window.__emberdeskStreamingRequests.length);
            expect(failedRequestCount).toBe(2);
        }
    });
});
