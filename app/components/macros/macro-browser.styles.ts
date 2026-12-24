import * as stylex from '@stylexjs/stylex';

const NARROW = '@container macro-browser (max-width: 600px)';
const TOUCH_OR_NARROW = '@media (max-width: 600px), (pointer: coarse)';

/** Visual rules for the React-owned macro browser. Legacy class/state tokens
 * stay on the DOM as runtime and extension hooks. */
export const macroBrowserStyles = stylex.create({
    root: {
        display: 'flex',
        flexDirection: 'column',
        gap: '0.5em',
        minWidth: 0,
        containerName: 'macro-browser',
        containerType: 'inline-size',
    },
    containerHidden: {
        display: 'none',
    },
    emptyState: {
        padding: '1em',
        textAlign: 'start',
    },
    focusable: {
        ':focus-visible': {
            outline: '2px solid var(--interactable-outline-color)',
            outlineOffset: '2px',
        },
    },
    toolbar: {
        display: 'flex',
        gap: '1em',
        alignItems: 'center',
        flexWrap: 'wrap',
    },
    searchLabel: {
        flex: '1 1 auto',
        display: 'flex',
        gap: '0.5em',
        alignItems: 'center',
        minWidth: 'min(100%, 200px)',
        whiteSpace: 'normal',
    },
    searchInput: {
        flex: '1 1 auto',
        minWidth: '100px',
        [TOUCH_OR_NARROW]: {
            minHeight: '44px',
            minWidth: '44px',
            fontSize: 'max(16px, var(--mainFontSize))',
        },
    },
    sortButton: {
        flex: '0 0 auto',
        whiteSpace: 'nowrap',
        [TOUCH_OR_NARROW]: {
            minHeight: '44px',
            minWidth: '44px',
        },
    },
    sortButtonActive: {
        backgroundColor: 'color-mix(in srgb, var(--SmartThemeQuoteColor) 12%, var(--SmartThemeBlurTintColor))',
        borderColor: 'var(--SmartThemeQuoteColor)',
        // The global .menu_button.active rule uses a lower-specificity selector
        // than this StyleX class, so mirror its tinted background here.
        ':hover': {
            backgroundColor: 'color-mix(in srgb, var(--SmartThemeQuoteColor) 12%, var(--SmartThemeBlurTintColor))',
        },
    },
    container: {
        display: 'flex',
        gap: '1em',
        alignItems: 'flex-start',
        containerType: 'inline-size',
        [NARROW]: {
            flexDirection: 'column',
        },
    },
    listPanel: {
        flex: '1 1 60%',
        display: 'flex',
        flexDirection: 'column',
        gap: '2px',
        maxHeight: '60vh',
        overflowY: 'auto',
        [NARROW]: {
            width: '100%',
            flexBasis: 'auto',
            position: 'static',
            maxHeight: '35dvh',
        },
    },
    detailsPanel: {
        flex: '1 1 40%',
        minWidth: 0,
        overflowWrap: 'anywhere',
        position: 'sticky',
        top: 0,
        maxHeight: '60vh',
        overflowY: 'auto',
        backgroundColor: 'var(--SmartThemeBlurTintColor)',
        borderRadius: '10px',
        padding: '1em',
        [NARROW]: {
            width: '100%',
            flexBasis: 'auto',
            position: 'static',
            maxHeight: 'none',
        },
    },
    detailsPlaceholder: {
        color: 'var(--SmartThemeEmColor)',
        textAlign: 'start',
        padding: '1em',
    },
    categoryHeader: {
        fontWeight: 'bold',
        padding: '0.75em 0.5em 0.25em',
        marginTop: '0.5em',
        borderBottomWidth: '1px',
        borderBottomStyle: 'solid',
        borderBottomColor: 'var(--SmartThemeBorderColor)',
        borderRadius: '10px 10px 0 0',
        color: 'var(--SmartThemeQuoteColor)',
        position: 'sticky',
        top: 0,
        backgroundColor: 'var(--SmartThemeChatTintColor)',
        zIndex: 1,
        ':first-child': {
            marginTop: 0,
        },
    },
    categoryHeaderFiltered: {
        display: 'none',
    },
    item: {
        display: 'flex',
        alignItems: 'center',
        gap: '0.5em',
        padding: '0.5em',
        borderRadius: '4px',
        cursor: 'pointer',
        transition: 'background-color 0.15s',
        minWidth: 0,
        // Replace the inline native-button reset that this migration removes.
        backgroundColor: { default: 'transparent', ':hover': 'var(--form-control-bg)' },
        borderWidth: 0,
        borderStyle: 'none',
        color: 'inherit',
        textAlign: 'left',
        [TOUCH_OR_NARROW]: {
            minHeight: '44px',
            minWidth: '44px',
        },
        [NARROW]: {
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1fr) auto',
            textAlign: 'start',
        },
    },
    itemSelected: {
        backgroundColor: 'color-mix(in srgb, var(--SmartThemeQuoteColor) 12%, var(--SmartThemeBlurTintColor))',
        ':hover': {
            backgroundColor: 'color-mix(in srgb, var(--SmartThemeQuoteColor) 12%, var(--SmartThemeBlurTintColor))',
        },
        boxShadow: 'inset 0 0 0 1px var(--SmartThemeQuoteColor)',
        [NARROW]: {
            // Container-query rules outrank selected's plain background class.
            backgroundColor: 'color-mix(in srgb, var(--SmartThemeQuoteColor) 12%, var(--SmartThemeBlurTintColor))',
        },
    },
    itemFiltered: {
        display: 'none',
    },
    signature: {
        padding: '0.2em 0',
        fontFamily: 'var(--monoFontFamily)',
        fontSize: '0.9em',
        color: 'var(--SmartThemeQuoteColor)',
        flex: '0 1 auto',
        overflowWrap: 'anywhere',
        whiteSpace: 'normal',
        minWidth: '3em',
        [NARROW]: {
            gridColumn: '1',
            maxWidth: '100%',
        },
    },
    description: {
        flex: '1 1 0',
        opacity: 1,
        color: 'var(--SmartThemeEmColor)',
        fontSize: '0.9em',
        overflowWrap: 'anywhere',
        whiteSpace: 'normal',
        minWidth: 0,
        [NARROW]: {
            gridColumn: '1',
            maxWidth: '100%',
        },
    },
    descriptionSelected: {
        color: 'var(--SmartThemeBodyColor)',
    },
    source: {
        flex: '0 0 auto',
        fontSize: '0.8em',
        opacity: 0.7,
        [NARROW]: {
            gridColumn: '2',
            gridRow: '1',
        },
    },
    sourceExtensionThirdParty: {
        color: 'var(--SmartThemeQuoteColor)',
    },
    sourceExtensionCore: {
        color: 'var(--frost-blue)',
    },
    sourceCore: {
        ':not(.isExtension)': {
            color: 'var(--success-green)',
        },
    },
    detailHeader: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.5em', marginBottom: '0.75em' },
    detailSource: { fontSize: '1em', marginTop: '0.15em' },
    detailName: { fontFamily: 'var(--monoFontFamily)', fontSize: '1.1em', color: 'var(--SmartThemeQuoteColor)', backgroundColor: 'var(--form-control-bg)', padding: '0.15em 0.4em 0.3em', borderRadius: '4px', wordBreak: 'break-all', display: 'inline-block' },
    detailCategory: { display: 'inline-block', fontSize: '0.75em', padding: '0.2em 0.6em', borderRadius: '10px', backgroundColor: 'color-mix(in srgb, var(--SmartThemeQuoteColor) 50%, transparent)', color: 'var(--SmartThemeBodyColor)', marginBottom: '0.75em' },
    detailSection: { marginBottom: '1em' },
    detailLabel: { fontWeight: 'bold', fontSize: '0.85em', opacity: 0.8, marginBottom: '0.25em', textTransform: 'uppercase', letterSpacing: '0.05em' },
    detailText: { lineHeight: 1.4 },
    detailReturns: { display: 'flex', alignItems: 'baseline', gap: '0.5em', flexWrap: 'wrap' },
    detailArgs: { listStyleType: 'none', padding: 0, margin: 0 },
    detailArg: { padding: '0.4em 0', borderBottom: { default: '1px solid var(--black30a)', ':last-child': 'none' }, display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '0.5em' },
    detailArgName: { fontFamily: 'var(--monoFontFamily)', fontWeight: 'bold', color: 'var(--SmartThemeQuoteColor)' },
    detailType: { fontSize: '0.75em', padding: '0.1em 0.4em', borderRadius: '3px', backgroundColor: 'var(--form-control-bg)', color: 'var(--SmartThemeEmColor)' },
    detailRequired: { fontSize: '0.8em', color: 'var(--warning-color, #e8a97f)' },
    detailArgDescription: { flex: '1 1 100%', fontSize: '0.9em', opacity: 0.8 },
    detailSample: { fontSize: '0.85em', opacity: 0.6, fontStyle: 'italic' },
    detailListInfo: { fontSize: '0.85em', opacity: 0.8 },
    detailExamples: { listStyleType: 'disc', paddingLeft: '1.5em', margin: '0.25em 0' },
    detailExample: { padding: '0.2em 0' },
    detailExampleCode: { fontFamily: 'var(--monoFontFamily)', backgroundColor: 'var(--form-control-bg)', padding: '0.1em 0.3em', borderRadius: '3px' },
    detailAliasOf: { display: 'flex', alignItems: 'center', gap: '0.5em', margin: '0.5em 0', padding: '0.4em 0.6em', backgroundColor: 'color-mix(in srgb, var(--SmartThemeBlurTintColor) 72%, var(--black70a) 28%)', borderRadius: '4px', fontSize: '0.9em', opacity: 0.9 },
    detailAliasIcon: { transform: 'rotate(90deg)', fontSize: '0.85em', opacity: 0.7 },
    detailAliasCode: { fontFamily: 'var(--monoFontFamily)', backgroundColor: 'var(--form-control-bg)', padding: '0.1em 0.4em', borderRadius: '3px' },
    detailAliases: { listStyleType: 'none', padding: 0, margin: '0.25em 0', display: 'flex', flexWrap: 'wrap', gap: '0.5em' },
    detailAlias: { display: 'inline-flex', alignItems: 'center', gap: '0.3em' },
    detailAliasHidden: { opacity: 0.5 },
    detailAliasListCode: { fontFamily: 'var(--monoFontFamily)', backgroundColor: 'var(--form-control-bg)', padding: '0.2em 0.5em', borderRadius: '3px' },
    detailAliasCodeHidden: { textDecorationLine: 'line-through', textDecorationStyle: 'dashed' },
    detailHiddenBadge: { fontSize: '0.75em', opacity: 0.7, fontStyle: 'italic' },
    contents: { display: 'contents' },
});
