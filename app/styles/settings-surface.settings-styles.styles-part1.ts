import * as stylex from '@stylexjs/stylex';

const reducedMotion = '@media (prefers-reduced-motion: reduce)';

const narrow = '@media (max-width: 720px)';

const medium = '@media (max-width: 960px)';

const settingsControlBase = {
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
    transition: 'background-color 250ms ease-out, border-color 250ms ease-out, color 250ms ease-out, opacity 250ms ease-out',
    transitionDuration: {
        default: null,
        [reducedMotion]: '0.01ms',
    },
    padding: '5px 10px',
    outline: {
        default: null,
        ':focus-visible': '1px solid var(--settings-focus)',
    },
    outlineOffset: { default: null, ':focus-visible': '2px' },
} as const;

export const settingsStylesPart1 = stylex.create({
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
        ...settingsControlBase,
        cursor: {
            default: 'pointer',
            ':disabled': 'not-allowed',
        },
        opacity: {
            default: null,
            ':disabled': 0.55,
        },
        whiteSpace: 'nowrap',
        width: {
            default: null,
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
        opacity: { default: null, ':disabled': 0.4 },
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
        ...settingsControlBase,
        cursor: 'pointer',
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
});
