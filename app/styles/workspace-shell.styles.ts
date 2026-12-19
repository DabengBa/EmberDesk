import * as stylex from '@stylexjs/stylex';

const narrowScreen = '@media screen and (max-width: 800px)';

const mobileScreen = '@media screen and (max-width: 1000px)';

const desktopScreen = '@media screen and (min-width: 1001px)';

const legacyDynamicViewportFallback = '@supports not (height: 1dvh)';

const shellChromeNarrow = '@container (max-width: 560px)';

const motionOk = '@media (prefers-reduced-motion: no-preference)';

const fillDrawerGeometry = {
    [desktopScreen]: {
        minWidth: '100px',
        minHeight: '100px',
        width: { default: 'clamp(340px, calc((100dvw - var(--sheldWidth) - 2px) / 2), 420px)', [legacyDynamicViewportFallback]: 'clamp(340px, calc((100vw - var(--sheldWidth) - 2px) / 2), 420px)' },
        top: 0,
    },
    maxHeight: { default: 'calc(100dvh - var(--topBarBlockSize))', [legacyDynamicViewportFallback]: 'calc(100vh - var(--topBarBlockSize))' },
    height: 0,
    margin: 0,
    boxShadow: 'none',
    overflow: 'hidden',
    flexFlow: 'column',
    zIndex: 3000,
};

const mobileFullDrawerOpenGeometry = {
    ':is(.openDrawer)': {
        [mobileScreen]: {
            display: 'flex',
            position: 'fixed',
            height: {
                default: 'calc(100dvh - var(--topBarBlockSize))',
                [legacyDynamicViewportFallback]: 'calc(100vh - var(--topBarBlockSize))',
            },
            maxHeight: {
                default: 'calc(100dvh - var(--topBarBlockSize))',
                [legacyDynamicViewportFallback]: 'calc(100vh - var(--topBarBlockSize))',
            },
            minWidth: '100dvw',
            width: '100dvw',
            maxWidth: '100dvw',
            overflowY: 'hidden',
            borderLeftWidth: '1px',
            borderRightWidth: '1px',
            borderBottomWidth: '1px',
            borderStyle: 'solid',
            borderColor: 'var(--SmartThemeBorderColor)',
            borderRadius: '0 0 var(--radius-container) var(--radius-container)',
            top: 'var(--topBarBlockSize)',
            left: 0,
            right: 0,
            margin: 0,
            backdropFilter: 'blur(calc(var(--SmartThemeBlurStrength) * 2))',
            WebkitBackdropFilter: 'blur(calc(var(--SmartThemeBlurStrength) * 2))',
        },
    },
};

const fillDrawerOpenState = {
    display: 'flex',
    height: { default: '100dvh', [legacyDynamicViewportFallback]: '100vh' },
    '@starting-style': { height: 0 },
};

const pulse = stylex.keyframes({
    '0%, 100%': { transform: 'scale(1)', filter: 'brightness(1.1)' },
    '50%': { transform: 'scale(1.01)', filter: 'brightness(1.3)' },
});

export const workspaceShellStyles = stylex.create({
    exportFormatPopup: {
        display: 'none',
        zIndex: 9999,
        fontSize: 'calc(var(--mainFontSize) * 1.1)',
        ':is(.list-group-item)': {
            display: 'flex',
            columnGap: '10px',
            padding: '5px 5px',
            color: 'var(--SmartThemeBodyColor)',
            cursor: 'pointer',
            opacity: 0.5,
            alignItems: 'baseline',
            textDecoration: 'none',
            ':hover': {
                opacity: 1,
            },
        },
        ':is(button.list-group-item)': {
            width: '100%',
            border: 0,
            backgroundColor: 'transparent',
            font: 'inherit',
            textAlign: 'left',
        },
    },
    listGroupItem: {
        ':is(.list-group-item)': {
            opacity: 0.5,
            ':hover': {
                opacity: 1,
            },
        },
    },
    shellChromeHost: {
        position: 'absolute',
        zIndex: 4300,
        insetBlockStart: 0,
        insetInline: 0,
        width: 'var(--sheldWidth)',
        minWidth: 'min(100vw, 320px)',
        height: 'var(--topBarBlockSize)',
        margin: '0 auto',
        color: 'var(--SmartThemeBodyColor)',
        pointerEvents: 'none',
    },
    shell: {
        display: 'flex',
        flexDirection: 'column',
        height: 'calc(100dvh - var(--topBarBlockSize) - 1px)',
        maxHeight: 'calc(100dvh - var(--topBarBlockSize) - 1px)',
        overflowX: 'hidden',
        position: 'absolute',
        top: 'var(--topBarBlockSize)',
        margin: '0 auto',
        left: 0,
        right: 0,
        zIndex: 30,
        minHeight: '100px',
        minWidth: '100px',
        width: 'var(--sheldWidth)',
    },
    startupHidden: {
        visibility: 'hidden',
    },
    formShell: {
        whiteSpace: 'nowrap',
        width: '100%',
        margin: '0 auto',
        zIndex: 30,
    },
    topSettingsHolder: {
        display: 'flex',
        margin: '0 auto',
        height: 'var(--topBarBlockSize)',
        justifyContent: 'center',
        zIndex: 3005,
        position: 'relative',
        width: 'var(--sheldWidth)',
        [mobileScreen]: {
            position: 'fixed',
            width: stylex.firstThatWorks('100vw', '100dvw'),
        },
    },
    topSettingsHolderInert: {
        visibility: 'hidden',
    },
    drawer: {
        alignItems: 'center',
        justifyContent: 'center',
        display: 'flex',
        flexFlow: 'row',
        width: '100%',
    },
    drawerContent: {
        /* Former public/style.css `.drawer-content:where(#top-settings-holder *)`
           geometry. Keep absolute centering and allow-discrete native
           transition until the shell owner takes over. */
        ':where(#top-settings-holder *)': {
            minWidth: '450px',
            width: 'var(--sheldWidth)',
            maxHeight: 'calc(100dvh - (var(--topBarBlockSize) + var(--bottomFormBlockSize)))',
            position: 'absolute',
            top: 'var(--topBarBlockSize)',
            left: 0,
            right: 0,
            margin: '0 auto',
        },
        ':not(.openDrawer)': {
            display: 'none',
            pointerEvents: 'none',
        },
        ':is(.closedDrawer)': {
            display: 'none',
            opacity: 0,
            transform: 'translateY(-5px)',
            height: 0,
            overflowY: 'hidden',
            pointerEvents: 'none',
        },
        ':is(.openDrawer)': {
            display: 'block',
            opacity: 1,
            transform: 'translateY(0)',
            height: 'calc-size(auto, size)',
            overflowY: 'auto',
            '@starting-style': {
                opacity: 0,
                transform: 'translateY(-5px)',
            },
        },
        ':is(.maximized)': {
            width: 'var(--sheldWidth) !important',
            top: 'var(--topBarBlockSize) !important',
            margin: '0 auto !important',
            right: '0 !important',
        },
        /* Preserve the legacy side/center distinction through the existing
           native fillLeft/fillRight hooks until the shell owner lands. */
        ':is(.fillLeft)': {
            ...fillDrawerGeometry,
            position: 'fixed',
            [desktopScreen]: {
                ...fillDrawerGeometry[desktopScreen],
                left: 0,
            },
            ':is(.openDrawer)': {
                ...fillDrawerOpenState,
                overflow: 'clip',
            },
        },
        ':is(.fillRight)': {
            ...fillDrawerGeometry,
            position: 'fixed',
            [desktopScreen]: {
                ...fillDrawerGeometry[desktopScreen],
                right: 0,
                left: 'auto',
            },
            ':is(.openDrawer)': {
                ...fillDrawerOpenState,
            },
        },
        backgroundColor: '#1A1816',
        color: 'var(--SmartThemeBodyColor)',
        borderRadius: '10px',
        padding: '5px',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'rgb(255 244 230 / 6%)',

        backdropFilter: 'blur(calc(var(--SmartThemeBlurStrength)))',
        WebkitBackdropFilter: 'blur(calc(var(--SmartThemeBlurStrength)))',
        transitionProperty: 'opacity, transform',
        transitionDuration: 'var(--animation-duration-2x)',
        transitionTimingFunction: 'ease-in-out',
        ':is(.dragover)': {
            filter: 'brightness(1.1) saturate(1)',
            outline: '3px dashed var(--SmartThemeBorderColor)',
            animationName: { default: null, [motionOk]: pulse },
            animationDuration: { default: null, [motionOk]: 'var(--animation-duration-3x)' },
            animationTimingFunction: { default: null, [motionOk]: 'linear' },
            animationIterationCount: { default: null, [motionOk]: 'infinite' },
            animationDirection: { default: null, [motionOk]: 'alternate' },
            ':is(.no_animation)': {
                animation: 'none',
            },
        },
    },
    rightNavPanel: {
        '@media (min-width: 1001px)': {
            ':is(#right-nav-panel)': {
                width: 'min(420px, calc((100vw - var(--sheldWidth)) / 2))',
                top: 0,
                left: 'auto',
                right: 0,
                margin: 0,
            },
        },
        ...mobileFullDrawerOpenGeometry,
    },
    leftNavGeometry: {
        '@media (min-width: 1001px)': {
            ':is(#left-nav-panel)': {
                width: 'min(420px, calc((100vw - var(--sheldWidth)) / 2))',
                top: 0,
                left: 0,
                right: 'auto',
                margin: 0,
            },
        },
        ...mobileFullDrawerOpenGeometry,
    },
    chrome: {
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr) auto',
        alignItems: 'center',
        gap: '8px',
        height: '100%',
        padding: '0 10px',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'rgb(255 244 230 / 7%)',
        borderBottomColor: 'rgb(255 244 230 / 5%)',
        borderRadius: '0 0 10px 10px',
        backgroundColor: { default: '#141312', '@supports (backdrop-filter: blur(12px))': 'rgba(20, 19, 18, 0.78)' },
        boxShadow: 'inset 0 1px 0 rgb(255 245 232 / 9%), 0 4px 18px rgb(0 0 0 / 32%)',
        backdropFilter: 'blur(12px) saturate(115%)',
        WebkitBackdropFilter: 'blur(12px) saturate(115%)',
        [mobileScreen]: {
            backgroundColor: '#141312',
            backdropFilter: 'none',
            WebkitBackdropFilter: 'none',
        },
        containerType: 'inline-size',
        pointerEvents: 'auto',
    },
    context: {
        display: 'flex',
        minWidth: 0,
        alignItems: 'center',
        paddingInline: {
            default: '4px',
            [narrowScreen]: '2px',
        },
        overflow: 'hidden',
        backgroundImage: 'radial-gradient(ellipse at left center, rgb(200 138 59 / 6%), transparent 68%)',
    },
    title: {
        flex: '1 1 auto',
        minWidth: 0,
        overflow: 'hidden',
        color: 'rgb(234 228 220 / 90%)',
        fontSize: 'calc(var(--mainFontSize) * 1.02)',
        fontWeight: 700,
        lineHeight: 1.25,
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
    },
    nav: {
        position: 'relative',
        isolation: 'isolate',
        display: 'flex',
        flex: '0 0 auto',
        alignItems: 'center',
        gap: '2px',
        padding: '4px',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'rgb(255 244 230 / 8%)',
        borderRadius: '10px',
        backgroundColor: '#141312',
        boxShadow: 'inset 0 1px 2px rgb(0 0 0 / 40%), 0 1px 0 rgb(255 245 232 / 4%)',
    },
    navButton: {
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        minWidth: 0,
        flex: '0 0 auto',
        minHeight: '30px',
        gap: '5px',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: {
            default: 'transparent',
            ':hover': 'rgb(255 244 230 / 8%)',
            ':focus-visible': '#c88a3b',
        },
        borderRadius: '5px',
        padding: '3px 7px',
        backgroundColor: {
            default: 'transparent',
            ':hover': 'rgb(255 244 230 / 8%)',
        },
        color: 'rgb(234 228 220 / 60%)',
        fontFamily: 'inherit',
        fontSize: 'calc(var(--mainFontSize) * 0.83)',
        lineHeight: 1.2,
        cursor: 'pointer',
        boxShadow: { default: null, ':focus-visible': '0 0 0 2px rgb(200 138 59 / 16%)' },
        [motionOk]: {
            transition: 'transform 150ms cubic-bezier(.2, 0, 0, 1)',
            ':active': { transform: 'scale(.98)' },
        },
    },
    navButtonActive: {
        color: 'rgb(234 228 220 / 90%)',
        borderBottomColor: 'rgb(200 138 59 / 70%)',
    },
    navButtonLabel: {
        [shellChromeNarrow]: {
            position: 'absolute',
            width: '1px',
            height: '1px',
            margin: '-1px',
            overflow: 'hidden',
            clip: 'rect(0 0 0 0)',
            clipPath: 'inset(50%)',
            whiteSpace: 'nowrap',
        },
    },
    zoomedAvatar: {
        minWidth: '100px',
        minHeight: '100px',
        position: 'absolute',
        padding: 0,
        borderWidth: 0,
        backgroundColor: 'transparent',
        filter: 'drop-shadow(2px 2px 2px #51515199)',
        zIndex: 30,
        overflow: 'hidden',
        right: 0,
        width: 'fit-content',
        height: 'fit-content',
        maxHeight: 'calc(60dvh - 60px)',
        [legacyDynamicViewportFallback]: {
            maxHeight: 'calc(60vh - 60px)',
        },
        maxWidth: '90dvw',
        left: '50%',
        top: '50%',
        transform: 'translateX(-50%) translateY(-50%)',
        alignItems: 'center',
        justifyContent: 'center',
        ':is(.panelControlBar)': { opacity: 0 },
        ':is(:hover .panelControlBar, :focus-within .panelControlBar)': { opacity: 1 },
        ':is(.dragClose)': {
            minWidth: '44px',
            minHeight: '44px',
            background: 'var(--SmartThemeBlurTintColor)',
            color: 'var(--SmartThemeBodyColor)',
            borderWidth: '1px',
            borderStyle: 'solid',
            borderColor: 'var(--SmartThemeBorderColor)',
            borderRadius: '5px',
        },
        ':is(.dragClose:focus-visible)': {
            outline: '2px solid var(--interactable-outline-color)',
            outlineOffset: '2px',
        },
        ':is(.zoomed_avatar_container)': {
            width: '100%',
            maxHeight: '90vh',
            maxWidth: '90dvh',
        },
        ':is(img)': {
            height: 'unset',
            width: '100%',
            objectFit: 'contain',
            borderRadius: '10px',
        },
        [mobileScreen]: {
            width: '100%',
        },
    },
    zoomedAvatarClose: {
        display: 'unset',
    },
});
