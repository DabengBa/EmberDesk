import * as stylex from '@stylexjs/stylex';

const narrowScreen = '@media screen and (max-width: 800px)';
const mobileScreen = '@media screen and (max-width: 1000px)';
const legacyDynamicViewportFallback = '@supports not (height: 1dvh)';
const iosTouch = '@supports (-webkit-touch-callout: none)';
const webkitScrollbar = '::-webkit-scrollbar';

export const workspacePanelStyles = stylex.create({
    statusBadge: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        borderRadius: '999px',
        fontSize: 'calc(var(--mainFontSize) * 0.76)',
        lineHeight: 1.15,
        padding: '2px 8px',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'color-mix(in srgb, var(--SmartThemeBorderColor) 70%, transparent)',
        backgroundColor: 'color-mix(in srgb, var(--SmartThemeBlurTintColor) 82%, transparent)',
        color: 'color-mix(in srgb, var(--SmartThemeBodyColor) 80%, var(--SmartThemeBlurTintColor) 20%)',
    },
    statusBadgeLoading: {
        borderColor: 'color-mix(in srgb, var(--SmartThemeQuoteColor) 42%, transparent)',
        color: 'color-mix(in srgb, var(--SmartThemeQuoteColor) 72%, var(--SmartThemeBodyColor) 28%)',
    },
    statusBadgeError: {
        borderColor: 'color-mix(in srgb, var(--error-color, var(--ember-red)) 46%, transparent)',
        color: 'var(--error-color, var(--ember-red))',
    },
    legacySlotStatus: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        borderRadius: '999px',
        fontSize: 'calc(var(--mainFontSize) * 0.76)',
        lineHeight: 1.15,
    },
    legacySlotStatusReady: {
        color: 'var(--success-green)',
    },
    legacySlotStatusPending: {
        color: 'var(--warning)',
        fontWeight: 600,
    },
    legacySlot: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '8px',
    },
    recovery: {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
    },
    recoveryActions: {
        display: 'inline-flex',
        flexWrap: 'wrap',
        gap: '6px',
        width: {
            default: null,
            [narrowScreen]: '100%',
        },
    },
    recoveryActionButton: {
        minHeight: '26px',
    },
    promptHost: {
        display: 'flex',
        flex: 1,
        minHeight: 0,
        flexDirection: 'column',
    },
    promptHostScrollable: {
        flex: 1,
        minHeight: 0,
        position: 'relative',
    },
    scrollableInner: {
        flex: 1,
        minHeight: 0,
        overflowX: 'hidden',
        height: '100%',
        [mobileScreen]: {
            overflowY: 'auto',
            overflowX: 'hidden',
            maxHeight: 'calc(100dvh - 90px)',
            [legacyDynamicViewportFallback]: {
                maxHeight: 'calc(100vh - 90px)',
            },
        },
        [iosTouch]: {
            overflowY: 'auto',
            overflowX: 'hidden',
        },
    },
    sidePanel: {
        flex: 1,
        minHeight: 0,
        [webkitScrollbar]: {
            width: '5px',
            backgroundColor: 'transparent',
        },
        scrollbarWidth: 'thin',
        scrollbarColor: 'transparent transparent',
        [`${webkitScrollbar}-thumb`]: {
            backgroundColor: 'transparent',
            borderRadius: '999px',
        },
        [`${webkitScrollbar}-track`]: {
            backgroundColor: 'transparent',
        },
        ':is(:hover, :focus-within)::-webkit-scrollbar-thumb': {
            backgroundColor: 'rgb(255 244 230 / 14%)',
        },
        '::-webkit-scrollbar-thumb:active': {
            backgroundColor: 'rgb(255 244 230 / 14%)',
        },
    },
    dragHandle: {
        opacity: 0.46,
        fontSize: '0.8em',
        alignSelf: 'center',
        [mobileScreen]: { display: 'none !important' },
    },
    header: {
        display: 'flex',
        alignItems: 'center',
        overflow: 'hidden',
        gap: '5px',
        width: '100%',
        height: 'var(--topBarBlockSize)',
        padding: '0 6px',
        '@media (min-width: 1001px)': { marginTop: '-6px' },
        borderBottom: '1px solid color-mix(in srgb, var(--SmartThemeBorderColor) 52%, transparent)',
        flexShrink: 0,
    },
    title: {
        display: 'flex',
        alignItems: 'center',
        gap: '6px',
        minWidth: 0,
        fontWeight: 600,
        letterSpacing: '0.03em',
    },
    heading: {
        margin: 0,
        fontSize: '1em',
        fontWeight: 'inherit',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
    },
    actions: {
        display: 'flex',
        alignItems: 'center',
        gap: '6px',
        flexShrink: 0,
    },
});
