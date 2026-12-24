/**
 * Autocomplete option for variable name context.
 */

import { AutoCompleteOption } from './AutoCompleteOption.ts';
/** @typedef {import('./EnhancedMacroAutoCompleteOption.ts').MacroAutoCompleteContext} MacroAutoCompleteContext */

/** @param {string} tag @param {string} text */
function textElement(tag: any, text: any) {
    const element = document.createElement(tag);
    element.textContent = text;
    return element;
}

export class VariableNameAutoCompleteOption extends AutoCompleteOption {
    /** @type {string} */
    #varName;

    /** @type {'local'|'global'} */
    #scope;

    /** @type {boolean} */
    #isNewVariable;

    /** @type {boolean} */
    #isInvalidName;

    /**
     * @param {string} varName - The variable name.
     * @param {'local'|'global'} scope - Whether this is a local or global variable.
     * @param {boolean} [isNewVariable=false] - Whether this is a "create new variable" option.
     * @param {boolean} [isInvalidName=false] - Whether this name is invalid for shorthand syntax.
     */
    constructor(varName: any, scope: any, isNewVariable = false, isInvalidName = false) {
        const icon = scope === 'local' ? 'L' : 'G';
        super(varName, icon);
        this.#varName = varName;
        this.#scope = scope;
        this.#isNewVariable = isNewVariable;
        this.#isInvalidName = isInvalidName;
    }

    /** @returns {string} */
    get variableName() {
        return this.#varName;
    }

    /** @returns {'local'|'global'} */
    get scope() {
        return this.#scope;
    }

    /** @returns {boolean} */
    get isNewVariable() {
        return this.#isNewVariable;
    }

    /** @returns {boolean} */
    get isInvalidName() {
        return this.#isInvalidName;
    }

    /**
     * Renders the autocomplete list item for this variable.
     * @returns {HTMLElement}
     */
    renderItem() {
        const scopeLabel = this.#scope === 'local' ? 'Local' : 'Global';
        let description;
        if (this.#isInvalidName) {
            description = '⚠️ Invalid variable name for shorthand';
        } else if (this.#isNewVariable) {
            description = `Define new ${scopeLabel.toLowerCase()} variable`;
        } else {
            description = `${scopeLabel} variable`;
        }

        const li = this.makeItem(
            this.#varName,
            this.typeIcon,
            true, // noSlash
            [], // namedArguments
            [], // unnamedArguments
            'any', // returnType
            description,
        );
        li.setAttribute('data-name', this.name);
        li.setAttribute('data-option-type', 'variable-name');
        if (this.#isNewVariable) {
            li.classList.add('variable-new');
        }
        if (this.#isInvalidName) {
            li.classList.add('variable-invalid');
        }
        return li;
    }

    /**
     * Renders the details panel for this variable.
     * @returns {DocumentFragment}
     */
    renderDetails() {
        const frag = document.createDocumentFragment();

        const details = document.createElement('div');
        details.classList.add('macro-variable-name-details');

        const scopeLabel = this.#scope === 'local' ? 'Local' : 'Global';
        const prefix = this.#scope === 'local' ? '.' : '$';

        // Show big warning for invalid names
        if (this.#isInvalidName) {
            const warningBox = document.createElement('div');
            warningBox.classList.add('variable-invalid-warning');
            warningBox.style.cssText = 'background: #ff000033; border: 2px solid #ff0000; border-radius: 4px; padding: 10px; margin-bottom: 10px;';

            const warningHeader = document.createElement('h3');
            warningHeader.style.cssText = 'color: #ff6b6b; margin: 0 0 8px 0;';
            warningHeader.textContent = '⚠️ Invalid Variable Name';
            warningBox.append(warningHeader);

            const warningText = document.createElement('p');
            warningText.style.cssText = 'margin: 0 0 8px 0;';
            warningText.append('The name ', textElement('code', this.#varName), ' cannot be used with variable shorthand syntax.');
            warningBox.append(warningText);

            const rulesText = document.createElement('p');
            rulesText.style.cssText = 'margin: 0; font-size: 0.9em;';
            rulesText.innerHTML = '<strong>Valid names must:</strong><br>• Start with a letter (a-z, A-Z)<br>• Contain only letters, numbers, underscores, or hyphens<br>• Not end with an underscore or hyphen';
            warningBox.append(rulesText);

            details.append(warningBox);
            frag.append(details);
            return frag;
        }

        // Header
        const header = document.createElement('h3');
        header.append(textElement('code', `${prefix}${this.#varName}`), this.#isNewVariable
            ? ` (New ${scopeLabel} Variable)`
            : ` ${scopeLabel} Variable`);
        details.append(header);

        // Description
        const desc = document.createElement('p');
        const variableSuggestion = this.#scope === 'local'
            ? 'Local variables are scoped to the current chat.'
            : 'Global variables are shared across all chats.';
        if (this.#isNewVariable) {
            desc.textContent = `Creates a new ${scopeLabel.toLowerCase()} variable named "${this.#varName}". ${variableSuggestion}`;
        } else {
            desc.textContent = `Access or modify the ${scopeLabel.toLowerCase()} variable "${this.#varName}". ${variableSuggestion}`;
        }
        details.append(desc);

        // Usage examples
        const usageHeader = document.createElement('p');
        usageHeader.innerHTML = '<strong>Usage:</strong>';
        details.append(usageHeader);

        const usageList = document.createElement('ul');
        const examples = [
            `{{${prefix}${this.#varName}}} - Get value`,
            `{{${prefix}${this.#varName} = value}} - Set value`,
            `{{${prefix}${this.#varName}++}} - Increment`,
            `{{${prefix}${this.#varName}--}} - Decrement`,
            `{{${prefix}${this.#varName} += text}} - Append/add`,
            `{{${prefix}${this.#varName} -= 5}} - Subtract`,
            `{{${prefix}${this.#varName} || default}} - Get with fallback if falsy`,
            `{{${prefix}${this.#varName} ?? default}} - Get with fallback if undefined`,
            `{{${prefix}${this.#varName} ||= value}} - Set if falsy, get value`,
            `{{${prefix}${this.#varName} ??= value}} - Set if undefined, get value`,
            `{{${prefix}${this.#varName} == test}} - Compare (returns true/false)`,
            `{{${prefix}${this.#varName} != test}} - Compare not equal (returns true/false)`,
            `{{${prefix}${this.#varName} > 10}} - Greater than (numeric)`,
            `{{${prefix}${this.#varName} >= 10}} - Greater than or equal (numeric)`,
            `{{${prefix}${this.#varName} < 10}} - Less than (numeric)`,
            `{{${prefix}${this.#varName} <= 10}} - Less than or equal (numeric)`,
        ];
        for (const ex of examples) {
            const li = document.createElement('li');
            li.append(textElement('code', ex.split(' - ')[0]), ` - ${ex.split(' - ')[1]}`);
            usageList.append(li);
        }
        details.append(usageList);

        frag.append(details);
        return frag;
    }
}
