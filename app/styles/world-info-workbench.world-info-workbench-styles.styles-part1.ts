import * as stylex from '@stylexjs/stylex';

const narrowScreen = '@media (max-width: 768px)';

const motionOk = '@media (prefers-reduced-motion: no-preference)';

const webkitScrollbar = '::-webkit-scrollbar';

const webkitScrollbarThumb = '::-webkit-scrollbar-thumb';

const pulse = stylex.keyframes({
    '0%, 100%': { opacity: 1 },
    '50%': { opacity: 0.3 },
});

export const worldInfoWorkbenchStylesPart1 = stylex.create({
    root: {
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        minHeight: 0,
        flex: '1 1 auto',
        height: {
            default: '100%',
            [narrowScreen]: 'auto',
        },
        maxHeight: {
            default: null,
            [narrowScreen]: '100%',
        },
        overflow: 'clip',
    },

    /* ---------- Global activation banner ---------- */
    global: {
        display: 'flex',
        alignItems: 'center',
        boxSizing: 'border-box',
        gap: '10px',
        height: '38px',
        padding: '0 10px',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'color-mix(in srgb, var(--SmartThemeQuoteColor) 26%, var(--SmartThemeBorderColor) 74%)',
        borderRadius: 'var(--rounded-lg, 10px)',
        backgroundImage: 'linear-gradient(90deg, color-mix(in srgb, var(--SmartThemeQuoteColor) 10%, transparent), transparent 55%)',
        backgroundColor: 'color-mix(in srgb, var(--SmartThemeBlurTintColor) 88%, var(--black70a) 12%)',
        boxShadow: 'inset 0 0 0 1px color-mix(in srgb, var(--SmartThemeQuoteColor) 8%, transparent)',
    },

    globalField: {
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        gap: 0,
        flex: '1 1 auto',
        minWidth: 0,
        alignSelf: 'stretch',
    },
    globalLabelRow: {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
    },
    globalLabel: {
        fontSize: 'calc(var(--mainFontSize) * 0.72)',
        fontWeight: 700,
        letterSpacing: '0.08em',
        textTransform: 'uppercase',
        color: 'var(--SmartThemeQuoteColor)',
        opacity: 0.82,
        whiteSpace: 'nowrap',
    },
    globalPills: {
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: '4px',
        minWidth: 0,
        maxHeight: 'calc(var(--mainFontSize) * 2.6)',
        overflowY: 'auto',
    },
    globalPill: {
        maxWidth: '180px',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
        padding: '1px 9px',
        borderRadius: '999px',
        borderWidth: '1px',
        borderStyle: 'solid',
        backgroundColor: 'color-mix(in srgb, var(--SmartThemeBlurTintColor) 70%, var(--black70a) 30%)',
        color: 'color-mix(in srgb, var(--SmartThemeBodyColor) 72%, transparent)',
        fontSize: 'calc(var(--mainFontSize) * 0.76)',
        fontWeight: 600,
        fontFamily: 'inherit',
        cursor: 'pointer',
        accentColor: 'var(--SmartThemeQuoteColor)',
        transition: {
            default: null,
            [motionOk]: 'border-color 0.12s ease, color 0.12s ease, background-color 0.12s ease',
        },
        borderColor: {
            default: 'color-mix(in srgb, var(--SmartThemeBorderColor) 62%, transparent)',
            ':focus': 'color-mix(in srgb, var(--SmartThemeQuoteColor) 55%, transparent)',
            ':focus-visible': 'color-mix(in srgb, var(--SmartThemeQuoteColor) 55%, transparent)',
        },
        boxShadow: {
            default: null,
            ':focus': '0 0 0 2px color-mix(in srgb, var(--SmartThemeQuoteColor) 20%, transparent)',
            ':focus-visible': '0 0 0 2px color-mix(in srgb, var(--SmartThemeQuoteColor) 20%, transparent)',
        },
        outline: {
            default: null,
            ':focus-visible': '1px solid var(--interactable-outline-color)',
        },
        outlineOffset: {
            default: null,
            ':focus-visible': '1px',
        },
    },
    globalPillOn: {
        borderColor: 'color-mix(in srgb, var(--SmartThemeQuoteColor) 55%, transparent)',
        backgroundColor: 'color-mix(in srgb, var(--SmartThemeQuoteColor) 16%, var(--SmartThemeBlurTintColor) 84%)',
        color: 'var(--SmartThemeQuoteColor)',
    },
    globalEmpty: {
        fontSize: 'calc(var(--mainFontSize) * 0.76)',
        color: 'color-mix(in srgb, var(--SmartThemeBodyColor) 48%, transparent)',
    },
    globalMeta: {
        flex: '0 0 auto',
        display: 'flex',
        alignItems: 'center',
        gap: '10px',
    },
    globalCount: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '5px',
        padding: '2px 9px',
        borderRadius: '999px',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'color-mix(in srgb, var(--SmartThemeQuoteColor) 48%, transparent)',
        backgroundColor: 'color-mix(in srgb, var(--SmartThemeQuoteColor) 14%, transparent)',
        color: 'var(--SmartThemeQuoteColor)',
        fontSize: 'calc(var(--mainFontSize) * 0.76)',
        fontWeight: 700,
        whiteSpace: 'nowrap',
    },
    pulseDot: {
        flex: '0 0 auto',
        width: '6px',
        height: '6px',
        borderRadius: '999px',
        backgroundColor: 'currentColor',
        boxShadow: '0 0 6px currentColor',
        animationName: { default: null, [motionOk]: pulse },
        animationDuration: { default: null, [motionOk]: '2.4s' },
        animationIterationCount: { default: null, [motionOk]: 'infinite' },
    },
    globalCountMuted: {
        borderColor: 'color-mix(in srgb, var(--SmartThemeBorderColor) 70%, transparent)',
        backgroundColor: 'transparent',
        color: 'color-mix(in srgb, var(--SmartThemeBodyColor) 62%, transparent)',
    },
    scanDepthField: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        whiteSpace: 'nowrap',
    },
    scanDepthLabel: {
        fontSize: 'calc(var(--mainFontSize) * 0.76)',
        fontWeight: 700,
        letterSpacing: '0.04em',
        color: 'color-mix(in srgb, var(--SmartThemeBodyColor) 68%, transparent)',
    },
    scanDepthInput: {
        width: '4.5em',
        margin: 0,
        padding: '2px 6px',
        borderRadius: '8px',
        fontSize: 'calc(var(--mainFontSize) * 0.82)',
        textAlign: 'center',
        borderColor: 'color-mix(in srgb, var(--SmartThemeBorderColor) 80%, transparent)',
        backgroundColor: 'color-mix(in srgb, var(--SmartThemeBlurTintColor) 72%, var(--black70a) 28%)',
    },

    /* ---------- Book header command bar ---------- */
    bookHeader: {
        display: 'flex',
        flexDirection: 'column',
        gap: '7px',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'color-mix(in srgb, var(--SmartThemeBorderColor) 68%, transparent)',
        borderRadius: 'var(--rounded-lg, 10px)',
        padding: '4px 5px',
        backgroundColor: 'color-mix(in srgb, var(--SmartThemeBlurTintColor) 88%, var(--black70a) 12%)',
    },
    bookRow: {
        display: 'flex',
        flexWrap: 'wrap',
        gap: '6px',
        alignItems: 'center',
        minWidth: 0,
    },
    bookIcon: {
        flex: '0 0 auto',
        alignSelf: 'center',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: '30px',
        aspectRatio: '1',
        borderRadius: '7px',
        backgroundColor: 'color-mix(in srgb, var(--SmartThemeQuoteColor) 14%, var(--SmartThemeBlurTintColor) 86%)',
        color: 'var(--SmartThemeQuoteColor)',
        fontSize: 'calc(var(--mainFontSize) * 0.85)',
    },
    flexInput: {
        minWidth: 0,
        flex: '1 1 140px',
        accentColor: 'var(--SmartThemeQuoteColor)',
        borderColor: {
            default: 'var(--form-control-border-color)',
            ':focus': 'color-mix(in srgb, var(--SmartThemeQuoteColor) 55%, transparent)',
            ':focus-visible': 'color-mix(in srgb, var(--SmartThemeQuoteColor) 55%, transparent)',
        },
        boxShadow: {
            default: null,
            ':focus': '0 0 0 2px color-mix(in srgb, var(--SmartThemeQuoteColor) 20%, transparent)',
            ':focus-visible': '0 0 0 2px color-mix(in srgb, var(--SmartThemeQuoteColor) 20%, transparent)',
        },
        outline: {
            default: null,
            ':focus': 'none',
            ':focus-visible': 'none',
        },
    },
    bookSelect: {
        margin: 0,
        height: 'calc(var(--mainFontSize) * 1.95)',
        borderRadius: '5px',
        backgroundColor: '#141312',
        fontWeight: 700,
        fontSize: 'calc(var(--mainFontSize) * 0.95)',
        accentColor: 'var(--SmartThemeQuoteColor)',
        borderColor: {
            default: 'rgb(255 244 230 / 7%)',
            ':focus': 'color-mix(in srgb, var(--SmartThemeQuoteColor) 55%, transparent)',
            ':focus-visible': 'color-mix(in srgb, var(--SmartThemeQuoteColor) 55%, transparent)',
        },
        boxShadow: {
            default: 'inset 0 1px 3px rgb(0 0 0 / 40%), inset 0 -1px 0 rgb(255 244 230 / 4%)',
            ':focus': '0 0 0 2px color-mix(in srgb, var(--SmartThemeQuoteColor) 20%, transparent)',
            ':focus-visible': '0 0 0 2px color-mix(in srgb, var(--SmartThemeQuoteColor) 20%, transparent)',
        },
        outline: {
            default: null,
            ':focus': 'none',
            ':focus-visible': 'none',
        },
        [webkitScrollbar]: { width: '7px' },
        [webkitScrollbarThumb]: {
            borderRadius: '999px',
            backgroundColor: 'color-mix(in srgb, var(--SmartThemeBorderColor) 80%, transparent)',
        },
    },
    spacer: {
        flex: '1 1 auto',
    },

    /* ---------- Buttons ---------- */
    button: {
        width: 'auto',
        minWidth: '34px',
        flex: '0 0 auto',
        margin: 0,
        gap: '5px',
        padding: '4px 10px',
        minHeight: '30px',
        borderRadius: '7px',
        fontSize: 'calc(var(--mainFontSize) * 0.84)',
        fontWeight: 600,
        whiteSpace: 'nowrap',
        filter: 'none',
        transition: {
            default: null,
            [motionOk]: 'background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease',
        },
    },
    buttonPrimary: {
        backgroundColor: {
            default: 'color-mix(in srgb, var(--SmartThemeQuoteColor) 22%, var(--SmartThemeBlurTintColor) 78%)',
            ':hover': 'color-mix(in srgb, var(--SmartThemeQuoteColor) 32%, var(--SmartThemeBlurTintColor) 68%)',
        },
        borderColor: 'color-mix(in srgb, var(--SmartThemeQuoteColor) 58%, transparent)',
        color: 'var(--SmartThemeBodyColor)',
    },
    buttonGhost: {
        backgroundColor: {
            default: 'transparent',
            ':hover': 'color-mix(in srgb, var(--SmartThemeQuoteColor) 12%, transparent)',
        },
        borderColor: {
            default: 'color-mix(in srgb, var(--SmartThemeBorderColor) 55%, transparent)',
            ':hover': 'color-mix(in srgb, var(--SmartThemeQuoteColor) 42%, transparent)',
        },
    },
    buttonGhostActive: {
        borderColor: 'color-mix(in srgb, var(--SmartThemeQuoteColor) 60%, transparent)',
        backgroundColor: 'color-mix(in srgb, var(--SmartThemeQuoteColor) 16%, transparent)',
        color: 'var(--SmartThemeQuoteColor)',
    },
    buttonIcon: {
        width: '32px',
        minWidth: '32px',
        padding: '4px',
        fontSize: 'calc(var(--mainFontSize) * 0.85)',
    },
    buttonDanger: {
        backgroundColor: {
            default: 'transparent',
            ':hover': 'color-mix(in srgb, var(--error-color, var(--ember-red)) 18%, transparent)',
        },
        borderColor: {
            default: 'color-mix(in srgb, var(--error-color, var(--ember-red)) 42%, transparent)',
            ':hover': 'color-mix(in srgb, var(--error-color, var(--ember-red)) 64%, transparent)',
        },
        color: {
            default: 'color-mix(in srgb, var(--error-color, var(--ember-red)) 82%, var(--SmartThemeBodyColor) 18%)',
            ':hover': 'var(--SmartThemeBodyColor)',
        },
    },
    buttonIconSlot: {
        fontSize: '0.9em',
        lineHeight: 1,
    },

    /* ---------- Overflow menu ---------- */
    menuWrap: {
        position: 'relative',
        display: 'inline-flex',
        flex: '0 0 auto',
    },
    menu: {
        position: 'absolute',
        top: 'calc(100% + 5px)',
        right: 0,
        zIndex: 40,
        display: 'flex',
        flexDirection: 'column',
        gap: '2px',
        minWidth: 'calc(var(--mainFontSize) * 11.5)',
        padding: '4px',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'color-mix(in srgb, var(--SmartThemeBorderColor) 85%, transparent)',
        borderRadius: '9px',
        backgroundColor: 'color-mix(in srgb, var(--SmartThemeBlurTintColor) 94%, var(--SmartThemeBodyColor) 6%)',
        boxShadow: '0 12px 28px var(--SmartThemeShadowColor)',
    },
    menuItem: {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        width: '100%',
        margin: 0,
        padding: '6px 9px',
        borderWidth: 0,
        borderRadius: '6px',
        backgroundColor: {
            default: 'transparent',
            ':hover': 'color-mix(in srgb, var(--SmartThemeQuoteColor) 18%, transparent)',
        },
        color: 'var(--SmartThemeBodyColor)',
        fontSize: 'calc(var(--mainFontSize) * 0.85)',
        textAlign: 'left',
        whiteSpace: 'nowrap',
        cursor: 'pointer',
        filter: 'none',
    },
    menuItemIcon: {
        width: '14px',
        textAlign: 'center',
        color: 'color-mix(in srgb, var(--SmartThemeBodyColor) 62%, transparent)',
        fontSize: '0.9em',
    },
    menuDanger: {
        color: '#cf8a80',
        backgroundColor: { default: null, ':hover': 'rgb(175 82 71 / 16%)' },
    },
    menuSeparator: {
        margin: '3px 6px',
        borderTopWidth: '1px',
        borderTopStyle: 'solid',
        borderTopColor: 'color-mix(in srgb, var(--SmartThemeBorderColor) 55%, transparent)',
    },

    /* ---------- Search ---------- */
});
