import * as stylex from '@stylexjs/stylex';

const phone = '@media (max-width: 768px)';

/** Editor styling owned by the React regex editor; validation/option styles remain in RegexEditor.tsx. */
export const regexEditorStyles = stylex.create({
    info: {
        ':is(.regex_editor) :is(#regex_info_block_wrapper)': { position: 'relative' },
        ':is(.regex_editor) :is(#regex_info_block)': { margin: '10px 0', padding: '5px 20px', fontSize: '0.9em' },
        ':is(.regex_editor) :is(#regex_info_block_wrapper:has(#regex_info_block:empty))': { display: 'none' },
        ':is(.regex_editor) :is(#regex_info_block_flags_hint)': {
            position: 'absolute',
            top: '50%',
            right: 10,
            transform: 'translateY(-50%)',
        },
    },
    testMode: {
        ':is(.regex_editor) :is(#regex_test_mode)': { flexDirection: { default: null, [phone]: 'column' } },
        ':is(.regex_editor) :is(.checkbox)': { minHeight: { default: null, [phone]: 44 } },
        ':is(.regex_editor) :is(input[type="text"], textarea)': {
            fontSize: { default: null, [phone]: 'max(16px, var(--mainFontSize))' },
        },
    },
    headings: {
        ':is(.regex_editor) :is(.regex-editor-options h4)': { margin: '10px 0 5px' },
    },
    validation: {
        ':is(.regex_editor) :is(.regex-validation-error[hidden])': { display: 'none' },
    },
});
