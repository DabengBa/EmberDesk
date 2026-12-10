import * as stylex from '@stylexjs/stylex';

const motionOk = '@media (prefers-reduced-motion: no-preference)';


/**
 * Presentation owner for the native inputs in AiConfigPanel. The legacy
 * class hooks stay on the elements for runtime/debugging, but all visual
 * declarations live here.
 */
export const aiConfigControlStyles = stylex.create({
    promptTitleRow: {
        '::after': { order: 2 },
    },
    promptManager: { width: '100%', minWidth: 0 },
    section: { paddingBlock: '4px', width: '100%', borderRadius: '10px' },
    dividedSection: { borderTop: '1px solid #22201D', paddingBlockStart: '8px', marginTop: '4px' },
    sectionHeader: {
        display: 'flex', alignItems: 'center', gap: '8px', margin: '12px 0 6px', width: '100%',
        '::after': { content: '""', flex: 1, height: '1px', backgroundColor: 'var(--SmartThemeBorderColor)', opacity: 0.5 },
    },
    sectionHeaderText: {
        fontSize: '0.75rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.03em', opacity: 0.45, whiteSpace: 'nowrap',
    },
    rangePair: {
        display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '5px',
        ':is(.range-block-pair) input[type="number"]': { fontVariantNumeric: 'tabular-nums' },
    },
    gridRange: { marginBottom: 0 },
    checkRow: { display: 'flex', alignItems: 'center', gap: '6px' },
    advancedField: {
        display: 'grid',
        gap: '4px',
        minWidth: 0,
        marginBlockEnd: '8px',
    },
    fieldLabel: { fontSize: '0.85em', fontWeight: 500 },
    templateHeader: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '8px',
    },
    templateMarker: { marginInlineStart: '6px' },
    advancedInput: {
        boxSizing: 'border-box',
        width: '100%',
        minWidth: 0,
        minHeight: '30px',
        margin: 0,
        padding: '4px 8px',
        fontFamily: 'inherit',
        fontSize: '0.9em',
        ':disabled': { opacity: 0.55 },
    },
    templateInput: {
        minHeight: '4em',
        resize: 'vertical',
        lineHeight: 1.5,
    },
    unitWrapper: {
        position: 'relative', display: 'flex', width: '100%',
        '::after': { content: 'attr(data-unit)', position: 'absolute', right: '8px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', opacity: 0.4, fontSize: '0.85em' },
    },
    unitInput: { flex: 1, paddingRight: '2em', fontVariantNumeric: 'tabular-nums' },

    segmentedControl: {
        position: 'relative',
        isolation: 'isolate',
        display: 'flex',
        gap: '2px',
        width: '100%',
        margin: '5px 0',
        padding: '4px',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'rgb(255 244 230 / 8%)',
        borderRadius: '10px',
        backgroundColor: '#141312',
        boxShadow: 'inset 0 1px 2px rgb(0 0 0 / 40%), 0 1px 0 rgb(255 245 232 / 4%)',
        overflow: 'hidden',
        boxSizing: 'border-box',
    },
    segmentedOption: {
        flex: '1 1 0',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '5px 8px',
        borderWidth: 0,
        borderRadius: '5px',
        backgroundColor: 'transparent',
        color: 'rgb(234 228 220 / 60%)',
        fontFamily: 'var(--mainFontFamily)',
        fontSize: 'calc(var(--mainFontSize) * 0.8)',
        fontWeight: 400,
        textAlign: 'center',
        lineHeight: 1.2,
        whiteSpace: 'nowrap',
        userSelect: 'none',
        cursor: 'pointer',
        [motionOk]: {
            transition: 'transform 150ms cubic-bezier(.2, 0, 0, 1)',
            ':active': { transform: 'scale(.98)' },
        },
        ':hover': {
            backgroundColor: 'rgb(255 244 230 / 8%)',
            color: 'rgb(234 228 220 / 90%)',
        },
        ':is(:focus-visible, :has(:focus-visible))': {
            outlineWidth: '1px',
            outlineStyle: 'solid',
            outlineColor: '#c88a3b',
            outlineOffset: '0',
            boxShadow: '0 0 0 2px rgb(200 138 59 / 16%)',
        },
    },
    segmentedOptionSelected: {
        color: '#D5A161',
        fontWeight: 600,
    },
    segmentedRadio: {
        position: 'absolute',
        width: '1px',
        height: '1px',
        margin: '-1px',
        padding: 0,
        border: 0,
        overflow: 'hidden',
        clip: 'rect(0 0 0 0)',
        clipPath: 'inset(50%)',
        whiteSpace: 'nowrap',
    },
    featuresGrid: {
        display: 'grid',
        gridTemplateColumns: '1fr 1fr',
        gap: '6px 12px',
    },
    switchRow: {
        display: 'flex',
        flex: '1 1 auto',
        alignItems: 'center',
        gap: '8px',
        justifyContent: 'space-between',
        marginBottom: '10px',
        width: '100%',
        cursor: 'pointer',
        userSelect: 'none',
    },
    samplingRange: {
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr) 48px',
        gap: '4px 6px',
        alignItems: 'center',
        ':is(.range-block-range-and-counter) input[type="number"], :is(.range-block-range-and-counter) input[type="range"]': { fontVariantNumeric: 'tabular-nums' },
    },
    samplingSlider: {
        gridColumn: '1 / -1',
        width: '100%',
        margin: 0,
        fontVariantNumeric: 'tabular-nums',
    },
});
