import * as appChatRuntime from '/react/login/workspace/chat.js';

const runtime = appChatRuntime ?? globalThis.__emberDeskChatRuntime;
if (!runtime) throw new Error('Chat runtime is not installed.');

export const createChatViewCommands = (...args) => runtime.createChatViewCommands(...args);
export const createMessageOperations = (...args) => runtime.createMessageOperations(...args);
export const createMessageEditDeleteCommands = (...args) => runtime.createMessageEditDeleteCommands(...args);
export const createChatResultOperations = (...args) => runtime.createChatResultOperations(...args);
export const createFirstMessageFactory = (...args) => runtime.createFirstMessageFactory(...args);
export const createHistoryOperations = (...args) => runtime.createHistoryOperations(...args);
export const createPastChatsPresenter = (...args) => runtime.createPastChatsPresenter(...args);
export const createHistoryRecoveryOperations = (...args) => runtime.createHistoryRecoveryOperations(...args);
export const installHistoryPanelRuntime = (...args) => runtime.installHistoryPanelRuntime(...args);
export const getHistoryPanelRuntime = (...args) => runtime.getHistoryPanelRuntime(...args);
