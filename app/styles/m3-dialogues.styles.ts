import * as stylex from '@stylexjs/stylex';

/** M3 replacement for the React-owned dialogue/select-chat popup shells. */

const TOUCH_OR_NARROW = '@media (max-width: 600px), (pointer: coarse)';

export const m3PopupStyles = stylex.create({
    overlay: {
        backdropFilter: 'blur(calc(var(--SmartThemeBlurStrength) * 2))',
        WebkitBackdropFilter: 'blur(calc(var(--SmartThemeBlurStrength) * 2))',
        backgroundColor: 'var(--black30a)',
        display: 'none',
        opacity: 0,
        position: 'absolute',
        width: '100%',
        height: stylex.firstThatWorks('100dvh', '100vh'),
        zIndex: 9999,
        top: 0,
    },
    shell: {
        width: '500px',
        maxWidth: '90dvw',
        position: 'absolute',
        zIndex: 9999,
        marginBlock: 0,
        marginInline: 'auto',
        insetInline: 0,
        insetBlockStart: '50%',
        insetBlockEnd: 'auto',
        transform: 'translateY(-50%)',
        textAlign: 'center',
        boxShadow: '0px 0px 14px var(--black70a)',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'var(--SmartThemeBorderColor)',
        padding: '4px',
        backgroundColor: 'var(--SmartThemeBlurTintColor)',
        borderRadius: '10px',
        maxHeight: '90dvh',
        display: 'flex',
        flexDirection: 'column',
        overflowX: 'hidden',
        overflowY: 'hidden',
    },
    large: {
        height: '90dvh',
        maxWidth: '90dvw',
    },
    wide: {
        minWidth: 'var(--sheldWidth)',
    },
    wider: {
        minWidth: '750px',
        maxWidth: '90%',
        [TOUCH_OR_NARROW]: { minWidth: '90%' },
    },
    transparent: {
        backgroundColor: 'transparent',
        boxShadow: 'none',
        borderWidth: 0,
        ':focus-visible': { outline: 'none' },
    },
    holder: {
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        overflowY: 'hidden',
        paddingInline: '10px',
        paddingBlock: 0,
    },
    content: {
        flexGrow: 1,
        overflowY: 'auto',
        height: '100%',
    },
    controls: {
        marginBlockStart: '10px',
        display: 'flex',
        alignSelf: 'center',
        gap: '20px',
    },
    okButton: {
        backgroundColor: 'var(--crimson70a)',
        cursor: 'pointer',
        ':hover': { backgroundColor: 'var(--crimson-hover)' },
    },
    input: {
        marginBlockStart: '10px',
        marginBlockEnd: 0,
        marginInline: 0,
        width: '100%',
    },
    cancelButton: {
        cursor: 'pointer',
    },

});

export const m3SelectChatStyles = stylex.create({
    shadow: {
        display: 'none',
        maxWidth: 'none',
        maxHeight: 'none',
        margin: 0,
        padding: 0,
        borderWidth: 0,
        opacity: 1,
        position: 'absolute',
        width: '100%',
        height: stylex.firstThatWorks('100dvh', '100vh'),
        zIndex: 4100,
        top: 0,
        backgroundColor: 'var(--black70a)',
        backdropFilter: 'blur(var(--SmartThemeBlurStrength))',
        WebkitBackdropFilter: 'blur(var(--SmartThemeBlurStrength))',
        '[open]': { display: 'block' },
    },
    shell: {
        display: 'flex',
        flexDirection: 'column',
        maxWidth: 'var(--sheldWidth)',
        height: 'min-content',
        maxHeight: 'calc(100dvh - var(--topBarBlockSize))',
        minHeight: '100px',
        position: 'absolute',
        zIndex: 2066,
        inset: 0,
        marginBlock: 'auto',
        marginInline: 'auto',
        boxShadow: '0px 0px 20px black',
        padding: '10px',
        backgroundColor: 'var(--SmartThemeBlurTintColor)',
        borderRadius: '10px',
        overflowY: 'hidden',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'var(--SmartThemeBorderColor)',
        '@media screen and (max-width: 1000px)': {
            alignItems: 'start',
            alignContent: 'start',
            maxWidth: 'unset',
        },
    },
    list: {
        padding: 0,
        height: '100%',
        overflowY: 'auto',
        ':is(#select_chat_div hr)': { margin: 0 },
    },
    host: {
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
        width: '100%',
    },
    header: {
        minWidth: 0,
        flexWrap: 'wrap',
        [TOUCH_OR_NARROW]: {
            gap: '5px',
            position: 'relative',
        },
    },
    headerChild: {
        order: {
            default: 0,
            [TOUCH_OR_NARROW]: 1,
        },
    },
    import: { display: 'none' },
    search: {
        minWidth: '8rem',
        [TOUCH_OR_NARROW]: { fontSize: 'max(16px, var(--mainFontSize))' },
    },
    touchControl: {
        minWidth: {
            default: 'auto',
            [TOUCH_OR_NARROW]: '44px',
        },
        minHeight: {
            default: 'auto',
            [TOUCH_OR_NARROW]: '44px',
        },
    },
    touchClose: {
        position: {
            default: 'static',
            [TOUCH_OR_NARROW]: 'absolute',
        },
        insetBlockStart: {
            default: 'auto',
            [TOUCH_OR_NARROW]: 0,
        },
        insetInlineEnd: {
            default: 'auto',
            [TOUCH_OR_NARROW]: 0,
        },
        order: {
            default: 0,
            [TOUCH_OR_NARROW]: 2,
        },
    },
    touchTitle: {
        [TOUCH_OR_NARROW]: {
            order: 0,
            flexBasis: '100%',
            minHeight: '44px',
            paddingInlineEnd: '54px',
            textAlign: 'start',
            overflowWrap: 'anywhere',
        },
    },
});

/**
 * M3 compatibility for transient legacy delete/world-cascade dialog markup.
 * PopupRuntime adds these compiled classes to the popup subtree, so no legacy
 * CSS file is required and no business selector is renamed.
 */
export const m3DeleteDialogStyles = stylex.create({
    scope: {
        color: 'var(--SmartThemeBodyColor)',
    },
    option: {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        paddingBlock: '4px',
        paddingInline: 0,
        cursor: 'pointer',
        fontSize: '0.9rem',
    },
    section: {
        marginBlockStart: '14px',
        paddingBlockStart: '12px',
        borderBlockStartWidth: '1px',
        borderBlockStartStyle: 'solid',
        borderBlockStartColor: 'var(--SmartThemeBorderColor)',
    },
    sectionHeader: {
        display: 'flex',
        gap: '7px',
        marginBlockEnd: '8px',
        fontSize: '0.78rem',
        fontWeight: 600,
        textTransform: 'uppercase',
        letterSpacing: '0.06em',
        opacity: 0.55,
    },
    list: {
        display: 'flex',
        flexDirection: 'column',
        gap: '4px',
    },
    item: {
        borderRadius: '5px',
        paddingBlock: '7px',
        paddingInline: '10px',
        backgroundColor: 'rgba(0, 0, 0, 0.2)',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'var(--SmartThemeBorderColor)',
    },
    itemWarn: {
        backgroundColor: 'rgba(215, 136, 114, 0.07)',
        borderColor: 'rgba(215, 136, 114, 0.3)',
    },
    label: {
        display: 'flex',
        gap: '8px',
        cursor: 'pointer',
        fontSize: '0.9rem',
    },
    labelStrong: {
        fontWeight: 500,
        flex: 1,
    },
    meta: {
        fontSize: '0.8rem',
        opacity: 0.5,
    },
    warning: {
        display: 'flex',
        gap: '6px',
        marginBlockStart: '5px',
        paddingInlineStart: '26px',
        fontSize: '0.8rem',
        color: 'var(--SmartThemeQuoteColor)',
    },
    avatars: {
        marginBlock: '8px',
    },
    info: {
        display: 'flex',
        gap: '6px',
        paddingBlock: '5px',
        paddingInline: '10px',
        marginBlockEnd: '10px',
        backgroundColor: 'color-mix(in srgb, var(--SmartThemeBlurTintColor) 85%, #89b4fa 15%)',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'var(--SmartThemeBorderColor)',
        borderRadius: '5px',
        fontSize: '0.85rem',
        color: 'var(--SmartThemeFadedColor, #BCBCB4)',
    },
    names: {
        maxHeight: '120px',
        overflowY: 'auto',
        display: 'flex',
        flexWrap: 'wrap',
        gap: '4px',
        padding: '8px',
        marginBlock: '8px',
        backgroundColor: 'rgba(0, 0, 0, 0.15)',
        borderRadius: '5px',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'var(--SmartThemeBorderColor)',
    },
    nameTag: {
        maxWidth: '160px',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
    },
    dangerButton: {
        backgroundColor: 'var(--crimson70a, #640000)',
        color: 'var(--SmartThemeBodyColor, #DCDCD2)',
    },
    nativeCheckbox: {
        transform: 'none',
    },
});
