import * as stylex from '@stylexjs/stylex';

/** Styling for the React regex settings drawer. */

export const regexSettingsStyles = stylex.create({
    buttons: {
        ':is(.regex_settings) :is(.menu_button)': {
            width: 'fit-content',
            display: 'flex',
            gap: 10,
            flexDirection: 'row',
        },
        ':is(.regex_settings) :is(.checkbox)': { alignItems: 'center' },
    },
    containers: {
        ':is(.regex_settings) :is(.regex-script-container)': { marginTop: 10, marginBottom: 10 },
        ':is(.regex_settings) :is(.regex-script-container:empty::after)': {
            content: 'attr(no-scripts-text)',
            fontSize: '0.95em',
            opacity: 0.7,
            display: 'block',
            textAlign: 'center',
        },
    },
    blocks: {
        ':is(.regex_settings) :is(#scoped_scripts_block, #preset_scripts_block)': {
            opacity: 1,
            transition: 'opacity var(--animation-duration-2x) ease-in-out',
        },
        ':is(.regex_settings) :is(#scoped_scripts_block:not(:has(#regex_scoped_toggle:checked)), #preset_scripts_block:not(:has(#regex_preset_toggle:checked)))': {
            opacity: 0.5,
        },
    },
    toggles: {
        ':is(.regex_settings) :is(input.enable_scoped)': { display: 'none !important' },
        ':is(.regex_settings) :is(.enable_scoped:checked ~ .regex-toggle-on, .enable_scoped:not(:checked) ~ .regex-toggle-off)': { display: 'block' },
        ':is(.regex_settings) :is(.enable_scoped:checked ~ .regex-toggle-off, .enable_scoped:not(:checked) ~ .regex-toggle-on)': { display: 'none' },
        ':is(.regex_settings) :is(.regex-toggle-off)': {
            cursor: 'pointer',
            opacity: 0.5,
            filter: 'grayscale(0.5)',
            transition: 'opacity var(--animation-duration-2x) ease-in-out',
        },
        ':is(.regex_settings) :is(.regex-toggle-off:hover)': { opacity: 1, filter: 'none' },
        ':is(.regex_settings) :is(.regex-toggle-on)': { cursor: 'pointer' },
        ':is(.regex_settings) :is(label[for="regex_bulk_edit"]:has(#regex_bulk_edit:checked))': { color: 'var(--golden)' },
        ':is(.regex_settings) :is(label[for="regex_bulk_edit"]:has(:focus-visible))': { outline: '2px solid var(--SmartThemeQuoteColor)', outlineOffset: 2 },
    },
});
