/** Detail-panel warning and argument-hint helpers for EnhancedMacroAutoCompleteOption. */
import { inlineSvgIcon } from '../../icons/inline-svg';

/** @param {string} tag @param {string} text */
function textElement(tag: any, text: any) {
    const element = document.createElement(tag);
    element.textContent = text;
    return element;
}

/**
     * Checks for arity-related warnings based on the current context.
     * @returns {string|null} Warning message, or null if no warning.
     */
export function getArityWarning(context: any, macro: any) {
    if (!context) return null;

    const argCount = context.args.length;
    const maxArgs = macro.maxArgs;
    //const minArgs = macro.minArgs;
    const hasList = macro.list !== null;

    // Check for too many arguments (only if no list args)
    if (!hasList && argCount > maxArgs) {
        return `Too many arguments: this macro accepts ${maxArgs === 0 ? 'no arguments' : `up to ${maxArgs} argument${maxArgs === 1 ? '' : 's'}`}, but ${argCount} provided.`;
    }

    // Check for space-separated arg on macro that doesn't support it
    // Space-separated syntax provides 1 arg; with scoped content you can provide a 2nd arg
    // So it's valid for macros with maxArgs <= 2 (or with list args)
    if (context.hasSpaceArgContent) {
        if (maxArgs === 0 && !hasList) {
            return 'This macro does not accept any arguments. Remove the space or use a different macro.';
        }
        if (!hasList && maxArgs > 2) {
            return `Space-separated syntax only works for macros with up to 2 arguments. Use :: separators instead: {{${macro.name}::arg1::arg2}}`;
        }
    }

    // Check if trying to add args to a no-arg macro via ::
    // List-arg macros can accept args even if maxArgs === 0
    if (context.separatorCount > 0 && maxArgs === 0 && !hasList) {
        return 'This macro does not accept any arguments.';
    }

    // Check list bounds (min/max) if the macro has a list with constraints
    if (hasList && typeof macro.list === 'object') {
        const listItemCount = Math.max(0, argCount - maxArgs);
        const listMin = macro.list.min ?? 0;
        const listMax = macro.list.max ?? null;

        if (listItemCount < listMin) {
            const needed = listMin - listItemCount;
            return `Not enough list items yet: this macro requires at least ${listMin} item${listMin === 1 ? '' : 's'}, but only ${listItemCount} provided. Add ${needed} more.`;
        }

        if (listMax !== null && listItemCount > listMax) {
            return `Too many list items: this macro accepts at most ${listMax} item${listMax === 1 ? '' : 's'}, but ${listItemCount} provided.`;
        }
    }

    return null;
}

/**
     * Renders a warning banner.
     * @param {string} message - The warning message.
     * @returns {HTMLElement}
     */
export function renderWarning(message: any) {
    const warning = document.createElement('div');
    warning.classList.add('macro-ac-warning');

    const icon = document.createElement('span');
    icon.innerHTML = inlineSvgIcon('triangle-exclamation');
    warning.append(icon);

    const text = document.createElement('span');
    text.textContent = message;
    warning.append(text);

    return warning;
}

/**
     * Renders the scoped content info banner.
     * Shows when cursor is inside scoped content of an unclosed macro.
     * @returns {HTMLElement|null}
     */
export function renderScopedContentInfo(context: any) {
    if (!context?.isInScopedContent) return null;

    const info = document.createElement('div');
    info.classList.add('macro-ac-scoped-info');

    // If the scoped content is optional, show a prominent OPTIONAL badge
    if (context.isScopedContentOptional) {
        const optionalBadge = document.createElement('span');
        optionalBadge.classList.add('macro-ac-optional-badge');
        optionalBadge.textContent = 'OPTIONAL';
        info.append(optionalBadge);
    }

    const icon = document.createElement('span');
    icon.innerHTML = inlineSvgIcon('layer-group');
    info.append(icon);

    const text = document.createElement('span');
    const scopedMacroName = context.scopedMacroName;
    text.append('Typing ', textElement('strong', 'scoped content'), ' for ', textElement('code', `{{${scopedMacroName}}}`), '. ',
        context.isScopedContentOptional ? 'Can optionally close with ' : 'Close with ', textElement('code', `{{/${scopedMacroName}}}`));
    info.append(text);

    return info;
}

/**
     * Renders the current argument hint banner.
     * @returns {HTMLElement|null}
     */
export function renderArgumentHint(context: any, macro: any) {
    if (!context || context.currentArgIndex < 0) return null;

    const argIndex = context.currentArgIndex;
    const isListArg = argIndex >= macro.maxArgs;

    // If we're beyond unnamed args and there's no list, no hint
    if (isListArg && !macro.list) return null;

    const hint = document.createElement('div');
    hint.classList.add('macro-ac-arg-hint');

    const icon = document.createElement('span');
    icon.innerHTML = inlineSvgIcon('arrow-right');
    hint.append(icon);

    if (isListArg) {
        // List argument hint
        const listIndex = argIndex - macro.maxArgs + 1;
        const totalListItems = context.args.length - macro.maxArgs;

        const text = document.createElement('span');
        text.append(textElement('strong', `List item ${listIndex}`), listIndex < totalListItems ? ` (of ${totalListItems})` : '');

        const listInfo = document.createElement('span');
        listInfo.classList.add('macro-ac-arg-hint-small');
        const minMax = [];
        if (macro.list.min > 0) minMax.push(`min: ${macro.list.min}`);
        if (macro.list.max !== null) minMax.push(`max: ${macro.list.max}`);
        if (minMax.length > 0) {
            listInfo.textContent = ` (list, ${minMax.join(', ')})`;
        } else {
            listInfo.textContent = ' (variable-length list)';
        }
        text.appendChild(listInfo);

        hint.append(text);
    } else {
        // Unnamed argument hint (required or optional)
        const argDef = macro.unnamedArgDefs[argIndex];
        const text = document.createElement('span');
        text.append(textElement('strong', argDef?.name || `Argument ${argIndex + 1}`));
        if (argDef?.optional) {
            const label = argDef.defaultValue !== undefined
                ? `(optional, default: ${argDef.defaultValue === '' ? '<empty string>' : argDef.defaultValue})`
                : '(optional)';
            text.append(' ', textElement('em', label));
        }
        if (argDef?.type) {
            const typeSpan = document.createElement('code');
            typeSpan.classList.add('macro-ac-hint-type');
            if (Array.isArray(argDef.type)) {
                typeSpan.textContent = argDef.type.join(' | ');
                typeSpan.title = `Accepts: ${argDef.type.join(', ')}`;
            } else {
                typeSpan.textContent = argDef.type;
            }
            text.append(' ', typeSpan);
        }
        hint.append(text);

        if (argDef?.description) {
            const descSpan = document.createElement('span');
            descSpan.classList.add('macro-ac-hint-desc');
            descSpan.textContent = ` — ${argDef.description}`;
            hint.append(descSpan);
        }

        if (argDef?.sampleValue) {
            const sampleSpan = document.createElement('span');
            sampleSpan.classList.add('macro-ac-hint-sample');
            sampleSpan.textContent = ` (e.g. ${argDef.sampleValue})`;
            hint.append(sampleSpan);
        }
    }

    return hint;
}
