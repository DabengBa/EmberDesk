import * as stylex from '@stylexjs/stylex';

const fadeIn = stylex.keyframes({ from: { opacity: 0 }, to: { opacity: 1 } });
const fadeOut = stylex.keyframes({ from: { opacity: 1 }, to: { opacity: 0 } });
// Keyframes replace the shell's centering transform, so retain its -50% offset.
const popIn = stylex.keyframes({
    from: { opacity: 0, transform: 'translateY(calc(-50% + 8px))' },
    to: { opacity: 1, transform: 'translateY(-50%)' },
});
const popOut = stylex.keyframes({
    from: { opacity: 1, transform: 'translateY(-50%)' },
    to: { opacity: 0, transform: 'translateY(calc(-50% + 8px))' },
});

export const popupAnimationStyles = stylex.create({
    shell: {
        '--popup-animation-speed': 'var(--animation-duration-slow)',
        ':is(.popup[opening])': { animationName: popIn, animationDuration: 'var(--popup-animation-speed)', animationTimingFunction: 'ease-in-out' },
        ':is(.popup[closing])': { animationName: popOut, animationDuration: 'var(--popup-animation-speed)', animationTimingFunction: 'ease-in-out' },
        ':is(.popup[open])': { color: 'var(--SmartThemeBodyColor)' },
        ':is(.popup[open])::backdrop': {
            backdropFilter: 'blur(calc(var(--SmartThemeBlurStrength) * 2))',
            WebkitBackdropFilter: 'blur(calc(var(--SmartThemeBlurStrength) * 2))',
            backgroundColor: 'var(--black30a)',
        },
        ':is(body.no-blur .popup[open])::backdrop': {
            backdropFilter: 'none',
            WebkitBackdropFilter: 'none',
        },
        ':is(.popup[opening])::backdrop': { animationName: fadeIn, animationDuration: 'var(--popup-animation-speed)', animationTimingFunction: 'ease-in-out' },
        ':is(.popup[closing])::backdrop': { animationName: fadeOut, animationDuration: 'var(--popup-animation-speed)', animationTimingFunction: 'ease-in-out' },
    },
    fast: { '--popup-animation-speed': 'var(--animation-duration)' },
    slow: { '--popup-animation-speed': 'var(--animation-duration-slow)' },
    none: { '--popup-animation-speed': '0ms' },
    toast: { ':is(.popup[opening] #toast-container)': { visibility: 'hidden' } },
});
