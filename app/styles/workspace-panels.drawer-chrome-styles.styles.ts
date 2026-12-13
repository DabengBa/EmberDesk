import * as stylex from '@stylexjs/stylex';

export const drawerChromeStyles = stylex.create({
    panel: {
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        minHeight: 0,
    },
    header: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '10px',
        padding: '2px 4px 8px',

        marginBottom: '8px',
        flexShrink: 0,
    },
    title: {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        minWidth: 0,
        fontWeight: 600,
    },
    titleIcon: {
        opacity: 0.7,
    },
    body: {
        flex: '1 1 auto',
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
    },
    tabs: {
        display: 'flex',
        gap: '6px',
        marginBottom: '8px',
    },
    tab: {
        background: 'none',
        borderWidth: 0,
        borderBottomWidth: '2px',
        borderBottomStyle: 'solid',
        borderBottomColor: 'transparent',
        color: 'var(--SmartThemeBodyColor)',
        cursor: 'pointer',
        fontSize: 'inherit',
        opacity: 0.65,
        padding: '2px 6px',
        ':hover': { opacity: 0.9 },
    },
    tabActive: {
        borderBottomColor: 'var(--SmartThemeBorderColor)',
        fontWeight: 600,
        opacity: 1,
    },
});
