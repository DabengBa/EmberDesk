import * as stylex from '@stylexjs/stylex';

const narrowScreen = '@media (max-width: 768px)';

const webkitScrollbar = '::-webkit-scrollbar';

const webkitScrollbarThumb = '::-webkit-scrollbar-thumb';

const webkitScrollbarThumbHover = '::-webkit-scrollbar-thumb:hover';

const formControlFocusRules = {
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
};

export const worldInfoWorkbenchStylesPart3 = stylex.create({
    editor: {
        overflowY: 'auto',
        minHeight: 0,
        flex: '1 1 auto',
        padding: '12px 14px',
        display: 'flex',
        flexDirection: 'column',
        gap: '14px',
        overscrollBehavior: {
            default: null,
            [narrowScreen]: 'contain',
        },
        [webkitScrollbar]: { width: '7px' },
        [webkitScrollbarThumb]: {
            borderRadius: '999px',
            backgroundColor: 'color-mix(in srgb, var(--SmartThemeBorderColor) 80%, transparent)',
        },
        [webkitScrollbarThumbHover]: {
            backgroundColor: 'color-mix(in srgb, var(--SmartThemeQuoteColor) 45%, transparent)',
        },
    },
    editorEmpty: {
        alignItems: 'center',
        justifyContent: 'center',
        opacity: 0.75,
        gap: '10px',
    },
    emptyIcon: {
        fontSize: 'calc(var(--mainFontSize) * 1.8)',
        color: 'color-mix(in srgb, var(--SmartThemeQuoteColor) 55%, var(--SmartThemeBodyColor) 45%)',
    },
    editorSection: {
        display: 'flex',
        flexDirection: 'column',
        gap: '6px',
    },
    editorSectionHeader: {
        display: 'flex',
        alignItems: 'center',
        gap: '7px',
    },
    sectionIcon: {
        flex: '0 0 auto',
        color: 'var(--SmartThemeQuoteColor)',
        fontSize: 'calc(var(--mainFontSize) * 0.78)',
    },
    editorSectionTitle: {
        margin: 0,
        fontSize: 'calc(var(--mainFontSize) * 0.74)',
        fontWeight: 700,
        letterSpacing: '0.09em',
        textTransform: 'uppercase',
        color: 'color-mix(in srgb, var(--SmartThemeBodyColor) 66%, transparent)',
        whiteSpace: 'nowrap',
    },
    sectionRule: {
        flex: '1 1 auto',
        height: '1px',
        backgroundImage: 'linear-gradient(90deg, color-mix(in srgb, var(--SmartThemeBorderColor) 70%, transparent), transparent)',
    },
    field: {
        display: 'flex',
        flexDirection: 'column',
        gap: '3px',
        minWidth: '120px',
        flex: '0 0 auto',
    },
    fieldLabel: {
        fontSize: 'calc(var(--mainFontSize) * 0.8)',
        fontWeight: 600,
        letterSpacing: '0.015em',
        color: 'color-mix(in srgb, var(--SmartThemeBodyColor) 72%, transparent)',
    },
    /* ---------- Control layout row ---------- */
    switchRow: {
        display: 'flex',
        flexWrap: 'wrap',
        gap: '8px 14px',
        alignItems: 'center',
    },
    placementGrid: {
        display: 'grid',
        gridTemplateColumns: {
            default: 'repeat(2, minmax(0, 1fr))',
            [narrowScreen]: '1fr',
        },
        gap: '8px 12px',
        alignItems: 'end',
    },
    probWrap: {
        display: 'flex',
        alignItems: 'center',
        gap: '6px',
    },
    probUnit: {
        flex: '0 0 auto',
        fontSize: 'calc(var(--mainFontSize) * 0.78)',
        fontWeight: 600,
        color: 'color-mix(in srgb, var(--SmartThemeBodyColor) 50%, transparent)',
    },
    probInput: {
        flex: '1 1 auto',
        minWidth: 0,
        margin: 0,
        accentColor: 'var(--SmartThemeQuoteColor)',
        ...formControlFocusRules,
    },
    content: {
        minHeight: '200px',
        maxHeight: 'min(46vh, 420px)',
        resize: 'vertical',
        padding: '10px 12px',
        borderRadius: '8px',
        fontFamily: 'var(--monoFontFamily)',
        fontSize: 'calc(var(--mainFontSize) * 0.88)',
        lineHeight: 1.65,
        backgroundColor: 'color-mix(in srgb, var(--black70a) 26%, var(--SmartThemeBlurTintColor) 74%)',
        backgroundImage: 'linear-gradient(90deg, color-mix(in srgb, var(--SmartThemeQuoteColor) 10%, transparent), transparent 3px)',
        backgroundRepeat: 'no-repeat',
        accentColor: 'var(--SmartThemeQuoteColor)',
        ...formControlFocusRules,
    },

    /* ---------- Ops & callouts ---------- */
    callout: {
        display: 'flex',
        alignItems: 'flex-start',
        gap: '8px',
        margin: 0,
        padding: '8px 10px',
        borderRadius: '8px',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'color-mix(in srgb, var(--SmartThemeQuoteColor) 28%, transparent)',
        backgroundColor: 'color-mix(in srgb, var(--SmartThemeQuoteColor) 8%, transparent)',
        fontSize: 'calc(var(--mainFontSize) * 0.8)',
        color: 'color-mix(in srgb, var(--SmartThemeBodyColor) 80%, transparent)',
    },
    calloutIcon: {
        flex: '0 0 auto',
        marginTop: '2px',
        color: 'var(--SmartThemeQuoteColor)',
        fontSize: '0.9em',
    },

    /* ---------- Sticky status bar ---------- */
    statusBar: {
        position: 'sticky',
        bottom: 0,
        zIndex: 3,
        flex: '0 0 auto',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: '10px',
        padding: '6px 12px',
        borderTopWidth: '1px',
        borderTopStyle: 'solid',
        borderTopColor: 'color-mix(in srgb, var(--SmartThemeBorderColor) 42%, transparent)',
        backgroundColor: 'color-mix(in srgb, var(--SmartThemeBlurTintColor) 90%, var(--black70a) 10%)',
        backdropFilter: 'blur(4px)',
    },
    statusMeta: {
        flex: '0 0 auto',
        maxWidth: '100%',
        marginLeft: 'auto',
        marginRight: 'auto',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        fontSize: 'calc(var(--mainFontSize) * 0.72)',
        color: 'color-mix(in srgb, var(--SmartThemeBodyColor) 55%, transparent)',
        fontVariantNumeric: 'tabular-nums',
        overflowWrap: 'anywhere',
    },
    statusDotConstant: {
        backgroundColor: 'var(--SmartThemeQuoteColor)',
        boxShadow: '0 0 5px color-mix(in srgb, var(--SmartThemeQuoteColor) 65%, transparent)',
    },
    statusDotError: {
        backgroundColor: 'var(--SmartThemeEmColor)',
        boxShadow: '0 0 5px color-mix(in srgb, var(--SmartThemeEmColor) 65%, transparent)',
        animationName: 'none',
    },
    saveStateError: {
        color: 'var(--SmartThemeEmColor)',
        fontWeight: 600,
    },
    /* ---------- Empty states ---------- */
    empty: {
        padding: '32px 16px',
        textAlign: 'center',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '10px',
        color: 'color-mix(in srgb, var(--SmartThemeBodyColor) 66%, transparent)',
    },
    emptyBigIcon: {
        fontSize: 'calc(var(--mainFontSize) * 2.1)',
        color: 'color-mix(in srgb, var(--SmartThemeQuoteColor) 45%, var(--SmartThemeBodyColor) 55%)',
    },
    emptyAction: {
        width: 'auto',
        minWidth: 'max-content',
        flex: '0 0 auto',
        margin: 0,
        whiteSpace: 'nowrap',
    },
    contents: {
        display: 'contents',
    },
});
