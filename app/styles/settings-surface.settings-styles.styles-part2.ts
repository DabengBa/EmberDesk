import * as stylex from '@stylexjs/stylex';

const reducedMotion = '@media (prefers-reduced-motion: reduce)';

const narrow = '@media (max-width: 720px)';

const medium = '@media (max-width: 960px)';

export const settingsStylesPart2 = stylex.create({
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
            default: null,
            [reducedMotion]: '0.01ms',
        },
        '::placeholder': {
            color: 'color-mix(in srgb, var(--settings-body) 52%, var(--settings-surface) 48%)',
        },
        outline: {
            default: 'none',
            ':focus-visible': '1px solid var(--settings-focus)',
        },
        outlineOffset: {
            default: null,
            ':focus-visible': '2px',
        },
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
            default: null,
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
