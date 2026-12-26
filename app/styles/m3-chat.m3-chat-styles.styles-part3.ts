import * as stylex from '@stylexjs/stylex';

const MOTION_OK = '@media (prefers-reduced-motion: no-preference)';

const generationStatusEnter = stylex.keyframes({
    from: { transform: 'translateY(3px)' },
    to: { transform: 'translateY(0)' },
});

const generationStatusSpin = stylex.keyframes({
    from: { transform: 'rotate(0deg)' },
    to: { transform: 'rotate(360deg)' },
});

export const m3ChatStylesPart3 = stylex.create({
    hidden: {
        display: 'none',
    },
    shownBlock: {
        display: 'block',
    },
    shownFlex: {
        display: 'flex',
    },
    shownInlineFlex: {
        display: 'inline-flex',
    },
    shownGrid: {
        display: 'grid',
    },
    nameGrow: {
        flex: '1 1 auto',
    },
    alignBaseline: {
        alignItems: 'baseline',
        gap: '8px',
    },
    generationStatus: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '8px',
        maxWidth: '100%',
        marginBlock: '4px',
        paddingBlock: '5px',
        paddingInline: '10px',
        borderRadius: '999px',
        backgroundColor: 'color-mix(in srgb, var(--SmartThemeEmColor) 14%, transparent)',
        color: 'var(--SmartThemeBodyColor)',
        fontSize: '0.9em',
        [MOTION_OK]: {
            animationName: generationStatusEnter,
            animationDuration: 'var(--animation-duration-2x)',
            animationTimingFunction: 'ease-out',
            animationFillMode: 'both',
        },
    },
    generationStatusSpinner: {
        display: 'inline-block',
        [MOTION_OK]: {
            animationName: generationStatusSpin,
            animationDuration: '1.1s',
            animationTimingFunction: 'linear',
            animationIterationCount: 'infinite',
        },
    },
    editButtons: {
        display: 'none',
        flexWrap: 'wrap',
        justifyContent: 'flex-end',
        gap: '4px',
    },
    editButton: {
        cursor: 'pointer',
        padding: '4px',
        fontSize: 'calc(var(--mainFontSize) * 0.85)',
        width: '30px',
        height: '30px',
        marginBlock: 0,
        borderRadius: '5px',
        backgroundColor: 'transparent',
        color: 'var(--SmartThemeBodyColor)',
        display: 'inline-flex',
        justifyContent: 'center',
        alignItems: 'center',
        ':hover': {
            backgroundColor: 'color-mix(in srgb, var(--SmartThemeBodyColor) 10%, transparent)',
        },
    },
    editDone: {
        backgroundColor: 'rgb(200 138 59 / 18%)',
        color: '#E5B679',
        ':hover': { backgroundColor: 'rgb(200 138 59 / 27%)' },
    },
    editCancel: {
        color: 'var(--chat-meta-color)',
    },
    reasoningActions: {
        margin: '0',
        marginBlock: '0.5em',
        gap: '5px',
    },
    reasoningAction: {
        opacity: 1,
        filter: 'brightness(0.7)',
    },
    editTextarea: {
        boxSizing: 'border-box',
        display: 'block',
        width: '100%',
        padding: '6px 8px',
        marginBlock: '6px 0',
        marginInline: 0,
        border: '1px solid var(--chat-message-border-subtle)',
        borderRadius: '5px',
        backgroundColor: 'color-mix(in srgb, var(--SmartThemeBlurTintColor) 85%, black)',
        color: 'var(--SmartThemeBodyColor)',
        fontFamily: 'inherit',
        fontSize: 'inherit',
        lineHeight: 1.75,
        minHeight: '4em',
        maxHeight: '75dvh',
        resize: 'vertical',
        fieldSizing: 'content',
    },
    turnCard: {
        borderRadius: 0,
    },
    turnCardSurface: {
        backgroundColor: 'color-mix(in srgb, var(--chat-bot-bubble-bg) 58%, var(--SmartThemeBlurTintColor) 42%)',
        ':not(.selected)': {
            backgroundColor: 'color-mix(in srgb, var(--chat-bot-bubble-bg) 58%, var(--SmartThemeBlurTintColor) 42%)',
        },
    },
    turnCardMiddle: { marginBlockStart: '-2px' },
    turnCardStart: { borderRadius: '8px 8px 0 0' },
    turnCardSingle: { borderRadius: '8px' },
    turnCardEnd: { borderRadius: '0 0 8px 8px' },
    turnCardBlock: {
        backgroundColor: 'transparent',
    },
    turnCardUserBlock: {
        backgroundColor: '#22201D',
    },

});
