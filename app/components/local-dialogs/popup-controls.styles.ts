import * as stylex from '@stylexjs/stylex';

export const popupControlStyles = stylex.create({
    inputs: { ':is(.popup-inputs)': { marginTop: '10px', fontSize: 'smaller' } },
    input: { ':is(.popup-input)': { marginTop: '10px' } },
    close: {
        ':is(.popup .popup-button-close)': {
            position: 'absolute',
            top: '-6px',
            right: '-6px',
            width: '24px',
            height: '24px',
            fontSize: '20px',
            padding: '2px 3px 3px 2px',
            filter: 'brightness(0.8)',
            backfaceVisibility: 'hidden',
        },
        ':is(.popup:has(.regex-import-targets) .popup-button-close)': {
            background: 'transparent',
            color: 'var(--SmartThemeBodyColor)',
            border: 0,
            padding: 10,
            minWidth: 44,
            minHeight: 44,
        },
        ':is(.popup:has(.img_enlarged.zoomed) .popup-button-close)': {
            top: '10px',
            right: '10px',
            zIndex: 3,
        },
    },
    group: { margin: 0, paddingBlock: '10px', paddingInline: 0, borderWidth: 0, borderStyle: 'none', minWidth: 0 },
    controls: {
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'center',
        gap: '5px',
        paddingBlock: '10px',
        flexShrink: 0,
    },
    button: {
        minWidth: '44px',
        minHeight: '44px',
    },
    image: {
        display: 'none',
    },
    body: {
        ':is(body.safari .popup .popup-body)': {
            height: 'fit-content',
            maxHeight: '90dvh',
            '@supports not (height: 1dvh)': { maxHeight: '90vh' },
        },
        ':is(body.safari .popup .popup-body:has(.maximized_textarea), body.safari .popup.large_dialogue_popup .popup-body)': {
            height: '100%',
        },
    },
    selectChat: {
        ':is(body.safari #select_chat_popup)': { height: 'max-content' },
    },
    selectChatList: {
        ':is(body.safari #select_chat_div)': { height: 'auto' },
    },
    card: {
        boxSizing: 'border-box',
        width: 'min(520px, calc(100vw - 32px))',
        maxWidth: 'calc(100vw - 32px)',
        maxHeight: 'calc(100dvh - 32px)',
        overflow: 'auto',
        overflowWrap: 'anywhere',
        padding: '20px',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'var(--color-border)',
        borderRadius: 'var(--radius-container)',
        color: 'var(--color-text-primary)',
        backgroundColor: 'var(--color-background-surface)',
        boxShadow: '0 18px 48px var(--color-shadow)',
    },
    message: {
        whiteSpace: 'pre-wrap',
    },
    fieldset: {
        minWidth: 0,
    },
    textInput: {
        minWidth: 0,
        maxWidth: '100%',
    },
});
