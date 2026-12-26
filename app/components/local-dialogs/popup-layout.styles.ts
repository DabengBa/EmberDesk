import * as stylex from '@stylexjs/stylex';

const smallPhone = '@media (max-width: 480px)';

/**
 * Layout and controls owned by the React popup runtime. Selectors stay scoped
 * to legacy popup markup so the styles do not leak into unrelated dialogs.
 */
export const popupLayoutStyles = stylex.create({
    hidden: {
        display: 'none',
    },
    shownBlock: {
        display: 'block',
    },
    dialogColor: {
        ':is(dialog)': { color: 'var(--SmartThemeBodyColor)' },
    },
    shell: {

        ':is(.popup:has(#regex_editor_template))': { width: '760px', maxWidth: 'calc(100dvw - 2em)' },
        ':is(.popup)': {
            width: '500px',
            textAlign: 'center',
            boxShadow: '0px 0px 14px var(--black70a)',
            borderWidth: '1px',
            borderStyle: 'solid',
            borderColor: 'var(--SmartThemeBorderColor)',
            padding: '4px 14px',
            backgroundColor: 'var(--SmartThemeBlurTintColor)',
            borderRadius: '10px',
            display: 'flex',
            flexDirection: 'column',
            maxHeight: 'calc(100dvh - 2em)',
            maxWidth: 'calc(100dvw - 2em)',
            minHeight: 'fit-content',
            overflow: 'visible',
            backfaceVisibility: 'hidden',
            WebkitFontSmoothing: 'subpixel-antialiased',
        },
        ':is(.popup:has(.img_enlarged_container))': {
            minHeight: 0,
            maxHeight: 'calc(100dvh - 2em)',
            maxWidth: 'calc(100dvw - 2em)',
        },
        ':is(.popup:has(.img_enlarged.zoomed))': {
            height: '100dvh',
            maxHeight: '100dvh',
            maxWidth: '100dvw',
            padding: 0,
        },
    },
    body: {

        ':is(.popup .popup-body)': {
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            width: 'min(100%, 100vw)',
            height: '100%',
            minHeight: 0,
            padding: '1px',
        },
        ':is(.popup:not(:has(.img_enlarged_container)) .popup-body)': {
            maxHeight: '95dvh',
        },
        ':is(.popup:has(.img_enlarged_container) .popup-body)': {
            maxHeight: '100%',
        },
    },
    content: {
        ':is(.popup .popup-content)': {
            marginTop: '10px',
            padding: '0 8px',
            overflowX: 'hidden',
            overflowY: 'auto',
            overflowWrap: 'anywhere',
            textAlign: 'start',
            minHeight: 0,
            flexGrow: 1,
        },
        ':is(.popup:has(.maximized_textarea, .img_enlarged_container) .popup-content)': {
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
        },
        ':is(.popup:has(.img_enlarged.zoomed) .popup-content)': {
            marginTop: 0,
            padding: 0,
        },
        ':is(.popup .img_enlarged_container)': {
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            position: 'relative',
            padding: 0,
            height: '100%',
            width: '100%',
            minHeight: 0,
            flexGrow: 1,
        },
        ':is(.popup .img_enlarged_holder)': {
            minHeight: '120px',
            minWidth: 0,
            flexGrow: 1,
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
        },
        ':is(.popup .img_enlarged_holder:has(.zoomed))': {
            overflow: 'auto',
            display: 'block',
        },
        ':is(.popup .img_enlarged)': {
            objectFit: 'contain',
            maxWidth: '100%',
            maxHeight: '100%',
            height: 'auto',
            cursor: 'zoom-in',
        },
        ':is(.popup .img_enlarged.zoomed)': {
            objectFit: 'cover',
            maxWidth: 'none',
            maxHeight: 'none',
            width: 'auto',
            height: 'auto',
            cursor: 'zoom-out',
        },
        ':is(.popup .media-preview-toolbar)': {
            position: 'absolute',
            insetBlockStart: '10px',
            insetInlineStart: '10px',
            zIndex: 2,
        },
        ':is(.popup .media-preview-toolbar .menu_button)': {
            minWidth: '44px',
            minHeight: '44px',
            backgroundColor: 'var(--SmartThemeBlurTintColor)',
            color: 'var(--SmartThemeBodyColor)',
            borderWidth: '1px',
            borderStyle: 'solid',
            borderColor: 'var(--SmartThemeBorderColor)',
            borderRadius: '5px',
        },
        ':is(.popup .popup-content) h3:first-child': { marginTop: 0 },
    },
    horizontalScroll: { ':is(.popup .popup-content)': { overflowX: 'auto' } },
    verticalScroll: { ':is(.popup .popup-content)': { overflowY: 'auto' } },
    leftAlign: { ':is(.popup .popup-content)': { textAlign: 'start' } },
    toastRoot: {
        '--toast-edge': '12px',
    },
    toast: {
        ':is(.popup #toast-container)': { textAlign: 'left' },
        ':is(.popup #toast-container.toast-top-left)': {
            top: 'calc(var(--toast-edge) + var(--topBarBlockSize))',
        },
        ':is(.popup #toast-container.toast-top-center)': {
            top: 'var(--topBarBlockSize)',
        },
        ':is(.popup #toast-container.toast-top-right)': {
            top: 'calc(var(--toast-edge) + var(--topBarBlockSize))',
        },
    },
    cropWrap: {
        ':is(.popup .popup-controls, .popup .popup-crop-wrap)': { flexShrink: 0 },
        ':is(.popup .popup-crop-wrap)': {
            width: '100%',
            height: 'min(55dvh, 32rem)',
            overflow: 'hidden',
        },
        ':is(.popup-crop-wrap)': {
            margin: '10px auto',
            maxHeight: '75dvh',
            maxWidth: '100%',
        },
        ':is(.popup .popup-crop-wrap) cropper-canvas': {
            marginInline: 'auto',
            minWidth: 0,
            minHeight: 0,
        },
    },
    maximizedTextarea: {
        ':is(.popup .maximized_textarea)': { minHeight: 0, flex: 1 },
    },
    inputLabel: {
        ':is(.popup .popup-inputs) label span': { opacity: 0.7 },
    },
    controls: {
        ':is(.popup-controls)': {
            marginTop: '10px',
            display: 'flex',
            alignSelf: 'center',
            gap: '20px',
            flexWrap: 'wrap',
            justifyContent: 'center',
        },
        ':is(.popup:has(#del_chat_checkbox) .popup-controls)': { width: '100%', gap: '8px' },
        ':is(.popup:has(#tool_binding_editor_template, #regex_editor_template, #character-world-info-editor) .popup-controls)': {
            alignSelf: 'stretch', justifyContent: 'flex-end', flexDirection: 'row',
            gap: '8px', padding: '8px', marginTop: 0,
        },
        [smallPhone]: {
            ':is(.popup-controls)': { gap: '8px' },
        },
    },
    buttonDefault: {
        ':is(.menu_button.menu_button_default)': { borderColor: 'var(--white30a)' },
    },
    okButton: {
        ':is(.menu_button.popup-button-ok)': {
            backgroundColor: 'var(--SmartThemeBlurTintColor)',
        },
        ':is(.menu_button.popup-button-ok:hover)': {
            backgroundColor: 'var(--white20a)',
        },
    },
    buttons: {
        ':is(.popup:has(#del_chat_checkbox) .popup-controls .menu_button)': {
            flex: '0 0 auto', minWidth: 0, whiteSpace: 'nowrap',
        },
        ':is(.popup:has(#del_chat_checkbox) .popup-button-custom)': {
            backgroundColor: 'var(--form-control-bg)',
        },
        ':is(.popup:has(#tool_binding_editor_template, #regex_editor_template, #character-world-info-editor) .popup-controls .menu_button)': {
            appearance: 'none', width: 'auto', minWidth: '64px', minHeight: '36px',
            borderWidth: '1px', borderStyle: 'solid', borderColor: 'var(--form-control-border-color)', borderRadius: '5px',
            backgroundColor: 'var(--form-control-bg)', color: 'var(--SmartThemeBodyColor)',
            fontFamily: 'inherit', fontSize: 'inherit', padding: '6px 12px', cursor: 'pointer',
        },
        ':is(.popup:has(#tool_binding_editor_template, #regex_editor_template, #character-world-info-editor) .popup-controls .popup-button-ok)': {
            backgroundColor: 'color-mix(in srgb, var(--SmartThemeQuoteColor) 20%, var(--form-control-bg))',
            borderColor: 'var(--SmartThemeQuoteColor)',
        },
        ':is(.popup:has(#tool_binding_editor_template, #regex_editor_template, #character-world-info-editor) .popup-controls .menu_button:hover)': { filter: 'brightness(1.2)' },
        ':is(.popup-controls .menu_button)': {
            width: 'unset',
            backfaceVisibility: 'hidden',
            transform: 'translateZ(0)',
            WebkitFontSmoothing: 'subpixel-antialiased',
        },
        ':is(.popup-controls .menu_button:hover:focus-visible)': {
            filter: 'brightness(1.3) saturate(1.3)',
        },
        [smallPhone]: {
            ':is(.popup-controls .menu_button)': {
                flex: '1 1 calc(50% - 8px)',
                minWidth: 'min(100%, 9rem)',
            },
        },
    },
});
