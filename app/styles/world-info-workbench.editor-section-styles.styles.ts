import * as stylex from '@stylexjs/stylex';

const narrowScreen = '@media (max-width: 768px)';

export const editorSectionStyles = stylex.create({
    section: {
        display: 'flex',
        flexDirection: 'column',
        gap: 'var(--spacing-sm, 5px)',
        minWidth: 0,
    },
    header: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        minHeight: '24px',
        padding: 0,
    },
    heading: {
        display: 'flex',
        alignItems: 'baseline',
        gap: 'var(--spacing-sm, 5px)',
        minWidth: 0,
        flexWrap: {
            default: 'nowrap',
            [narrowScreen]: 'wrap',
        },
    },
    title: {
        color: 'var(--SmartThemeBodyColor)',
        fontSize: 'calc(var(--mainFontSize, 15px) * 0.95)',
        fontWeight: 700,
        lineHeight: 1.25,
    },
    subtitle: {
        color: 'var(--SmartThemeFadedColor)',
        fontSize: 'calc(var(--mainFontSize, 15px) * 0.78)',
        fontWeight: 500,
        lineHeight: 1.2,
        opacity: 0.82,
    },
    editorPanel: {
        marginTop: 'var(--spacing-md, 10px)',
    },
});
