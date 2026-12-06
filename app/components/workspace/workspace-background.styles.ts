import * as stylex from '@stylexjs/stylex';

export const workspaceBackgroundStyles = stylex.create({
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
