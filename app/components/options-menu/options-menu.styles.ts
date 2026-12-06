import * as stylex from '@stylexjs/stylex';

const TOUCH_OR_NARROW = '@media (max-width: 600px), (pointer: coarse)';

export const optionsMenuStyles = stylex.create({
    shell: {
        ':is(#options)': {
            display: 'flex',
            zIndex: 29999,
            width: 'min(22rem, calc(100dvw - 20px))',
            flexFlow: 'column',
            padding: '2px',
            borderWidth: '1px',
            borderStyle: 'solid',
            borderColor: 'var(--SmartThemeBorderColor)',
            borderRadius: '10px',
            backgroundColor: 'var(--SmartThemeBlurTintColor)',
            boxShadow: '0 0 10px rgba(0,0,0,0.5)',
            backdropFilter: 'blur(var(--SmartThemeBlurStrength))',
            WebkitBackdropFilter: 'blur(var(--SmartThemeBlurStrength))',
        },
    },
    content: {
        padding: '2px',
        overflow: 'hidden',
        display: 'block',
        maxHeight: 'calc(100dvh - calc(2 * var(--bottomFormBlockSize) + 10px))',
        overflowY: 'auto',
        fontSize: 'calc(var(--mainFontSize) * 1.1)',
        ':is(i)': {
            display: 'flex',
            width: '20px',
            height: '20px',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 'calc(var(--mainFontSize) * 1.1)',
            pointerEvents: 'none',
        },
        ':is(hr)': {
            margin: 0,
            padding: 0,
            border: 0,
            borderTopWidth: '1px',
            borderTopStyle: 'solid',
            borderTopColor: 'var(--SmartThemeBorderColor)',
            background: 'none',
        },
        ':is(span)': {
            verticalAlign: 'middle',
        },
    },
    item: {
        display: 'flex',
        width: '100%',
        minHeight: {
            default: '36px',
            [TOUCH_OR_NARROW]: '44px',
        },
        minWidth: {
            default: 'auto',
            [TOUCH_OR_NARROW]: '44px',
        },
        justifyContent: 'flex-start',
        fontFamily: 'inherit',
        fontSize: 'inherit',
        fontWeight: 'inherit',
        lineHeight: 'inherit',
        columnGap: '10px',
        padding: '5px 5px',
        color: 'var(--SmartThemeBodyColor)',
        cursor: 'pointer',
        opacity: 1,
        textDecoration: 'none',
        textAlign: 'start',
        alignItems: 'baseline',
        backgroundColor: {
            default: 'transparent',
            ':hover': 'transparent',
        },
        ':is(div:first-child)': {
            minWidth: '20px',
        },
    },
    hiddenItem: {
        display: 'none',
    },
    dangerItem: {
        color: 'var(--clay-warning)',
        backgroundColor: {
            default: 'transparent',
            ':hover': 'color-mix(in srgb, var(--warning) 14%, transparent)',
            ':focus-visible': 'color-mix(in srgb, var(--warning) 14%, transparent)',
        },
    },
});
