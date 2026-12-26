import * as stylex from '@stylexjs/stylex';

/**
 * Local chrome for the tag management / bulk tag surfaces. Item rows, chips
 * and controls keep their legacy classes for script and extension hooks; the
 * shared visual contract lives in character-contract.styles.ts and only the
 * additions React needs (keyboard focus ring, suggestion list) live here.
 */
export const tagSurfaceStyles = stylex.create({
    focusable: {
        appearance: 'none',
        backgroundColor: 'transparent',
        borderWidth: 0,
        color: 'inherit',
        padding: 0,
        cursor: 'pointer',
        outlineStyle: 'none',
        outlineWidth: 0,
        borderRadius: '4px',
        ':focus-visible': {
            outlineWidth: '2px',
            outlineStyle: 'solid',
            outlineColor: 'var(--SmartThemeQuoteColor)',
            outlineOffset: '2px',
        },
    },
    pickerAnchor: {
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
    },
    nameInput: {
        font: 'inherit',
        minWidth: 0,
    },
    name: {
        textAlign: 'start',
        font: 'inherit',
        minWidth: 0,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
    },
    counter: {
        whiteSpace: 'nowrap',
    },
    suggestionAnchor: {
        position: 'relative',
        flex: 1,
        minWidth: 0,
    },
    suggestionList: {
        position: 'absolute',
        top: '100%',
        left: 0,
        right: 0,
        zIndex: 10000,
        maxHeight: '240px',
        overflowY: 'auto',
        margin: 0,
        padding: '4px 0',
        listStyle: 'none',
        borderRadius: '5px',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'var(--SmartThemeBorderColor)',
        backgroundColor: 'var(--SmartThemeBlurTintColor)',
        boxShadow: '0 4px 12px var(--black50a)',
    },
    activeSuggestion: {
        position: 'absolute',
        clipPath: 'inset(50%)',
        width: 1,
        height: 1,
        overflow: 'hidden',
    },
    suggestionItem: {
        display: 'block',
        width: '100%',
        textAlign: 'start',
        color: 'inherit',
        borderWidth: 0,
        padding: '3px 8px',
        cursor: 'pointer',
        backgroundColor: 'transparent',
    },
    suggestionActive: {
        backgroundColor: 'color-mix(in srgb, var(--SmartThemeQuoteColor) 25%, transparent)',
    },
    status: {
        minHeight: '1.2em',
        opacity: 0.85,
    },
    dragging: {
        opacity: 0.5,
    },
    tagColors: (backgroundColor: string | null, color: string | null) => ({
        backgroundColor,
        color,
    }),
    folderIconStyle: (color: string | null, fontSize: string) => ({
        color,
        fontSize,
    }),
});
