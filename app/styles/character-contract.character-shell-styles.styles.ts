import * as stylex from '@stylexjs/stylex';

const narrowScreen = '@media screen and (max-width: 600px)';

const legacyDynamicViewportFallback = '@supports not (height: 1dvh)';

const webkitScrollbar = '::-webkit-scrollbar';

export const characterShellStyles = stylex.create({
    /*
     * #character_popup shell contract. Inline `style.display` remains the
     * show/hide authority used by public/script.js, but the initial hidden
     * state and geometry/appearance are React-owned here. Keep the legacy
     * classes on the host for extension selectors.
     */
    popupShell: {
        display: 'none',
        backgroundColor: 'var(--SmartThemeBlurTintColor)',
        backdropFilter: 'blur(calc(var(--SmartThemeBlurStrength) * 2))',
        WebkitBackdropFilter: 'blur(calc(var(--SmartThemeBlurStrength) * 2))',

        minWidth: '100px',
        maxWidth: 'var(--sheldWidth)',
        height: 'calc(100dvh - 84px)',
        minHeight: 'calc(100dvh - 84px)',
        maxHeight: 'calc(100dvh - 84px)',
        [legacyDynamicViewportFallback]: {
            height: 'calc(100vh - 84px)',
            minHeight: 'calc(100vh - 84px)',
            maxHeight: 'calc(100vh - 84px)',
        },
        position: 'absolute',
        zIndex: 4001,
        marginLeft: 'auto',
        marginRight: 'auto',
        left: 0,
        right: 0,
        top: 'var(--topBarBlockSize)',
        boxShadow: '0 0 20px var(--black70a)',
        padding: '10px',
        border: '1px solid var(--SmartThemeBorderColor)',
        borderRadius: '0 0 10px 10px',
        overflowY: 'auto',
    },
    headerTabs: {
        display: 'flex', alignItems: 'center', gap: '5px', overflow: 'hidden', width: '100%',
    },
    pinAndTabs: {
        display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '10px',
    },
    libraryTitle: { flex: 1, whiteSpace: 'nowrap' },
    selectedCharacter: {
        position: 'relative', display: 'flex', alignItems: 'center', gap: '4px', minWidth: 0, overflow: 'hidden',
        visibility: { ':has(> h2:empty):has(> span[hidden])': 'hidden', ':has(> h2 > span):has(> span[hidden])': 'hidden' },
        opacity: { default: 0.65, ':hover': 1 }, padding: '1px',
    },
    selectedCharacterAction: {
        position: 'absolute', inset: 0, background: 'transparent', border: 0, padding: 0, cursor: 'pointer',
        outlineOffset: { ':focus-visible': '-2px' },
    },
    selectedCharacterHeading: {
        cursor: 'pointer', textOverflow: 'ellipsis', overflow: 'hidden', textAlign: 'left',
        whiteSpace: 'nowrap', margin: 0, fontSize: 'calc(var(--mainFontSize) * 1.25)',
        display: { ':empty': 'none' },
        ':is(#right-nav-panel:has(#rm_characters_block:not([style*="display: none"])) h2)': {
            fontSize: 0,
            '::before': { content: '"↗"', fontSize: 'var(--mainFontSize)' },
        },
    },
    charactersBlock: {
        display: 'flex',
        overflowY: 'hidden',
        flexDirection: 'column',
        height: '100%',
        minHeight: 0,
    },
    /* The toolbar is React-owned; the ancestor still carries legacy id/class hooks. */
    toolbarBackground: {
        ':is(#rm_characters_block:has(.emberdesk-react-character-library-toolbar))': {
            background: 'transparent',
        },
    },
    rightNavHost: {
        display: 'flex',
        flexDirection: 'column',
        flex: 1,
        minHeight: 0,
    },
    authoringPanelHost: {
        flex: '1 1 100%',
        minWidth: 0,
        maxWidth: '100%',
        alignSelf: 'stretch',
        margin: '0 4px 10px',
    },
    buttonsContainer: {
        display: 'contents',
    },
    authoringPanelDrawer: {
        ':is(#right-nav-panel.openDrawer:has([data-react-authoring-owner]))': {
            '@media screen and (max-width: 800px)': {
                width: '100dvw',
                maxHeight: '100dvh',
                left: 0,
                right: 0,
                zIndex: 4002,
                background:
                    'linear-gradient(color-mix(in srgb, var(--SmartThemeBlurTintColor) 96%, transparent), color-mix(in srgb, var(--SmartThemeBlurTintColor) 96%, transparent)), color-mix(in srgb, black 94%, var(--SmartThemeBodyColor) 6%)',
            },
        },
    },
    charListFixedTop: {
        flexShrink: 0,
        zIndex: 3,
        padding: '5px 6px 7px',
        borderBottom: '1px solid color-mix(in srgb, var(--SmartThemeBorderColor) 52%, transparent)',
        backgroundColor: '#1A1816',
    },
    buttonBar: {
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr) auto',
        gridTemplateAreas: {
            default: '"create sort" "view bulk"',
            [narrowScreen]: '"create" "sort" "view" "bulk"',
        },
        gap: '5px',
        alignItems: 'center',
    },
    toolGroup: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '5px',
        minWidth: 0,
    },
    createGroup: {
        gridArea: 'create',
        flexWrap: 'nowrap',
        overflowX: 'auto',
        scrollbarWidth: 'none',
    },
    sortGroup: {
        gridArea: 'sort',
        justifySelf: 'end',
        minWidth: 'min(100%, calc(var(--mainFontSize) * 9))',
        [narrowScreen]: {
            justifySelf: 'stretch',
        },
    },
    viewGroup: {
        gridArea: 'view',
        flexWrap: 'nowrap',
    },
    bulkGroup: {
        gridArea: 'bulk',
        justifySelf: 'end',
        flexWrap: 'nowrap',
        [narrowScreen]: {
            justifySelf: 'stretch',
        },
    },
    sortLabel: {
        flex: '0 0 auto',
        color: 'var(--SmartThemeEmColor)',
        fontSize: 'calc(var(--mainFontSize) * 0.78)',
        fontWeight: 600,
        lineHeight: 1,
    },
    actionLabel: {
        fontFamily: 'var(--mainFontFamily)',
        fontSize: 'calc(var(--mainFontSize) * 0.72)',
        fontWeight: 600,
        lineHeight: 1,
        letterSpacing: 0,
        whiteSpace: 'nowrap',
        textOverflow: 'unset',
        maxWidth: 'unset',
    },
    toolbarAction: {
        width: 'auto',
        whiteSpace: 'nowrap',
        [narrowScreen]: {
            flex: '1 1 auto',
        },
    },
    sortSelect: {
        flexBasis: 'auto',
    },
    bulkSelectionHint: {
        alignItems: 'center',
        minHeight: 'calc(var(--mainFontSize) * 1.7)',
        padding: '3px 2px',
        color: 'var(--SmartThemeBodyColor)',
        fontSize: 'calc(var(--mainFontSize) * 0.72)',
        lineHeight: 1.1,
        whiteSpace: 'nowrap',
    },
    bulkSelectedCount: {
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        minWidth: 'calc(var(--mainFontSize) * 4.8)',
        minHeight: 'calc(var(--mainFontSize) * 1.7)',
        margin: 0,
        padding: '3px 6px',
        color: 'var(--SmartThemeEmColor)',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'var(--SmartThemeBorderColor)',
        borderRadius: '5px',
        fontSize: 'calc(var(--mainFontSize) * 0.78)',
        fontWeight: 600,
        lineHeight: 1,
        whiteSpace: 'nowrap',
        fontVariantNumeric: 'tabular-nums',
    },
    searchForm: {
        display: 'flex',
        flexDirection: 'row',
        alignItems: 'stretch',
        columnGap: '5px',
    },
    searchSort: {
        flex: 1,
        minWidth: '75px',
        alignSelf: 'stretch',
        margin: 0,
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'var(--SmartThemeBorderColor)',
        borderRadius: '5px',
        backgroundColor: 'var(--SmartThemeBlurTintColor)',
        color: 'var(--SmartThemeBodyColor)',
        fontSize: 'calc(var(--mainFontSize) * 0.9)',
    },
    searchBar: {
        flex: 1,
        marginBottom: 0,
    },
    searchButton: {
        fontSize: '1.1em',
        margin: '0 2px',
    },
    searchStatus: {
        flex: '0 0 auto',
        marginTop: '4px',
        color: 'var(--SmartThemeEmColor)',
        fontSize: 'calc(var(--mainFontSize) * 0.8)',
    },
    tagControls: {
        display: 'flex',
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: '5px',
        minWidth: 0,
    },
    bogusDrilldown: {
        height: 'calc(var(--mainFontSize) * 2 - 2px)',
    },
    list: {
        overflowY: 'auto',
        flex: '1 1 0',
        display: 'flex',
        minHeight: 0,
        padding: '6px 6px 14px',
        scrollbarGutter: 'stable',
        scrollbarWidth: 'thin',
        [webkitScrollbar]: {
            width: '8px',
        },
    },
    temporaryChatStatus: {
        display: { default: 'inline-flex', ':is([hidden])': 'none' },
        width: 'fit-content',
        whiteSpace: 'nowrap',
        padding: '1px 6px',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'var(--SmartThemeBorderColor)',
        borderRadius: '5px',
        color: 'var(--SmartThemeEmColor)',
        fontSize: 'calc(var(--mainFontSize) * 0.78)',
        fontWeight: 600,
        lineHeight: 1.2,
        opacity: 1,
        visibility: 'visible',
    },
});
