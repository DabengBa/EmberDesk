import * as stylex from '@stylexjs/stylex';

const phone = '@media (max-width: 768px)';

/** Editor styling owned by the React regex editor; validation/option styles remain in RegexEditor.tsx. */
export const regexEditorStyles = stylex.create({
    layout: {
        display: 'flex', flexDirection: 'column', gap: '12px', minWidth: 0,
        fontFamily: 'var(--mainFontFamily)', color: 'var(--SmartThemeBodyColor)',
        ':is(.regex_editor) .regex-editor-header': {
            display: 'flex', alignItems: 'center', gap: '8px', margin: 0, flexWrap: 'wrap',
        },
        ':is(.regex_editor) #regex_test_mode_toggle': { marginInlineStart: 'auto', flexShrink: 0 },
        ':is(.regex_editor) .regex-editor-fields': { display: 'grid', gridTemplateColumns: '1fr', gap: '12px', minWidth: 0 },
        ':is(.regex_editor) .title_restorable': { display: 'block', marginBottom: '6px', color: 'var(--chat-meta-color)' },
        ':is(.regex_editor) .regex-editor-depth': { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginTop: '6px' },
        ':is(.regex_editor) .regex-editor-depth small': { display: 'block', marginBottom: '4px', fontSize: '0.8em' },
        ':is(.regex_editor) .checkbox': { display: 'flex', alignItems: 'center', gap: '8px', minHeight: '28px', margin: 0, cursor: 'pointer' },
        ':is(.regex_editor) label:has(select)': { flexDirection: 'column', alignItems: 'stretch', marginTop: '6px' },
        ':is(.regex_editor) details': { marginTop: '6px', fontSize: '0.9em', color: 'var(--chat-meta-color)' },
        ':is(.regex_editor) summary': { cursor: 'pointer' },
    },
    fields: {
        ':is(.regex_editor) :is(input[type="text"], input[type="number"], textarea, select)': {
            boxSizing: 'border-box', width: '100%', minWidth: 0, margin: 0,
            padding: '8px 10px', borderRadius: '5px',
            borderWidth: '1px', borderStyle: 'solid', borderColor: 'var(--form-control-border-color)',
            backgroundColor: 'var(--form-control-bg)', color: 'var(--SmartThemeBodyColor)',
            fontFamily: 'inherit', fontSize: 'inherit', lineHeight: 1.5,
        },
        ':is(.regex_editor) :is(input[type="text"], input[type="number"], textarea)': { appearance: 'none' },
        ':is(.regex_editor) textarea': { display: 'block', resize: 'vertical', minHeight: '72px' },
        ':is(.regex_editor) :is(#find_regex, #regex_replace_string, #regex_trim_strings, #regex_test_input, #regex_test_output)': { fontFamily: 'var(--monoFontFamily, monospace)' },
        ':is(.regex_editor) :is(input, textarea, select):focus-visible': { outline: '2px solid var(--form-control-border-color-focus)', outlineOffset: '1px' },
        ':is(.regex_editor) input[type="checkbox"]': { width: '16px', height: '16px', margin: 0, flexShrink: 0, accentColor: 'var(--SmartThemeQuoteColor)' },
        ':is(.regex_editor) select': { colorScheme: 'dark' },
    },
    info: {
        ':is(.regex_editor) :is(#regex_info_block_wrapper)': { position: 'relative' },
        ':is(.regex_editor) :is(#regex_info_block)': { margin: '4px 0', padding: '5px 20px', fontSize: '0.9em' },
        ':is(.regex_editor) :is(#regex_info_block_wrapper:has(#regex_info_block:empty))': { display: 'none' },
        ':is(.regex_editor) :is(#regex_info_block_flags_hint)': {
            position: 'absolute',
            top: '50%',
            right: 10,
            transform: 'translateY(-50%)',
        },
    },
    testMode: {
        ':is(.regex_editor) :is(#regex_test_mode)': { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: '12px' },
        ':is(.regex_editor) :is(#regex_test_mode[hidden])': { display: 'none' },
        ':is(.regex_editor) :is(.checkbox)': { minHeight: { default: null, [phone]: 44 } },
        ':is(.regex_editor) :is(input[type="text"], textarea)': {
            fontSize: { default: null, [phone]: 'max(16px, var(--mainFontSize))' },
        },
    },
    validationError: { color: 'var(--clay-warning)', textAlign: 'start', marginTop: 5 },
    options: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))', gap: 20, textAlign: 'start' },
    optionGroup: { display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: 6, minWidth: 0, margin: 0, padding: 0, borderWidth: 0, borderStyle: 'none' },
    headings: {
        ':is(.regex_editor) :is(.regex-editor-options h4)': { margin: '0 0 6px', fontSize: '0.95em' },
        ':is(.regex_editor) .regex-editor-options': { borderTop: '1px solid var(--chat-message-border-subtle)', paddingTop: '16px' },
    },
    validation: {
        ':is(.regex_editor) :is(.regex-validation-error[hidden])': { display: 'none' },
    },
});
