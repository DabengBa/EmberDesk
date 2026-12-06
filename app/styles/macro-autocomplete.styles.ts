import * as stylex from '@stylexjs/stylex';

/**
 * Compiled presentation for the native macro autocomplete. The React macro
 * browser owns the shared detail tokens; this file reuses those tokens and
 * adds only the rules that are specific to the classic autocomplete DOM.
 */
export const macroAutocompleteStyles = stylex.create({
    // Detail rules unique to the autocomplete presentation.
    details: {
        padding: { default: '0.5em' },
    },
    detailArgCurrent: {
        backgroundColor: 'var(--ac-color-selectedBackground, var(--SmartThemeQuoteColor))',
        padding: '0.25em 0.5em',
        margin: '0 -0.5em',
        borderRadius: '4px',
    },
    detailAliasIndicator: {
        flex: '0 0 auto',
        fontSize: '0.8em',
        opacity: 0.6,
        marginLeft: '0.5em',
        transform: 'rotate(90deg)',
    },

    // Dropdown item layout.
    item: {
        display: 'flex !important',
        flexWrap: 'nowrap',
        alignItems: 'center',
        gap: '0.5em',
        gridColumn: '1 / -1',
        padding: '0.25em 0.5em',
        minHeight: '1.8em',
    },
    itemType: {
        flex: '0 0 auto',
        width: '2em',
        textAlign: 'center',
    },
    itemSpecs: {
        flex: '0 0 auto',
        maxWidth: '40%',
    },
    itemName: {
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
    },
    itemStopgap: {
        flex: '0 0 0.5em',
        display: 'block !important',
    },
    itemHelp: {
        flex: '1 1 auto',
        minWidth: 0,
        overflow: 'hidden',
    },
    itemHelpContent: {
        display: 'block',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
    },
    itemIndicator: {
        flex: '0 0 auto',
        fontSize: '0.85em',
        opacity: 0.6,
        marginLeft: 'auto',
    },
    itemIndicatorNext: {
        marginLeft: '0.25em',
    },
    itemSourceThirdParty: {
        color: 'var(--SmartThemeQuoteColor)',
    },
    closingTagType: {
        color: 'var(--ac-color-matchedText, var(--SmartThemeBorderColor))',
    },
    closingTagDetails: {
        padding: '0.5em',
        ':first-child': {
            marginTop: 0,
        },
    },
    closingTagDetailsHeading: {
        margin: '0 0 0.5em 0',
        fontSize: '1.1em',
    },
    closingTagDetailsDescription: {
        margin: 0,
        opacity: 0.9,
    },
    closingTagItem: {
        backgroundColor: 'var(--ac-color-matchedText, var(--SmartThemeBorderColor))',
        padding: '0.25em 0.5em',
        margin: '0 -0.5em',
        borderRadius: '4px',
    },

    // Banners and badges.
    warning: {
        display: 'flex',
        alignItems: 'baseline',
        gap: '0.5em',
        padding: '0.5em 0.75em',
        backgroundColor: 'color-mix(in srgb, var(--SmartThemeQuoteColor) 12%, transparent)',
        border: '1px solid color-mix(in srgb, var(--SmartThemeQuoteColor) 30%, transparent)',
        borderRadius: '5px',
        marginBottom: '0.5em',
        fontSize: '0.9em',
        color: 'var(--SmartThemeQuoteColor)',
        ':first-child': {
            fontSize: '0.9em',
        },
    },
    scopedInfo: {
        display: 'flex',
        alignItems: 'baseline',
        gap: '0.5em',
        padding: '0.5em 0.75em',
        backgroundColor: 'color-mix(in srgb, var(--frost-blue) 12%, transparent)',
        border: '1px solid color-mix(in srgb, var(--frost-blue) 30%, transparent)',
        borderRadius: '5px',
        marginBottom: '0.5em',
        fontSize: '0.9em',
        color: 'var(--frost-blue)',
    },
    scopedInfoCode: {
        backgroundColor: 'color-mix(in srgb, var(--frost-blue) 12%, transparent)',
        borderRadius: '3px',
    },
    optionalBadge: {
        display: 'inline-block',
        backgroundColor: 'color-mix(in srgb, var(--SmartThemeQuoteColor) 15%, var(--SmartThemeBlurTintColor))',
        border: '1px solid var(--SmartThemeQuoteColor)',
        color: 'var(--SmartThemeBodyColor)',
        fontWeight: 'bold',
        fontSize: '0.75em',
        padding: '0.15em 0.5em',
        borderRadius: '3px',
        textTransform: 'uppercase',
        letterSpacing: '0.05em',
        boxShadow: '0 1px 3px var(--black30a)',
    },
    optionalBadgeSmall: {
        fontSize: '0.65em',
        padding: '0.1em 0.35em',
        verticalAlign: 'middle',
        color: 'var(--SmartThemeQuoteColor)',
    },
    argHint: {
        display: 'flex',
        alignItems: 'baseline',
        gap: '0.5em',
        padding: '0.5em 0.75em',
        backgroundColor: 'color-mix(in srgb, var(--ac-color-selectedBackground, var(--SmartThemeQuoteColor)) 15%, transparent)',
        border: '1px solid var(--ac-color-matchedText, var(--SmartThemeBorderColor))',
        borderRadius: '5px',
        marginBottom: '0.5em',
        fontSize: '0.9em',
        ':first-child': {
            color: 'var(--ac-color-matchedText, var(--SmartThemeBorderColor))',
            fontSize: '0.8em',
        },
    },
    argHintSmall: {
        fontSize: '0.85em',
        opacity: 0.8,
    },
    hintType: {
        fontFamily: 'var(--monoFontFamily)',
        fontSize: '0.85em',
        padding: '0.1em 0.3em',
        backgroundColor: 'var(--ac-color-hoveredBackground, var(--form-control-bg))',
        borderRadius: '3px',
        marginLeft: '0.25em',
    },
    hintDescription: {
        opacity: 0.8,
    },
    hintSample: {
        opacity: 0.6,
        fontStyle: 'italic',
    },
});
