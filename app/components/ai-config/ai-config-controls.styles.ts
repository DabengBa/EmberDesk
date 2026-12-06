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
    section: { paddingBlock: '4px', width: '100%' },
    dividedSection: { borderTop: '1px solid var(--white20a)', paddingBlockStart: '8px', marginTop: '4px' },
    sectionHeader: {
        display: 'flex', alignItems: 'center', gap: '8px', margin: '12px 0 6px', width: '100%',
        '::after': { content: '""', flex: 1, height: '1px', backgroundColor: 'var(--SmartThemeBorderColor)', opacity: 0.5 },
    },
    sectionHeaderText: {
        fontSize: '0.75rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', opacity: 0.45, whiteSpace: 'nowrap',
    },
    rangePair: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '5px' },
    gridRange: { marginBottom: 0 },
    unitWrapper: {
        position: 'relative', display: 'flex', width: '100%',
        '::after': { content: 'attr(data-unit)', position: 'absolute', right: '8px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', opacity: 0.4, fontSize: '0.85em' },
    },
    unitInput: { flex: 1, paddingRight: '2em' },
    segmentedControl: {
        display: 'flex',
        gap: '2px',
        width: '100%',
        margin: '5px 0',
        padding: '3px',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'transparent',
        borderRadius: '8px',
        backgroundColor: 'var(--black30a)',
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
        borderRadius: '6px',
        backgroundColor: 'transparent',
        color: 'var(--SmartThemeBodyColor)',
        fontFamily: 'var(--mainFontFamily)',
        fontSize: 'calc(var(--mainFontSize) * 0.8)',
        fontWeight: 400,
        textAlign: 'center',
        lineHeight: 1.2,
        whiteSpace: 'nowrap',
        userSelect: 'none',
        cursor: 'pointer',
        opacity: 0.55,
        transition: {
            [motionOk]: 'background-color 0.12s ease, color 0.12s ease, opacity 0.12s ease',
        },
        ':hover': {
            backgroundColor: 'rgba(255, 255, 255, 0.08)',
            opacity: 0.85,
        },
        ':focus-within': {
            outlineWidth: '2px',
            outlineStyle: 'solid',
            outlineColor: 'var(--form-control-border-color-focus)',
            outlineOffset: '1px',
        },
    },
    segmentedOptionSelected: {
        backgroundColor: 'var(--SmartThemeQuoteColor)',
        color: 'var(--grey10)',
        fontWeight: 600,
        opacity: 1,
        boxShadow: '0 1px 4px rgba(0, 0, 0, 0.35)',
        ':hover': {
            backgroundColor: 'var(--SmartThemeQuoteColor)',
            opacity: 1,
        },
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
        width: '100%',
        cursor: 'pointer',
        userSelect: 'none',
    },
    switchInput: {
        position: 'absolute',
        width: 0,
        height: 0,
        margin: 0,
        padding: 0,
        border: 0,
        opacity: 0,
        pointerEvents: 'none',
        ':focus-visible': {
            outlineWidth: '2px',
            outlineStyle: 'solid',
            outlineColor: 'var(--form-control-border-color-focus)',
            outlineOffset: '2px',
        },
    },
    switchTrack: {
        position: 'relative',
        flex: '0 0 auto',
        width: '34px',
        height: '20px',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'var(--form-control-border-color)',
        borderRadius: '999px',
        backgroundColor: 'var(--form-control-bg)',
        transition: {
            [motionOk]: 'background-color 0.12s ease, border-color 0.12s ease',
        },
    },
    switchTrackFocused: {
        outlineWidth: '2px',
        outlineStyle: 'solid',
        outlineColor: 'var(--form-control-border-color-focus)',
        outlineOffset: '2px',
    },

    switchTrackChecked: {
        borderColor: 'var(--SmartThemeQuoteColor)',
        backgroundColor: 'var(--SmartThemeQuoteColor)',
    },
    switchThumb: {
        position: 'absolute',
        top: '50%',
        left: '2px',
        width: '14px',
        height: '14px',
        borderRadius: '50%',
        backgroundColor: 'var(--SmartThemeBodyColor)',
        opacity: 0.65,
        transform: 'translateY(-50%)',
        transition: {
            [motionOk]: 'left 0.12s ease, background-color 0.12s ease, opacity 0.12s ease',
        },
    },
    switchThumbChecked: {
        left: 'calc(100% - 16px)',
        backgroundColor: 'var(--grey10)',
        opacity: 1,
    },
});
