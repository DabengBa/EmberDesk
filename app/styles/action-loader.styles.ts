import * as stylex from '@stylexjs/stylex';

/**
 * Native action-loader styles, emitted through the app StyleX boundary.
 * Element-level rules stay here; shared theme variables remain native so both
 * the classic shell and the compiled workspace see the same values.
 */
export const actionLoaderStyles = stylex.create({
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
        backgroundColor: 'var(--SmartThemeBlurTintColor)',
        ':is(.toast-info)': { backgroundImage: 'none !important' },
        color: 'var(--SmartThemeBodyColor)',
        border: '1px solid var(--SmartThemeBorderColor)',
        boxShadow: 'none',
        padding: '10px',
        opacity: 1,
    },
    overlayMessage: {
        position: 'absolute',
        insetInline: '10px',
        top: 'calc(50% + 3em)',
        color: 'var(--SmartThemeBodyColor)',
        textAlign: 'center',
        overflowWrap: 'anywhere',
    },
});
