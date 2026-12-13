import * as stylex from '@stylexjs/stylex';

const hideScroll = stylex.keyframes({
    'from, to': { overflowY: 'hidden' },
});

export const drawerAnimationStyles = stylex.create({
    open: {
        ':is(.openDrawer)': {
            '@supports selector(::-webkit-scrollbar-thumb)': {
                animationName: hideScroll,
                animationDuration: 'var(--animation-duration-2x)',
                animationFillMode: 'backwards',
            },
        },
    },
});
