import * as stylex from '@stylexjs/stylex';

export const toolBindingStyles = stylex.create({
    toolbar: { display: 'flex', alignItems: 'center', gap: '12px' },
    forceControl: { display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, overflowWrap: 'anywhere', color: 'rgb(234 228 220 / 60%)' },
    add: { marginInlineEnd: 0, minWidth: 0, whiteSpace: 'normal', overflowWrap: 'anywhere', lineHeight: 1.2, textDecorationLine: 'none' },
    list: { borderBlockStart: '1px solid rgb(255 244 230 / 8%)', paddingBlockStart: '8px', width: '100%' },
    emptySlot: {
        minHeight: '48px', width: '100%', boxSizing: 'border-box',
        borderStyle: 'dashed', borderColor: 'rgb(255 244 230 / 14%)',
        backgroundColor: { default: 'rgb(0 0 0 / 14%)', ':hover:not(:disabled)': 'rgb(255 244 230 / 5%)' },
        color: { default: 'rgb(234 228 220 / 60%)', ':hover:not(:disabled)': 'rgb(234 228 220 / 90%)' },
        textDecorationLine: 'none',
    },
    toggleOn: { cursor: 'pointer' },
    toggleOff: { cursor: 'pointer', opacity: 0.5, filter: 'grayscale(0.5)' },
    hidden: { display: 'none' },
    disabledName: { opacity: 0.55 },
});
