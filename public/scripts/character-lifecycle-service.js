import { eventSource, event_types } from './events.js';
import { installCharacterLifecycleEvents } from '/react/login/workspace/character-lifecycle.js';

installCharacterLifecycleEvents((event, ...args) => eventSource.emit(event_types[event], ...args));

export * from '/react/login/workspace/character-lifecycle.js';
