import * as stylex from '@stylexjs/stylex';

export const popupCropStyles = stylex.create({
    group: { margin: 0, paddingBlock: '10px', paddingInline: 0, borderWidth: 0, borderStyle: 'none', minWidth: 0 },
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
