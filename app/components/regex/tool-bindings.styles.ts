import * as stylex from '@stylexjs/stylex';

export const toolBindingStyles = stylex.create({
    toolbar: { display: 'flex', alignItems: 'center', gap: '12px' },
    forceControl: { display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, overflowWrap: 'anywhere', color: 'rgb(234 228 220 / 60%)' },
    add: { marginInlineEnd: 0, minWidth: 0, whiteSpace: 'normal', overflowWrap: 'anywhere', lineHeight: 1.2, textDecorationLine: 'none' },
    list: { display: 'grid', gap: '4px', borderBlockStart: '1px solid rgb(255 244 230 / 8%)', paddingBlockStart: '8px' },
    row: {
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px',
        minWidth: 0, minHeight: '36px', paddingInline: '8px',
        border: '1px solid rgb(255 244 230 / 8%)', borderRadius: '5px', backgroundColor: 'rgb(0 0 0 / 14%)',
    },
    name: { display: 'flex', alignItems: 'center', gap: '5px', minWidth: 0 },
    nameText: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
    emptySlot: {
        minHeight: '48px', width: '100%', boxSizing: 'border-box',
        borderStyle: 'dashed', borderColor: 'rgb(255 244 230 / 14%)',
        backgroundColor: { default: 'rgb(0 0 0 / 14%)', ':hover:not(:disabled)': 'rgb(255 244 230 / 5%)' },
        color: { default: 'rgb(234 228 220 / 60%)', ':hover:not(:disabled)': 'rgb(234 228 220 / 90%)' },
        textDecorationLine: 'none',
    },

    disabledName: { opacity: 0.55 },
});

export const toolBindingEditorStyles = stylex.create({
    editor: { display: 'grid', gap: '10px', minWidth: 0, paddingBlockEnd: '4px' },
    title: { margin: 0 },
    intro: { color: 'var(--SmartThemeBodyColor)', opacity: 0.72, lineHeight: 1.5 },
    field: { display: 'grid', gap: '4px', minWidth: 0 },
    control: {
        display: 'block',
        boxSizing: 'border-box',
        width: '100%',
        minWidth: 0,
        minHeight: '36px',
        padding: '7px 9px',
        appearance: 'none',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'var(--form-control-border-color)',
        borderRadius: '5px',
        backgroundColor: 'var(--form-control-bg)',
        color: 'var(--SmartThemeBodyColor)',
        fontFamily: 'inherit',
        fontSize: { default: 'inherit', '@media (max-width: 768px)': 'max(16px, 1em)' },
        lineHeight: 1.4,
        ':focus-visible': { outline: '2px solid var(--SmartThemeQuoteColor)', outlineOffset: '-2px' },
        ':is([aria-invalid="true"])': { borderColor: 'var(--clay-warning)' },
    },
    multiline: { resize: 'vertical' },
    code: { fontFamily: 'var(--monoFontFamily, monospace)' },
    error: { color: 'var(--clay-warning)' },
    options: { minWidth: 0, margin: 0, padding: 0, borderWidth: 0 },
    optionRow: { display: 'flex', flexWrap: 'wrap', columnGap: '16px', rowGap: '4px' },
    option: { display: 'flex', alignItems: 'center', gap: '6px', minHeight: '32px', cursor: 'pointer' },
    checkbox: { accentColor: 'var(--SmartThemeQuoteColor)', flexShrink: 0, margin: 0 },
});
