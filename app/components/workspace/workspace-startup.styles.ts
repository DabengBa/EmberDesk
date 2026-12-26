import * as stylex from '@stylexjs/stylex';

export const workspaceStartupStyles = stylex.create({
    root: {
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        zIndex: 31,
    },
    chat: {
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        gap: '16px',
        padding: '16px',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'var(--chat-workspace-border)',
        borderBottomWidth: 0,
        borderRadius: '6px 6px 0 0',
        backgroundColor: 'var(--chat-workspace-bg)',
    },
    lines: {
        display: 'grid',
        gap: '8px',
        width: '54%',
        maxWidth: '320px',
    },
    linesUser: {
        alignSelf: 'flex-end',
        width: '35%',
    },
    skeletonBar: {
        display: 'block',
        height: '10px',
        borderRadius: '5px',
        backgroundColor: 'color-mix(in srgb, var(--SmartThemeBodyColor) 14%, transparent)',
    },
    skeletonBarShort: {
        width: '65%',
    },
    status: {
        margin: 'auto',
        textAlign: 'center',
        overflowWrap: 'anywhere',
        color: 'var(--SmartThemeQuoteColor)',
    },
    error: {
        margin: 'auto',
        textAlign: 'center',
        overflowWrap: 'anywhere',
    },
    reloadButton: {
        width: 'max-content',
        maxWidth: '100%',
        marginTop: '12px',
        marginBottom: 0,
        marginInline: 'auto',
    },
    composer: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        minHeight: '52px',
        marginTop: 0,
        marginInline: '20px',
        marginBottom: '20px',
        paddingBlock: 0,
        paddingInline: '12px',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'var(--form-control-border-color)',
        borderRadius: '5px',
        backgroundColor: 'var(--form-control-bg)',
    },
    composerLeft: {
        width: '28%',
    },
    composerRight: {
        width: '20px',
        height: '20px',
    },
    background: {
        backgroundRepeat: 'no-repeat',
        backgroundAttachment: 'fixed',
        backgroundSize: 'cover',
        position: 'absolute',
        width: {
            default: '100%',
            '@media screen and (max-width: 1000px)': stylex.firstThatWorks('100vw !important', '100dvw !important'),
        },
        height: {
            default: '100%',
            '@media screen and (max-width: 1000px)': stylex.firstThatWorks('100vh !important', '100dvh !important'),
        },
        transition: 'background-image var(--animation-duration-3x) ease-in-out',
        zIndex: -1,
        ':is(#bg1)': {
            backgroundPosition: {
                default: null,
                '@media screen and (max-width: 1000px)': 'center',
            },
        },
        '[data-background-fitting="cover"]': {
            backgroundSize: 'cover',
            backgroundPosition: 'center',
        },
        '[data-background-fitting="contain"]': {
            backgroundSize: 'contain',
            backgroundPosition: 'center',
            backgroundRepeat: 'no-repeat',
        },
        '[data-background-fitting="stretch"]': {
            backgroundSize: '100% 100%',
        },
        '[data-background-fitting="center"]': {
            backgroundSize: 'auto',
            backgroundPosition: 'center',
            backgroundRepeat: 'no-repeat',
        },
    },
});
