/**
 * Autocomplete options for closing macro tags and simple macro suggestions.
 */

import { AutoCompleteOption } from './AutoCompleteOption.js';
import { DOMPurify } from '../../lib.js';
import { styleMacroAutocompleteDetails, styleMacroAutocompleteItem } from './MacroAutoCompleteStyles.js';
import { VariableShorthandType, VariableShorthandDefinitions, ValidVariableShorthandSymbols, isValidVariableShorthandName, VariableOperatorDefinitions } from './MacroVariableDefinitions.js';
import { parseMacroContext } from './MacroContextParser.js';
export { VariableShorthandType, VariableShorthandDefinitions, ValidVariableShorthandSymbols, isValidVariableShorthandName, VariableOperatorDefinitions, parseMacroContext };
/** @param {string} tag @param {string} text */
function textElement(tag, text) {
    const element = document.createElement(tag);
    element.textContent = text;
    return element;
}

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

export class MacroClosingTagAutoCompleteOption extends AutoCompleteOption {
    /** @type {string} */
    #macroName;

    /** @type {string} */
    #paddingBefore;

    /** @type {string} */
    #paddingAfter;

    /** @type {boolean} */
    #isOptional;

    /** @type {number} */
    #nestingLevel;

    /**
     * @param {string} macroName - The name of the macro to close.
     * @param {Object} [options] - Optional configuration.
     * @param {string} [options.paddingBefore=''] - Whitespace after {{ in opening tag (target padding).
     * @param {string} [options.paddingAfter=''] - Whitespace before }} in opening tag (target padding).
     * @param {string} [options.currentPadding=''] - Whitespace the user has already typed after {{.
     * @param {boolean} [options.isOptional=false] - Whether this closing tag is for an optional scope.
     * @param {number} [options.nestingLevel=0] - Nesting level (0 = innermost).
     */
    constructor(macroName, options = {}) {
        // The closing tag is what we're suggesting - use /macroName as the name for matching
        const closingTag = `/${macroName}`;
        super(closingTag, '{/');
        this.#macroName = macroName;
        this.#paddingBefore = options.paddingBefore ?? '';
        this.#paddingAfter = options.paddingAfter ?? '';
        this.#isOptional = options.isOptional ?? false;
        this.#nestingLevel = options.nestingLevel ?? 0;

        // Calculate the replacement offset to replace any existing whitespace the user typed
        // This allows us to normalize the whitespace to match the opening tag's style
        const currentPadding = options.currentPadding ?? '';
        // Negative offset to start replacement earlier (eating the user's whitespace)
        this.replacementStartOffset = -currentPadding.length;

        // Custom valueProvider to return the correct replacement text
        // Includes the target paddingBefore from the opening tag, replacing any user-typed whitespace
        this.valueProvider = () => {
            // Return: paddingBefore + /macroName + paddingAfter + }}
            return `${this.#paddingBefore}/${macroName}${this.#paddingAfter}}}`;
        };

        // Make selectable so TAB completion works (valueProvider alone makes it non-selectable)
        this.makeSelectable = true;

        // nameOffset = 2 to skip the {{ prefix in the display for fuzzy highlighting
        // The name is /macroName but display shows {{/macroName}}
        this.nameOffset = 2;

        // Highest priority - closing tags should always appear at the very top
        this.sortPriority = 1;
    }

    /** @returns {string} */
    get macroName() {
        return this.#macroName;
    }

    /**
     * Renders the autocomplete list item for this closing tag.
     * Uses the same structure as other macro options for consistent styling.
     * @returns {HTMLElement}
     */
    renderItem() {
        const li = document.createElement('li');
        li.classList.add('item', 'macro-ac-item');

        // Type icon (same column as other macros)
        const type = document.createElement('span');
        type.classList.add('type', 'monospace');
        type.textContent = this.typeIcon;
        li.append(type);

        // Specs container (for fuzzy highlight compatibility)
        const specs = document.createElement('span');
        specs.classList.add('specs');

        // Name element with character spans
        const nameEl = document.createElement('span');
        nameEl.classList.add('name', 'monospace');
        // Display full closing tag like other macros show full syntax
        const displayName = `{{/${this.#macroName}}}`;
        for (const char of displayName) {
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

        // Build description based on optional status and nesting
        if (this.#isOptional) {
            const optionalBadge = document.createElement('span');
            optionalBadge.classList.add('macro-ac-optional-badge', 'macro-ac-optional-badge-small');
            optionalBadge.textContent = 'OPTIONAL';
            content.append(optionalBadge);
            content.append(' ');

            const nestingInfo = this.#nestingLevel > 0 ? ` (nested ${this.#nestingLevel} level${this.#nestingLevel > 1 ? 's' : ''} deep)` : '';
            content.append(document.createTextNode(`Optionally close {{${this.#macroName}}}${nestingInfo}`));
        } else {
            content.textContent = `Close the {{${this.#macroName}}} scoped macro.`;
        }

        help.append(content);
        li.append(help);

        return styleMacroAutocompleteItem(li, { closingTag: true });
    }

    /**
     * Renders the details panel for this closing tag.
     * @returns {DocumentFragment}
     */
    renderDetails() {
        const frag = document.createDocumentFragment();

        const details = document.createElement('div');
        details.classList.add('macro-closing-tag-details');

        // If optional, show badge at the top
        if (this.#isOptional) {
            const optionalBadge = document.createElement('span');
            optionalBadge.classList.add('macro-ac-optional-badge');
            optionalBadge.textContent = 'OPTIONAL';
            details.append(optionalBadge);
        }

        // Header
        const header = document.createElement('h3');
        header.append('Close ', textElement('code', `{{${this.#macroName}}}`));
        details.append(header);

        // Description
        const desc = document.createElement('p');
        if (this.#isOptional) {
            const nestingInfo = this.#nestingLevel > 0 ? ` This scope is nested ${this.#nestingLevel} level${this.#nestingLevel > 1 ? 's' : ''} deep.` : '';
            desc.textContent = `Optionally inserts the closing tag {{/${this.#macroName}}}. The scoped content for this macro is optional - you can close it or leave it open.${nestingInfo}`;
        } else {
            desc.textContent = `Inserts the closing tag {{/${this.#macroName}}} to complete the scoped macro. The content between the opening and closing tags will be passed as the last argument.`;
        }
        details.append(desc);

        frag.append(details);
        return styleMacroAutocompleteDetails(frag);
    }
}

/**
 * A simple, generic autocomplete option for displaying basic items with name, symbol, and description.
 * Useful for simple options like inversion markers, prefixes, etc. without needing a full custom class.
 *
 * @extends AutoCompleteOption
 */
export class SimpleAutoCompleteOption extends AutoCompleteOption {
    /** @type {string} */
    #description;

    /** @type {string|null} */
    #detailedDescription;

    /**
     * @param {Object} config - Configuration for the option.
     * @param {string} config.name - The option name/key (used for matching).
     * @param {string} [config.symbol=' '] - Icon/symbol shown in the type column.
     * @param {string} [config.description=''] - Short description shown inline.
     * @param {string} [config.detailedDescription] - Longer description for details panel (supports HTML). Falls back to description if not provided.
     * @param {string} [config.type='simple'] - Type identifier for CSS/data attributes.
     */
    constructor({ name, symbol = ' ', description = '', detailedDescription = null, type = 'simple' }) {
        super(name, symbol, type);
        this.#description = description;
        this.#detailedDescription = detailedDescription;
    }

    /** @returns {string} */
    get description() {
        return this.#description;
    }

    /** @returns {string} */
    get detailedDescription() {
        return this.#detailedDescription ?? this.#description;
    }

    /**
     * @returns {HTMLElement}
     */
    renderItem() {
        const li = document.createElement('li');
        li.classList.add('item');
        li.setAttribute('data-name', this.name);
        li.setAttribute('data-option-type', this.type);

        // Type icon
        const typeSpan = document.createElement('span');
        typeSpan.classList.add('type', 'monospace');
        typeSpan.textContent = this.typeIcon;
        li.append(typeSpan);

        // Name
        const specs = document.createElement('span');
        specs.classList.add('specs');
        const nameSpan = document.createElement('span');
        nameSpan.classList.add('name', 'monospace');
        this.name.split('').forEach(char => {
            const span = document.createElement('span');
            span.textContent = char;
            nameSpan.append(span);
        });
        specs.append(nameSpan);
        li.append(specs);

        // Stopgap
        const stopgap = document.createElement('span');
        stopgap.classList.add('stopgap');
        li.append(stopgap);

        // Help/description
        const help = document.createElement('span');
        help.classList.add('help');
        const content = document.createElement('span');
        content.classList.add('helpContent');
        content.textContent = this.#description;
        help.append(content);
        li.append(help);

        return li;
    }

    /**
     * @returns {DocumentFragment}
     */
    renderDetails() {
        const frag = document.createDocumentFragment();

        // Header with name
        const specs = document.createElement('div');
        specs.classList.add('specs');
        const nameDiv = document.createElement('div');
        nameDiv.classList.add('name', 'monospace');
        nameDiv.textContent = this.name;
        specs.append(nameDiv);
        frag.append(specs);

        // Description
        if (this.detailedDescription) {
            const helpDiv = document.createElement('div');
            helpDiv.classList.add('help');
            helpDiv.append(DOMPurify.sanitize(this.detailedDescription, { RETURN_DOM_FRAGMENT: true }));
            frag.append(helpDiv);
        }

        return frag;
    }
}
