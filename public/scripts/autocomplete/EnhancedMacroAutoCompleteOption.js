import { AutoCompleteOption } from './AutoCompleteOption.js';
import {
    formatMacroSignature,
    createSourceIndicator,
    createAliasIndicator,
    renderMacroDetails,
} from '../macros/engine/MacroBrowser.js';
import { getArityWarning, renderWarning, renderScopedContentInfo, renderArgumentHint } from './EnhancedMacroDetailsHints.js';
import { styleMacroAutocompleteDetails, styleMacroAutocompleteItem } from './MacroAutoCompleteStyles.js';
import { VariableShorthandType, VariableShorthandDefinitions, ValidVariableShorthandSymbols, isValidVariableShorthandName, VariableOperatorDefinitions } from './MacroVariableDefinitions.js';
import { parseMacroContext } from './MacroContextParser.js';
export { VariableShorthandType, VariableShorthandDefinitions, ValidVariableShorthandSymbols, isValidVariableShorthandName, VariableOperatorDefinitions, parseMacroContext };

import { MacroFlagAutoCompleteOption, VariableShorthandAutoCompleteOption, VariableOperatorAutoCompleteOption } from './VariableContextAutoCompleteOptions.js';
import { VariableNameAutoCompleteOption } from './VariableNameAutoCompleteOption.js';
import { VariableValueContextAutoCompleteOption } from './VariableValueAutoCompleteOption.js';
import { MacroClosingTagAutoCompleteOption, SimpleAutoCompleteOption } from './MacroClosingAutoCompleteOptions.js';

export {
    MacroFlagAutoCompleteOption,
    VariableShorthandAutoCompleteOption,
    VariableNameAutoCompleteOption,
    VariableOperatorAutoCompleteOption,
    VariableValueContextAutoCompleteOption,
    MacroClosingTagAutoCompleteOption,
    SimpleAutoCompleteOption,
};

/** @typedef {import('../macros/engine/MacroRegistry.js').MacroDefinition} MacroDefinition */

/**
 * Macro context passed from the parser to provide cursor position info.
 * @typedef {Object} MacroAutoCompleteContext
 * @property {string} fullText - The full macro text being typed (without {{ }}).
 * @property {number} cursorOffset - Cursor position within the macro text.
 * @property {string} paddingBefore - Padding before the macro identifier/flags.
 * @property {string} identifier - The macro identifier (name).
 * @property {number} identifierStart - Start position of the identifier within the macro text.
 * @property {string[]} flags - Array of flag symbols typed (e.g., ['!', '?']).
 * @property {string|null} currentFlag - The flag symbol cursor is currently on (last typed flag), or null.
 * @property {boolean} isInFlagsArea - Whether cursor is in the flags area (before identifier starts).
 * @property {string[]} args - Array of arguments typed so far.
 * @property {number} currentArgIndex - Index of the argument being typed (-1 if on identifier).
 * @property {boolean} isTypingSeparator - Whether cursor is on a partial separator (single ':').
 * @property {boolean} isTypingClosingBrace - Whether cursor is typing the first closing brace on a standalone macro.
 * @property {boolean} hasSpaceAfterIdentifier - Whether there's a space after the identifier (for space-separated args).
 * @property {boolean} hasSpaceArgContent - Whether there's actual content after the space (not just whitespace).
 * @property {number} separatorCount - Number of '::' separators found.
 * @property {boolean} [isInScopedContent] - Whether cursor is in scoped content (after }} but before closing tag).
 * @property {boolean} [isScopedContentOptional] - Whether the scoped content is optional (for display purposes).
 * @property {string} [scopedMacroName] - Name of the scoped macro if in scoped content.
 * @property {boolean} isVariableShorthand - Whether this is a variable shorthand (starts with . or $).
 * @property {'.'|'$'|null} variablePrefix - The variable prefix (. for local, $ for global), or null.
 * @property {string} variableName - The variable name being typed (after the prefix).
 * @property {number} variableNameEnd - The end of the variable name (for partial matches).
 * @property {string|null} variableOperator - The operator typed (=, ++, --, +=), or null.
 * @property {number} variableOperatorEnd - The end of the variable operator (for partial matches).
 * @property {string} variableValue - The value after the operator (for = and +=).
 * @property {boolean} isTypingVariableName - Whether cursor is in the variable name area.
 * @property {boolean} isTypingOperator - Whether cursor is at/after variable name, ready for operator.
 * @property {boolean} isTypingValue - Whether cursor is after an operator that requires a value.
 * @property {boolean} [hasInvalidTrailingChars] - Whether there are invalid characters after the variable name.
 * @property {string} [invalidTrailingChars] - The invalid trailing characters (for error display).
 * @property {string} [partialOperator] - Partial operator prefix being typed ('+' or '-').
 * @property {boolean} [isOperatorComplete] - Whether a complete operator (++ or --) was typed that doesn't need a value.
 */

/**
 * @typedef {Object} EnhancedMacroAutoCompleteOptions
 * @property {boolean} [noBraces=false] - If true, display without {{ }} braces (for use as values, e.g., in {{if}} conditions).
 * @property {string} [paddingAfter=''] - Whitespace to add before closing }} (for matching opening whitespace style).
 * @property {boolean} [closeWithBraces=false] - If true, the completion will add }} to close the macro.
 * @property {string[]} [flags=[]] - The currently already written flags for this autocomplete.
 * @property {string} [currentFlag] - The current flag that is present, if any.
 * @property {string} [fullText] - The currently written full text.
 */

export class EnhancedMacroAutoCompleteOption extends AutoCompleteOption {
    /** @type {MacroDefinition} */
    #macro;

    /** @type {MacroAutoCompleteContext|null} */
    #context = null;

    /** @type {EnhancedMacroAutoCompleteOptions|null} */
    #options = null;

    /** @type {boolean} */
    #noBraces = false;

    /** @type {string} */
    #paddingAfter = '';

    /**
     * @param {MacroDefinition} macro - The macro definition from MacroRegistry.
     * @param {MacroAutoCompleteContext|EnhancedMacroAutoCompleteOptions|null} [contextOrOptions] - Context for argument hints, or options object.
     */
    constructor(macro, contextOrOptions = null) {
        // Use the macro name as the autocomplete key
        super(macro.name, '{{');
        this.#macro = macro;

        // Detect if second argument is context or options
        // Context has 'identifier' property, options may have 'noBraces'
        if (contextOrOptions && typeof contextOrOptions === 'object') {
            if ('noBraces' in contextOrOptions || 'paddingAfter' in contextOrOptions || 'closeWithBraces' in contextOrOptions) {
                // It's an options object
                this.#options = /** @type {EnhancedMacroAutoCompleteOptions} */ (contextOrOptions);
                this.#noBraces = this.#options.noBraces ?? false;
                this.#paddingAfter = this.#options.paddingAfter ?? '';

                // If noBraces mode with closeWithBraces, complete with name + padding + }}
                if (this.#options.closeWithBraces) {
                    this.valueProvider = () => `${macro.name}${this.#paddingAfter}}}`;
                    this.makeSelectable = true;
                }
            } else {
                // It's a context object
                this.#context = /** @type {MacroAutoCompleteContext} */ (contextOrOptions);
            }
        }

        // nameOffset = 2 to skip the {{ prefix in the display (formatMacroSignature includes braces)
        // When noBraces is true, nameOffset = 0 since we don't show braces
        this.nameOffset = this.#noBraces ? 0 : 2;

        // For macros that take no arguments, auto-complete with closing }} (unless already set by options)
        if (!this.valueProvider) {
            const takesNoArgs = macro.minArgs === 0 && macro.maxArgs === 0 && macro.list === null;
            if (takesNoArgs) {
                this.valueProvider = () => `${macro.name}${this.#paddingAfter}}}`;
                this.makeSelectable = true; // Required when using valueProvider
            }
        }

        // {{//}} needs special handling. If we autocomplete right after **one** slash is already typed, we need to replace that, as it's treated as a flag otherwise.
        const fullText = this.#options?.fullText ?? this.#context?.fullText ?? '';
        if (macro.name === '//' && fullText.endsWith('/')) {
            this.replacementStartOffset = (this.replacementStartOffset ?? 0) - 1; // Cut the leading slash
        }
    }

    /** @returns {MacroDefinition} */
    get macro() {
        return this.#macro;
    }

    /**
     * Renders the list item for the autocomplete dropdown.
     * Tight display: [icon] [signature] [description] [alias icon?] [source icon]
     * @returns {HTMLElement}
     */
    renderItem() {
        const li = document.createElement('li');
        li.classList.add('item', 'macro-ac-item');
        li.setAttribute('data-name', this.name);
        li.setAttribute('data-option-type', 'macro');

        // Type icon
        const type = document.createElement('span');
        type.classList.add('type', 'monospace');
        type.textContent = '{}';
        li.append(type);

        // Specs container (for fuzzy highlight compatibility)
        const specs = document.createElement('span');
        specs.classList.add('specs');

        // Name with character spans for fuzzy highlighting
        const nameEl = document.createElement('span');
        nameEl.classList.add('name', 'monospace');

        // Build signature with individual character spans
        // When noBraces is true, show just the macro name without {{ }}
        const sigText = this.#noBraces ? this.#macro.name : formatMacroSignature(this.#macro);
        for (const char of sigText) {
            const span = document.createElement('span');
            span.textContent = char;
            nameEl.append(span);
        }
        specs.append(nameEl);
        li.append(specs);

        // Stopgap (spacer for flex layout)
        const stopgap = document.createElement('span');
        stopgap.classList.add('stopgap');
        li.append(stopgap);

        // Help text (description)
        const help = document.createElement('span');
        help.classList.add('help');
        const content = document.createElement('span');
        content.classList.add('helpContent');
        content.textContent = this.#macro.description || '';
        help.append(content);
        li.append(help);

        // Alias indicator icon (if this is an alias)
        const aliasIcon = createAliasIndicator(this.#macro);
        if (aliasIcon) {
            aliasIcon.classList.add('macro-ac-indicator');
            li.append(aliasIcon);
        }

        // Source indicator icon
        const sourceIcon = createSourceIndicator(this.#macro);
        sourceIcon.classList.add('macro-ac-indicator');
        li.append(sourceIcon);

        return styleMacroAutocompleteItem(li, { aliasIndicator: aliasIcon, sourceIndicator: sourceIcon });
    }

    /**
     * Renders the details panel content.
     * Reuses renderMacroDetails from MacroBrowser with autocomplete-specific options.
     * @returns {DocumentFragment}
     */
    renderDetails() {
        const frag = document.createDocumentFragment();

        // Check for arity warnings
        const warning = getArityWarning(this.#context, this.#macro);
        if (warning) {
            const warningEl = renderWarning(warning);
            frag.append(warningEl);
        }

        // Show scoped content info banner if we're in scoped content
        if (this.#context?.isInScopedContent) {
            const scopedInfo = renderScopedContentInfo(this.#context);
            if (scopedInfo) frag.append(scopedInfo);
        }

        // Determine current argument index for highlighting
        const currentArgIndex = this.#context?.currentArgIndex ?? -1;

        // For most warnings, we can still highlight which argument we are currently at.
        // This even goes for "too many arguments" when navigating the cursor back to
        // a valid argument.
        // Extend this in the future, if *some* warnings don't make sense to still highlight args.
        const hightlightArgsHint = currentArgIndex >= 0;

        // Render argument hint banner if we're typing an argument
        if (hightlightArgsHint && currentArgIndex >= 0) {
            const hint = renderArgumentHint(this.#context, this.#macro);
            if (hint) frag.append(hint);
        }

        // Reuse MacroBrowser's renderMacroDetails with options
        const details = renderMacroDetails(this.#macro, { currentArgIndex: hightlightArgsHint ? currentArgIndex : -1 });

        // Add class for autocomplete-specific styling overrides
        details.classList.add('macro-ac-details');
        frag.append(details);

        return styleMacroAutocompleteDetails(frag);
    }
}
