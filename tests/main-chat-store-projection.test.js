import { describe, expect, test, jest } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const {
    buildMainChatMessageRecord,
    buildMainChatSnapshotFromLegacyChat,
    invalidateMainChatRenderProjection,
} = await import('../app/lib/chat/chat-render-model.js');

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const projectionPath = path.join(repoRoot, 'app', 'lib', 'chat', 'chat-render-model.js');

function createFormatMessage() {
    return (text, _name, _isSystem, _isUser, messageId, _sanitizerOverrides = {}, isReasoning = false) => {
        const prefix = isReasoning ? 'reasoning' : 'message';
        return `<p data-message-id="${messageId}" data-kind="${prefix}">${String(text ?? '')}</p>`;
    };
}

describe('main chat store projection', () => {
    test('invalidates cached formatted CSS when character authorization changes', () => {
        const chat = [{ name: 'Assistant', mes: 'x', extra: {} }];
        const formatMessage = jest.fn(createFormatMessage());
        const options = { chatId: 'authorization-test', chat, formatMessage };
        buildMainChatSnapshotFromLegacyChat({ ...options, allowExternalMedia: false });
        const before = formatMessage.mock.calls.length;
        buildMainChatSnapshotFromLegacyChat({ ...options, allowExternalMedia: true });
        expect(formatMessage.mock.calls.length).toBeGreaterThan(before);
    });
    test('is a DOM-free projection boundary', () => {
        const source = fs.readFileSync(projectionPath, 'utf8');

        expect(source).toContain('buildChatMessageRichBodyRender');
        expect(source).toContain('messagesById');
        expect(source).not.toMatch(/\bHTMLElement\b/);
        expect(source).not.toMatch(/\bquerySelector(?:All)?\b/);
        expect(source).not.toContain('innerHTML');
        expect(source).not.toContain('globalThis.SillyTavern');
        expect(source).not.toContain('eventSource');
    });

    test('builds a typed message record from stored chat data without message DOM', () => {
        const record = buildMainChatMessageRecord({
            name: 'Assistant',
            mes: 'Hello **world**',
            is_user: false,
            is_system: false,
            send_date: '2026-08-14T00:00:01.000Z',
            extra: {
                reasoning: 'thinking',
                media: [{ type: 'image', url: '/files/image.png', title: 'Image' }],
            },
        }, {
            messageId: 4,
            timestamp: 'August 14, 2026 12:00 AM',
            formatMessage: createFormatMessage(),
        });

        expect(record).toEqual(expect.objectContaining({
            id: '4',
            role: 'character',
            name: 'Assistant',
            content: 'Hello **world**',
            timestamp: 'August 14, 2026 12:00 AM',
            state: 'finalized',
            rootClassNames: expect.arrayContaining(['reasoning']),
            render: expect.objectContaining({
                messageHtml: expect.stringContaining('Hello **world**'),
                reasoningHtml: expect.stringContaining('thinking'),
                mediaHtml: expect.stringContaining('/files/image.png'),
            }),
        }));
        expect(JSON.stringify(record)).not.toContain('HTMLElement');
    });

    test('formats display text and preserves reasoning and media in the React projection', () => {
        const formatMessage = jest.fn(createFormatMessage());
        const record = buildMainChatMessageRecord({
            name: 'A', mes: 'original', is_user: false, is_system: false,
            extra: { display_text: 'display', reasoning: 'thinking', media: [{ type: 'image', url: '/files/image.png' }] },
        }, { messageId: 4, formatMessage });
        expect(formatMessage).toHaveBeenCalledWith('display', 'A', false, false, 4, {}, false);
        expect(record.render.messageHtml).toContain('display');
        expect(record.render.reasoningHtml).toContain('thinking');
        expect(record.render.mediaHtml).toContain('/files/image.png');
    });

    test('projects full chat order with rich records limited to the visible window', () => {
        const snapshot = buildMainChatSnapshotFromLegacyChat({
            chatId: 'chat-1',
            chat: [
                { name: 'User', mes: 'hello', is_user: true, is_system: false, extra: {} },
                { name: 'Assistant', mes: 'hi', is_user: false, is_system: false, extra: {} },
            ],
            formatMessage: jest.fn(createFormatMessage()),
            timestampForMessage: (_message, messageId) => `timestamp-${messageId}`,
            visibleMessageIds: ['1'],
            composer: {
                value: 'next',
                activeContext: 'character',
                focused: true,
                disabled: false,
            },
            generation: {
                phase: 'streaming',
                activeMessageId: '1',
            },
            streaming: {
                phase: 'streaming',
                activeMessageId: '1',
                observedTokenCount: 3,
            },

            window: {
                visibleMessageIds: ['1'],
                anchorMessageId: '1',
                showMoreVisible: true,
                scrollTop: 10,
                scrollHeight: 400,
                clientHeight: 200,
                scrollRestore: {
                    anchorMessageId: '1',
                    anchorViewportOffset: 120,
                    scrollTop: 300,
                    wasNearBottom: false,
                },
            },
        });

        expect(snapshot).toEqual(expect.objectContaining({
            chatId: 'chat-1',
            orderedMessageIds: ['0', '1'],
            messagesById: expect.objectContaining({
                '1': expect.objectContaining({ id: '1', role: 'character', timestamp: 'timestamp-1' }),
            }),
            composer: expect.objectContaining({ value: 'next', activeContext: 'character' }),
            generation: { phase: 'streaming', activeMessageId: '1' },
            streaming: { phase: 'streaming', activeMessageId: '1', observedTokenCount: 3 },

            window: expect.objectContaining({
                visibleMessageIds: ['1'],
                anchorMessageId: '1',
                showMoreVisible: true,
                scrollRestore: expect.objectContaining({
                    anchorMessageId: '1',
                    anchorViewportOffset: 120,
                    scrollTop: 300,
                    wasNearBottom: false,
                }),
            }),
        }));
        expect(snapshot.messagesById).not.toHaveProperty('0');
    });

    test('keeps full chat ordering while avoiding formatting hidden records', () => {
        const formatMessage = jest.fn(createFormatMessage());
        const snapshot = buildMainChatSnapshotFromLegacyChat({
            chat: [
                { name: 'User', mes: 'older', is_user: true, is_system: false, extra: {} },
                { name: 'Assistant', mes: 'visible-1', is_user: false, is_system: false, extra: {} },
                { name: 'Assistant', mes: 'visible-2', is_user: false, is_system: false, extra: {} },
            ],
            formatMessage,
            visibleMessageIds: ['1', '2'],
            window: {
                visibleMessageIds: ['1', '2'],
            },
        });

        expect(snapshot.orderedMessageIds).toEqual(['0', '1', '2']);
        expect(Object.keys(snapshot.messagesById)).toEqual(['1', '2']);
        expect(snapshot.window.visibleMessageIds).toEqual(['1', '2']);
        expect(formatMessage).toHaveBeenCalledTimes(2);
    });

    test('projects transient message controls from data instead of message DOM', () => {
        const snapshot = buildMainChatSnapshotFromLegacyChat({
            chat: [{
                name: 'Assistant',
                mes: '',
                is_user: false,
                is_system: false,
                extra: {},
            }],
            formatMessage: createFormatMessage(),
            visibleMessageIds: ['0'],
            messageUiById: {
                '0': {
                    recoveryStatus: '正在使用备用服务商',
                    recoveryStage: 'fallback',
                    failureNoticeVisible: true,
                    actionsExpanded: true,
                },
            },
        });

        expect(snapshot.messagesById['0']).toEqual(expect.objectContaining({
            recoveryStatus: '正在使用备用服务商',
            recoveryStage: 'fallback',
            failureNoticeVisible: true,
            actionsExpanded: true,
        }));
    });

    test('projects legacy DOM affordances (timer, prompt, media display) as data', () => {
        const record = buildMainChatMessageRecord({
            name: 'Assistant',
            mes: 'Answer',
            is_user: false,
            is_system: false,
            extra: {
                token_count: 42,
                reasoning_duration: 1200,
                media: [{ type: 'image', url: '/files/x.png' }],
                inline_image: false,
            },
        }, {
            messageId: 0,
            formatMessage: createFormatMessage(),
            chatLength: 1,
            timerForMessage: () => ({ timerValue: '4.2s', timerTitle: 'Generation took 4.2s' }),
            mediaDisplayForMessage: () => 'gallery',
            hasItemizedPromptForMessage: () => true,
        });

        expect(record).toEqual(expect.objectContaining({
            timer: '4.2s',
            timerTitle: 'Generation took 4.2s',
            promptButtonVisible: true,
            mediaDisplay: 'gallery',
            inlineMediaText: true,
            reasoningState: 'hidden',
        }));
    });

    test('marks reasoning state done for stored reasoning and thinking while streaming', () => {
        const done = buildMainChatMessageRecord({
            name: 'A', mes: 'x', is_user: false, is_system: false,
            extra: { reasoning: 'chain', reasoning_type: 'model' },
        }, { messageId: 0, formatMessage: createFormatMessage() });
        const streaming = buildMainChatMessageRecord({
            name: 'A', mes: 'x', is_user: false, is_system: false,
            extra: { reasoning: 'chain', streaming: true },
        }, { messageId: 0, formatMessage: createFormatMessage() });

        expect(done.reasoningState).toBe('done');
        expect(done.reasoningType).toBe('model');
        expect(streaming.reasoningState).toBe('thinking');
    });

    test('suppresses the itemized-prompt button on user messages', () => {
        const record = buildMainChatMessageRecord({
            name: 'User', mes: 'hi', is_user: true, is_system: false, extra: {},
        }, {
            messageId: 0,
            formatMessage: createFormatMessage(),
            hasItemizedPromptForMessage: () => true,
        });

        expect(record.promptButtonVisible).toBe(false);
        expect(record.mediaDisplay).toBeNull();
    });

    test('projects the React editing lifecycle state from transient edit ownership', () => {
        const snapshot = buildMainChatSnapshotFromLegacyChat({
            chat: [{
                name: 'Assistant',
                mes: 'Editable response',
                is_user: false,
                is_system: false,
                extra: {},
            }],
            formatMessage: createFormatMessage(),
            visibleMessageIds: ['0'],
            messageUiById: {
                '0': {
                    editing: true,
                    editText: 'Draft response',
                },
            },
        });

        expect(snapshot.messagesById['0']).toEqual(expect.objectContaining({
            state: 'editing',
            editing: true,
            editText: 'Draft response',
        }));
    });

    test('projects controlled reasoning state from transient UI ownership instead of message DOM', () => {
        const snapshot = buildMainChatSnapshotFromLegacyChat({
            chat: [{
                name: 'Assistant',
                mes: 'Visible response',
                is_user: false,
                is_system: false,
                extra: {
                    reasoning: 'Stored reasoning',
                },
            }],
            formatMessage: createFormatMessage(),
            visibleMessageIds: ['0'],
            messageUiById: {
                '0': {
                    reasoningOpen: true,
                    reasoningEditing: true,
                    reasoningEditText: 'Draft reasoning',
                },
            },
        });

        expect(snapshot.messagesById['0']).toEqual(expect.objectContaining({
            reasoningOpen: true,
            reasoningEditing: true,
            reasoningEditText: 'Draft reasoning',
            rootClassNames: expect.arrayContaining(['reasoning']),
        }));
    });

    test('is connected to the main-chat composition root as a data snapshot', () => {
        const scriptSource = fs.readFileSync(path.join(repoRoot, 'app', 'components', 'main-chat', 'main-chat-runtime-bridge-state.js'), 'utf8');

        expect(scriptSource).toContain("from '/react/login/workspace/chat-render-model.js';");
        expect(scriptSource).toContain('const mainChatSnapshot = buildMainChatSnapshot(deps, proj);');
        expect(scriptSource).toContain('messageCount: mainChatSnapshot.orderedMessageIds.length,');
        expect(scriptSource).toContain('chat: projectedChat,');
        expect(scriptSource).toContain('formatMessage: messageFormatting,');
    });

    test('assigns stable uids that survive array splices', () => {
        const chat = [
            { name: 'User', mes: 'first', is_user: true, is_system: false, extra: {} },
            { name: 'Assistant', mes: 'second', is_user: false, is_system: false, extra: {} },
            { name: 'Assistant', mes: 'third', is_user: false, is_system: false, extra: {} },
        ];
        const formatMessage = createFormatMessage();

        const before = buildMainChatSnapshotFromLegacyChat({
            chatId: 'uid-chat',
            chat,
            formatMessage,
            visibleMessageIds: ['0', '1', '2'],
        });
        const secondUid = before.messagesById['1'].uid;
        const thirdUid = before.messagesById['2'].uid;
        expect(secondUid).toBeTruthy();
        expect(thirdUid).toBeTruthy();
        expect(secondUid).not.toBe(thirdUid);

        chat.splice(0, 1);
        const after = buildMainChatSnapshotFromLegacyChat({
            chatId: 'uid-chat',
            chat,
            formatMessage,
            visibleMessageIds: ['0', '1'],
        });

        expect(after.messagesById['0'].uid).toBe(secondUid);
        expect(after.messagesById['1'].uid).toBe(thirdUid);
    });

    test('reuses unchanged records across rebuilds without reformatting', () => {
        const chat = [
            { name: 'User', mes: 'kept-0', is_user: true, is_system: false, extra: {} },
            { name: 'Assistant', mes: 'kept-1', is_user: false, is_system: false, extra: {} },
        ];
        const formatMessage = jest.fn(createFormatMessage());

        const first = buildMainChatSnapshotFromLegacyChat({
            chatId: 'reuse-chat',
            chat,
            formatMessage,
            visibleMessageIds: ['0', '1'],
        });
        expect(formatMessage).toHaveBeenCalledTimes(2);

        const second = buildMainChatSnapshotFromLegacyChat({
            chatId: 'reuse-chat',
            chat,
            formatMessage,
            visibleMessageIds: ['0', '1'],
        });

        expect(formatMessage).toHaveBeenCalledTimes(2);
        expect(second.messagesById['0']).toBe(first.messagesById['0']);
        expect(second.messagesById['1']).toBe(first.messagesById['1']);
    });

    test('rebuilds only when content, ui state, or membership actually changes', () => {
        const chat = [
            { name: 'User', mes: 'a', is_user: true, is_system: false, extra: {} },
            { name: 'Assistant', mes: 'b', is_user: false, is_system: false, extra: {} },
        ];
        const formatMessage = jest.fn(createFormatMessage());
        const build = (overrides = {}) => buildMainChatSnapshotFromLegacyChat({
            chatId: 'drift-chat',
            chat,
            formatMessage,
            visibleMessageIds: ['0', '1'],
            ...overrides,
        });

        const baseline = build();
        expect(formatMessage).toHaveBeenCalledTimes(2);

        // In-place content mutation must not be served from the reused record.
        chat[1].mes = 'b-edited';
        const edited = build();
        expect(edited.messagesById['1'].content).toBe('b-edited');
        expect(formatMessage.mock.calls.length).toBeGreaterThan(2);

        // Transient UI changes rebuild the record so the row rerenders.
        const withUi = build({ messageUiById: { '1': { actionsExpanded: true } } });
        expect(withUi.messagesById['1'].actionsExpanded).toBe(true);
        expect(withUi.messagesById['1']).not.toBe(edited.messagesById['1']);

        // Membership changes reset reuse entirely.
        chat.splice(0, 1);
        const spliced = build({ visibleMessageIds: ['0'] });
        expect(spliced.messagesById['0'].content).toBe('b-edited');
    });

    test('invalidation forces records to rebuild for display-context changes', () => {
        const chat = [{ name: 'Assistant', mes: 'ctx', is_user: false, is_system: false, extra: {} }];
        const formatMessage = jest.fn(createFormatMessage());
        const build = () => buildMainChatSnapshotFromLegacyChat({
            chatId: 'invalidate-chat',
            chat,
            formatMessage,
            visibleMessageIds: ['0'],
        });

        const first = build();
        const callsAfterFirst = formatMessage.mock.calls.length;
        build();
        expect(formatMessage.mock.calls.length).toBe(callsAfterFirst);

        invalidateMainChatRenderProjection();
        const rebuilt = build();
        expect(formatMessage.mock.calls.length).toBeGreaterThan(callsAfterFirst);
        expect(rebuilt.messagesById['0']).not.toBe(first.messagesById['0']);
    });

    test('reuses historical records during streaming when projectedChat is a new array wrapper', () => {
        const userMsg = { name: 'User', mes: 'question', is_user: true, is_system: false, extra: {} };
        const assistantMsg = { name: 'Assistant', mes: 'tok1', is_user: false, is_system: false, extra: {} };
        const formatMessage = jest.fn(createFormatMessage());

        const first = buildMainChatSnapshotFromLegacyChat({
            chatId: 'stream-reuse-chat',
            chat: [userMsg, assistantMsg],
            formatMessage,
            visibleMessageIds: ['0', '1'],
        });
        expect(formatMessage).toHaveBeenCalledTimes(2);

        assistantMsg.mes = 'tok1 tok2';
        const second = buildMainChatSnapshotFromLegacyChat({
            chatId: 'stream-reuse-chat',
            chat: [userMsg, assistantMsg],
            formatMessage,
            visibleMessageIds: ['0', '1'],
        });

        expect(second.messagesById['0']).toBe(first.messagesById['0']);
        expect(second.messagesById['1']).not.toBe(first.messagesById['1']);
        expect(second.messagesById['1'].content).toBe('tok1 tok2');
        expect(formatMessage).toHaveBeenCalledTimes(3);
    });
});
