import * as stylex from '@stylexjs/stylex';

export const importConfirmStyles = stylex.create({
    dialog: { textAlign: 'start' },
    title: { marginBottom: '10px', fontSize: '1.05rem', fontWeight: 600, lineHeight: 1.3 },
    character: { color: 'var(--SmartThemeQuoteColor)', overflowWrap: 'anywhere' },
    list: { display: 'flex', flexDirection: 'column', gap: '2px' },
    item: {
        display: 'flex', alignItems: 'flex-start', gap: '8px', minWidth: 0,
        padding: '5px 6px', borderRadius: '5px', cursor: 'pointer',
        transition: 'background var(--animation-duration)',
        backgroundColor: { default: null, ':hover': 'var(--white10a)', ':focus-within': 'var(--white10a)' },
        borderTopWidth: { default: null, ':is(.import-opt-item + .import-opt-item)': '1px' },
        borderTopStyle: { default: null, ':is(.import-opt-item + .import-opt-item)': 'solid' },
        borderTopColor: { default: null, ':is(.import-opt-item + .import-opt-item)': 'color-mix(in srgb, var(--SmartThemeBorderColor) 45%, transparent)' },
    },
    checkbox: { flexShrink: 0, marginTop: '3px', accentColor: 'var(--SmartThemeQuoteColor)' },
    body: { display: 'flex', minWidth: 0, flexDirection: 'column', gap: '1px' },
    label: { fontSize: '0.9rem', fontWeight: 500, lineHeight: 1.3 },
    meta: { color: 'var(--SmartThemeEmColor)', fontSize: '0.8rem', lineHeight: 1.3, overflowWrap: 'anywhere' },
    chip: {
        display: 'inline-block', marginRight: '3px', padding: '0 4px',
        borderWidth: '1px', borderStyle: 'solid', borderColor: 'color-mix(in srgb, var(--SmartThemeBorderColor) 65%, transparent)',
        borderRadius: '3px', backgroundColor: 'color-mix(in srgb, var(--SmartThemeBlurTintColor) 56%, var(--black70a) 44%)',
        fontSize: '0.78rem', lineHeight: 1.5,
    },
    overwrite: { color: 'var(--warning)', fontWeight: 500 },
});
