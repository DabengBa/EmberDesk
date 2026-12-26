import * as stylex from '@stylexjs/stylex';

const glass = 'rgba(22, 20, 18, 0.90)';
const solid = '#161412';
const edge = 'rgb(255 244 230 / 8%)';
const ink = 'rgb(234 228 220 / 90%)';


const phone = '@media (max-width: 768px)';

export const regexSettingsStyles = stylex.create({
    hidden: { display: 'none' },
    drawer: {
        ':is(#RegexPanel.openDrawer)': {
            borderWidth: '1px', borderStyle: 'solid', borderColor: edge,
            borderEndStartRadius: '10px', borderEndEndRadius: '10px',
            backgroundColor: { default: solid, '@supports (backdrop-filter: blur(16px))': glass },
            backdropFilter: 'blur(16px)',
            WebkitBackdropFilter: 'blur(16px)',
            boxShadow: '0 16px 40px rgb(0 0 0 / 55%)',
        },

    },
    panel: { padding: '10px 12px', color: ink, minWidth: 0 },
    toolbar: {
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px 12px',
        flexWrap: 'wrap', paddingBottom: '9px',
    },
    tabs: { width: 'auto', margin: 0 },
    tabOption: { flex: '0 0 auto', minHeight: { default: null, [phone]: '36px' } },
    toolsToolbar: { flexWrap: 'nowrap' },
    toolsTabs: { minWidth: 0 },
    toolsTabOption: { flexBasis: 'auto', minWidth: 0, whiteSpace: 'normal', overflowWrap: 'anywhere' },
    toolsActions: { minWidth: 0 },
    actions: { display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 },
    button: {
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '5px',
        padding: '3px 8px', minHeight: { default: '28px', [phone]: '36px' }, whiteSpace: 'nowrap', borderRadius: '5px',
        font: 'inherit', fontSize: '0.9em', color: ink,
        borderWidth: '1px', borderStyle: 'solid', borderColor: 'transparent',
        backgroundColor: { default: 'transparent', ':hover:not(:disabled)': edge },
        cursor: { default: 'pointer', ':disabled': 'default' },
        outlineOffset: '1px',
    },
    pressed: { backgroundColor: 'rgb(200 138 59 / 13%)', color: '#D5A161' },
    create: { backgroundColor: 'rgb(255 244 230 / 4%)', borderColor: edge, marginInlineEnd: '6px' },
    presetRow: {
        display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: '8px', rowGap: '4px',
        minHeight: '44px', borderTop: `1px solid ${edge}`, paddingBlock: '7px',
    },
    presetLabel: { flex: '0 0 auto', fontWeight: 600, whiteSpace: 'nowrap' },
    select: {
        flex: '1 1 80px', minWidth: 0, minHeight: '28px', padding: '3px 7px',
        color: ink, colorScheme: 'dark', font: 'inherit', backgroundColor: '#141312',
        borderWidth: '1px', borderStyle: 'solid', borderColor: edge, borderRadius: '5px',
        outline: { ':focus-visible': '1px solid var(--form-control-border-color-focus)' },
    },
    presetAction: {
        width: { default: '28px', [phone]: '36px' },
        minWidth: { default: '28px', [phone]: '36px' },
        height: { default: '28px', [phone]: '36px' },
        padding: 0,
    },
    danger: {
        color: { default: ink, ':hover:not(:disabled)': '#D07B70' },
        backgroundColor: { default: 'transparent', ':hover:not(:disabled)': 'rgb(208 123 112 / 10%)' },
    },
    group: { borderTop: `1px solid ${edge}`, paddingBlock: '5px' },
    groupHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', minHeight: '32px' },
    scopeLabel: { display: 'flex', alignItems: 'baseline', gap: '6px', minWidth: 0 },
    scopeName: { flex: '0 0 auto', whiteSpace: 'nowrap' },
    binding: { fontSize: '0.86em', color: 'rgb(234 228 220 / 46%)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
    rules: { display: 'flex', flexDirection: 'column', gap: '3px', ':not(:empty)': { paddingBlockStart: '4px' } },
    inactiveRules: { opacity: 0.55 },
});
