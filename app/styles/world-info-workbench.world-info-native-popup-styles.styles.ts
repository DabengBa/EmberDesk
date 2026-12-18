import * as stylex from '@stylexjs/stylex';

const narrowScreen = '@media (max-width: 768px)';

const conflictDetailsRules = {
    ':is(.world-info-conflict-details)': {
        maxHeight: '40vh',
        overflowY: 'auto',
        textAlign: 'start',
    },
    ':is(.world-info-conflict-details summary)': {
        padding: '10px 0',
        cursor: 'pointer',
    },
    ':is(.world-info-conflict-details li)': {
        overflowWrap: 'anywhere',
    },
};

const entryListPlaceholderRules = {
    ':is(#world_popup_entries_list)': {
        flexGrow: 1,
        overflowY: 'auto',
        display: 'flex',
        flexDirection: 'column',
        gap: '1px',
        paddingRight: 0,
    },
    ':is(#world_popup_entries_list:empty)': {
        width: '100%',
        height: '100%',
        minHeight: '150px',
        '::before': {
            content: "'No entries found.'",
            fontSize: 'calc(var(--mainFontSize, 15px) + .1rem)',
            fontWeight: 600,
            fontFamily: 'var(--font-family, "Noto Sans", sans-serif)',
            color: 'var(--SmartThemeFadedColor)',
            width: '100%',
            height: '100%',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            opacity: 0.6,
        },
    },
};

export const worldInfoNativePopupStyles = stylex.create({
    root: {
        ':is(#world_popup)': {
            minHeight: '200px',
            minWidth: '320px',
            left: 0,
            right: 0,
            display: 'flex',
            flexDirection: 'column',
            zIndex: 3010,
            overflow: 'visible',
            backgroundColor: 'var(--SmartThemeBlurTintColor)',
            backdropFilter: 'blur(calc(var(--SmartThemeBlurStrength, 10) * 1px))',
            border: 'none',
            borderRadius: {
                default: 'var(--rounded-lg, 10px)',
                [narrowScreen]: '0',
            },
            padding: 'var(--spacing-sm, 5px) var(--spacing-sm, 5px) var(--spacing-md, 10px)',
        },
        ':is(#world_popup > hr)': {
            display: 'none',
        },
        ...conflictDetailsRules,
        ...entryListPlaceholderRules,
    },
    entryList: {
        ...entryListPlaceholderRules,
    },
    conflictDetails: {
        ...conflictDetailsRules,
    },
});
