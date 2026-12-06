import * as stylex from '@stylexjs/stylex';

const phone = '@media (max-width: 768px)';

/** Styles owned by the React debugger mount, including markup injected by its real runtime. */
export const regexDebuggerStyles = stylex.create({
    shell: {
        ':is(.regex-debugger-container)': { textAlign: 'start' },
        ':is(.regex-debugger-container) :is([hidden])': { display: 'none' },
    },
    headings: {
        ':is(.regex-debugger-container) :is(.regex-debugger-rules-list > h3, .regex-debugger-tester > h3)': { margin: '15px 0 10px' },
        ':is(.regex-debugger-container) :is(.regex-debugger-tester .results-header)': { position: 'relative', margin: '10px 0' },
        ':is(.regex-debugger-container) :is(.regex-debugger-tester .radio_group)': { textAlign: 'left' },
    },
    noRules: {
        ':is(.regex-debugger-container) :is(.regex-debugger-no-rules)': { padding: 10, textAlign: 'center', opacity: 0.8 },
        ':is(.regex-debugger-container) :is(.regex-debugger-no-rules .menu_button)': { marginInline: 'auto' },
    },
    resultHint: {
        ':is(.regex-debugger-container) :is(#regex_debugger_result_hint)': { color: 'var(--SmartThemeFadedColor)' },
    },
    rules: {
        ':is(.regex-debugger-container) :is(#regex_debugger_rules)': { margin: '10px 0', paddingLeft: 0 },
        ':is(.regex-debugger-container) :is(#regex_debugger_rules .sortable-list)': { paddingLeft: 0 },
        ':is(.regex-debugger-container) :is(.regex-debugger-rules-list)': { position: 'relative' },
        ':is(.regex-debugger-container) :is(.regex-debugger-rule)': {
            display: 'flex',
            alignItems: 'center',
            padding: '8px 10px',
            border: '1px solid var(--SmartThemeBorderColor)',
            borderRadius: 5,
            cursor: 'pointer',
            backgroundColor: 'var(--form-control-bg)',
            gap: 5,
            marginBottom: 5,
        },
        ':is(.regex-debugger-container) :is(.regex-debugger-rule:hover)': { filter: 'brightness(1.1)' },
        ':is(.regex-debugger-container) :is(.regex-debugger-rule .handle)': { cursor: 'grab', marginRight: 5 },
        ':is(.regex-debugger-container) :is(.regex-debugger-rule .rule-details)': {
            flexGrow: 1,
            textAlign: 'left',
            display: 'flex',
            alignItems: 'baseline',
            gap: 5,
            minWidth: { default: null, [phone]: 0 },
            flexWrap: { default: null, [phone]: 'wrap' },
            overflowWrap: { default: null, [phone]: 'anywhere' },
        },
        ':is(.regex-debugger-container) :is(.regex-debugger-rule .rule-name)': { fontWeight: 'bold' },
        ':is(.regex-debugger-container) :is(.regex-debugger-rule .rule-regex)': {
            fontSize: '0.8em',
            opacity: 0.8,
            fontFamily: 'var(--monoFontFamily)',
        },
        ':is(.regex-debugger-container) :is(.regex-debugger-rule .rule-scope)': {
            fontSize: '0.8em',
            padding: '2px 6px',
            borderRadius: 5,
            backgroundColor: 'var(--form-control-bg)',
            marginLeft: 'auto',
            marginRight: 10,
        },
        ':is(.regex-debugger-container) :is(.regex-debugger-rule .menu_button)': { margin: 0 },
    },
    listHeader: {
        ':is(.regex-debugger-container) :is(.regex-debugger-list-header)': { fontWeight: 'bold', padding: 10 },
    },
    testHeader: {
        ':is(.regex-debugger-container) :is(#regex_debugger_run_test_header)': {
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: { default: null, [phone]: 10 },
            flexWrap: { default: null, [phone]: 'wrap' },
        },
    },
    overlayActions: {
        ':is(.regex-debugger-container) :is(#regex_debugger_expand_steps, #regex_debugger_expand_final, #regex_debugger_save_order)': {
            position: 'absolute',
            top: 0,
            right: 0,
            margin: 0,
        },
    },
    input: {
        ':is(.regex-debugger-container) :is(#regex_debugger_raw_input)': {
            minHeight: '1.8em',
            fontSize: { default: null, [phone]: 'max(16px, var(--mainFontSize))' },
        },
    },
    steps: {
        ':is(.regex-debugger-container) :is(#regex_debugger_steps_output)': {
            minHeight: '2em',
            maxHeight: 300,
            overflowY: 'auto',
            border: '1px solid var(--SmartThemeBorderColor)',
            borderRadius: 5,
            padding: 5,
            backgroundColor: 'var(--form-control-bg)',
            fontFamily: 'var(--monoFontFamily)',
            fontSize: '0.9em',
        },
    },
    final: {
        ':is(.regex-debugger-container) :is(#regex_debugger_final_output)': {
            minHeight: '2em',
            maxHeight: 300,
            overflowY: 'auto',
            border: '1px solid var(--SmartThemeBorderColor)',
            borderRadius: 5,
            padding: 5,
            backgroundColor: 'var(--form-control-bg)',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
            textAlign: 'left',
        },
    },
    stepHeader: {
        ':is(.regex-debugger-container) :is(.step-header)': {
            marginTop: 10,
            marginBottom: 5,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
        },
    },
    stepOutput: {
        ':is(.regex-debugger-container) :is(.step-output)': {
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-all',
            padding: 5,
            backgroundColor: 'var(--form-control-bg)',
            borderRadius: 5,
            textAlign: 'left',
        },
    },
    stepMetrics: {
        ':is(.regex-debugger-container) :is(.step-metrics)': {
            fontSize: '0.8em',
            opacity: 0.8,
            fontWeight: 'normal',
            whiteSpace: 'nowrap',
            marginLeft: 10,
        },
    },
    summary: {
        ':is(.regex-debugger-container) :is(.regex-debugger-summary)': {
            padding: 8,
            marginBottom: 10,
            border: '1px solid var(--SmartThemeBorderColor)',
            backgroundColor: 'color-mix(in srgb, var(--SmartThemeBlurTintColor) 72%, var(--black70a) 28%)',
            borderRadius: 5,
            textAlign: 'center',
            fontSize: '0.9em',
        },
    },
    highlights: {
        ':is(.regex-debugger-container) :is(mark.green_hl)': { backgroundColor: 'var(--success-green)', color: 'var(--grey10)' },
        ':is(.regex-debugger-container) :is(mark.red_hl)': {
            backgroundColor: 'var(--ember-red)',
            color: 'var(--SmartThemeBodyColor)',
            textDecoration: 'line-through',
        },
    },
    renderMode: {
        ':is(.regex-debugger-container) :is(#regex_debugger_render_mode)': { paddingRight: 20, marginTop: 5 },
    },
});
