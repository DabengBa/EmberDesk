import * as stylex from '@stylexjs/stylex';

export const panelHeaderStyles = stylex.create({
    header: {
        display: 'flex',
        alignItems: 'center',
        overflow: 'hidden',
        gap: '5px',
        width: '100%',
        height: 'var(--topBarBlockSize)',
        padding: '0 6px',
        '@media (min-width: 1001px)': { marginTop: '-6px' },
        borderBottom: '1px solid color-mix(in srgb, var(--SmartThemeBorderColor) 52%, transparent)',
        flexShrink: 0,
    },
    title: {
        display: 'flex',
        alignItems: 'center',
        gap: '6px',
        minWidth: 0,
        fontWeight: 600,
        letterSpacing: '0.03em',
    },
    heading: {
        margin: 0,
        fontSize: '1em',
        fontWeight: 'inherit',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
    },
    actions: {
        display: 'flex',
        alignItems: 'center',
        gap: '6px',
        flexShrink: 0,
    },
});
