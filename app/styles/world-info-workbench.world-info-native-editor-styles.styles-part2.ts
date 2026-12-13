import * as stylex from '@stylexjs/stylex';

const narrowScreen = '@media (max-width: 768px)';

export const worldInfoNativeEditorStylesPart2 = stylex.create({
    modal: {
        ':is(body.wi-content-editor-open)': {
            overflow: 'hidden',
        },
        ':is(.wi-content-editor-modal)': {
            position: 'fixed',
            inset: '0 auto auto 0',
            zIndex: 5000,
            display: 'none',
            alignItems: 'center',
            justifyContent: 'center',
            boxSizing: 'border-box',
            width: '100vw',
            height: '100vh',
            border: 0,
            borderRadius: 0,
            padding: 'var(--spacing-xl, 20px)',
        },
        ':is(.wi-content-editor-modal.is-open)': {
            display: 'flex',
        },
        ':is(.wi-content-editor-backdrop)': {
            position: 'absolute',
            inset: 0,
            background: 'color-mix(in oklch, var(--SmartThemeBlurTintColor), rgba(0, 0, 0, 0.76) 72%)',
            backdropFilter: 'blur(calc(var(--blurStrength, 10) * 1px))',
        },
        ':is(.wi-content-editor-panel)': {
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            gap: 'var(--spacing-md, 10px)',
            width: 'min(960px, calc(100vw - 40px))',
            height: 'min(760px, calc(100dvh - 40px))',
            padding: 'var(--spacing-md, 10px)',
            borderRadius: 'var(--rounded-lg, 10px)',
            background: 'color-mix(in oklch, var(--SmartThemeBlurTintColor), var(--black30a, rgba(0, 0, 0, 0.3)) 42%)',
            boxShadow: '0 0 10px rgba(0, 0, 0, 0.5), inset 0 0 0 1px color-mix(in oklch, var(--SmartThemeBorderColor), transparent 48%)',
        },
        ':is(.wi-content-editor-header)': {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 'var(--spacing-md, 10px)',
            minHeight: '30px',
        },
        ':is(.wi-content-editor-heading)': {
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'baseline',
            gap: 'var(--spacing-md, 10px)',
            minWidth: 0,
        },
        ':is(.wi-content-editor-title)': {
            color: 'var(--SmartThemeBodyColor)',
            fontSize: '1.05rem',
            fontWeight: 600,
            lineHeight: 1.3,
        },
        ':is(.wi-content-editor-meta)': {
            display: 'inline-flex',
            flexWrap: 'wrap',
            gap: 'var(--spacing-sm, 5px)',
            color: 'var(--SmartThemeFadedColor)',
            fontSize: '0.85rem',
        },
        ':is(.wi-content-editor-close)': {
            flex: '0 0 auto',
        },
        ':is(.wi-content-editor-panel textarea[name="content"])': {
            flex: '1 1 auto',
            width: '100%',
            minHeight: 0,
            maxHeight: 'none',
            resize: 'none',
        },
        ':is(.wi-content-editor-footer)': {
            paddingTop: 'var(--spacing-xs, 2px)',
        },
        [narrowScreen]: {
            ':is(.wi-content-editor-modal)': {
                padding: 'var(--spacing-sm, 5px)',
            },
            ':is(.wi-content-editor-panel)': {
                width: 'calc(100vw - 10px)',
                height: 'calc(100dvh - 10px)',
            },
        },
    },
    bottom: {
        ':is(.world_entry_form_horizontal[name="WIEntryBottomControls"])': {
            alignItems: 'center',
            gap: 'var(--spacing-sm, 5px)',
            marginTop: 'var(--spacing-sm, 5px)',
            padding: 'var(--spacing-xs, 2px) var(--spacing-sm, 5px)',
            borderTop: '1px solid color-mix(in oklch, var(--SmartThemeBorderColor), transparent 55%)',
        },
        ':is(.wi-enter-footer-text)': {
            flexDirection: 'row !important',
            flexWrap: 'wrap',
            gap: 'var(--spacing-md, 10px)',
            color: 'var(--SmartThemeFadedColor)',
        },
        ':is(.wi-enter-footer-text .checkbox)': {
            alignItems: 'center',
            minHeight: '24px',
            margin: 0,
        },
        ':is(.world_entry_form_horizontal)': {
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 'var(--spacing-md, 10px)',
            marginTop: 'var(--spacing-sm, 5px)',
            paddingTop: 'var(--spacing-sm, 5px)',
            borderTop: '1px solid var(--SmartThemeBorderColor)',
        },
        ':is(.world_entry_form_horizontal h5)': {
            margin: '0 0.75rem',
        },
        ':is(.wi-injection-controls)': {
            display: 'flex',
            flexDirection: 'row',
            gap: 'var(--spacing-md, 10px)',
            flexWrap: 'wrap',
            alignItems: 'flex-end',
        },
        ':is(.wi-injection-controls .world_entry_form_control)': {
            minWidth: '100px',
        },
    },
});
