import * as stylex from '@stylexjs/stylex';

export const m3FrameStyles = stylex.create({
    frameSlot: {
        display: 'block',
        borderWidth: 0,
        maxWidth: '100%',
        marginBlock: '0.5em',
    },
    frameIframe: {
        display: 'block',
        width: '100%',
        height: 'clamp(12rem, 50vh, 32rem)',
        borderWidth: 0,
        background: 'transparent',
        colorScheme: 'normal',
    },
    codeCollapseToggle: {
        display: 'inline-block',
        marginBlock: '0.25em',
        padding: 0,
        borderWidth: 0,
        background: 'none',
        color: 'var(--SmartThemeBodyColor, inherit)',
        font: 'inherit',
        fontSize: 'smaller',
        cursor: 'pointer',
        opacity: 0.6,
        userSelect: 'none',
        ':hover': {
            opacity: 1,
            textDecorationLine: 'underline',
        },
    },
});
