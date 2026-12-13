import * as stylex from '@stylexjs/stylex';

const motionOk = '@media (prefers-reduced-motion: no-preference)';

const pulse = stylex.keyframes({
    '0%, 100%': { transform: 'scale(1)', filter: 'brightness(1.1)' },
    '50%': { transform: 'scale(1.01)', filter: 'brightness(1.3)' },
});

export const dragDropStyles = stylex.create({
    target: {
        ':is(.dragover)': {
            filter: 'brightness(1.1) saturate(1)',
            outline: '3px dashed var(--SmartThemeBorderColor)',
        },
        ':is(.dragover:not(.no_animation))': {
            [motionOk]: {
                animationName: pulse,
                animationDuration: 'var(--animation-duration-3x)',
                animationIterationCount: 'infinite',
                animationDirection: 'alternate',
            },
        },
    },
});
