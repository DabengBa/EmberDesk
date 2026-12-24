/**
 * Autocomplete options for variable shorthand context, names, operators, and values.
 */

import { AutoCompleteOption } from './AutoCompleteOption.ts';
/**
 * Shared list-item rendering for variable context options.
 * @param {AutoCompleteOption} option
 * @param {string} label
 * @param {string} icon
 * @param {string} returnType
 * @param {string} description
 * @param {string} optionType
 * @returns {HTMLElement}
 */
function makeVariableContextItem(option: any, label: any, icon: any, returnType: any, description: any, optionType: any) {
    const li = option.makeItem(label, icon, true, [], [], returnType, description);
    li.setAttribute('data-name', option.name);
    li.setAttribute('data-option-type', optionType);
    return li;
}

/** @param {string} tag @param {string} text */
function textElement(tag: any, text: any) {
    const element = document.createElement(tag);
    element.textContent = text;
    return element;
}

/** @typedef {import('../engine/MacroRegistry.ts').MacroDefinition} MacroDefinition */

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

export class MacroFlagAutoCompleteOption extends AutoCompleteOption {
    /** @type {import('../engine/MacroFlags.ts').MacroFlagDefinition} */
    #flagDef;

    /**
     * @param {import('../engine/MacroFlags.ts').MacroFlagDefinition} flagDef - The flag definition.
     */
    constructor(flagDef: any) {
        // Use the flag symbol as the name, with a flag icon
        // Display name includes both symbol and name for clarity
        super(flagDef.type, '🚩');
        this.#flagDef = flagDef;
    }

    /** @returns {import('../engine/MacroFlags.ts').MacroFlagDefinition} */
    get flagDefinition() {
        return this.#flagDef;
    }

    /**
     * Renders the autocomplete list item for this flag.
     * Uses the same structure as other autocomplete options for consistent styling.
     * @returns {HTMLElement}
     */
    renderItem() {
        // Use base class makeItem for consistent styling
        const li = this.makeItem(
            `${this.#flagDef.type} ${this.#flagDef.name}`, // Display: "? Optional"
            '🚩',
            true, // noSlash
            [], // namedArguments
            [], // unnamedArguments
            'void', // returnType
            this.#flagDef.description + (this.#flagDef.implemented ? '' : ' (planned)'), // helpString
        );
        li.setAttribute('data-name', this.name);
        li.setAttribute('data-option-type', 'flag');
        return li;
    }

    /**
     * Renders the details panel for this flag.
     * @returns {DocumentFragment}
     */
    renderDetails() {
        const frag = document.createDocumentFragment();

        const details = document.createElement('div');
        details.classList.add('macro-flag-details');

        // Header with flag symbol and name
        const header = document.createElement('h3');
        header.classList.add('macro-flag-details-header');
        header.append(textElement('code', this.#flagDef.type), ` ${this.#flagDef.name} Flag`);
        details.append(header);

        // Description
        const desc = document.createElement('p');
        desc.classList.add('macro-flag-details-desc');
        desc.textContent = this.#flagDef.description;
        details.append(desc);

        // Status
        const status = document.createElement('p');
        status.classList.add('macro-flag-details-status');
        status.innerHTML = `<strong>Status:</strong> ${this.#flagDef.implemented ? 'Implemented' : 'Planned for future release'}`;
        details.append(status);

        // Parser effect note
        if (this.#flagDef.affectsParser) {
            const parserNote = document.createElement('p');
            parserNote.classList.add('macro-flag-details-note');
            parserNote.innerHTML = '<em>This flag affects how the macro is parsed.</em>';
            details.append(parserNote);
        }

        frag.append(details);
        return frag;
    }
}

/**
 * Enum of variable shorthand prefix types.
 * @readonly
 * @enum {string}
 */

export class VariableShorthandAutoCompleteOption extends AutoCompleteOption {
    /** @type {VariableShorthandDefinition} */
    #varDef;

    /**
     * @param {VariableShorthandDefinition} varDef - The variable shorthand definition.
     */
    constructor(varDef: any) {
        // Use the prefix symbol as the name, with a variable icon
        super(varDef.type, '📦');
        this.#varDef = varDef;
    }

    /** @returns {VariableShorthandDefinition} */
    get variableDefinition() {
        return this.#varDef;
    }

    /**
     * Renders the autocomplete list item for this variable shorthand.
     * @returns {HTMLElement}
     */
    renderItem() {
        return makeVariableContextItem(this, `${this.#varDef.type} ${this.#varDef.name}`, '📦', 'any', this.#varDef.description, 'variable-shorthand');
    }

    /**
     * Renders the details panel for this variable shorthand.
     * @returns {DocumentFragment}
     */
    renderDetails() {
        const frag = document.createDocumentFragment();

        const details = document.createElement('div');
        details.classList.add('macro-variable-details');

        // Header with prefix symbol and name
        const header = document.createElement('h3');
        header.classList.add('macro-variable-details-header');
        header.append(textElement('code', this.#varDef.type), ` ${this.#varDef.name}`);
        details.append(header);

        // Description
        const desc = document.createElement('p');
        desc.classList.add('macro-variable-details-desc');
        desc.textContent = this.#varDef.description;
        details.append(desc);

        // Supported operations
        const opsHeader = document.createElement('p');
        opsHeader.innerHTML = '<strong>Supported Operations:</strong>';
        details.append(opsHeader);

        const opsList = document.createElement('ul');
        opsList.classList.add('macro-variable-details-ops');
        for (const op of this.#varDef.operations) {
            const li = document.createElement('li');
            li.textContent = op;
            opsList.append(li);
        }
        details.append(opsList);

        // Examples
        const exampleHeader = document.createElement('p');
        exampleHeader.innerHTML = '<strong>Examples:</strong>';
        details.append(exampleHeader);

        const exampleList = document.createElement('ul');
        exampleList.classList.add('macro-variable-details-examples');
        const prefix = this.#varDef.type;
        const examples = [
            `{{${prefix}myvar}} - Get variable value`,
            `{{${prefix}myvar = value}} - Set variable (returns nothing)`,
            `{{${prefix}counter++}} - Increment and get value`,
            `{{${prefix}counter--}} - Decrement and get value`,
            `{{${prefix}myvar += text}} - Append/add (returns nothing)`,
            `{{${prefix}score -= 5}} - Subtract (returns nothing)`,
            `{{${prefix}myvar || default}} - Get with fallback if falsy`,
            `{{${prefix}myvar ?? default}} - Get with fallback if undefined`,
            `{{${prefix}myvar ||= value}} - Set if falsy, get value`,
            `{{${prefix}myvar ??= value}} - Set if undefined, get value`,
            `{{${prefix}myvar == test}} - Compare (returns true/false)`,
            `{{${prefix}myvar != test}} - Compare not equal (returns true/false)`,
            `{{${prefix}score > 10}} - Greater than (numeric, returns true/false)`,
            `{{${prefix}score >= 10}} - Greater than or equal (numeric)`,
            `{{${prefix}score < 10}} - Less than (numeric, returns true/false)`,
            `{{${prefix}score <= 10}} - Less than or equal (numeric)`,
        ];
        for (const ex of examples) {
            const li = document.createElement('li');
            li.append(textElement('code', ex.split(' - ')[0]), ` - ${ex.split(' - ')[1]}`);
            exampleList.append(li);
        }
        details.append(exampleList);

        frag.append(details);
        return frag;
    }
}

/**
 * Autocomplete option for a specific variable name.
 * Shows variable name with scope indicator (local/global).
 */
export class VariableOperatorAutoCompleteOption extends AutoCompleteOption {
    /** @type {{ symbol: string, name: string, description: string, needsValue: boolean }} */
    #operatorDef;

    /**
     * @param {{ symbol: string, name: string, description: string, needsValue: boolean }} operatorDef - The operator definition.
     */
    constructor(operatorDef: any) {
        super(operatorDef.symbol, '⚡');
        this.#operatorDef = operatorDef;
    }

    /** @returns {{ symbol: string, name: string, description: string, needsValue: boolean }} */
    get operatorDefinition() {
        return this.#operatorDef;
    }

    /**
     * Renders the autocomplete list item for this operator.
     * @returns {HTMLElement}
     */
    renderItem() {
        return makeVariableContextItem(this, `${this.#operatorDef.symbol} ${this.#operatorDef.name}`, '⚡', 'void', this.#operatorDef.description, 'variable-operator');
    }

    /**
     * Renders the details panel for this operator.
     * @returns {DocumentFragment}
     */
    renderDetails() {
        const frag = document.createDocumentFragment();

        const details = document.createElement('div');
        details.classList.add('macro-variable-operator-details');

        // Header
        const header = document.createElement('h3');
        header.append(textElement('code', this.#operatorDef.symbol), ` ${this.#operatorDef.name}`);
        details.append(header);

        // Description
        const desc = document.createElement('p');
        desc.textContent = this.#operatorDef.description;
        details.append(desc);

        // Value note
        const valueNote = document.createElement('p');
        valueNote.append(textElement('em', this.#operatorDef.needsValue
            ? 'This operator requires a value after it.'
            : 'This operator does not take a value.'));
        details.append(valueNote);

        frag.append(details);
        return frag;
    }
}
