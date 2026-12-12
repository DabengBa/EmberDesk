import { beforeEach, expect, jest, test } from '@jest/globals';
import { createMainChatGenerationTransportProjection } from '../app/lib/generation/transport-projection.js';

function fixture(overrides = {}) {
    const storage = {};
    const refresh = jest.fn();
    const chat = [
        { mes: 'hello', is_user: true },
        { mes: '...', is_user: false, is_system: false },
        { mes: 'final reply', is_user: false, is_system: false, extra: {} },
    ];
    let processor = null;
    let generating = false;
    const ports = {
        storage,
        getRecoveryUiState: jest.fn(() => ({ recovery: null, failure: null })),
        getMessageUiState: jest.fn(() => new Map()),
        getStreamingProcessor: jest.fn(() => processor),
        setStreamingProcessor: value => { processor = value; },
        getChat: () => chat,
        isGenerating: () => generating,
        setIsGenerating: value => { generating = value; },
        findRegenerateTurnStart: jest.fn(() => 1),
        getStreamingControlState: jest.fn(state => ({ state })),
        getStreamingTransportState: jest.fn(state => ({ phase: 'idle', ...state })),
        scheduleRefresh: refresh,
        ...overrides,
    };
    return { ports, storage, refresh, chat, projection: createMainChatGenerationTransportProjection(ports) };
}

beforeEach(() => {
    delete globalThis.__emberDeskTestTransportStore;
});

test('quiet snapshots are isolated and refresh the React projection', () => {
    const { projection, refresh, ports } = fixture({ storage: globalThis });
    const snapshot = { phase: 'streaming', nested: { value: 1 } };
    projection.rememberMainChatQuietTransportSnapshot(snapshot);
    snapshot.nested.value = 2;

    expect(ports.storage.__emberDeskMainChatQuietTransportStore.latestSnapshot).toEqual({
        phase: 'streaming', nested: { value: 1 },
    });
    expect(projection.getMainChatQuietTransportBridgeState()).toMatchObject({ phase: 'streaming' });
    expect(refresh).toHaveBeenCalledTimes(1);
    projection.rememberMainChatQuietTransportSnapshot(null);
    expect(refresh).toHaveBeenCalledTimes(1);
});

test('quiet stop exceptions cover AbortError and aborted generation messages', () => {
    const { projection } = fixture();
    expect(projection.isMainChatQuietTransportStopException({ name: 'AbortError' })).toBe(true);
    expect(projection.isMainChatQuietTransportStopException(new Error('Generation was aborted.'))).toBe(true);
    expect(projection.isMainChatQuietTransportStopException(new Error('network down'))).toBe(false);
});

test('recovery UI derives the last visible recovery and failure rows from C state', () => {
    const { ports, projection } = fixture();
    ports.getMessageUiState.mockReturnValue(new Map([
        ['1', { recoveryStatus: 'retrying', recoveryStage: 'fallback' }],
        ['2', { failureNoticeVisible: true }],
    ]));
    expect(projection.getMainChatRecoveryUiState()).toEqual({
        recovery: { messageId: 1, status: 'retrying', stage: 'fallback' },
        failure: { messageId: 2, noticeVisible: true },
    });
});

test('stopped terminal snapshots win over late error snapshots while no processor is active', () => {
    const { projection, ports } = fixture();
    projection.rememberMainChatStreamingTransportTerminalSnapshot({ phase: 'stopped', activeMessageId: 2 });
    expect(projection.shouldPreferStoppedMainChatTerminalSnapshot('error')).toBe(true);
    expect(projection.getMainChatStreamingTransportBridgeState()).toMatchObject({ phase: 'stopped', activeMessageId: 2 });
    ports.setStreamingProcessor({ isStopped: false, isFinished: false });
    expect(projection.shouldPreferStoppedMainChatTerminalSnapshot('error')).toBe(false);
});

test('visible terminal snapshots fall back to the last assistant message and non-placeholder text', () => {
    const { projection, ports } = fixture();
    projection.rememberMainChatStreamingTransportVisibleTerminal('completed');
    const snapshot = ports.storage.__emberDeskMainChatStreamingTransportStore.latestTerminalSnapshot;
    expect(snapshot).toMatchObject({
        phase: 'completed',
        activeMessageId: 2,
        observedTokenCount: 1,
        observedChunkCount: 1,
    });
});

test('busy workspace regenerate control state points at the turn start plus invocations', () => {
    const { projection, ports } = fixture();
    const runView = { kind: 'regenerate', invocations: ['one'], reconciling: false };
    ports.getRecoveryUiState = jest.fn(() => ({ recovery: null, failure: null }));
    const busy = { busy: () => true, display: () => runView };
    const state = projection.getMainChatGenerationControlBridgeState(busy);
    expect(ports.getStreamingControlState).toHaveBeenCalledWith({
        isGenerating: true,
        hasStreamingProcessor: true,
        activeMessageId: 2,
    });
    expect(state).toEqual({ state: {
        isGenerating: true, hasStreamingProcessor: true, activeMessageId: 2,
    } });
});

test('busy workspace generation is reflected by the streaming transport bridge', () => {
    const { projection, ports } = fixture({
        getWorkspaceGeneration: () => ({
            busy: () => true,
            display: () => ({ kind: 'send', text: 'Unified ', pendingText: 'Unified composer transport proof.', invocations: [], reconciling: false }),
        }),
        getStreamingTransportState: jest.fn(state => ({
            phase: state.observedTokenCount > 0 ? 'streaming' : 'idle',
            ...state,
        })),
    });
    const state = projection.getMainChatStreamingTransportBridgeState();
    expect(ports.getStreamingTransportState).toHaveBeenCalledWith(expect.objectContaining({
        isGenerating: true,
        hasStreamingProcessor: true,
        observedTokenCount: 1,
        activeMessageId: 4,
    }));
    expect(state.phase).toBe('streaming');
    expect(state.activeMessageId).toBe(4);
});

test('root control wrapper reads the live workspace generation owner', () => {
    let current = { busy: () => false, display: () => null };
    const { projection, ports } = fixture({ getWorkspaceGeneration: () => current });
    expect(projection.getGenerationControlBridgeState()).toMatchObject({ state: { isGenerating: false } });
    current = {
        busy: () => true,
        display: () => ({ kind: 'regenerate', invocations: ['one'], reconciling: false }),
    };
    expect(projection.getGenerationControlBridgeState()).toMatchObject({
        state: { isGenerating: true, activeMessageId: 2 },
    });
    expect(ports.getStreamingControlState).toHaveBeenCalledTimes(2);
});
