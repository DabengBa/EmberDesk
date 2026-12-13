import * as stylex from '@stylexjs/stylex';

/**
 * M2 character/tag/file-form styling contract.
 *
 * The selectors and ids below are still consumed by legacy scripts and
 * extension hooks. Their visual declarations now live here (StyleX) instead
 * of public/style.css, public/css/tags.css, public/css/file-form.css and
 * public/css/character-group-overlay.css so React can own the surface while
 * keeping browser workflows usable.
 *
 * Protected legacy selectors retained as contract markers for extensions:
 * .character_select, .bogus_folder_select, .character_selected,
 * .bulk_select_checkbox, .tags_inline, .ch_fav.
 */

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

export const characterEditorStyles = stylex.create({
    createBlock: {
        display: 'none',
        overflowY: 'auto',
        height: '100%',
    },
    panel: {
        gap: '10px',
    },
    form: {
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        overflowY: 'auto',
        padding: '0 2px',
        gap: '10px',
    },
    formHidden: {
        display: 'none',
    },
    identity: {
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr)',
        gridTemplateAreas: '"name" "media" "tags"',
        gap: '8px',
        alignItems: 'start',
        padding: '6px 0 9px',
        borderBottom: '1px solid color-mix(in srgb, var(--SmartThemeBorderColor) 72%, transparent)',
    },
    name: {
        gridArea: 'name',
        minWidth: 0,
        width: '100%',
    },
    nameInput: {
        marginBottom: 0,
        fontSize: 'calc(var(--mainFontSize) * 1.08)',
        fontWeight: 600,
        backgroundColor: 'color-mix(in srgb, var(--SmartThemeBlurTintColor) 50%, transparent)',
    },
    nameMeta: {
        marginBottom: 0,
        textAlign: 'left',
        fontSize: 'calc(var(--mainFontSize) * 0.88)',
        opacity: 0.72,
    },
    main: {
        minWidth: 0,
        display: 'contents',
    },
    hero: {
        gridArea: 'media',
        minWidth: 0,
        width: '100%',
        height: 'auto',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'flex-start',
        gap: '8px',
    },
    avatar: {
        width: 'min(9.5rem, 48%)',
        aspectRatio: '3 / 4',
        height: 'auto',
        margin: 0,
        borderRadius: '10px',
        background: 'color-mix(in srgb, var(--SmartThemeBlurTintColor) 24%, transparent)',
    },
    avatarImage: {
        width: '100%',
        height: '100%',
        objectFit: 'cover',
        borderRadius: 'inherit',
    },
    avatarUploadTrigger: {
        position: 'absolute',
        inset: 0,
        zIndex: 2,
        width: '100%',
        height: '100%',
        margin: 0,
        padding: 0,
        border: 0,
        opacity: 0,
        cursor: 'pointer',
        outline: { ':focus-visible': '2px solid var(--active)' },
        outlineOffset: { ':focus-visible': '1px' },
    },
    avatarControls: {
        height: 'auto',
        width: '100%',
        flexGrow: 1,
        flexFlow: 'column',
        justifyContent: 'flex-start',
        padding: 0,
        gap: '6px',
    },
    primaryActions: {
        display: 'flex',
        flexWrap: 'wrap',
        gap: '4px',
        alignItems: 'center',
        justifyContent: 'center',
        margin: 0,
    },
    primaryAction: {
        flex: '0 0 auto',
        margin: 0,
    },
    actionIcons: {
        display: 'flex',
        flex: '0 0 auto',
        gap: '4px',
        alignItems: 'center',
        justifyContent: 'center',
    },
    actionIcon: {
        minWidth: '2.15rem',
        aspectRatio: 1,
    },
    moreMenu: {
        display: 'block',
        flex: '1 1 9rem',
        maxWidth: '13rem',
        minWidth: '9rem',
        margin: 0,
    },
    moreSelect: {
        margin: 0,
    },
    tags: {
        gridArea: 'tags',
        minWidth: 0,
        display: 'flex',
        flexDirection: 'column',
        gap: '6px',
        paddingTop: '2px',
    },
    hiddenActions: {
        display: 'none',
    },
    editAction: {
        display: 'none',
    },
    section: {
        borderTop: '1px solid color-mix(in srgb, var(--SmartThemeBorderColor) 60%, transparent)',
        paddingTop: '8px',
        gap: '6px',
    },
    sectionHeader: {
        gap: '6px',
        alignItems: 'center',
    },
    sectionTextarea: {
        backgroundColor: 'color-mix(in srgb, var(--black30a) 50%, transparent)',
        borderColor: 'transparent',
        boxShadow: 'none',
        minHeight: '8.5rem',
        padding: '8px 10px',
    },
    description: {
        height: '17dvh',
        minHeight: '10rem',
    },
    firstMessage: {
        minHeight: '10rem',
    },
    tokenCounter: {
        marginBottom: 0,
        color: 'var(--SmartThemeBodyColor)',
        opacity: 0.72,
    },
    notes: {
        paddingLeft: 0,
        paddingRight: 0,
    },
    iconLabel: {
        display: 'none',
    },
    iconButton: {
        minWidth: '2rem',
        justifyContent: 'center',
        paddingLeft: '0.4rem',
        paddingRight: '0.4rem',
        gap: 0,
    },
    emptyNotes: {
        display: 'none',
    },
});

export const characterListStyles = stylex.create({
    rowShell: {
        display: 'flex',
        flexDirection: 'row',
        alignItems: 'center',
        padding: '5px',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'transparent',
        borderRadius: '10px',
        cursor: 'pointer',
        marginBottom: '1px',
        position: 'relative',
        gap: '8px',
        backgroundColor: { default: 'transparent', ':hover': 'var(--white30a)' },
    },
    uselessRow: {
        opacity: { default: 0.25, ':hover': 0.25 },
    },
    inlineAvatar: {
        width: 'var(--avatar-base-width)',
        height: 'var(--avatar-base-height)',
        flex: '0 0 auto',
        padding: 'unset',
        borderRadius: 'var(--avatar-base-border-radius-round)',
        fontSize: '20px',
    },
    inlineAvatarStrip: {
        display: 'flex',
        gap: '5px',
        flexWrap: 'wrap',
        overflow: 'hidden',
        maxHeight: 'calc(var(--avatar-base-height) + 2 * var(--avatar-base-border-radius))',
        ':is(.avatars_inline) .avatar': {
            flex: 'unset',
            margin: 'calc(var(--avatar-base-border-radius))',
        },
        ':is(.avatars_inline) .avatar:last-of-type': { marginRight: 'calc(var(--avatar-base-border-radius))' },
    },
    inlineAvatarImage: {
        width: 'var(--avatar-base-width)',
        height: 'var(--avatar-base-height)',
        objectFit: 'cover',
        objectPosition: 'center center',
        backgroundColor: 'var(--SmartThemeBlurTintColor)',
        borderRadius: 'var(--avatar-base-border-radius-round)',
        border: '1px solid var(--SmartThemeBorderColor)',
        boxShadow: '0 0 5px var(--black50a)',
    },
    inlineAvatarSmall: {
        height: 'calc(var(--avatar-base-height) * var(--inline-avatar-small-factor) + 2 * var(--avatar-base-border-radius))',
        ':is(.avatars_inline_small) .avatar': {
            width: 'calc(var(--avatar-base-width) * var(--inline-avatar-small-factor))',
            height: 'calc(var(--avatar-base-height) * var(--inline-avatar-small-factor))',
        },
        ':is(.avatars_inline_small) .avatar img': {
            width: 'calc(var(--avatar-base-width) * var(--inline-avatar-small-factor))',
            height: 'calc(var(--avatar-base-height) * var(--inline-avatar-small-factor))',
        },
    },
    bogusFolderAvatar: {
        justifyContent: 'center',
        backgroundColor: 'var(--SmartThemeBlurTintColor)',
        color: 'var(--SmartThemeBodyColor)',
        outlineStyle: 'solid',
        outlineWidth: '1px',
        outlineColor: 'var(--SmartThemeBorderColor)',
    },
    bogusFolderAvatarBlock: {
        ':is(.folder_closed)': { opacity: 0.25 },
    },
    nameBlock: {
        display: 'flex',
        alignItems: 'baseline',
        flexDirection: 'row',
        gap: '5px',
        marginBottom: 0,
    },
    namePlaceholder: {
        display: 'none',
    },
    avatarUrl: {
        fontStyle: 'italic',
    },
    rowContent: {
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        flexWrap: 'nowrap',
        gap: '2px',
        minWidth: 0,
    },
    rowContentGrid: {
        display: 'grid',
        gridTemplateRows: 'calc(var(--mainFontSize) * 1.33) calc(var(--mainFontSize) * 1.07) calc(var(--mainFontSize) * 1.33)',
        gridTemplateColumns: 'minmax(0, 1fr)',
        gap: 0,
    },
    name: {
        flex: '1 1 auto',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textWrap: 'nowrap',
        textOverflow: 'ellipsis',
        display: 'block',
    },
    additionalInfo: {
        textOverflow: 'ellipsis',
        overflow: 'hidden',
        textWrap: 'nowrap',
        maxWidth: '50%',
    },
    nameLastChild: {
        flex: '0 100000 auto',
        overflow: 'hidden',
        textWrap: 'nowrap',
        textOverflow: 'ellipsis',
    },
    row: {
        display: 'flex',
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: 'calc(var(--mainFontSize) * 3.7)',
        marginBottom: '2px',
        padding: '6px 7px',
        paddingBlock: '3px',
        gap: '9px',
        borderRadius: '5px',
        height: 'max-content',
        cursor: 'pointer',
        position: 'relative',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'transparent',
        transition: 'background-color var(--animation-duration-2x) ease-out, border-color var(--animation-duration-2x) ease-out',
        backgroundColor: {
            default: 'transparent',
            ':hover': 'color-mix(in srgb, var(--SmartThemeBodyColor) 7%, transparent)',
            ':focus-visible': 'color-mix(in srgb, var(--SmartThemeBodyColor) 7%, transparent)',
        },
        outline: {
            ':focus-visible': '2px solid var(--SmartThemeQuoteColor)',
        },
        outlineOffset: { ':focus-visible': '-2px' },
    },
    rowCell: {
        height: 'max-content',
    },
    virtualRow: {
        height: 'max-content',
    },
    rowActive: {
        backgroundColor: 'rgb(200 138 59 / 9%)',
        borderColor: 'transparent',
        boxShadow: 'inset 2px 0 #C88A3B',
    },
    rowSelected: {
        backgroundColor: 'color-mix(in srgb, var(--SmartThemeQuoteColor) 16%, transparent)',
        borderColor: 'color-mix(in srgb, var(--SmartThemeQuoteColor) 55%, transparent)',
    },
    rowSelectedCheck: {
        position: 'absolute',
        top: '6px',
        right: '6px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 'calc(var(--mainFontSize) * 1.1)',
        height: 'calc(var(--mainFontSize) * 1.1)',
        borderRadius: '50%',
        backgroundColor: 'var(--SmartThemeQuoteColor)',
        color: 'var(--SmartThemeBlurTintColor)',
        fontFamily: '"Font Awesome 7 Free"',
        fontSize: 'calc(var(--mainFontSize) * 0.7)',
        fontWeight: 900,
        content: '"\\f00c"',
    },
    rowSelectedName: {
        color: 'color-mix(in srgb, var(--SmartThemeBodyColor) 55%, var(--SmartThemeQuoteColor) 45%)',
    },
    overlaySelectedName: {
        color: 'var(--SmartThemeBodyColor)',
    },
    rowFavorite: {
        backgroundColor: 'color-mix(in srgb, var(--golden) 8%, transparent)',
    },
    rowFavoriteName: {
        color: 'var(--golden)',
    },
    rowAvatarFavorite: {
        outline: '2px solid var(--golden)',
    },
    rowAvatarActive: {
        outline: 'none',
    },
    rowAvatarInset: { flexShrink: 0, padding: '4px' },
    rowAvatarImage: { width: '24px', height: '36px', objectFit: 'cover', borderRadius: '5px' },
    favoriteIcon: {
        color: '#C88A3B',
        fontSize: 'calc(var(--mainFontSize) * 0.8)',
        flex: '0 0 auto',
        marginInlineStart: '4px',
    },
    rowNameContainer: {
        lineHeight: 'calc(var(--mainFontSize) * 1.33)',
        overflow: 'hidden',
    },
    rowName: {
        flex: '1 1 auto',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textWrap: 'nowrap',
        textOverflow: 'ellipsis',
        display: 'block',
        fontWeight: 600,
    },
    rowDescription: {
        color: 'color-mix(in srgb, var(--SmartThemeBodyColor) 72%, transparent)',
        lineHeight: 'calc(var(--mainFontSize) * 1.07)',
        fontSize: 'calc(var(--mainFontSize) * 0.85)',
        whiteSpace: 'nowrap',
        textOverflow: 'ellipsis',
        overflow: 'hidden',
        width: '100%',
    },
    rowTagContainer: {
        display: 'grid',
        gridTemplateRows: 'calc(var(--mainFontSize) * 1.33) calc(var(--mainFontSize) * 1.07) calc(var(--mainFontSize) * 1.33)',
        gridTemplateColumns: 'minmax(0, 1fr)',
        gap: 0,
    },
    rowInlineTags: {
        display: 'flex',
        flexWrap: 'nowrap',
        alignItems: 'center',
        margin: 0,
        gap: '0.2rem',
        maxHeight: 'none',
        whiteSpace: 'nowrap',
    },
    rowInlineTag: {
        display: 'inline-flex',
        flexShrink: 0,
        minWidth: 0,
        maxWidth: '100%',
        lineHeight: 'calc(var(--mainFontSize) * 1.07)',
    },
    rowAvatar: {
        flex: '0 0 auto',
    },
    avatarDiv: {
        display: 'flex',
        width: '100%',
        flexWrap: 'wrap',
        marginTop: 0,
        alignItems: 'center',
    },
    rowEmpty: {
        width: '100%',
        opacity: 0.5,
        margin: '0 auto 1px auto',
        padding: '5px',
    },
    rowEmptyBody: {
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        flexWrap: 'wrap',
        textAlign: 'center',
        justifyContent: 'center',
        alignItems: 'center',
    },
    rowEmptyMessage: {
        maxWidth: '42ch',
        margin: 0,
    },
    clearFilters: {
        width: 'auto',
        minHeight: 'calc(var(--mainFontSize) * 1.8)',
        paddingInline: '10px',
    },
    rowHidden: {
        cursor: 'default',
    },
    listScrollbar: {
        scrollbarWidth: 'thin',
        scrollbarColor: 'transparent transparent',
        [webkitScrollbar]: {
            width: '5px',
            backgroundColor: 'transparent',
        },
        [`${webkitScrollbar}-thumb`]: {
            backgroundColor: 'transparent',
            borderRadius: '999px',
        },
        [`${webkitScrollbar}-track`]: {
            backgroundColor: 'transparent',
        },
        ':is(:hover, :focus-within)::-webkit-scrollbar-thumb': {
            backgroundColor: 'rgb(255 244 230 / 14%)',
        },
        '::-webkit-scrollbar-thumb:active': {
            backgroundColor: 'rgb(255 244 230 / 14%)',
        },
    },

    entityBadge: {
        flex: '0 0 auto',
        alignSelf: 'baseline',
        maxWidth: '7ch',
        padding: '1px 4px',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'var(--SmartThemeBorderColor)',
        borderRadius: '5px',
        backgroundColor: 'color-mix(in srgb, var(--SmartThemeBlurTintColor) 70%, transparent)',
        color: 'var(--SmartThemeBodyColor)',
        fontSize: 'calc(var(--mainFontSize) * 0.62)',
        fontWeight: 700,
        lineHeight: 1.25,
        opacity: 0.75,
        textTransform: 'uppercase',
        textOverflow: 'ellipsis',
        overflow: 'hidden',
        whiteSpace: 'nowrap',
    },
    characterTypeBadge: {
        display: 'none',
    },
    version: {
        display: 'none',
    },
    versionVisible: {
        display: 'revert',
    },
    subLine: {
        position: 'absolute',
        right: 0,
        top: 'calc(var(--mainFontSize) + 2px)',
        fontSize: 'calc(var(--mainFontSize) * 0.6)',
        color: 'var(--grey7070a)',
    },
    backPlaceholder: {
        minHeight: 'calc(var(--mainFontSize) * 2)',
        width: 'var(--avatar-base-width)',
    },
});

export const tagStyles = stylex.create({
    tagControls: {
        display: 'flex',
        flexDirection: 'row',
        gap: '5px',
    },
    tagViewItem: {
        display: 'flex',
        alignItems: 'center',
        gap: '6px',
        marginBottom: '5px',
    },
    tagViewName: {
        flex: '1 1 auto',
        minWidth: 0,
    },
    tagViewCounter: {
        flex: 1,
        textAlign: 'right',
        whiteSpace: 'nowrap',
    },
    tagViewColorPicker: {
        position: 'relative',
        flex: '0 0 auto',
    },
    tagViewColorIcon: {
        position: 'absolute',
        width: '0.875rem',
        height: '0.875rem',
        minWidth: 0,
        bottom: 0,
        right: 0,
        opacity: 0.5,
    },
    tagDelete: {
        padding: '2px 4px',
        color: 'var(--SmartThemeBodyColor)',
    },
    tag: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '10px',
        width: 'fit-content',
        borderRadius: '5px',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'var(--form-control-border-color)',
        padding: '0.1rem 0.2rem',
        fontFamily: 'var(--mainFontFamily)',
        fontSize: 'calc(var(--mainFontSize) * 0.95)',
        textShadow: 'none',
        opacity: 0.6,
        cursor: 'pointer',
    },
    tagFilterHidden: {
        display: 'none',
    },
    tagAbsent: {
        textDecoration: 'line-through',
    },
    tagActionable: {
        aspectRatio: 1,
        minWidth: 'calc(var(--mainFontSize) * 2)',
    },
    tagPlaceholderExpander: {
        cursor: 'alias',
        border: 0,
    },
    tagListHint: {
        marginRight: '10px',
    },
    tagRemove: {
        cursor: 'pointer',
    },
    tags: {
        display: 'flex',
        flexWrap: 'wrap',
        gap: '0.2rem',
        margin: '5px 0',
    },
    tagsInline: {
        opacity: 0.75,
        maxHeight: '66%',
        overflow: 'hidden',
        flexBasis: '100%',
    },
    tagName: {
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
    },
    inlineTag: {
        fontSize: 'calc(var(--mainFontSize) * 0.85)',
        padding: '0 0.15rem',
    },
    rmTagControls: {
        display: 'flex',
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: '5px',
        maxHeight: '40dvh',
        overflowY: 'auto',
    },
    fixedTagControls: {
        margin: 0,
        padding: '0 5px 4px',
        gap: '3px',
    },
    tagFilterButton: {
        borderRadius: '5px',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'color-mix(in srgb, var(--SmartThemeBorderColor) 72%, transparent)',
        backgroundColor: 'color-mix(in srgb, var(--SmartThemeBlurTintColor) 72%, transparent)',
        color: 'var(--SmartThemeBodyColor)',
        opacity: 1,
        filter: 'none',
        cursor: 'pointer',
    },
    tagFilterButtonHover: {
        filter: 'brightness(1.15)',
    },
    tagFilterSelected: {
        borderColor: 'var(--SmartThemeEmColor)',
    },
    tagFilterFavorites: {
        color: 'var(--golden)',
    },
    tagFilterActionable: {
        cursor: 'pointer',
        opacity: 0.6,
        filter: 'brightness(0.8)',
    },
    tagFilterActionableHover: {
        opacity: 1,
        filter: 'none',
    },
    tagViewSquare: {
        aspectRatio: 1,
    },
    tagSelected: {
        opacity: 1,
        filter: 'none',
    },
    tagExcluded: {
        opacity: 1,
        filter: 'saturate(0.4)',
        borderColor: 'var(--fullred)',
    },
    tagAsFolder: {
        filter: 'brightness(0.75) saturate(0.75)',
    },
    tagIndicator: {
        textShadow: '0 0 3px var(--black70a)',
    },
    bogusDrilldown: {
        height: 'calc(var(--mainFontSize) * 2 - 2px)',
    },
    bogusNested: {
        marginLeft: '1em',
    },
    bogusBackAvatar: {
        display: 'none',
    },
});

export const fileFormStyles = stylex.create({
    attached: {
        display: 'flex',
        minWidth: '150px',
        maxWidth: 'calc(var(--sheldWidth) * 0.9)',
        gap: '10px',
        borderWidth: '2px',
        borderStyle: 'solid',
        borderColor: 'var(--white20a)',
        borderRadius: '10px',
    },
    fileContainer: {
        display: 'flex',
        gap: '15px',
        width: 'fit-content',
        maxWidth: '100%',
        borderWidth: '2px',
        borderStyle: 'solid',
        borderColor: 'var(--white20a)',
        borderRadius: '10px',
        padding: '5px',
    },
    messageWrapper: {
        display: 'flex',
        flexDirection: 'column',
        gap: '0.5em',
        paddingRight: 'var(--mes-right-spacing)',
    },
    messageWrapperEmpty: {
        display: 'none',
    },
    fileSize: {
        fontSize: '0.9em',
        color: 'var(--SmartThemeEmColor)',
    },
    fileName: {
        flex: 1,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
    },
    form: {
        display: 'flex',
        width: '100%',
    },
    modal: {
        width: '100%',
        height: '100%',
        overflowY: 'auto',
        display: 'flex',
        textAlign: 'left',
    },
    audioContainer: {
        display: 'flex',
        width: 'fit-content',
        minWidth: 'min(350px, 100%)',
        gap: '15px',
        borderWidth: '2px',
        borderStyle: 'solid',
        borderColor: 'var(--white20a)',
        borderRadius: '10px',
        padding: '5px',
    },
    audioControl: {
        background: 'none',
        border: 'none',
    },
    audioProgress: {
        height: '6px',
        backgroundColor: 'var(--form-control-bg)',
        borderRadius: '3px',
        cursor: 'pointer',
        overflow: 'hidden',
    },
    audioProgressFill: {
        height: '100%',
        backgroundColor: 'var(--SmartThemeEmColor)',
        transform: 'scaleX(0)',
        transformOrigin: 'left',
        transition: 'transform 0.1s linear',
        width: '100%',
    },
});

export const characterOverlayStyles = stylex.create({
    groupOverlay: {
        backgroundColor: 'rgba(170, 170, 170, 0.15)',
        transition: 'background var(--animation-duration-3x)',
    },
    groupOverlayBogusFolder: {
        cursor: 'default',
        filter: 'brightness(0.75)',
    },
    groupOverlayBulkCheckbox: {
        display: 'none',
    },
    groupOverlaySelectedName: {
        color: 'var(--SmartThemeBodyColor)',
    },
    contextMenu: {
        position: 'absolute',
        zIndex: 9998,
        backdropFilter: 'blur(var(--SmartThemeBlurStrength))',
        WebkitBackdropFilter: 'blur(var(--SmartThemeBlurStrength))',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'var(--SmartThemeBorderColor)',
        borderRadius: '5px',
        backgroundColor: 'color-mix(in srgb, var(--SmartThemeBlurTintColor) 90%, var(--black70a) 10%)',
        boxShadow: '0 4px 18px var(--black70a)',
        padding: '3px',
        minWidth: '120px',
    },
    contextMenuList: {
        listStyle: 'none',
        margin: 0,
        padding: 0,
    },
    contextMenuRow: {
        backgroundColor: {
            default: 'transparent',
            ':hover': 'var(--SmartThemeBotMesBlurTintColor)',
        },
    },
    contextMenuButton: {
        width: '100%',
        borderWidth: '1px',
        borderStyle: 'dotted',
        borderColor: 'transparent',
        color: 'var(--SmartThemeQuoteColor)',
        backgroundColor: 'transparent',
        textAlign: 'left',
        cursor: 'pointer',
    },
    contextMenuDelete: {
        color: 'var(--fullred)',
    },
    bulkButtonActive: {
        color: 'var(--golden)',
    },
    bulkShadow: {
        position: 'fixed',
        inset: 0,
        zIndex: 9998,
        height: '100dvh',
        backdropFilter: 'blur(var(--SmartThemeBlurStrength))',
        WebkitBackdropFilter: 'blur(var(--SmartThemeBlurStrength))',
        backgroundColor: 'var(--black30a)',
    },
    bulkPopup: {
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        overflowY: 'hidden',
        padding: '0 10px',
    },
    bulkBody: {
        width: '500px',
        maxWidth: '90dvw',
        position: 'absolute',
        zIndex: 9999,
        marginLeft: 'auto',
        marginRight: 'auto',
        left: 0,
        right: 0,
        top: '50%',
        transform: 'translateY(-50%)',
        textAlign: 'center',
        boxShadow: '0px 0px 14px var(--black70a)',
        border: '1px solid var(--SmartThemeBorderColor)',
        padding: '4px',
        backgroundColor: 'var(--SmartThemeBlurTintColor)',
        borderRadius: '10px',
        maxHeight: '90dvh',
        display: 'flex',
        flexDirection: 'column',
        overflowY: 'hidden',
        overflowX: 'hidden',
    },
    bulkAvatars: {
        maxHeight: '70vh',
    },
    bulkDanger: {
        backgroundColor: { default: 'var(--crimson70a)', ':hover': 'var(--crimson-hover)' },
        cursor: 'pointer',
    },
    bulkPopupButton: {
        width: 'unset',
        padding: '0.25em',
    },
});
