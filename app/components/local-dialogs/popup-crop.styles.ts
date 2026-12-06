import * as stylex from '@stylexjs/stylex';

export const popupCropStyles = stylex.create({
    controls: {
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'center',
        gap: '5px',
        paddingBlock: '10px',
        flexShrink: 0,
    },
    button: {
        minWidth: '44px',
        minHeight: '44px',
    },
    image: {
        display: 'none',
    },
});
