import * as stylex from '@stylexjs/stylex';

const composerSendBlockedFlash = stylex.keyframes({
    '0%, 100%': { borderColor: 'color-mix(in srgb, var(--warning) 55%, var(--chat-workspace-border))' },
    '35%': { borderColor: 'var(--clay-warning)' },
});

export const composerStyles = stylex.create({
    shell: {
        ':is(#send_form:not([hidden]))': {
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            width: 'calc(100% - 40px)',
            margin: '0 20px 20px',
            borderWidth: '1px',
            borderStyle: 'solid',
            borderColor: 'rgba(255, 244, 230, 0.07)',
            borderRadius: '10px',
            padding: '8px',
            // Midnight Studio warm glass keeps the original backgroundColor: '#141312' base at 78% alpha.
            backgroundColor: 'rgba(20, 19, 18, 0.78)',
            backdropFilter: 'blur(12px) saturate(115%)',
            boxShadow: 'inset 0 1px 0 rgba(255, 245, 232, 0.09), inset 0 1px 2px rgba(0, 0, 0, 0.4), 0 8px 24px rgba(0, 0, 0, 0.18)',

            '@media screen and (max-width: 450px)': {
                width: 'calc(100% - 12px)',
                marginInline: '6px',
                paddingInline: '4px',
            },
        },

        ':is(#send_form.no-connection)': {
            borderColor: 'color-mix(in srgb, var(--warning) 55%, var(--chat-workspace-border))',
        },
        ':is(#send_form.composer-send-blocked)': {
            animationName: composerSendBlockedFlash,
            animationDuration: '0.6s',
            animationTimingFunction: 'ease-out',
        },
        ':is(#send_form:has(#send_textarea:focus-visible))': {
            borderColor: '#C88A3B',
            outline: '1px solid #C88A3B',
            boxShadow: 'inset 0 1px 0 rgba(255, 245, 232, 0.09), inset 0 1px 2px rgba(0, 0, 0, 0.4), 0 0 0 2px rgba(200, 138, 59, 0.16), 0 8px 24px rgba(0, 0, 0, 0.18)',
        },

    },
    formItems: {
        padding: 0, border: 0, position: 'relative', backgroundPosition: 'center',
        display: 'flex', flexDirection: 'row', columnGap: 4, alignItems: 'end',
        fontSize: 'var(--bottomFormIconSize)', order: 25, width: '100%',
    },
    textareaWrap: {
        display: 'flex', flex: '1 1 0', flexDirection: 'column', justifyContent: 'center',
        minWidth: 0, alignSelf: 'stretch',
    },
    leftControls: {
        display: 'flex', flex: '0 0 auto', alignItems: 'center', paddingBlockEnd: '8px',
    },
    rightControls: {
        display: 'flex', flex: '0 0 auto', alignItems: 'center', paddingBlockEnd: '8px',
    },
    mobileForm: {
        '@media screen and (max-width: 1000px)': {
            ':is(#send_form:not([hidden]))': {
                backdropFilter: 'blur(calc(var(--SmartThemeBlurStrength) * 2))',
                maxWidth: '100dvw',
            },
        },
    },

    connectionHint: {
        color: 'var(--SmartThemeBodyColor)',
        fontSize: 'calc(var(--mainFontSize) * 0.85)',
        lineHeight: 1.4,
        opacity: 0.72,
        padding: 0,
        whiteSpace: 'normal',
        overflowWrap: 'normal',
    },
    connectionHintVisible: {
        display: 'block',
    },
    connectionHintHidden: {
        display: 'none',
    },
    connectionMenu: {
        display: 'flex',
        flexDirection: 'row',
        flexWrap: 'nowrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 'var(--spacing-2-5, 10px)',
        minWidth: 0,
        width: '100%',
        boxSizing: 'border-box',
        paddingBlock: 'var(--spacing-1)',
    },
    connectionMenuHidden: {
        display: 'none',
    },
    connectLink: {
        display: 'inline-flex',
        alignItems: 'center',
        flexShrink: 0,
        marginInlineStart: 'auto',
        maxWidth: '45%',
        paddingBlock: 'var(--spacing-1)',
        paddingInline: 'var(--spacing-2)',
        color: '#dda665',
        backgroundColor: 'rgb(200 138 59 / 12%)',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'rgb(200 138 59 / 19%)',
        borderRadius: '5px',
        opacity: 1,
        whiteSpace: 'normal',
        overflowWrap: 'anywhere',
        textAlign: 'center',
        textDecoration: 'none',
        '@media (hover: hover)': {
            ':hover': { filter: 'brightness(1.12)' },
        },
        ':focus-visible': {
            outline: '2px solid #C88A3B',
            outlineOffset: '2px',
        },
    },
    sendButton: {
        width: { default: '32px', '@media screen and (max-width: 720px)': '40px' },
        height: { default: '32px', '@media screen and (max-width: 720px)': '40px' },
        margin: 0,
        borderWidth: 0,
        borderRadius: '5px',
        cursor: 'pointer',
        display: {
            default: 'flex',
            ':is(body[data-workspace-generation-running] #rightSendForm > #send_but)': 'none',
        },
        alignItems: 'center',
        placeContent: 'center',
        order: 2,
        opacity: {
            default: 1,
            ':hover': 1,
        },
        color: 'rgb(234 228 220 / 38%)',
        backgroundColor: { default: 'rgb(234 228 220 / 4%)', ':hover': 'rgb(234 228 220 / 8%)' },
    },
    sendButtonReady: {
        color: '#dda665',
        backgroundColor: { default: 'rgb(200 138 59 / 14%)', ':hover': 'rgb(200 138 59 / 22%)' },
    },
    stopButton: {
        display: {
            default: 'none',
            ':is(body[data-workspace-generation-running] #send_form .mes_stop)': 'flex',
        },
        width: { default: '32px', '@media screen and (max-width: 720px)': '40px' },
        height: { default: '32px', '@media screen and (max-width: 720px)': '40px' },
        margin: 0,
        border: 0,
        cursor: 'pointer',
        order: 2,
        opacity: {
            default: 1,
            ':hover': 1,
        },
        paddingRight: '2px',
        placeSelf: 'center',
        color: 'var(--clay-warning)',
        transition: 'opacity',
    },
    optionsButton: {
        width: { default: '28px', '@media screen and (max-width: 720px)': '40px' },
        height: { default: '32px', '@media screen and (max-width: 720px)': '40px' },
        fontSize: '15px',
        margin: 0,
        border: 0,
        position: 'relative',
        cursor: 'pointer',
        zIndex: 2001,

        padding: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',

        opacity: {
            default: 0.7,
            ':hover': 1,
        },
        transition: 'opacity',
        filter: {
            default: 'none',
            ':hover': 'brightness(1.2)',
        },
    },
    attachButton: {
        width: { default: '28px', '@media screen and (max-width: 720px)': '40px' },
        height: { default: '32px', '@media screen and (max-width: 720px)': '40px' },
        padding: 0,
        borderRadius: '5px',
        justifyContent: 'center',
        color: { default: 'rgb(234 228 220 / 65%)', ':hover': '#EAE4DC' },
        backgroundColor: { default: 'transparent', ':hover': 'rgb(234 228 220 / 8%)' },
    },
    textarea: {
        ':is(#send_textarea)': {
            minHeight: 'max(50px, calc(var(--bottomFormBlockSize) + 2px))',
            height: '50px',
            maxHeight: '50dvh',
            '@supports not (height: 1dvh)': {
                maxHeight: '50vh',
            },
            overflowWrap: 'break-word',
            resize: 'none',
            display: 'block',
            width: '100%',
            boxSizing: 'border-box',
            backgroundColor: 'transparent',
            borderWidth: 0,
            borderRadius: 0,
            boxShadow: 'none',
            padding: '8px 10px',
            fontFamily: 'var(--mainFontFamily)',
            margin: 0,
            textShadow: '0px 0px calc(var(--shadowWidth) * 1px) var(--SmartThemeShadowColor)',
            fieldSizing: 'content',

        },
        ':is(#send_textarea)::placeholder': {
            color: 'var(--SmartThemeEmColor) !important',
        },
    },
    textareaFocus: {
        ':is(#send_textarea):placeholder-shown': {
            overflow: 'hidden',
        },
        ':is(#send_textarea):focus': {
            backgroundColor: 'transparent',
        },
        ':is(#send_textarea):focus-visible': {
            outline: 'none',
        },
    },
    hidden: {
        display: 'none',
    },
});
