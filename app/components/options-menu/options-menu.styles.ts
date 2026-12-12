import * as stylex from '@stylexjs/stylex';

const TOUCH_OR_NARROW = '@media (max-width: 600px), (pointer: coarse)';

export const optionsMenuStyles = stylex.create({
    shell: {
        ':is(#options)': {
            display: 'flex',
            zIndex: 29999,
            width: 'min(196px, calc(100dvw - 20px))',
            flexFlow: 'column',
            padding: '10px',
            borderWidth: '1px',
            borderStyle: 'solid',
            borderColor: 'var(--SmartThemeBorderColor)',
            borderRadius: '10px',
            backgroundColor: 'rgba(22, 20, 18, 0.88)',
            boxShadow: 'inset 0 1px rgba(255, 244, 230, 0.12), 0 8px 24px rgba(0, 0, 0, 0.5)',
            backdropFilter: 'blur(14px)',
            WebkitBackdropFilter: 'blur(14px)',
        },
        ':is(body.no-blur #options)': {
            backgroundColor: '#161412',
        },
    },
    content: {
        padding: 0,
        overflow: 'hidden',
        display: 'block',
        maxHeight: 'calc(100dvh - calc(2 * var(--bottomFormBlockSize) + 10px))',
        overflowY: 'auto',
        fontSize: 'var(--mainFontSize)',
        ':is(svg)': {
            width: '15px',
            height: '15px',
            flexShrink: 0,
            color: 'color-mix(in srgb, var(--ivory) 65%, transparent)',
            pointerEvents: 'none',
        },
        ':is(button:hover, button:focus-visible) svg': {
            color: 'var(--ivory)',
        },
        ':is(hr)': {
            margin: '6px 0',
            padding: 0,
            border: 0,
            borderTopWidth: '1px',
            borderTopStyle: 'solid',
            borderTopColor: 'rgba(255, 244, 230, 0.06)',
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
        columnGap: '7px',
        padding: '5px 5px',
        borderRadius: '5px',
        color: 'var(--SmartThemeBodyColor)',
        cursor: 'pointer',
        opacity: 1,
        textDecoration: 'none',
        textAlign: 'start',
        alignItems: 'center',
        backgroundColor: {
            default: 'transparent',
            ':hover': 'rgba(255, 244, 230, 0.06)',
            ':focus-visible': 'rgba(255, 244, 230, 0.06)',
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
