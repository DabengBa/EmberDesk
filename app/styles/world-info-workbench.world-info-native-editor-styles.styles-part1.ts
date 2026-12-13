import * as stylex from '@stylexjs/stylex';

const narrowScreen = '@media (max-width: 768px)';

const motionOk = '@media (prefers-reduced-motion: no-preference)';

const wiAccordionOpen = stylex.keyframes({
    from: { opacity: 0, maxHeight: 0 },
    to: { opacity: 1, maxHeight: '2000px' },
});

const wiAccordionClose = stylex.keyframes({
    from: { opacity: 1, maxHeight: '2000px' },
    to: { opacity: 0, maxHeight: 0 },
});

const wiCardExpand = stylex.keyframes({
    from: { opacity: 0, maxHeight: 0 },
    to: { opacity: 1, maxHeight: '5000px' },
});

const wiCardCollapse = stylex.keyframes({
    from: { opacity: 1, maxHeight: '5000px' },
    to: { opacity: 0, maxHeight: 0 },
});

export const worldInfoNativeEditorStylesPart1 = stylex.create({
    workbench: {
        ':is(.wi-workbench)': {
            display: 'flex',
            flexDirection: 'column',
            gap: 'var(--spacing-lg, 15px)',
        },
        ':is(.wi-workbench.wi-workbench-react-owned)': {
            minHeight: 0,
            flex: '1 1 auto',
        },
        ':is(.emberdesk-react-world-info-panel-host)': {
            display: 'flex',
            flexDirection: 'column',
            minHeight: 0,
            flex: '1 1 auto',
            width: '100%',
        },
        ':is(#wi-holder[data-world-info-visible-owner="react"]) > :is([data-legacy-world-info-hidden-by-react="true"])': {
            display: 'none !important',
        },
        ':is(#wi-holder > [data-legacy-world-info-hidden-by-react="true"])': {
            display: 'none !important',
        },
        ':is(#wi-holder[data-world-info-visible-owner="react"] #wiGlobalPanel [data-legacy-world-info-hidden-by-react="true"])': {
            display: 'none !important',
        },
        ':is(#wi-holder[data-world-info-visible-owner="react"] #wiGlobalPanel)': {
            paddingBottom: 0,
        },
    },
    entry: {
        ':is(.world_entry)': {
            transition: 'opacity var(--animation-duration-3x, 300ms) ease',
        },
        ':is(.world_entry_form)': {
            margin: 0,
        },
    },
    card: {
        ':is(.wi-card-entry)': {
            backgroundColor: 'rgba(20, 20, 20, 0.18)',
            border: 'none',
            borderRadius: 'var(--rounded-md, 5px)',
            padding: 0,
            transition: 'background-color 0.25s ease',
        },
        ':is(.wi-card-entry:hover)': {
            backgroundColor: 'rgba(30, 28, 25, 0.32)',
        },
        ':is(.wi-card-header)': {
            cursor: 'default',
            display: 'flex',
            alignItems: 'center',
            gap: 'var(--spacing-md, 10px)',
            minHeight: '36px',
            padding: 'var(--spacing-xs, 2px) var(--spacing-sm, 5px)',
            backgroundColor: 'transparent',
        },
        ':is(.wi-card-body-wrap)': {
            flex: 1,
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: '1px',
        },
        ':is(.wi-card-expand-button)': {
            width: '30px',
            height: '30px',
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'color-mix(in oklch, var(--SmartThemeFadedColor), transparent 20%)',
            borderRadius: 'var(--rounded-md, 5px)',
            cursor: 'pointer',
            transition: 'background-color 0.15s ease, color 0.15s ease, transform 0.15s ease',
        },
        ':is(.wi-card-expand-button:hover)': {
            backgroundColor: 'rgba(255, 255, 255, 0.04)',
            color: 'var(--SmartThemeBodyColor)',
        },
        ':is(.wi-card-expand-button:focus-visible), :is(.wi-card-active-toggle:focus-visible), :is(.wi-card-position-control:focus-visible), :is(.wi-card-title-input:focus-visible)': {
            outline: '1px solid var(--SmartThemeQuoteColor)',
            outlineOffset: '1px',
        },
        ':is(.wi-card-header.wi-card-expanded .wi-card-expand-button)': {
            transform: 'rotate(90deg)',
        },
        ':is(.wi-card-title-row)': {
            gap: 'var(--spacing-sm, 5px)',
            minHeight: '28px',
            flexWrap: 'nowrap',
        },
        ':is(.wi-card-title-field)': {
            flex: 1,
            minWidth: 0,
            position: 'relative',
        },
        ':is(.wi-card-title-input)': {
            width: '100%',
            resize: 'none',
            overflow: 'hidden',
            minHeight: '28px',
            background: 'var(--form-control-bg)',
            border: 'none',
            borderRadius: 'var(--rounded-md, 5px)',
            boxShadow: 'inset 0 0 0 1px var(--form-control-border-color)',
            padding: '4px 24px 4px var(--spacing-sm, 5px)',
            fontSize: '0.95rem',
            fontWeight: 600,
            lineHeight: '20px',
            color: 'var(--SmartThemeBodyColor)',
            cursor: 'text',
            transition: 'background-color 0.15s ease, box-shadow 0.15s ease',
        },
        ':is(.wi-card-title-edit)': {
            position: 'absolute',
            top: '50%',
            right: 'var(--spacing-sm, 5px)',
            transform: 'translateY(-50%)',
            fontSize: '0.72rem',
            color: 'var(--SmartThemeFadedColor)',
            opacity: 0.65,
            pointerEvents: 'none',
        },
        ':is(.wi-card-title-field:hover .wi-card-title-input)': {
            backgroundColor: 'var(--form-control-bg-focus)',
            boxShadow: 'inset 0 0 0 1px var(--form-control-border-color-focus)',
        },
        ':is(.wi-card-title-field:hover .wi-card-title-edit), :is(.wi-card-title-input:focus + .wi-card-title-edit)': {
            color: 'var(--SmartThemeBodyColor)',
            opacity: 0.9,
        },
        ':is(.wi-card-title-input:focus)': {
            backgroundColor: 'var(--form-control-bg-focus)',
            boxShadow: 'inset 0 0 0 1px var(--form-control-border-color-focus)',
        },
        ':is(.wi-card-position-control)': {
            minWidth: '78px',
            maxWidth: '90px',
            height: '28px',
            margin: 0,
            padding: '3px 4px',
            fontSize: '0.8rem',
            fontWeight: 600,
            lineHeight: '20px',
            color: 'color-mix(in oklch, var(--SmartThemeBodyColor), var(--SmartThemeFadedColor) 22%)',
            backgroundColor: 'rgba(255, 255, 255, 0.035)',
            border: 'none',
            borderRadius: 'var(--rounded-md, 5px)',
            flexShrink: 0,
            cursor: 'pointer',
            boxShadow: 'inset 0 0 0 1px color-mix(in oklch, var(--SmartThemeBorderColor), transparent 45%)',
        },
        ':is(.wi-card-position-control:hover)': {
            backgroundColor: 'rgba(255, 255, 255, 0.055)',
            boxShadow: 'inset 0 0 0 1px color-mix(in oklch, var(--SmartThemeQuoteColor), transparent 58%)',
        },
        [narrowScreen]: {
            ':is(.wi-card-title-row)': {
                flexWrap: 'wrap',
            },
            ':is(.wi-card-header)': {
                gap: 'var(--spacing-sm, 5px)',
            },
            ':is(.wi-card-position-control)': {
                fontSize: '0.7rem',
                minWidth: '72px',
            },
        },
    },
    toggle: {
        ':is(.wi-card-active-toggle)': {
            width: '42px',
            height: '28px',
            marginTop: 0,
            padding: 0,
            border: 'none',
            borderRadius: 'var(--rounded-md, 5px)',
            background: 'transparent',
            flexShrink: 0,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
        },
        ':is(.wi-card-active-toggle-track)': {
            width: '34px',
            height: '18px',
            borderRadius: '9px',
            backgroundColor: 'color-mix(in oklch, var(--SmartThemeFadedColor), transparent 55%)',
            boxShadow: 'inset 0 0 0 1px color-mix(in oklch, var(--SmartThemeBorderColor), transparent 35%)',
            position: 'relative',
            transition: 'background-color 0.18s ease, box-shadow 0.18s ease',
        },
        ':is(.wi-card-active-toggle-track::before)': {
            content: "''",
            position: 'absolute',
            inset: '5px auto auto 21px',
            width: '7px',
            height: '7px',
            borderRadius: 'var(--rounded-pill, 50%)',
            backgroundColor: 'rgba(255, 255, 255, 0.35)',
            opacity: 0,
            transition: 'opacity 0.18s ease',
        },
        ':is(.wi-card-active-toggle-knob)': {
            width: '14px',
            height: '14px',
            borderRadius: 'var(--rounded-pill, 50%)',
            backgroundColor: 'var(--SmartThemeBodyColor)',
            position: 'absolute',
            top: '2px',
            left: '2px',
            transition: 'transform 0.18s ease, background-color 0.18s ease',
        },
        ':is(.wi-card-active-toggle:hover .wi-card-active-toggle-track)': {
            boxShadow: 'inset 0 0 0 1px color-mix(in oklch, var(--SmartThemeBodyColor), transparent 30%)',
        },
        ':is(.wi-card-active-toggle.wi-status-enabled .wi-card-active-toggle-track)': {
            backgroundColor: 'color-mix(in oklch, var(--success-green, #58B600), transparent 38%)',
        },
        ':is(.wi-card-active-toggle.wi-status-enabled .wi-card-active-toggle-knob)': {
            transform: 'translateX(16px)',
            backgroundColor: 'color-mix(in oklch, var(--SmartThemeBodyColor), var(--SmartThemeBlurTintColor) 8%)',
        },
        ':is(.wi-card-active-toggle.wi-status-enabled .wi-card-active-toggle-track::before)': {
            opacity: 1,
        },
        ':is(.wi-card-active-toggle.wi-status-disabled .wi-card-active-toggle-track)': {
            backgroundColor: 'color-mix(in oklch, var(--SmartThemeFadedColor), transparent 65%)',
            opacity: 0.5,
        },
    },
    accordion: {
        ':is(.inline-drawer-content)': {
            paddingTop: 'var(--spacing-sm, 5px)',
        },
        ':is(.inline-drawer-content .world_entry_edit)': {
            display: 'contents',
        },
        ':is(.wi-accordion)': {
            border: 'none',
            borderTop: '1px solid color-mix(in oklch, var(--SmartThemeBorderColor), transparent 48%)',
            borderRadius: 0,
            marginBottom: 0,
            overflow: 'visible',
        },
        ':is(.wi-accordion-header)': {
            display: 'flex',
            alignItems: 'center',
            gap: 'var(--spacing-sm, 5px)',
            minHeight: '30px',
            padding: 'var(--spacing-xs, 2px) var(--spacing-sm, 5px)',
            fontSize: '0.85rem',
            fontWeight: 600,
            color: 'color-mix(in oklch, var(--SmartThemeBodyColor), var(--SmartThemeFadedColor) 24%)',
            textTransform: 'uppercase',
            letterSpacing: 0,
            cursor: 'pointer',
            userSelect: 'none',
            transition: 'background-color 0.15s ease',
        },
        ':is(.wi-accordion-header:hover)': {
            backgroundColor: 'rgba(255, 255, 255, 0.04)',
        },
        ':is(.wi-accordion-header::before)': {
            content: "'\\f054'",
            fontFamily: "'Font Awesome 7 Free'",
            fontWeight: 900,
            fontSize: '0.65rem',
            transition: 'transform 0.2s ease',
            width: '1.1em',
            textAlign: 'center',
            flexShrink: 0,
            color: 'var(--SmartThemeFadedColor)',
        },
        ':is(.wi-accordion[data-state="open"] > .wi-accordion-header::before), :is(.wi-accordion[data-default="open"]:not([data-state]) > .wi-accordion-header::before)': {
            transform: 'rotate(90deg)',
        },
        ':is(.wi-accordion-content)': {
            display: 'none',
            padding: 'var(--spacing-xs, 2px) var(--spacing-sm, 5px) var(--spacing-sm, 5px) calc(var(--spacing-md, 10px) + 0.7em)',
        },
        ':is(.wi-accordion[data-state="open"] > .wi-accordion-content), :is(.wi-accordion[data-default="open"]:not([data-state]) > .wi-accordion-content)': {
            display: 'block',
        },
        ':is(.wi-accordion:not([data-state]) > .wi-accordion-content)': {
            display: 'none',
        },
        [motionOk]: {
            ':is(.wi-accordion-content)': {
                animationName: wiAccordionClose,
                animationDuration: '200ms',
                animationTimingFunction: 'ease-out',
                animationFillMode: 'forwards',
            },
            ':is(.wi-accordion[data-state="open"] > .wi-accordion-content), :is(.wi-accordion[data-default="open"]:not([data-state]) > .wi-accordion-content)': {
                animationName: wiAccordionOpen,
                animationDuration: '200ms',
                animationTimingFunction: 'ease-out',
                animationFillMode: 'forwards',
            },
            ':is(.inline-drawer-content.wi-card-expanding)': {
                animationName: wiCardExpand,
                animationDuration: '200ms',
                animationTimingFunction: 'ease-out',
                animationFillMode: 'forwards',
            },
            ':is(.inline-drawer-content.wi-card-collapsing)': {
                animationName: wiCardCollapse,
                animationDuration: '200ms',
                animationTimingFunction: 'ease-out',
                animationFillMode: 'forwards',
            },
        },
        [narrowScreen]: {
            ':is(.wi-accordion-content)': {
                padding: 'var(--spacing-xs, 2px) var(--spacing-sm, 5px) var(--spacing-sm, 5px)',
            },
        },
    },
    actions: {
        ':is(.wi-card-actions)': {
            gap: 'var(--spacing-sm, 5px)',
            marginLeft: 'auto',
        },
        ':is(.wi-card-actions .menu_button)': {
            width: '28px',
            height: '28px',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            opacity: 0.72,
            backgroundColor: 'rgba(255, 255, 255, 0.035)',
            borderRadius: 'var(--rounded-md, 5px)',
            transition: 'opacity 0.25s ease, transform 0.15s ease, background-color 0.15s ease',
        },
        ':is(.wi-card-actions .menu_button:hover)': {
            opacity: 1,
            transform: 'translateY(-1px)',
            backgroundColor: 'rgba(255, 255, 255, 0.065)',
        },
        ':is(.wi-card-actions .delete_entry_button:hover)': {
            color: 'var(--ember-red, #CC0000)',
        },
        ':is(.disabledWIEntry)': {
            opacity: 0.35,
            filter: 'grayscale(1)',
        },
        ':is(.disabledWIEntry:not(input):hover)': {
            opacity: 0.7,
            filter: 'grayscale(0.3)',
        },
        ':is(.wi-card-title-row select[name="entryStateSelector"])': {
            width: 'auto',
            height: '28px',
            minWidth: '32px',
            padding: '3px 4px',
            fontSize: '0.9rem',
            lineHeight: '20px',
            background: 'transparent',
            border: 'none',
            cursor: 'pointer',
        },
        ':is(.wi-card-checkbox)': {
            width: '16px',
            height: '16px',
            cursor: 'pointer',
            flexShrink: 0,
        },
        ':is(.wi-card-selected)': {
            borderColor: 'var(--SmartThemeQuoteColor) !important',
            boxShadow: '0 0 0 1px color-mix(in oklch, var(--SmartThemeQuoteColor), transparent 50%)',
        },
    },
});
