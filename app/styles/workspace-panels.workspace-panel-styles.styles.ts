import * as stylex from '@stylexjs/stylex';

const narrowScreen = '@media screen and (max-width: 800px)';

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
});
