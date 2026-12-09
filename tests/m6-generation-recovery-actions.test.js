import { expect, jest, test } from '@jest/globals';
import { createGenerationRecoveryActions } from '../app/lib/generation/recovery-actions.js';

function fixture(overrides = {}) {
    const chat = [
        { mes: 'user', is_user: true },
        { mes: 'reply', is_user: false, is_system: false, extra: { reasoning: 'secret', token_count: 5 } },
    ];
    const ports = {
        getChat: () => chat,
        setMessageUiState: jest.fn(),
        clearMessageUiState: jest.fn(),
        scheduleRefresh: jest.fn(),
        mountMessageList: jest.fn(async () => {}),
        replaceRecoveryMessage: jest.fn(async () => 'replaced'),
        t: strings => strings[0],
        ...overrides,
    };
    return { chat, ports, actions: createGenerationRecoveryActions(ports) };
}

test('recovery status mutations go through the C-owned row state owner', () => {
    const { ports, actions } = fixture();
    actions.clearGenerationAutoRecoveryStatus(1);
    expect(ports.setMessageUiState).toHaveBeenCalledWith(1, {
        recoveryStatus: null, recoveryStage: null, failureNoticeVisible: false,
    });
    actions.showGenerationAutoRecoveryStatus(2, 'retrying', 'fallback');
    expect(ports.setMessageUiState).toHaveBeenCalledWith(2, {
        recoveryStatus: 'retrying', recoveryStage: 'fallback', failureNoticeVisible: false,
    });
    actions.showGenerationFailureRecovery(3);
    expect(ports.setMessageUiState).toHaveBeenCalledWith(3, {
        recoveryStatus: null, recoveryStage: null, failureNoticeVisible: true,
    });
});

test('clearing a generation attempt only mutates assistant message data and calls C mutation', () => {
    const { chat, ports, actions } = fixture();
    actions.clearGenerationAttemptMessage(1);
    expect(chat[1]).toEqual({ mes: '', is_user: false, is_system: false, extra: {} });
    expect(ports.clearMessageUiState).toHaveBeenCalledWith(1);
    expect(ports.mountMessageList).toHaveBeenCalledTimes(1);
});

test('recovery replacement injects a React refresh renderer without touching DOM', async () => {
    const { ports, actions } = fixture();
    await expect(actions.replaceAssistantRecoveryMessage(1, { status: 'retry' })).resolves.toBe('replaced');
    const options = ports.replaceRecoveryMessage.mock.calls[0][1];
    expect(options.status).toBe('retry');
    options.render();
    expect(ports.scheduleRefresh).toHaveBeenCalledTimes(1);
    expect(actions.getGenerationLifecycleStatusLabels()).toEqual({
        primaryRetry: '正在重试',
        fallback: '正在使用备用服务商',
    });
});

test('assistant recovery ids reject users and system rows', () => {
    const { chat, actions } = fixture();
    chat.push({ mes: 'system', is_user: false, is_system: true });
    expect(actions.isAssistantRecoveryMessageId(1)).toBe(true);
    expect(actions.isAssistantRecoveryMessageId(0)).toBe(false);
    expect(actions.isAssistantRecoveryMessageId(2)).toBe(false);
    expect(actions.isAssistantRecoveryMessageId(-1)).toBe(false);
});
