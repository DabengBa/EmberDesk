import * as stylex from '@stylexjs/stylex';

const legacyDynamicViewportFallback = '@supports not (height: 1dvh)';

export const settingsDrawerStyles = stylex.create({
    drawer: {
        ':is(.openDrawer)': {
            height: 'auto',
            maxHeight: 'min(94dvh, 920px)',
        },
    },
    legacyMaxHeight: {
        ':is(.openDrawer)': {
            maxHeight: {
                default: 'min(94dvh, 920px)',
                [legacyDynamicViewportFallback]: 'min(94vh, 920px)',
            },
        },
    },
    drawerLayout: {
        ':is(.openDrawer)': {
            display: 'flex',
            flexDirection: 'column',
            overflowY: 'hidden',
        },
    },
    reactHost: {
        display: 'flex',
        flexDirection: 'column',
        flex: '1 1 auto',
        minHeight: 0,
    },
    body: {
        overflow: 'hidden',
    },
    settingsPage: {
        flex: '1 1 auto',
        minHeight: 0,
    },
    narrow: {
        minWidth: {
            default: null,
            '@media (max-width: 639px)': 0,
        },
        '@media (max-width: 639px)': {
            width: {
                default: 'calc(100vw - 10px)',
                '@supports (width: 1dvh)': 'calc(100dvw - 10px)',
            },
        },
    },
});
