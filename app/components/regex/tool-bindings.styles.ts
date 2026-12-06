import * as stylex from '@stylexjs/stylex';

export const toolBindingStyles = stylex.create({
    toggleOn: { cursor: 'pointer' },
    toggleOff: { cursor: 'pointer', opacity: 0.5, filter: 'grayscale(0.5)' },
    hidden: { display: 'none' },
    disabledName: { opacity: 0.55 },
});
