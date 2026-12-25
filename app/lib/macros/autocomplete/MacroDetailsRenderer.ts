import { CATEGORY_CONFIG, formatMacroSignature } from '../engine/MacroBrowser.ts';
import { t, translate } from '../../i18n/index.ts';
import { styleMacroDetails } from './MacroAutoCompleteStyles.ts';
import { inlineSvgIcon } from '../../icons/inline-svg';

/** @typedef {import('../engine/MacroRegistry.ts').MacroDefinition} MacroDefinition */
/** @typedef {import('../engine/MacroRegistry.ts').MacroValueType} MacroValueType */

function getCategoryConfig(category: any) {
    return (CATEGORY_CONFIG as Record<string, any>)[category] ?? { label: category, order: 100 };
}

/**
 * Creates a DOM element for a macro's source indicator (extension/third-party icons).
 * @param {MacroDefinition} macro
 * @returns {HTMLElement}
 */
export function createSourceIndicator(macro: any) {
    const src = document.createElement('span');
    src.classList.add('macro-source');

    if (macro.source.isExtension) {
        src.classList.add('isExtension');
        src.classList.add(macro.source.isThirdParty ? 'isThirdParty' : 'isCore');
        src.innerHTML = inlineSvgIcon('cubes');
    } else {
        src.classList.add('isCore');
        src.innerHTML = inlineSvgIcon('star-of-life');
    }

    const titleParts = [
        translate(macro.source.isExtension ? 'Extension' : 'Core'),
        macro.source.isThirdParty ? translate('Third Party') : (macro.source.isExtension ? translate('Built-in') : null),
        macro.source.name,
    ].filter(Boolean);
    src.title = titleParts.join('\n');

    return src;
}

/**
 * Creates a DOM element for alias indicator icon.
 * @param {MacroDefinition} macro
 * @returns {HTMLElement|null}
 */
export function createAliasIndicator(macro: any) {
    if (!macro.aliasOf) return null;

    const icon = document.createElement('span');
    icon.classList.add('macro-alias-indicator');
    icon.innerHTML = inlineSvgIcon('arrow-turn-up');
    icon.title = t`Alias of ${`{{${macro.aliasOf}}}`}`;
    return icon;
}

/**
 * Creates a type badge element. Supports single type or array of types.
 * @param {MacroValueType|MacroValueType[]} type - Single type or array of accepted types.
 * @returns {HTMLElement}
 */
function createTypeBadge(type: any) {
    const badge = document.createElement('span');
    badge.classList.add('macro-arg-type');

    if (Array.isArray(type)) {
        badge.textContent = type.join(' | ');
        badge.title = `Accepts: ${type.join(', ')}`;
    } else {
        badge.textContent = type;
    }

    return badge;
}

/**
 * Renders detailed information for a macro.
 * Can optionally highlight the current argument being typed.
 * @param {MacroDefinition} macro
 * @param {Object} [options]
 * @param {number} [options.currentArgIndex=-1] - Index of argument to highlight (-1 for none).
 * @param {boolean} [options.showCategory=true] - Whether to show category badge.
 * @returns {HTMLElement}
 */

function createLabeledSection(label: any) {
    const section = document.createElement('div');
    section.classList.add('macro-details-section');
    const labelEl = document.createElement('div');
    labelEl.classList.add('macro-details-label');
    labelEl.textContent = translate(label);
    section.appendChild(labelEl);
    return section;
}

function createDescriptionSection(macro: any) {
    const section = createLabeledSection('Description');
    const text = document.createElement('div');
    text.classList.add('macro-details-text');
    text.textContent = macro.description || translate('No description');
    section.appendChild(text);
    return section;
}

function createUnnamedArgItem(argDef: any, i: any, currentArgIndex: any) {
    const argItem = document.createElement('li');
    argItem.classList.add('macro-arg-item');
    if (argDef?.optional) argItem.classList.add('isOptional');
    if (currentArgIndex === i) argItem.classList.add('current');
    const argName = document.createElement('code');
    argName.classList.add('macro-arg-name');
    argName.textContent = argDef?.name || `arg${i + 1}`;
    argItem.appendChild(argName);
    argItem.appendChild(createTypeBadge(argDef.type ?? 'string'));
    const argRequiredLabel = document.createElement('span');
    argRequiredLabel.classList.add(argDef?.optional ? 'macro-arg-optional' : 'macro-arg-required');
    if (argDef?.optional && argDef.defaultValue !== undefined) {
        argRequiredLabel.textContent = `(optional, default: ${argDef.defaultValue === '' ? '<empty string>' : argDef.defaultValue})`;
    } else {
        argRequiredLabel.textContent = argDef?.optional ? '(optional)' : '(required)';
    }
    argItem.appendChild(argRequiredLabel);
    if (argDef?.description) {
        const argDesc = document.createElement('span');
        argDesc.classList.add('macro-arg-desc');
        argDesc.textContent = ` — ${argDef.description}`;
        argItem.appendChild(argDesc);
    }
    if (argDef?.sampleValue) {
        const sample = document.createElement('span');
        sample.classList.add('macro-arg-sample');
        sample.textContent = ` (e.g. ${argDef.sampleValue})`;
        argItem.appendChild(sample);
    }
    return argItem;
}

function createListArgItem(macro: any, currentArgIndex: any) {
    const listItem = document.createElement('li');
    listItem.classList.add('macro-arg-item', 'macro-arg-list');
    if (currentArgIndex >= macro.maxArgs) listItem.classList.add('current');
    const listName = document.createElement('code');
    listName.classList.add('macro-arg-name');
    listName.textContent = 'item1::item2::...';
    listItem.appendChild(listName);
    const listInfo = document.createElement('span');
    listInfo.classList.add('macro-arg-list-info');
    const minMax = [];
    if (macro.list.min > 0) minMax.push(`min: ${macro.list.min}`);
    if (macro.list.max !== null) minMax.push(`max: ${macro.list.max}`);
    listInfo.textContent = minMax.length > 0 ? ` (list, ${minMax.join(', ')})` : ' (variable-length list)';
    listItem.appendChild(listInfo);
    return listItem;
}

function createArgumentsSection(macro: any, currentArgIndex: any) {
    const section = createLabeledSection('Arguments');
    const argsList = document.createElement('ul');
    argsList.classList.add('macro-args-list');
    for (let i = 0; i < macro.unnamedArgDefs.length; i++) {
        argsList.appendChild(createUnnamedArgItem(macro.unnamedArgDefs[i], i, currentArgIndex));
    }
    if (macro.list) argsList.appendChild(createListArgItem(macro, currentArgIndex));
    section.appendChild(argsList);
    return section;
}

function createReturnsSection(macro: any) {
    const section = createLabeledSection('Returns');
    const content = document.createElement('div');
    content.classList.add('macro-returns-content');
    content.appendChild(createTypeBadge(macro.returnType));
    if (macro.returns) {
        const text = document.createElement('span');
        text.classList.add('macro-details-text');
        text.textContent = macro.returns;
        content.appendChild(text);
    }
    section.appendChild(content);
    return section;
}

function createExampleSection(macro: any) {
    const section = createLabeledSection('Example Usage');
    const list = document.createElement('ul');
    list.classList.add('macro-example-list');
    for (const example of macro.exampleUsage) {
        const li = document.createElement('li');
        const code = document.createElement('code');
        code.textContent = example;
        li.appendChild(code);
        list.appendChild(li);
    }
    section.appendChild(list);
    return section;
}

function createAliasesSection(macro: any) {
    const section = createLabeledSection('Aliases');
    const list = document.createElement('ul');
    list.classList.add('macro-alias-list');
    for (const { alias, visible } of macro.aliases) {
        const li = document.createElement('li');
        li.classList.add('macro-alias-item');
        if (!visible) li.classList.add('isHidden');
        const code = document.createElement('code');
        code.textContent = `{{${alias}}}`;
        li.appendChild(code);
        if (!visible) {
            const hiddenBadge = document.createElement('span');
            hiddenBadge.classList.add('macro-alias-hidden-badge');
            hiddenBadge.textContent = '(deprecated)';
            hiddenBadge.title = 'This alias is deprecated and will not be shown in documentation or autocomplete';
            li.appendChild(hiddenBadge);
        }
        list.appendChild(li);
    }
    section.appendChild(list);
    return section;
}

function createDetailsHeader(macro: any) {
    const header = document.createElement('div');
    header.classList.add('macro-details-header');
    const nameEl = document.createElement('code');
    nameEl.classList.add('macro-details-name');
    nameEl.textContent = formatMacroSignature(macro);
    header.appendChild(nameEl);
    header.appendChild(createSourceIndicator(macro));
    return header;
}

function createAliasOfSection(macro: any) {
    const section = document.createElement('div');
    section.classList.add('macro-alias-of');
    const icon = document.createElement('span');
    icon.innerHTML = inlineSvgIcon('arrow-turn-up');
    const name = document.createElement('code');
    name.textContent = `{{${macro.aliasOf}}}`;
    section.append(icon, ' Alias of ', name);
    return section;
}

export function renderMacroDetails(macro: any, options: Record<string, any> = {}) {
    const { currentArgIndex = -1, showCategory = true } = options;
    const details = document.createElement('div');
    details.classList.add('macro-details');
    details.appendChild(createDetailsHeader(macro));
    if (showCategory) {
        const categoryBadge = document.createElement('span');
        categoryBadge.classList.add('macro-category-badge');
        categoryBadge.textContent = translate(getCategoryConfig(macro.category).label);
        details.appendChild(categoryBadge);
    }
    if (macro.aliasOf) details.appendChild(createAliasOfSection(macro));
    details.appendChild(createDescriptionSection(macro));
    if (macro.unnamedArgDefs.length > 0 || macro.list) details.appendChild(createArgumentsSection(macro, currentArgIndex));
    details.appendChild(createReturnsSection(macro));
    if (macro.exampleUsage && macro.exampleUsage.length > 0) details.appendChild(createExampleSection(macro));
    if (macro.aliases && macro.aliases.length > 0) details.appendChild(createAliasesSection(macro));
    return styleMacroDetails(details);
}
