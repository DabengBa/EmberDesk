import * as stylex from '@stylexjs/stylex';

const narrowScreen = '@media (max-width: 768px)';

const legacyDynamicViewportFallback = '@supports not (height: 1dvh)';

export const worldInfoDrawerGeometryStyles = stylex.create({
    drawer: {
        ':is(.openDrawer)': {
            display: 'flex',
            flexDirection: 'column',
            overflowY: 'hidden',
            zIndex: '4010',
            [narrowScreen]: {
                inset: 'var(--topBarBlockSize) 0 0 0 !important',
                width: stylex.firstThatWorks('100dvw !important', '100vw !important'),
                minWidth: '0 !important',
                maxWidth: 'none !important',
                maxHeight: 'calc(100dvh - var(--topBarBlockSize))',
                [legacyDynamicViewportFallback]: {
                    maxHeight: 'calc(100vh - var(--topBarBlockSize))',
                },
                height: stylex.firstThatWorks(
                    'calc(100dvh - var(--topBarBlockSize)) !important',
                    'calc(100vh - var(--topBarBlockSize)) !important',
                ),
                margin: '0 !important',
                borderRadius: '0',
            },
        },
        ':is(.wi-more-menu-open)': {
            overflow: 'visible !important',
        },
    },
    holder: {
        display: 'flex',
        flexDirection: 'column',
        flex: '1 1 auto',
        minHeight: 0,
        overflow: 'hidden',
        ':is(.emberdesk-react-world-info-panel-host, .emberdesk-react-workspace-panel)': {
            display: 'flex',
            flexDirection: 'column',
            flex: '1 1 auto',
            minHeight: 0,
            height: '100%',
            overflow: 'hidden',
        },
        ':is(.emberdesk-react-workspace-panel > .flex-container)': {
            display: 'flex',
            flexDirection: 'column',
            flex: '1 1 auto',
            minHeight: 0,
            height: '100%',
            overflow: 'hidden',
        },
        [narrowScreen]: {
            height: 'calc(100dvh - var(--topBarBlockSize) - 54px)',
            maxHeight: 'calc(100dvh - var(--topBarBlockSize) - 54px)',
            overflowY: 'auto',
            [legacyDynamicViewportFallback]: {
                height: 'calc(100vh - var(--topBarBlockSize) - 54px)',
                maxHeight: 'calc(100vh - var(--topBarBlockSize) - 54px)',
            },
        },
    },
});
