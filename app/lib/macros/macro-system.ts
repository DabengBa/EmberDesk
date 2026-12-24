/**
 * Central entry point for the new macro system.
 *
 * Exposes the MacroEngine / MacroRegistry singletons and provides a
 * single registerMacros() function that wires up all built-in macro
 * definition sets (core, env, state, chat, time, variables, instruct).
 */

// Engine singletons and enums
import { MacroEngine } from './engine/MacroEngine.ts';
import { MacroRegistry, MacroCategory } from './engine/MacroRegistry.ts';
import { MacroLexer } from './engine/MacroLexer.ts';
import { MacroParser } from './engine/MacroParser.ts';
import { MacroCstWalker } from './engine/MacroCstWalker.ts';
import { MacroEnvBuilder } from './engine/MacroEnvBuilder.ts';

// Macro definition groups
import { registerCoreMacros } from './definitions/core-macros.ts';
import { registerEnvMacros } from './definitions/env-macros.ts';
import { registerStateMacros } from './definitions/state-macros.ts';
import { registerChatMacros } from './definitions/chat-macros.ts';
import { registerTimeMacros } from './definitions/time-macros.ts';
import { registerVariableMacros } from './definitions/variable-macros.ts';
import { registerInstructMacros } from './definitions/instruct-macros.ts';

// Re-export the category enum for external use
export { MacroCategory };

// Re-export most-used jsdoc definitions
/** @typedef {import('./engine/MacroRegistry.ts').MacroDefinitionOptions} MacroDefinitionOptions */
/** @typedef {import('./engine/MacroRegistry.ts').MacroDefinition} MacroDefinition */
/** @typedef {import('./engine/MacroRegistry.ts').MacroUnnamedArgDef} MacroUnnamedArgDef */
/** @typedef {import('./engine/MacroRegistry.ts').MacroListSpec} MacroListSpec */
/** @typedef {import('./engine/MacroRegistry.ts').MacroHandler} MacroHandler */
/** @typedef {import('./engine/MacroRegistry.ts').MacroExecutionContext} MacroExecutionContext */

/** @typedef {import('chevrotain').CstNode} CstNode */
/** @typedef {import('./engine/MacroEnv.types.ts').MacroEnv} MacroEnv */
/** @typedef {import('./engine/MacroEnv.types.ts').MacroEnvNames} MacroEnvNames */
/** @typedef {import('./engine/MacroEnv.types.ts').MacroEnvCharacter} MacroEnvCharacter */
/** @typedef {import('./engine/MacroEnv.types.ts').MacroEnvSystem} MacroEnvSystem */
/** @typedef {import('./engine/MacroEnv.types.ts').MacroEnvFunctions} MacroEnvFunctions */

export const macros = {
    // engine singletons
    // MacroEngine imports built-ins that reach this module during startup.
    get engine() { return MacroEngine; },
    set engine(value) {
        Object.defineProperty(this, 'engine', { value, writable: true, enumerable: true, configurable: true });
    },
    registry: MacroRegistry,
    envBuilder: MacroEnvBuilder,
    lexer: MacroLexer,
    parser: MacroParser,
    get cstWalker() { return MacroCstWalker; },
    set cstWalker(value) {
        Object.defineProperty(this, 'cstWalker', { value, writable: true, enumerable: true, configurable: true });
    },

    // enums
    category: MacroCategory,

    // shorthand functions
    register: MacroRegistry.registerMacro.bind(MacroRegistry),
    registerAlias: MacroRegistry.registerMacroAlias.bind(MacroRegistry),
};

/**
 * Registers all built-in macros in a well-defined order.
 * Intended to be called once during app initialization.
 */
export function initRegisterMacros() {
    // Core utilities and generic helpers
    registerCoreMacros();

    // Env / character / system / extras
    registerEnvMacros();

    // Runtime state tracking (events etc.)
    registerStateMacros();

    // Chat/history inspection macros
    registerChatMacros();

    // Time / date / durations
    registerTimeMacros();

    // Variable and instruct macros
    registerVariableMacros();
    registerInstructMacros();
}
