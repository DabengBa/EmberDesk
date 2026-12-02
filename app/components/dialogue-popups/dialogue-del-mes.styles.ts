import * as stylex from '@stylexjs/stylex';

const TOUCH_OR_NARROW = '@media (max-width: 600px), (pointer: coarse)';

export const delMesStyles = stylex.create({
    summary: {
        marginBlock: '5px',
        marginInline: '10px',
        overflowWrap: 'anywhere',
    },
    button: {
        marginInline: '25px',
        minWidth: {
            default: 'auto',
            [TOUCH_OR_NARROW]: '44px',
        },
        minHeight: {
            default: 'auto',
            [TOUCH_OR_NARROW]: '44px',
        },
    },
    okButton: {
        display: 'inline-block',
        backgroundColor: 'var(--crimson70a)',
        cursor: 'pointer',
    },
    cancelButton: {
        display: 'inline-block',
        cursor: 'pointer',
    },
});
