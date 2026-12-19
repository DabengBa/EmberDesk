/**
 * Compiled owner for native macro-autocomplete presentation.
 *
 * Native macro modules import `/scripts/autocomplete/MacroAutoCompleteStyles.js`,
 * which re-exports this entry, so all generated StyleX classes come from one
 * place while registry/runtime state stays in the classic browser modules.
 */
import * as stylex from '@stylexjs/stylex';
import { macroAutocompleteStyles as styles } from '../../../styles/macro-autocomplete.styles.ts';
import { macroBrowserStyles } from '../../../components/macros/macro-browser.styles.ts';

function compiledClasses(styleObject) {
    return Object.fromEntries(
        Object.entries(styleObject).map(([name, style]) => [name, stylex.props(style).className]),
    );
}

const classes = {
    ...compiledClasses(macroBrowserStyles),
    ...compiledClasses(styles),
};

function addClasses(element, ...values) {
    for (const value of values) {
        if (!value) continue;
        for (const name of String(value).split(/\s+/).filter(Boolean)) {
            if (!element.classList.contains(name)) element.classList.add(name);
        }
    }
    return element;
}

const detailClassMap = {
    'macro-details-header': 'detailHeader',
    'macro-details-name': 'detailName',
    'macro-category-badge': 'detailCategory',
    'macro-details-section': 'detailSection',
    'macro-details-label': 'detailLabel',
    'macro-details-text': 'detailText',
    'macro-args-list': 'detailArgs',
    'macro-arg-item': 'detailArg',
    'macro-arg-name': 'detailArgName',
    'macro-arg-type': 'detailType',
    'macro-arg-required': 'detailRequired',
    'macro-arg-desc': 'detailArgDescription',
    'macro-arg-sample': 'detailSample',
    'macro-arg-list-info': 'detailListInfo',
    'macro-returns-content': 'detailReturns',
    'macro-example-list': 'detailExamples',
    'macro-alias-list': 'detailAliases',
    'macro-alias-item': 'detailAlias',
    'macro-alias-hidden-badge': 'detailHiddenBadge',
};

/** Attach compiled classes to every macro detail node built by the native renderer. */
export function styleMacroDetails(details) {
    addClasses(details, classes.details);
    for (const element of details.querySelectorAll('*')) {
        const tokens = Array.from(element.classList);
        for (const token of tokens) {
            const styleName = detailClassMap[token];
            if (styleName) addClasses(element, classes[styleName]);
            if (token === 'current') addClasses(element, classes.detailArgCurrent);
            if (token === 'macro-alias-indicator') addClasses(element, classes.detailAliasIndicator);
            if (token === 'macro-alias-hidden-badge') addClasses(element, classes.detailHiddenBadge);
        }
        if (element.tagName === 'H3') addClasses(element, classes.closingTagDetailsHeading);
        if (element.tagName === 'P') addClasses(element, classes.closingTagDetailsDescription);
        if (element.tagName === 'CODE') {
            const parentTokens = element.parentElement ? Array.from(element.parentElement.classList) : [];
            if (parentTokens.includes('macro-alias-of')) addClasses(element, classes.detailAliasCode);
            for (const parentToken of parentTokens) {
                if (parentToken === 'macro-example-list') addClasses(element, classes.detailExampleCode);
                if (parentToken === 'macro-alias-item') addClasses(element, classes.detailAliasListCode);
                if (parentToken === 'macro-scoped-info') addClasses(element, classes.scopedInfoCode);
            }
        }
        if (element.tagName === 'LI') {
            const parentTokens = element.parentElement ? Array.from(element.parentElement.classList) : [];
            if (parentTokens.includes('macro-example-list')) addClasses(element, classes.detailExample);
            if (element.classList.contains('isHidden')) {
                addClasses(element, classes.detailAliasHidden);
                const code = element.querySelector('code');
                if (code) addClasses(code, classes.detailAliasCodeHidden);
            }
        }
        if (element.tagName === 'I' && element.parentElement?.classList.contains('macro-alias-of')) {
            addClasses(element, classes.detailAliasIcon);
        }
    }
    return details;
}

/** Attach compiled classes to a native macro autocomplete item rendered by an option. */
export function styleMacroAutocompleteItem(item, { closingTag = false, sourceIndicator = null, aliasIndicator = null } = {}) {
    addClasses(item, classes.item);
    const type = item.querySelector(':scope > .type');
    if (type) addClasses(type, classes.itemType, closingTag && classes.closingTagType);
    const specs = item.querySelector(':scope > .specs');
    if (specs) addClasses(specs, classes.itemSpecs);
    const name = specs?.querySelector(':scope > .name');
    if (name) addClasses(name, classes.itemName);
    const stopgap = item.querySelector(':scope > .stopgap');
    if (stopgap) addClasses(stopgap, classes.itemStopgap);
    const help = item.querySelector(':scope > .help');
    if (help) addClasses(help, classes.itemHelp);
    const helpContent = help?.querySelector(':scope > .helpContent');
    if (helpContent) addClasses(helpContent, classes.itemHelpContent);

    const indicators = item.querySelectorAll(':scope > .macro-ac-indicator');
    for (const [index, indicator] of Array.from(indicators).entries()) {
        addClasses(indicator, classes.itemIndicator, index > 0 && classes.itemIndicatorNext);
        if (indicator === sourceIndicator && indicator.classList.contains('isThirdParty')) {
            addClasses(indicator, classes.itemSourceThirdParty);
        }
    }
    if (aliasIndicator) addClasses(aliasIndicator, classes.detailAliasIndicator);
    if (closingTag) {
        const optionalBadge = item.querySelector(':scope > .help .macro-ac-optional-badge-small');
        if (optionalBadge) addClasses(optionalBadge, classes.optionalBadge, classes.optionalBadgeSmall);
    }
    return item;
}

/** Attach compiled classes to a native macro autocomplete details fragment. */
export function styleMacroAutocompleteDetails(details) {
    for (const element of details.querySelectorAll('*')) {
        const tokens = Array.from(element.classList);
        for (const token of tokens) {
            if (token === 'macro-ac-warning') addClasses(element, classes.warning);
            if (token === 'macro-ac-scoped-info') addClasses(element, classes.scopedInfo);
            if (token === 'macro-ac-optional-badge') addClasses(element, classes.optionalBadge);
            if (token === 'macro-ac-arg-hint') addClasses(element, classes.argHint);
            if (token === 'macro-ac-arg-hint-small') addClasses(element, classes.argHintSmall);
            if (token === 'macro-ac-hint-type') addClasses(element, classes.hintType);
            if (token === 'macro-ac-hint-desc') addClasses(element, classes.hintDescription);
            if (token === 'macro-ac-hint-sample') addClasses(element, classes.hintSample);
            if (token === 'macro-ac-details') addClasses(element, classes.details);
            if (token === 'macro-closing-tag-details') addClasses(element, classes.closingTagDetails);
            if (token === 'macro-ac-optional-badge-small') addClasses(element, classes.optionalBadge, classes.optionalBadgeSmall);
        }
        if (element.tagName === 'CODE' && element.parentElement?.classList.contains('macro-ac-scoped-info')) {
            addClasses(element, classes.scopedInfoCode);
        }
        if (element.tagName === 'H3') addClasses(element, classes.closingTagDetailsHeading);
        if (element.tagName === 'P') addClasses(element, classes.closingTagDetailsDescription);
    }
    if (details.classList?.contains('macro-ac-details')) addClasses(details, classes.details);
    if (details.classList?.contains('macro-closing-tag-details')) addClasses(details, classes.closingTagDetails);
    return details;
}

export const macroAutocompleteClassMap = classes;
