import * as stylex from '@stylexjs/stylex';

const reducedMotion = '@media (prefers-reduced-motion: reduce)';
const narrow = '@media (max-width: 720px)';
const medium = '@media (max-width: 960px)';

export const settingsStyles = stylex.create({
    page: {
        '--settings-body': 'var(--SmartThemeBodyColor, rgb(220, 220, 210))',
        '--settings-faded': 'var(--SmartThemeFadedColor, rgb(188, 188, 180))',
        '--settings-muted': 'color-mix(in srgb, var(--settings-body) 62%, var(--settings-surface) 38%)',
        '--settings-surface': 'var(--SmartThemeBlurTintColor, rgb(23, 23, 23))',
        '--settings-surface-raised': 'color-mix(in srgb, var(--settings-surface) 78%, var(--black70a, rgba(0, 0, 0, 0.7)) 22%)',
        '--settings-surface-sunken': 'color-mix(in srgb, var(--settings-surface) 42%, var(--black70a, rgba(0, 0, 0, 0.7)) 58%)',
        '--settings-border': 'color-mix(in srgb, var(--SmartThemeBorderColor, rgba(0, 0, 0, 0.5)) 72%, var(--settings-body) 12%)',
        '--settings-focus': 'var(--interactable-outline-color, var(--SmartThemeQuoteColor, rgb(232, 138, 36)))',
        '--settings-accent': 'var(--SmartThemeQuoteColor, rgb(232, 138, 36))',
        '--settings-danger': 'var(--clay-warning, rgb(215, 136, 114))',
        '--settings-success': 'var(--success-green, rgb(88, 182, 0))',
        minHeight: '100dvh',
        backgroundImage: 'radial-gradient(circle at top left, color-mix(in srgb, var(--settings-accent) 8%, transparent) 0 18rem, transparent 28rem)',
        backgroundColor: 'color-mix(in srgb, var(--settings-surface) 92%, var(--black70a, rgba(0, 0, 0, 0.7)) 8%)',
        color: 'var(--settings-body)',
        fontFamily: 'var(--mainFontFamily, \'Noto Sans\', system-ui, sans-serif)',
        fontSize: 'var(--mainFontSize, 15px)',
        textShadow: 'none',
    },
    pageOverlay: {
        minHeight: 0,
        height: '100%',
        // Drawer variant: become a flex column so `layout` is a shrinkable
        // flex item — every ancestor height comes from flex-shrink used sizes,
        // so a height:100% chain never resolves and children would grow past
        // the drawer cap unbounded.
        display: 'flex',
        flexDirection: 'column',
        // Let the .drawer-content blur tint show through — no overlay-only
        // gradient or opaque surface of its own.
        backgroundColor: 'transparent',
    },
    layout: {
        display: 'flex',
        width: 'min(100%, 1280px)',
        margin: '0 auto',
        padding: {
            default: '20px',
            [medium]: '10px',
        },
        gap: '15px',
        flexDirection: {
            default: 'row',
            [medium]: 'column',
        },
    },
    layoutOverlay: {
        width: '100%',
        maxWidth: 'none',
        // Shrink to the drawer-bounded .settings-page instead of a percentage
        // height — the unresolved 100% chain let this layer overflow the drawer.
        flex: '1 1 auto',
        minHeight: 0,
        margin: 0,
        padding: '8px 10px',
    },
    panel: {
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'var(--settings-border)',
        borderRadius: '10px',
        backgroundColor: 'var(--settings-surface-raised)',
        backdropFilter: 'blur(calc(var(--SmartThemeBlurStrength, 10) * 1px))',
        padding: {
            default: null,
            [narrow]: '10px',
        },
    },
    mainPanel: {
        flex: '1 1 auto',
        minWidth: 0,
        padding: {
            default: '20px',
            [narrow]: '10px',
        },
    },
    mainPanelOverlay: {
        display: 'flex',
        minHeight: 0,
        maxHeight: '100%',
        overflow: 'hidden',
        flexDirection: 'column',
        // Drawer variant: the host already pads; skip the page-level inset.
        padding: 0,
    },
    pageHeaderRow: {
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        gap: '1rem',
        flexWrap: 'wrap',
    },
    workspaceLink: {
        textDecoration: 'none',
        whiteSpace: 'nowrap',
    },
    headerActions: {
        display: 'flex',
        alignItems: 'center',
        gap: '10px',
        flexShrink: 0,
    },
    pageHeader: {
        marginBottom: '15px',
    },
    pageTitle: {
        margin: 0,
        color: 'var(--settings-body)',
        fontSize: '1.5rem',
        fontWeight: 700,
        lineHeight: 1.4,
    },
    tabs: {
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
    },
    tabsList: {
        display: 'flex',
        flexWrap: 'wrap',
        gap: '5px',
    },
    button: {
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: {
            default: '32px',
            [narrow]: '42px',
        },
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'var(--settings-border)',
        borderRadius: '5px',
        backgroundColor: {
            default: 'var(--settings-surface)',
            ':hover': 'color-mix(in srgb, var(--settings-body) 10%, var(--settings-surface) 90%)',
        },
        color: 'var(--settings-body)',
        fontFamily: 'inherit',
        fontSize: '0.95rem',
        fontWeight: 500,
        lineHeight: 1.3,
        cursor: {
            default: 'pointer',
            ':disabled': 'not-allowed',
        },
        opacity: {
            ':disabled': 0.55,
        },
        transition: 'background-color 250ms ease-out, border-color 250ms ease-out, color 250ms ease-out, opacity 250ms ease-out',
        transitionDuration: {
            [reducedMotion]: '0.01ms',
        },
        outline: {
            ':focus-visible': '1px solid var(--settings-focus)',
        },
        outlineOffset: { ':focus-visible': '2px' },
        padding: '5px 10px',
        whiteSpace: 'nowrap',
        width: {
            [narrow]: '100%',
        },
    },
    buttonPrimary: {
        borderColor: 'color-mix(in srgb, var(--settings-accent) 58%, var(--settings-border) 42%)',
        backgroundColor: 'color-mix(in srgb, var(--settings-accent) 28%, var(--settings-surface) 72%)',
    },
    buttonSecondary: {
        backgroundColor: 'transparent',
    },
    saveButton: {
        opacity: { ':disabled': 0.4 },
        borderColor: {
            default: 'color-mix(in srgb, var(--settings-accent) 58%, var(--settings-border) 42%)',
            ':disabled': 'var(--settings-border)',
        },
        backgroundColor: {
            default: 'color-mix(in srgb, var(--settings-accent) 28%, var(--settings-surface) 72%)',
            ':disabled': 'var(--settings-surface-sunken)',
        },
    },
    clearSecret: {
        color: {
            default: 'var(--settings-muted)',
            ':hover': 'var(--settings-danger)',
        },
    },
    tab: {
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: {
            default: '32px',
            [narrow]: '42px',
        },
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'var(--settings-border)',
        borderRadius: '5px',
        backgroundColor: {
            default: 'var(--settings-surface)',
            ':hover': 'color-mix(in srgb, var(--settings-body) 10%, var(--settings-surface) 90%)',
        },
        color: 'var(--settings-body)',
        fontFamily: 'inherit',
        fontSize: '0.95rem',
        fontWeight: 500,
        lineHeight: 1.3,
        cursor: 'pointer',
        transition: 'background-color 250ms ease-out, border-color 250ms ease-out, color 250ms ease-out, opacity 250ms ease-out',
        transitionDuration: {
            [reducedMotion]: '0.01ms',
        },
        padding: '5px 10px',
        outline: {
            ':focus-visible': '1px solid var(--settings-focus)',
        },
        outlineOffset: { ':focus-visible': '2px' },
    },
    tabActive: {
        borderColor: 'color-mix(in srgb, var(--settings-accent) 62%, var(--settings-border) 38%)',
        backgroundColor: 'color-mix(in srgb, var(--settings-accent) 18%, var(--settings-surface) 82%)',
    },
    tabsDescription: {
        margin: 0,
        color: 'var(--settings-muted)',
        fontSize: '0.9rem',
        lineHeight: 1.4,
    },
    visuallyHidden: {
        position: 'absolute',
        width: '1px',
        height: '1px',
        margin: '-1px',
        overflow: 'hidden',
        clip: 'rect(0 0 0 0)',
        clipPath: 'inset(50%)',
        whiteSpace: 'nowrap',
    },
    stack: {
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        marginTop: '15px',
    },
    form: {
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
    },
    stackOverlay: {
        display: 'flex',
        minHeight: 0,
        flex: '1 1 auto',
        flexDirection: 'column',
    },
    sectionNav: {
        display: 'flex',
        flex: '0 0 auto',
        flexWrap: 'wrap',
        gap: '4px',
        paddingBlockEnd: '6px',
        borderBlockEndWidth: '1px',
        borderBlockEndStyle: 'solid',
        borderBlockEndColor: 'var(--settings-border)',
    },
    sectionLink: {
        borderRadius: '5px',
        padding: '5px 9px',
        fontSize: '0.88rem',
        textDecoration: 'none',
        color: { default: 'var(--settings-muted)', ':hover': 'var(--settings-body)' },
        backgroundColor: { ':hover': 'var(--settings-surface-sunken)' },
        outline: { ':focus-visible': '1px solid var(--settings-focus)' },
    },
    sectionStack: {
        display: 'flex',
        flexDirection: 'column',
        gap: '6px',
    },
    section: {
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'var(--settings-border)',
        borderRadius: '10px',
        backgroundColor: 'var(--settings-surface-raised)',
        backdropFilter: 'blur(calc(var(--SmartThemeBlurStrength, 10) * 1px))',
        padding: {
            default: '15px',
            [narrow]: '10px',
        },
    },
    sectionHeader: {
        marginBottom: '10px',
    },
    headingRow: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '8px',
    },
    sectionTitle: {
        margin: 0,
        color: 'var(--settings-body)',
        fontSize: '1.05rem',
        fontWeight: 600,
        lineHeight: 1.4,
    },
    mutedText: {
        color: 'var(--settings-muted)',
        fontSize: '0.9rem',
        lineHeight: 1.45,
    },
    sectionDescription: {
        margin: '3px 0 0',
    },
    grid: {
        display: 'grid',
        gridTemplateColumns: {
            default: 'repeat(2, minmax(0, 1fr))',
            [narrow]: '1fr',
        },
        gap: '10px',
    },
    memoryShortFields: {
        gridTemplateColumns: { default: 'repeat(3, minmax(0, 1fr))', [narrow]: '1fr' },
        alignItems: 'end',
    },
    field: {
        display: 'flex',
        minWidth: 0,
        flexDirection: 'column',
        gap: '5px',
    },
    spanAll: {
        gridColumn: '1 / -1',
    },
    fieldLabel: {
        color: 'var(--settings-body)',
        fontSize: '0.95rem',
        fontWeight: 500,
        lineHeight: 1.3,
    },
    fieldDescription: {
        display: 'block',
        color: 'var(--settings-muted)',
        fontSize: '0.9rem',
        lineHeight: 1.45,
        margin: '2px 0 0',
    },
    fieldBadge: {
        display: 'inline-flex',
        color: 'var(--settings-muted)',
        fontFamily: 'monospace',
        fontSize: '0.78rem',
        whiteSpace: 'nowrap',
    },
    numberRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'var(--settings-border)',
        borderRadius: '5px',
        backgroundColor: 'var(--settings-surface-sunken)',
        padding: '6px 10px',
    },
    numberRowInput: {
        width: '80px',
        flexShrink: 0,
    },
    interfaceRow: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '10px',
    },
    languageSelect: {
        width: 'min(48%, 188px)',
        flexShrink: 0,
    },
    input: {
        width: '100%',
        minHeight: {
            default: '34px',
            [narrow]: '44px',
        },
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: {
            default: 'var(--form-control-border-color, var(--settings-border))',
            ':focus': 'var(--form-control-border-color-focus, var(--settings-focus))',
        },
        borderRadius: '5px',
        backgroundColor: {
            default: 'var(--form-control-bg, var(--settings-surface-sunken))',
            ':focus': 'var(--form-control-bg-focus, var(--settings-surface-sunken))',
        },
        color: 'var(--settings-body)',
        fontFamily: 'inherit',
        fontSize: '0.95rem',
        lineHeight: 1.4,
        padding: '5px 10px',
        transition: 'background-color 250ms ease-out, border-color 250ms ease-out, opacity 250ms ease-out',
        transitionDuration: {
            [reducedMotion]: '0.01ms',
        },
        '::placeholder': {
            color: 'color-mix(in srgb, var(--settings-body) 52%, var(--settings-surface) 48%)',
        },
        outline: {
            default: 'none',
            ':focus-visible': '1px solid var(--settings-focus)',
        },
        outlineOffset: { ':focus-visible': '2px' },
    },
    textarea: {
        minHeight: '112px',
        flexGrow: 1,
        resize: 'vertical',
    },
    select: {
        appearance: 'none',
        paddingRight: '28px',
        backgroundImage: 'url(\'/img/down-arrow.svg\')',
        backgroundRepeat: 'no-repeat',
        backgroundPosition: 'right 8px center',
        backgroundSize: '8px 5px',
    },
    toggle: {
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        gap: '10px',
        minHeight: '44px',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'var(--settings-border)',
        borderRadius: '5px',
        backgroundColor: 'var(--settings-surface-sunken)',
        padding: '10px',
    },
    toggleBody: {
        display: 'flex',
        minWidth: 0,
        flexDirection: 'column',
        gap: '4px',
    },

    fieldError: {
        color: 'var(--settings-danger)',
        fontSize: '0.9rem',
        lineHeight: 1.4,
    },
    status: {
        display: 'block',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'var(--settings-border)',
        borderRadius: '5px',
        padding: '10px',
        color: 'var(--settings-body)',
        fontSize: '0.95rem',
        lineHeight: 1.4,
    },
    statusInfo: {
        backgroundColor: 'var(--settings-surface-sunken)',
    },
    conflictPanel: {
        display: 'grid',
        gap: '10px',
        color: 'var(--settings-body)',
    },
    conflictRow: {
        minWidth: 0,
        margin: 0,
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'var(--settings-border)',
        borderRadius: '5px',
    },
    conflictValue: {
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
    },
    statusSuccess: {
        borderColor: 'color-mix(in srgb, var(--settings-success) 55%, var(--settings-border) 45%)',
        backgroundColor: 'color-mix(in srgb, var(--settings-success) 15%, var(--settings-surface) 85%)',
    },
    statusError: {
        borderColor: 'color-mix(in srgb, var(--settings-danger) 55%, var(--settings-border) 45%)',
        backgroundColor: 'color-mix(in srgb, var(--settings-danger) 14%, var(--settings-surface) 86%)',
        color: 'var(--settings-danger)',
    },
    serviceGroup: {
        borderBlockStartWidth: '1px',
        borderBlockStartStyle: 'solid',
        borderBlockStartColor: 'var(--settings-border)',
        paddingBlockStart: '10px',
    },
    inlineActions: {
        display: 'flex',
        gap: '10px',
        marginTop: '10px',
        alignItems: {
            [narrow]: 'stretch',
        },
        flexDirection: {
            default: 'row',
            [narrow]: 'column',
        },
    },
    inlineActionsInput: {
        flex: '1 1 auto',
        minWidth: 0,
    },
    statusLabel: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '5px',
        color: 'var(--settings-muted)',
        fontSize: '0.8rem',
        lineHeight: 1.3,
        whiteSpace: 'nowrap',
    },
    statusDot: {
        width: '6px',
        height: '6px',
        borderRadius: '50%',
        backgroundColor: 'var(--settings-muted)',
    },
    statusDotConnected: {
        backgroundColor: '#5C9A6E',
    },
    statusDotError: {
        backgroundColor: 'var(--settings-danger)',
    },
    saveBar: {
        gridColumn: '1 / -1',
        display: 'flex',
        alignItems: {
            default: 'center',
            [narrow]: 'stretch',
        },
        justifyContent: 'space-between',
        gap: '10px',
        flexDirection: {
            default: 'row',
            [narrow]: 'column',
        },
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'var(--settings-border)',
        borderRadius: '10px',
        backgroundColor: 'var(--settings-surface-raised)',
        padding: '10px',
    },
    saveBarOverlay: {
        flex: '0 0 auto',
    },
    saveBarNote: {
        display: 'flex',
        alignItems: 'center',
        gap: '10px',
        minWidth: 0,
    },
    side: {
        display: 'flex',
        width: 'min(100%, 360px)',
        flex: {
            default: '0 0 360px',
            [medium]: '0 0 auto',
        },
        flexDirection: 'column',
        gap: '10px',
    },
    sidePanel: {
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'var(--settings-border)',
        borderRadius: '10px',
        backgroundColor: 'var(--settings-surface-raised)',
        backdropFilter: 'blur(calc(var(--SmartThemeBlurStrength, 10) * 1px))',
        padding: {
            default: '15px',
            [narrow]: '10px',
        },
    },
    metrics: {
        display: 'grid',
        gridTemplateColumns: {
            default: '1fr',
            [medium]: 'repeat(3, minmax(0, 1fr))',
            [narrow]: '1fr',
        },
        gap: '10px',
        marginTop: '10px',
    },
    metric: {
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'var(--settings-border)',
        borderRadius: '5px',
        backgroundColor: 'var(--settings-surface-sunken)',
        padding: '10px',
    },
    metricLabel: {
        color: 'var(--settings-muted)',
        fontSize: '0.78rem',
        lineHeight: 1.2,
    },
    metricValue: {
        marginTop: '4px',
        color: 'var(--settings-body)',
        fontSize: '1.5rem',
        fontWeight: 700,
        lineHeight: 1.2,
    },
    diagnosticsBody: {
        marginTop: '10px',
    },
    diagnosticsGroup: {
        marginTop: {
            default: '10px',
            ':first-child': 0,
        },
    },
    diagnosticsTitle: {
        margin: '0 0 5px',
        color: 'var(--settings-body)',
        fontSize: '0.95rem',
        fontWeight: 500,
    },
    diagnosticsList: {
        color: 'var(--settings-muted)',
        fontSize: '0.9rem',
        lineHeight: 1.45,
        margin: 0,
        paddingLeft: '18px',
    },
    tabPanelOverlay: {
        minHeight: 0,
        overflow: 'auto',
        paddingRight: '2px',
        flex: '1 1 auto',
    },
});
