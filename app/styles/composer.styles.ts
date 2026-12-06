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
            border: '1px solid var(--form-control-border-color)',
            borderRadius: '5px',
            padding: '8px',
            backgroundColor: 'var(--form-control-bg)',
            backdropFilter: 'blur(var(--SmartThemeBlurStrength))',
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
            borderColor: 'var(--interactable-outline-color-faint)',
            outline: '1px solid var(--interactable-outline-color-faint)',
        },
        ':is(body[data-workspace-generation-running] #send_form .mes_stop)': {
            display: 'flex !important',
        },
        ':is(body[data-workspace-generation-running] #rightSendForm > #send_but)': {
            display: 'none !important',
        },
    },
    formItems: {
        padding: 0, border: 0, position: 'relative', backgroundPosition: 'center',
        display: 'flex', flexDirection: 'row', columnGap: 5,
        fontSize: 'var(--bottomFormIconSize)', order: 25, width: '100%',
    },
    textareaWrap: {
        display: 'flex', flex: 1, flexDirection: 'column', justifyContent: 'center',
        minWidth: 0, order: 3,
    },
    leftControls: {
        display: 'flex', flexWrap: 'wrap', order: 1, paddingLeft: 2,
    },
    rightControls: {
        display: 'flex', flexWrap: 'wrap', order: 3, paddingRight: 2,
    },
    mobileForm: {
        ':is(#send_form)': {
            '@media screen and (max-width: 1000px)': {
                border: '1px solid var(--SmartThemeBorderColor)',
                backdropFilter: 'blur(calc(var(--SmartThemeBlurStrength) * 2))',
                maxWidth: '100dvw',
            },
        },
    },
    mobileControls: {
        ':is(#leftSendForm, #rightSendForm)': {
            '@media screen and (max-width: 450px)': {
                width: '1.15em',
                flexWrap: 'wrap',
                height: 'unset',
            },
        },
        ':is(#send_form.compact #leftSendForm, #send_form.compact #rightSendForm)': {
            '@media screen and (max-width: 1000px)': {
                flexWrap: 'nowrap',
                width: 'unset',
            },
        },
    },
    /**
     * Idle-hidden control. Class-level (not !important) so legacy jQuery
     * `.css('display', …)` inline writes — showStopButton/hideStopButton —
     * still override it.
     */
    idleHidden: {
        display: 'none',
    },
    connectionHint: {
        color: 'var(--SmartThemeBodyColor)',
        fontSize: 'calc(var(--mainFontSize) * 0.85)',
        lineHeight: 1.2,
        opacity: 0.72,
        padding: '0 6px 4px',
        whiteSpace: 'normal',
        overflowWrap: 'anywhere',
    },
    connectionHintVisible: {
        display: 'block',
    },
    connectionHintHidden: {
        display: 'none',
    },
    connectLink: {
        color: 'var(--frost-blue)',
        opacity: 1,
        textDecoration: 'none',
        ':hover': { textDecoration: 'underline' },
        ':focus-visible': { textDecoration: 'underline' },
    },
    sendButton: {
        width: 'var(--bottomFormBlockSize)',
        height: 'var(--bottomFormBlockSize)',
        margin: 0,
        border: 0,
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        placeContent: 'center',
        order: 2,
        opacity: {
            default: 1,
            ':hover': 1,
        },
        color: 'var(--SmartThemeQuoteColor)',
        transition: 'opacity',
    },
    stopButton: {
        width: 'var(--bottomFormBlockSize)',
        height: 'var(--bottomFormBlockSize)',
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
        width: 'var(--bottomFormBlockSize)',
        height: 'var(--bottomFormBlockSize)',
        fontSize: 'var(--bottomFormIconSize)',
        margin: 0,
        border: 0,
        position: 'relative',
        cursor: 'pointer',
        zIndex: 2001,
        marginLeft: '10px',
        padding: 0,
        display: 'flex',
        alignItems: 'center',
        order: 2,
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
    textarea: {
        ':is(#send_textarea)': {
            minHeight: 'max(50px, calc(var(--bottomFormBlockSize) + 2px))',
            height: '50px',
            maxHeight: '50dvh',
            '@supports not (height: 1dvh)': {
                maxHeight: '50vh',
            },
            overflowWrap: 'break-word',
            resize: 'vertical',
            display: 'block',
            backgroundColor: 'transparent',
            border: '1px solid transparent',
            borderRadius: 0,
            boxShadow: 'none',
            padding: '8px 10px',
            fontFamily: 'var(--mainFontFamily)',
            margin: 0,
            textShadow: '0px 0px calc(var(--shadowWidth) * 1px) var(--SmartThemeShadowColor)',
            fieldSizing: 'content',
            '--progColor': 'var(--SmartThemeBorderColor)',
            '--progFlashColor': 'var(--SmartThemeEmColor)',
            '--progWidth': '3px',
            '--progWidthClip': 'calc(var(--progWidth) + 2px)',
            '--prog': '0%',
            '--progDone': '0',
            borderTop: 'var(--progWidth) solid var(--progColor)',
            clipPath:
                'polygon(0% calc(var(--progDone) * var(--progWidthClip)), var(--prog) calc(var(--progDone) * var(--progWidthClip)), var(--prog) var(--progWidthClip), 100% var(--progWidthClip), 100% 100%, 0% 100%)',
            transition: 'clip-path var(--animation-duration-2x)',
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
});
