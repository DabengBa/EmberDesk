import * as stylex from '@stylexjs/stylex';

/** Styling for the React regex rule list and its bulk controls. */
export const regexListStyles = stylex.create({
    label: {
        ':is(.regex-script-label)': {
            alignItems: 'baseline',
            border: '1px solid var(--SmartThemeBorderColor)',
            borderRadius: 10,
            padding: '0 5px',
            marginTop: 1,
            marginBottom: 1,
        },
    },
    row: {
        ':is(.regex-react-row)': {
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            minWidth: 0,
            flexWrap: 'wrap',
        },
        ':is(.regex-react-row) :is(.regex_script_name)': { flex: '1 1 8rem', minWidth: 0, overflowWrap: 'anywhere' },
        ':is(.regex-react-disabled) :is(.regex_script_name)': { textDecoration: 'line-through', opacity: 0.65 },
    },
    actions: {
        ':is(.regex-react-row) :is(.regex-react-actions)': { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 2 },
        ':is(.regex-react-bulk)': { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 2 },
    },
    drag: {
        ':is(.regex-react-row) :is(.regex-react-drag)': { cursor: 'grab', padding: 6 },
    },
    menu: {
        ':is(.regex-react-row) :is(.regex-react-menu)': { position: 'relative' },
        ':is(.regex-react-row) :is(.regex-react-menu-items:not([hidden]))': {
            position: 'absolute',
            right: 0,
            zIndex: 5,
            display: 'flex',
            flexDirection: 'column',
            minWidth: 'max-content',
            maxWidth: 'min(90vw, 22rem)',
            padding: 4,
            border: '1px solid var(--SmartThemeBorderColor)',
            borderRadius: 6,
            background: 'var(--SmartThemeBlurTintColor)',
        },
    },
    focus: {
        ':is(.regex-react-row) :is(:focus-visible)': { outline: '2px solid var(--SmartThemeQuoteColor)', outlineOffset: 2 },
        ':is(.regex-react-bulk) :is(:focus-visible)': { outline: '2px solid var(--SmartThemeQuoteColor)', outlineOffset: 2 },
    },
    status: {
        ':is(.regex-list-status:not(:empty))': { marginBlock: 5 },
    },
});
