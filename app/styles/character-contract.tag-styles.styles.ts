import * as stylex from '@stylexjs/stylex';

export const tagStyles = stylex.create({
    tagControls: {
        display: 'flex',
        flexDirection: 'row',
        gap: '5px',
    },
    tagViewItem: {
        display: 'flex',
        alignItems: 'center',
        gap: '6px',
        marginBottom: '5px',
    },
    tagViewName: {
        flex: '1 1 auto',
        minWidth: 0,
    },
    tagViewCounter: {
        flex: 1,
        textAlign: 'right',
        whiteSpace: 'nowrap',
    },
    tagViewColorPicker: {
        position: 'relative',
        flex: '0 0 auto',
    },
    tagViewColorIcon: {
        position: 'absolute',
        width: '0.875rem',
        height: '0.875rem',
        minWidth: 0,
        bottom: 0,
        right: 0,
        opacity: 0.5,
    },
    tagDelete: {
        padding: '2px 4px',
        color: 'var(--SmartThemeBodyColor)',
    },
    tag: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '10px',
        width: 'fit-content',
        borderRadius: '5px',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'var(--form-control-border-color)',
        padding: '0.1rem 0.2rem',
        fontFamily: 'var(--mainFontFamily)',
        fontSize: 'calc(var(--mainFontSize) * 0.95)',
        textShadow: 'none',
        opacity: 0.6,
        cursor: 'pointer',
    },
    tagFilterHidden: {
        display: 'none',
    },
    tagAbsent: {
        textDecoration: 'line-through',
    },
    tagActionable: {
        aspectRatio: 1,
        minWidth: 'calc(var(--mainFontSize) * 2)',
    },
    tagPlaceholderExpander: {
        cursor: 'alias',
        border: 0,
    },
    tagListHint: {
        marginRight: '10px',
    },
    tagRemove: {
        cursor: 'pointer',
    },
    tags: {
        display: 'flex',
        flexWrap: 'wrap',
        gap: '0.2rem',
        margin: '5px 0',
    },
    tagsInline: {
        opacity: 0.75,
        maxHeight: '66%',
        overflow: 'hidden',
        flexBasis: '100%',
    },
    tagName: {
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
    },
    inlineTag: {
        fontSize: 'calc(var(--mainFontSize) * 0.85)',
        padding: '0 0.15rem',
    },
    rmTagControls: {
        display: 'flex',
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: '5px',
        maxHeight: '40dvh',
        overflowY: 'auto',
    },
    fixedTagControls: {
        margin: 0,
        padding: '0 5px 4px',
        gap: '3px',
    },
    tagFilterButton: {
        borderRadius: '5px',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'color-mix(in srgb, var(--SmartThemeBorderColor) 72%, transparent)',
        backgroundColor: 'color-mix(in srgb, var(--SmartThemeBlurTintColor) 72%, transparent)',
        color: 'var(--SmartThemeBodyColor)',
        opacity: 1,
        filter: 'none',
        cursor: 'pointer',
    },
    tagFilterButtonHover: {
        filter: 'brightness(1.15)',
    },
    tagFilterSelected: {
        borderColor: 'var(--SmartThemeEmColor)',
    },
    tagFilterFavorites: {
        color: 'var(--golden)',
    },
    tagFilterActionable: {
        cursor: 'pointer',
        opacity: 0.6,
        filter: 'brightness(0.8)',
    },
    tagFilterActionableHover: {
        opacity: 1,
        filter: 'none',
    },
    tagViewSquare: {
        aspectRatio: 1,
    },
    tagSelected: {
        opacity: 1,
        filter: 'none',
    },
    tagExcluded: {
        opacity: 1,
        filter: 'saturate(0.4)',
        borderColor: 'var(--fullred)',
    },
    tagAsFolder: {
        filter: 'brightness(0.75) saturate(0.75)',
    },
    tagIndicator: {
        textShadow: '0 0 3px var(--black70a)',
    },
    bogusDrilldown: {
        height: 'calc(var(--mainFontSize) * 2 - 2px)',
    },
    bogusNested: {
        marginLeft: '1em',
    },
    bogusBackAvatar: {
        display: 'none',
    },
});
