import * as stylex from '@stylexjs/stylex';

export const workspaceEmptyStateStyles = stylex.create({
    root: {
        margin: 'auto',
        width: '100%',
        maxWidth: '460px',
        paddingBlock: 'var(--spacing-8)',
        paddingInline: 'var(--spacing-5)',
        display: 'flex',
        flexDirection: 'column',
        gap: 'var(--spacing-5)',
        boxSizing: 'border-box',
    },
    actions: {
        display: 'flex',
        flexWrap: 'wrap',
        gap: 'var(--spacing-3)',
        justifyContent: 'center',
    },
    recentCard: {
        width: '100%',
    },
    recentHeading: {
        margin: 0,
        fontSize: 'var(--font-size-xs)',
        fontWeight: 'var(--font-weight-semibold)',
        letterSpacing: '0.04em',
    },
    recentTime: {
        flexShrink: 0,
    },
});
