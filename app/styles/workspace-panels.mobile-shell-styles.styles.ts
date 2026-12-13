import * as stylex from '@stylexjs/stylex';

const mobileScreen = '@media screen and (max-width: 1000px)';

const legacyDynamicViewportFallback = '@supports not (height: 1dvh)';

const iosTouch = '@supports (-webkit-touch-callout: none)';

const webkitScrollbar = '::-webkit-scrollbar';

export const mobileShellStyles = stylex.create({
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
});
