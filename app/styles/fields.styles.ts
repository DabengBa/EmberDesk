import * as stylex from '@stylexjs/stylex';

const motionOk = '@media (prefers-reduced-motion: no-preference)';

/**
 * Shared chip-style list editor chrome (character tags, WI keywords, ...).
 * Keep in sync with usages in app/components/fields/TagChipInput.tsx.
 */
export const chipInputStyles = stylex.create({
    box: {
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: '4px',
        padding: '3px 5px',
        minHeight: 'calc(var(--mainFontSize) * 1.9)',
        borderRadius: '5px',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: {
            default: 'var(--form-control-border-color)',
            ':focus-within': 'color-mix(in srgb, var(--SmartThemeQuoteColor) 65%, transparent)',
        },
        backgroundColor: 'var(--form-control-bg)',
        boxShadow: {
            default: null,
            ':focus-within': '0 0 0 3px color-mix(in srgb, var(--SmartThemeQuoteColor) 16%, transparent)',
        },
        cursor: 'text',
        transition: {
            default: null,
            [motionOk]: 'border-color 0.12s ease, box-shadow 0.12s ease',
        },
    },
    chip: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        maxWidth: '100%',
        padding: '1px 4px 1px 8px',
        borderRadius: '6px',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'color-mix(in srgb, var(--SmartThemeQuoteColor) 38%, transparent)',
        backgroundColor: 'color-mix(in srgb, var(--SmartThemeQuoteColor) 10%, transparent)',
        color: 'color-mix(in srgb, var(--SmartThemeBodyColor) 88%, transparent)',
        fontFamily: 'var(--monoFontFamily)',
        fontSize: 'calc(var(--mainFontSize) * 0.76)',
        overflow: 'hidden',
        whiteSpace: 'nowrap',
    },
    chipRemove: {
        flex: '0 0 auto',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: '15px',
        height: '15px',
        borderRadius: '4px',
        borderWidth: 0,
        backgroundColor: {
            default: 'transparent',
            ':hover': 'color-mix(in srgb, var(--SmartThemeQuoteColor) 26%, transparent)',
        },
        color: {
            default: 'color-mix(in srgb, var(--SmartThemeBodyColor) 50%, transparent)',
            ':hover': 'var(--SmartThemeQuoteColor)',
        },
        fontSize: 'calc(var(--mainFontSize) * 0.72)',
        lineHeight: 1,
        cursor: 'pointer',
        padding: 0,
    },
    input: {
        flex: '1 1 48px',
        minWidth: '48px',
        borderWidth: 0,
        backgroundColor: 'transparent',
        color: 'inherit',
        fontFamily: 'var(--monoFontFamily)',
        fontSize: 'calc(var(--mainFontSize) * 0.82)',
        padding: '2px 2px',
        outline: 'none',
    },
    spinner: {
        '--spinner-size': '2em',
        transition: 'opacity var(--animation-duration-2x) ease-out, transform var(--animation-duration-2x) ease-out',
        opacity: 1,
        top: 'calc(50% - var(--spinner-size) / 2)',
        left: 'calc(50% - var(--spinner-size) / 2)',
        position: 'absolute',
        width: 'var(--spinner-size)',
        height: 'var(--spinner-size)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
    },
    toast: {
        display: 'flex',
        alignItems: 'center',
        gap: '10px',
        width: '100%',
    },
    message: {
        flex: 1,
    },
    stop: {
        cursor: 'pointer',
        fontSize: '1.2em',
        minWidth: '44px',
        minHeight: '44px',
        padding: '5px',
        color: 'var(--SmartThemeBodyColor)',
        background: { default: 'var(--form-control-bg)', ':hover': 'var(--form-control-bg-focus)' },
        border: '1px solid var(--form-control-border-color)',
        borderRadius: '5px',
        transition: 'background-color var(--animation-duration)',
        outline: { default: null, ':focus-visible': '2px solid var(--interactable-outline-color)' },
        outlineOffset: { default: null, ':focus-visible': '2px' },
    },
    toastContainer: {
        ':is(#toast-container > .toast)': {
            backgroundColor: 'var(--SmartThemeBlurTintColor)',
            backgroundImage: 'none',
            color: 'var(--SmartThemeBodyColor)',
            border: '1px solid var(--SmartThemeBorderColor)',
            borderRadius: '8px',
            boxShadow: 'none',
            padding: '12px 14px',
            opacity: 1,
        },
        ':is(#toast-container > .toast.toast-info)': {
            backgroundImage: 'none !important',
        },
    },
    overlayMessage: {
        position: 'absolute',
        insetInline: '10px',
        top: 'calc(50% + 3em)',
        color: 'var(--SmartThemeBodyColor)',
        textAlign: 'center',
        overflowWrap: 'anywhere',
    },
    popup: { ':is(.popup:has(.faPicker))': { height: '70%' } },
    content: { ':is(.popup .popup-content)': { display: 'flex', flexDirection: 'column' } },
    container: { ':is(.faPicker-container)': { display: 'flex', flexDirection: 'column', overflow: 'hidden' } },
    search: { ':is(.faQuery-container)': { flex: '0 0 auto' } },
    grid: {
        ':is(.faPicker)': {
            flex: '1 1 auto', overflow: 'auto', gap: '1em', display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(3.5em, 1fr))',
        },
        ':is(.faPicker:not(:has(:not(.hidden))))::after': {
            content: '"No icons found"', color: 'var(--SmartThemeBodyColor)', opacity: 0.7, width: 'max-content',
        },
    },
    option: {
        ':is(.faPicker .menu_button)': {
            aspectRatio: '1 / 1', fontSize: '2em', height: '1lh', lineHeight: 1.2,
            padding: '0.25em', width: 'unset', boxSizing: 'content-box',
        },
        ':is(.faPicker .menu_button.hidden)': { display: 'none' },
    },
});
