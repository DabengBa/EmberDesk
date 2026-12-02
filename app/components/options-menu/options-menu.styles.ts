import * as stylex from '@stylexjs/stylex';

const TOUCH_OR_NARROW = '@media (max-width: 600px), (pointer: coarse)';

export const optionsMenuStyles = stylex.create({
    content: {
        maxHeight: 'calc(100dvh - calc(2 * var(--bottomFormBlockSize) + 10px))',
        overflowY: 'auto',
    },
    item: {
        display: 'flex',
        width: '100%',
        minHeight: {
            default: '36px',
            [TOUCH_OR_NARROW]: '44px',
        },
        minWidth: {
            default: 'auto',
            [TOUCH_OR_NARROW]: '44px',
        },
        justifyContent: 'flex-start',
        textAlign: 'start',
        fontFamily: 'inherit',
        fontSize: 'inherit',
        fontWeight: 'inherit',
        lineHeight: 'inherit',
    },
    hiddenItem: {
        display: 'none',
    },
    dangerItem: {
        color: 'var(--clay-warning)',
        backgroundColor: {
            default: 'transparent',
            ':hover': 'color-mix(in srgb, var(--warning) 14%, transparent)',
            ':focus-visible': 'color-mix(in srgb, var(--warning) 14%, transparent)',
        },
    },
});
