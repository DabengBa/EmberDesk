import * as stylex from '@stylexjs/stylex';

export const characterOverlayStyles = stylex.create({
    groupOverlay: {
        backgroundColor: 'rgba(170, 170, 170, 0.15)',
        transition: 'background var(--animation-duration-3x)',
    },
    groupOverlayBogusFolder: {
        cursor: 'default',
        filter: 'brightness(0.75)',
    },
    groupOverlayBulkCheckbox: {
        display: 'none',
    },
    groupOverlaySelectedName: {
        color: 'var(--SmartThemeBodyColor)',
    },
    contextMenu: {
        position: 'absolute',
        zIndex: 9998,
        backdropFilter: 'blur(var(--SmartThemeBlurStrength))',
        WebkitBackdropFilter: 'blur(var(--SmartThemeBlurStrength))',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'var(--SmartThemeBorderColor)',
        borderRadius: '5px',
        backgroundColor: 'color-mix(in srgb, var(--SmartThemeBlurTintColor) 90%, var(--black70a) 10%)',
        boxShadow: '0 4px 18px var(--black70a)',
        padding: '3px',
        minWidth: '120px',
    },
    contextMenuList: {
        listStyle: 'none',
        margin: 0,
        padding: 0,
    },
    contextMenuRow: {
        backgroundColor: {
            default: 'transparent',
            ':hover': 'var(--SmartThemeBotMesBlurTintColor)',
        },
    },
    contextMenuButton: {
        width: '100%',
        borderWidth: '1px',
        borderStyle: 'dotted',
        borderColor: 'transparent',
        color: 'var(--SmartThemeQuoteColor)',
        backgroundColor: 'transparent',
        textAlign: 'left',
        cursor: 'pointer',
    },
    contextMenuDelete: {
        color: 'var(--fullred)',
    },
    bulkButtonActive: {
        color: 'var(--golden)',
    },
    bulkShadow: {
        position: 'fixed',
        inset: 0,
        zIndex: 9998,
        height: '100dvh',
        backdropFilter: 'blur(var(--SmartThemeBlurStrength))',
        WebkitBackdropFilter: 'blur(var(--SmartThemeBlurStrength))',
        backgroundColor: 'var(--black30a)',
    },
    bulkPopup: {
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        overflowY: 'hidden',
        padding: '0 10px',
    },
    bulkBody: {
        width: '500px',
        maxWidth: '90dvw',
        position: 'absolute',
        zIndex: 9999,
        marginLeft: 'auto',
        marginRight: 'auto',
        left: 0,
        right: 0,
        top: '50%',
        transform: 'translateY(-50%)',
        textAlign: 'center',
        boxShadow: '0px 0px 14px var(--black70a)',
        border: '1px solid var(--SmartThemeBorderColor)',
        padding: '4px',
        backgroundColor: 'var(--SmartThemeBlurTintColor)',
        borderRadius: '10px',
        maxHeight: '90dvh',
        display: 'flex',
        flexDirection: 'column',
        overflowY: 'hidden',
        overflowX: 'hidden',
    },
    bulkAvatars: {
        maxHeight: '70vh',
    },
    bulkDanger: {
        backgroundColor: { default: 'var(--crimson70a)', ':hover': 'var(--crimson-hover)' },
        cursor: 'pointer',
    },
    bulkPopupButton: {
        width: 'unset',
        padding: '0.25em',
    },
});
