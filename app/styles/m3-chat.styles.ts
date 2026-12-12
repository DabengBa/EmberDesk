import * as stylex from '@stylexjs/stylex';

/**
 * M3 ownership for the React-rendered main chat surface. Legacy class names
 * and DOM contracts (including `#chat`, `.mes[mesid]`, `.mes_text`, media
 * hooks and `ed-frontend-frame`) remain in the markup for scripts, frames and
 * E2E selectors; compiled class names supply the migration visuals.
 */

const NARROW = '@media screen and (max-width: 768px)';
const MOBILE = '@media screen and (max-width: 1000px)';
const REDUCED_MOTION = '@media (prefers-reduced-motion: reduce)';
const MOTION_OK = '@media (prefers-reduced-motion: no-preference)';
const EDGE_MASK = '20px';
const edgeMaskReveal = 'linear-gradient(black, black)';
const edgeMaskTop = `linear-gradient(transparent, black ${EDGE_MASK}, black)`;
const edgeMaskBottom = `linear-gradient(black, black calc(100% - ${EDGE_MASK}), transparent)`;
const edgeMaskBoth = `linear-gradient(transparent, black ${EDGE_MASK}, black calc(100% - ${EDGE_MASK}), transparent)`;

const chatScrollEdgeMask = {
    maskImage: edgeMaskReveal,
    WebkitMaskImage: edgeMaskReveal,
    '@supports (animation-timeline: scroll(self))': {
        animationName: 'var(--chat-edge-mask-name)',
        animationTimeline: 'scroll(self)',
        animationFillMode: 'both',
        animationTimingFunction: 'step-end',
    },
};


const chatEdgeMaskFade = stylex.keyframes({
    from: { maskImage: edgeMaskBottom, WebkitMaskImage: edgeMaskBottom },
    '0.01%': { maskImage: edgeMaskBoth, WebkitMaskImage: edgeMaskBoth },
    to: { maskImage: edgeMaskTop, WebkitMaskImage: edgeMaskTop },
});

const generationStatusEnter = stylex.keyframes({
    from: { transform: 'translateY(3px)' },
    to: { transform: 'translateY(0)' },
});

const generationStatusSpin = stylex.keyframes({
    from: { transform: 'rotate(0deg)' },
    to: { transform: 'rotate(360deg)' },
});

export const m3ChatStyles = stylex.create({
    bulkCheckbox: {
        flex: '0 0 auto',
        width: '13px',
        height: '13px',
    },
    virtualSpacer: {
        width: '100%',
        flex: '0 0 auto',
        pointerEvents: 'none',
        margin: 0,
        padding: 0,
        borderWidth: 0,
    },
    chat: {
        '--chat-edge-mask': EDGE_MASK,
        '--chat-edge-mask-name': chatEdgeMaskFade,
        borderColor: 'var(--chat-workspace-border)',
        borderStyle: 'solid',
        borderWidth: '1px 1px 0',
        borderStartStartRadius: '10px',
        borderStartEndRadius: '10px',
        borderEndStartRadius: 0,
        borderEndEndRadius: 0,
        backgroundColor: 'var(--chat-workspace-bg)',
        maxHeight: 'calc(100vh - calc(var(--topBarBlockSize) + var(--bottomFormBlockSize)))',
        overflowX: 'hidden',
        overflowY: 'scroll',
        paddingBlock: '12px',
        paddingInline: '16px',
        display: 'flex',
        bottom: '10px',
        backdropFilter: 'blur(var(--SmartThemeBlurStrength))',
        WebkitBackdropFilter: 'blur(var(--SmartThemeBlurStrength))',
        flexDirection: 'column',
        zIndex: 30,
        flexGrow: 1,
        gap: '2px',
        scrollbarGutter: 'stable',

        ...chatScrollEdgeMask,
        [REDUCED_MOTION]: { scrollBehavior: 'auto' },
        [NARROW]: {
            paddingBlock: '5px',
            paddingInline: '5px',
            borderStartStartRadius: '8px',
            borderStartEndRadius: '8px',
        },
    },
    mobileChatLayout: {
        [MOBILE]: {
            alignItems: 'start',
            alignContent: 'start',
        },
    },
    chatFollowing: {
        overflowAnchor: 'none',
    },
    replyActions: {
        position: 'relative',
        zIndex: 31,
    },
    showNewReply: {
        position: 'absolute',
        insetInlineStart: '50%',
        bottom: '8px',
        transform: 'translateX(-50%)',
        gap: '0.5em',
        whiteSpace: 'nowrap',
        minHeight: '44px',
        paddingInline: '12px',
        backgroundColor: 'var(--chat-workspace-bg)',
    },
    showMore: {
        textAlign: 'center',
        marginBlock: '10px',
        marginInline: 'auto',
        fontWeight: 500,
        order: -1,
        cursor: 'pointer',
        paddingBlock: '0.5em',
        paddingInline: '1em',
        backgroundColor: 'var(--SmartThemeBlurTintColor)',
        width: 'fit-content',
        borderRadius: '10px',
        outlineWidth: '1px',
        outlineStyle: 'solid',
        outlineColor: 'var(--SmartThemeBorderColor)',
        transition: 'filter var(--animation-duration-2x) ease-in-out',
        ':hover': { filter: 'brightness(1.25)' },
    },
    pipelineCard: {
        ':is(.mes_text) [data-pipeline-card]': {
            display: 'block',
            marginBlockStart: '8px',
            marginBlockEnd: 0,
            marginInline: 0,
            paddingBlock: '8px',
            paddingInline: '10px',
            borderLeftWidth: '2px',
            borderLeftStyle: 'solid',
            borderLeftColor: 'var(--SmartThemeBorderColor)',
            borderRadius: '0 6px 6px 0',
            backgroundColor: 'var(--chat-system-bubble-bg, rgba(255, 255, 255, 0.02))',
            textAlign: 'left',
        },
    },
    pipelineHidden: {
        display: 'none',
    },
    row: {
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        paddingBlock: '14px',
        paddingInline: '5px',
        marginBlockStart: 0,
        width: '100%',
        color: 'var(--SmartThemeBodyColor)',
        position: 'relative',
        borderRadius: '10px',
        borderWidth: 0,
        transition: 'background-color var(--animation-duration-2x) ease-out, border-color var(--animation-duration-2x) ease-out',
        ':is(:hover, :focus-within):not(.selected)': { backgroundColor: 'var(--chat-message-hover-bg)' },
        [NARROW]: {
            paddingBlock: '5px',
            paddingInline: 0,
            gap: '5px',
            borderWidth: '2px',
            borderStyle: 'solid',
            borderColor: 'var(--SmartThemeBorderColor)',
        },
    },
    rowCompact: {
        paddingBlockEnd: '5px',
    },
    bubbleRow: {
        ':is(body.bubblechat #chat .mes)': {
            paddingBlock: '10px',
            paddingInline: '10px',
            borderRadius: '10px',
            backgroundColor: 'var(--SmartThemeBotMesBlurTintColor)',
            marginBottom: '5px',
            borderWidth: '1px',
            borderStyle: 'solid',
            borderColor: 'var(--SmartThemeBorderColor)',
        },
    },
    bubbleUserRow: {
        ':is(body.bubblechat #chat .mes[is_user="true"])': {
            backgroundColor: 'var(--SmartThemeUserMesBlurTintColor)',
        },
    },
    documentRow: {
        ':is(body.documentstyle #chat .mes:not(.last_mes))': {
            padding: '5px 10px 0px 10px',
        },
    },
    documentLastRow: {
        ':is(body.documentstyle #chat .last_mes)': {
            paddingTop: 0,
        },
    },
    rowSelected: {
        backgroundColor: 'color-mix(in oklch, var(--SmartThemeQuoteColor) 20%, transparent)',
    },
    rowSmallSystem: {
        padding: '5px',
        fontSize: 'calc(var(--mainFontSize) * 0.9)',
        textAlign: 'center',
    },
    avatarColumn: {
        flex: '0 0 calc(var(--avatar-base-width) + 4px)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '2px',
        [NARROW]: {
            flexBasis: 'calc(var(--avatar-base-width) * 0.82)',
            minWidth: 'calc(var(--avatar-base-width) * 0.82)',
            minHeight: 'calc(var(--avatar-base-height) * 0.82)',
        },
        ':is(.last_mes .mesAvatarWrapper)': {
            [NARROW]: { paddingBottom: 'calc(var(--avatar-base-height) * 0.5)' },
        },
    },
    documentHiddenAvatar: {
        ':is(body.documentstyle #chat .mes .mesAvatarWrapper)': { display: 'none !important' },
    },
    avatarColumnLast: {
        paddingBottom: 'var(--avatar-base-height)',
    },
    avatar: {
        width: 'var(--avatar-base-width)',
        height: 'var(--avatar-base-height)',
        cursor: 'pointer',
        opacity: 0.92,
        transition: 'opacity var(--animation-duration-2x) ease-out, filter var(--animation-duration-2x) ease-out',
        [NARROW]: {
            width: 'calc(var(--avatar-base-width) * 0.82)',
            height: 'calc(var(--avatar-base-height) * 0.82)',
        },
    },
    avatarImage: {
        width: '100%',
        height: '100%',
        objectFit: 'cover',
        borderRadius: '50%',
    },
    timer: {
        cursor: 'default',
        opacity: 0.7,
        fontSize: 'calc(var(--mainFontSize) * 0.9)',
        fontWeight: 600,
        textAlign: 'center',
    },
    block: {
        paddingBlockStart: { default: 0, [NARROW]: '5px' },
        paddingBlockEnd: { default: 0, [NARROW]: '5px' },
        paddingInline: { default: '10px', [NARROW]: '5px' },
        borderWidth: 0,
        borderRadius: '10px',
        width: 'min(100%, 110ch)',
        overflow: 'hidden',
        minWidth: 0,
        flex: '0 1 auto',
        [NARROW]: { borderWidth: '2px' },
    },
    documentBlock: {
        ':is(body.documentstyle #chat .mes .mes_block)': { marginRight: '30px' },
    },
    userBubble: { backgroundColor: '#22201D' },
    botBubble: { backgroundColor: '#1A1816' },
    systemBubble: {
        backgroundColor: 'var(--chat-system-bubble-bg)',
        borderStyle: 'dashed',
    },
    nameRow: {
        display: 'flex',
        maxWidth: '100%',
        minHeight: '22px',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '8px',
        minWidth: 0,
        // Anchor for the open action menu: the button strip itself is only as wide
        // as its buttons, so anchoring there let the menu spill past the clipped
        // chat column on narrow screens and lose pointer hit-testing.
        position: 'relative',
        color: 'var(--chat-meta-color)',
        fontWeight: 'bolder',
        [NARROW]: { flexWrap: 'wrap' },
    },
    documentNameRow: {
        ':is(body.documentstyle #chat .mes_block .ch_name)': { minHeight: 'unset' },
    },
    name: {
        color: '#EAE4DC',
        opacity: 0.9,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
    },

    documentHiddenName: {
        ':is(body.documentstyle #chat .mes .mes_block .ch_name .name_text)': { display: 'none !important' },
    },
    userName: {
        color: '#EAE4DC',
    },
    botName: {
        color: '#EAE4DC',
    },
    systemName: {
        color: '#EAE4DC',
    },
    timestamp: {
        flex: '0 1 auto',
        color: '#EAE4DC',
        fontWeight: 400,
        fontSize: 'calc(var(--mainFontSize) * 0.7)',
        opacity: 0.6,
        fontVariantNumeric: 'tabular-nums',
        whiteSpace: 'nowrap',
        [NARROW]: { whiteSpace: 'normal' },
    },
    quoteContent: {
        ':is(.mes_text) q': { color: '#D6A36B' },

        ':is(.mes_text) blockquote': {
            color: '#C88A3B',
            borderLeftColor: '#C88A3B',
        },
        ':is(.mes_text) blockquote blockquote': {
            color: '#C88A3B',
            borderLeftColor: '#C88A3B',
        },
    },
    documentHiddenTimestamp: {
        ':is(body.documentstyle #chat .mes .mes_block .ch_name .timestamp)': { display: 'none !important' },
    },
    timestampToggle: {
        ':is(body.no-timestamps .timestamp)': { display: 'none !important' },
    },
    text: {
        fontWeight: 400,
        lineHeight: 1.75,
        textAlign: 'left',
        maxWidth: 'min(110ch, 100%)',
        overflowWrap: 'anywhere',
        textShadow: '0px 0px calc(var(--shadowWidth) * 1px) var(--SmartThemeShadowColor)',
        textWrap: 'pretty',
        paddingBlock: '4px',
        paddingInlineStart: 0,
        paddingInlineEnd: 'var(--mes-right-spacing)',
        [NARROW]: {
            paddingInlineEnd: '10px',
            maxWidth: '100%',
        },
    },
    documentText: {
        ':is(body.documentstyle #chat .mes .mes_text)': {
            padding: '0',
            marginLeft: '20px',
        },
        ':is(body.documentstyle #chat .last_mes .mes_text)': {
            marginLeft: '20px',
            minHeight: '70px',
        },
        ':is(body.documentstyle #chat .last_mes:has(.del_checkbox[style*="display: block"]) .mes_text)': {
            marginLeft: '0px',
        },
        ':is(body.documentstyle #chat .last_mes:has(.del_checkbox[style*="display: grid"]) .mes_text)': {
            marginLeft: '0px',
        },
    },
    // The class belongs to the React message body; sanitized descendants retain data hooks.
    toolInvocationCards: {
        ':is(.mes_text) [data-tool-invocations]': { textAlign: 'left' },
        ':is(.mes_text) [data-tool-invocations] > summary': { cursor: 'pointer', opacity: 0.8, fontSize: '0.9em' },
        ':is(.mes_text) [data-tool-invocation]': {
            borderWidth: '1px', borderStyle: 'solid', borderColor: 'var(--SmartThemeBorderColor)', borderRadius: '8px',
            padding: '6px 10px', margin: '4px 0', fontSize: '0.95em',
        },
        ':is(.mes_text) [data-tool-invocation-name]': { fontWeight: 600, opacity: 0.75, marginBottom: '2px' },
        ':is(.mes_text) [data-tool-invocation-key]': { fontSize: '0.85em', opacity: 0.6, marginTop: '4px' },
        ':is(.mes_text) [data-tool-invocation-text]': { whiteSpace: 'pre-wrap', maxHeight: '6em', overflowY: 'auto' },
        ':is(.mes_text) [data-tool-invocation-error]': { borderColor: 'var(--SmartThemeBorderColor)' },
        ':is(.mes_text) [data-tool-invocation-error] [data-tool-invocation-result]': {
            color: 'var(--SmartThemeQuoteColor)', fontFamily: 'var(--monoFontFamily, monospace)',
            fontSize: '0.85em', marginTop: '4px',
        },
        ':is(.mes_text) [data-tool-invocations-raw]': { marginTop: '4px', opacity: 0.8 },
    },
    assistantNote: {
        ':is(div[data-type="assistant_note"]:has(.assistant_note_export))': {
            display: 'flex',
            flexDirection: 'row',
            flexWrap: 'nowrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '5px',
        },
        ':is(div[data-type="assistant_note"]:has(.assistant_note_export) > div)': {
            flex: 1,
            textAlign: 'left',
        },
    },
    textInlineMedia: {
        display: 'none',
    },
    reasoning: {
        display: 'block',
        fontWeight: 400,
        lineHeight: 1.8,
        maxWidth: '100%',
        overflowWrap: 'anywhere',
        textShadow: '0px 0px calc(var(--shadowWidth) * 1px) var(--SmartThemeShadowColor)',
        textWrap: 'pretty',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'color-mix(in srgb, var(--reasoning-body-color) 18%, var(--SmartThemeBorderColor) 82%)',
        borderRadius: '5px',
        paddingBlock: '7px',
        paddingInline: '10px',
        marginBlock: '4px 0.5em',
        overflowY: 'auto',
        backgroundColor: 'color-mix(in oklch, var(--reasoning-body-color) 6%, var(--SmartThemeBlurTintColor))',
        color: 'hsl(from var(--reasoning-body-color) h calc(s * var(--reasoning-saturation)) l)',
    },
    reasoningDetails: {
        marginInlineEnd: 'var(--mes-right-spacing)',
    },
    reasoningSummary: {
        listStyle: 'none',
        marginInlineEnd: 'calc(var(--mes-right-spacing) * -1)',
    },
    reasoningHeaderBlock: {
        flexGrow: 1,
    },
    reasoningHeader: {
        cursor: 'pointer',
        position: 'relative',
        userSelect: 'none',
        marginBlock: '4px',
        paddingBlock: '5px',
        paddingInline: '12px',
        paddingInlineEnd: 'calc(0.7em + 14px)',
        borderRadius: '5px',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'color-mix(in srgb, var(--reasoning-body-color) 14%, var(--SmartThemeBorderColor) 86%)',
        backgroundColor: 'color-mix(in srgb, var(--SmartThemeBlurTintColor) 82%, var(--reasoning-body-color) 18%)',
        fontSize: 'calc(var(--mainFontSize) * 0.9)',
    },
    reasoningArrow: {
        position: 'absolute',
        top: '50%',
        insetInlineEnd: '7px',
        transform: 'translateY(-50%)',
        fontSize: 'calc(var(--mainFontSize) * 0.7)',
        width: 'calc(var(--mainFontSize) * 0.7)',
        height: 'calc(var(--mainFontSize) * 0.7)',
    },
    bias: {
        display: 'block',
        fontSize: 'calc(var(--mainFontSize) - 0.1rem)',
        fontWeight: 500,
        color: 'var(--SmartThemeQuoteColor)',
    },
    mediaWrapper: {
        display: 'flex',
        flexDirection: 'row',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '0.5em',
        paddingInlineEnd: 'var(--mes-right-spacing)',
    },
    mediaWrapperEmpty: {
        display: 'none',
    },
    fileWrapper: {
        marginBlockStart: '0.5em',
    },
    mediaGallery: { display: 'none' },
    mediaList: { display: 'none' },
    mediaGalleryVisible: { display: 'flex' },
    mediaListVisible: { display: 'flex' },
    imgContainer: {
        display: 'flex',
        maxWidth: '100%',
        position: 'relative',
        width: 'fit-content',
        transition: 'opacity var(--animation-duration)',
        borderRadius: '5px',
        overflow: 'hidden',
    },
    videoContainer: {
        display: 'none',
        maxWidth: '100%',
        position: 'relative',
        width: 'fit-content',
        transition: 'opacity var(--animation-duration)',
        borderRadius: '5px',
        overflow: 'hidden',
    },
    videoContainerActive: { display: 'flex' },
    img: {
        maxWidth: '100%',
        maxHeight: '40vh',
        imageRendering: '-webkit-optimize-contrast',
        cursor: 'pointer',
    },
    imgError: {
        visibility: 'hidden',
        minHeight: '100px',
        minWidth: '120px',
    },
    video: {
        maxWidth: '100%',
        maxHeight: '400px',
        backgroundColor: 'var(--greyCAIbg)',
    },
    mediaControls: {
        position: 'absolute',
        insetBlockStart: 0,
        insetInlineStart: 0,
        width: '100%',
        display: 'flex',
        opacity: 0,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '10px',
        zIndex: 1,
        transition: 'opacity var(--animation-duration) ease-in-out',
        background: 'linear-gradient(rgba(0, 0, 0, 0.8), transparent)',
    },
    swipeControls: {
        insetBlockStart: 'unset',
        insetBlockEnd: 0,
        background: 'linear-gradient(transparent, rgba(0, 0, 0, 0.8))',
    },
    imageContainerVisible: { display: 'flex' },
    videoSwipePassThrough: { pointerEvents: 'none' },
    videoSwipeButton: { pointerEvents: 'auto' },
    mediaControlButton: {
        filter: 'brightness(90%)',
        textShadow: '1px 1px var(--SmartThemeShadowColor) !important',
        padding: '1px',
        height: '1.25em',
        width: '1.25em',
        '::before': {
            position: 'relative',
            top: '0.6125em',
        },
        ':hover': { filter: 'brightness(150%)' },
    },
    imageControlsVisible: {
        ':is(:hover, :focus-within, :has(.mes_img.error)) .mes_img_swipes': { opacity: 1 },
        ':is(:hover, :focus-within, :has(.mes_img.error)) .mes_img_controls': { opacity: 1 },
    },
    videoControlsVisible: {
        ':is(:hover, :focus-within) .mes_video_controls': { opacity: 1 },
        ':is(:hover, :focus-within, :has(.mes_video.error)) .mes_img_swipes': { opacity: 1 },
    },
    errorControls: {
        ':is(.mes_img_controls, .mes_img_swipes)': { background: 'none' },
    },
    captionHidden: {
        ':is(body:not(.caption) &)': { display: 'none' },
    },
    swipeCounter: {
        fontWeight: 600,
        filter: 'drop-shadow(2px 4px 6px black)',
        cursor: 'default',
    },
    enlargedHolder: {
        minHeight: '120px',
        ':has(.zoomed)': { overflow: 'auto' },
    },
    enlarged: {
        objectFit: 'contain',
        maxWidth: '100%',
        height: '100%',
        cursor: 'zoom-in',
    },
    enlargedZoomed: {
        objectFit: 'cover',
        width: 'auto',
        height: 'auto',
        cursor: 'zoom-out',
    },
    mediaPreviewToolbar: {
        position: 'absolute',
        insetBlockStart: '10px',
        insetInlineStart: '10px',
        zIndex: 2,
    },
    mediaPreviewToolbarButton: {
        minWidth: '44px',
        minHeight: '44px',
        backgroundColor: 'var(--SmartThemeBlurTintColor)',
        color: 'var(--SmartThemeBodyColor)',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'var(--SmartThemeBorderColor)',
        borderRadius: '5px',
        ':focus-visible': {
            outline: '2px solid var(--interactable-outline-color)',
            outlineOffset: '2px',
        },
    },
    actions: {
        display: 'flex',
        gap: '4px',
        alignItems: 'center',
        flex: '0 0 auto',
        flexWrap: 'nowrap',
        justifyContent: 'flex-end',
        transition: 'opacity 120ms ease-out',
        overflowX: 'hidden',
        padding: '1px',
        opacity: 0.18,
        [NARROW]: { opacity: 0.78 },
    },
    mobileActions: {
        [MOBILE]: {
            fontSize: 'calc(var(--mainFontSize) * 1.2)',
        },
    },
    openMenuActions: {
        // Longhands, not the `overflow` shorthand: StyleX orders shorthands before
        // longhands, so `actions.overflowX: 'hidden'` would otherwise keep clipping
        // the open menu and swallow its pointer events.
        ':is(:has(.extraMesButtons.visible))': { overflowX: 'visible', overflowY: 'visible', opacity: 1 },
    },
    actionStripPresentation: {
        ':is(.mes:hover .mes_buttons)': { opacity: 1 },
        ':is(.mes:focus-within .mes_buttons)': { opacity: 1 },
        ':is(.mes_buttons:has(.mes_button:hover))': { opacity: 1 },
        ':is(.mes_buttons:has(.mes_button:focus-visible))': { opacity: 1 },
        '@media (hover: none)': { opacity: 1 },
    },
    actionHint: { position: 'relative', zIndex: 1, color: '#EAE4DC' },
    openMenuBlock: {
        ':is(:has(.extraMesButtons.visible))': { overflow: 'visible' },
    },
    openMenuRow: {
        ':is(:has(.extraMesButtons.visible))': { zIndex: 2 },
    },
    menuGroup: {
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'stretch',
        gap: 0,
        minWidth: 0,
    },
    menuGroupDivider: {
        ':is(+ .mes_menu_group)': {
            borderTopWidth: '1px',
            borderTopStyle: 'solid',
            borderTopColor: 'var(--chat-message-border-subtle)',
            marginTop: '4px',
            paddingTop: '4px',
        },
    },
    menuLabel: {
        fontFamily: 'var(--mainFontFamily)',
        fontSize: 'calc(var(--mainFontSize) * 0.85)',
        fontWeight: 600,
        lineHeight: 1.3,
        color: 'inherit',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
        [NARROW]: { whiteSpace: 'normal', overflowWrap: 'anywhere' },
    },
    extraActions: {
        display: 'none',
    },
    documentHiddenActions: {
        ':is(body.documentstyle .mes:not(.last_mes) .ch_name .mes_buttons)': { display: 'none !important' },
    },
    extensionMenuGroup: {
        display: 'none',
        ':is(body.sd .mes_menu_group_ext)': { display: 'flex' },
        ':is(body.translate .mes_menu_group_ext)': { display: 'flex' },
        ':is(body.tts .mes_menu_group_ext)': { display: 'flex' },
    },
    translateAction: {
        ':is(body.translate .mes_translate)': { display: 'inline-flex' },
    },
    generateImageAction: {
        ':is(body.sd .sd_message_gen)': { display: 'inline-flex' },
    },
    narrateAction: {
        ':is(body.tts .mes_narrate)': { display: 'inline-flex' },
        ':is(body.tts .mes[is_system="true"] .mes_narrate)': { display: 'none' },
    },
    extraActionsVisible: {
        position: 'absolute',
        insetBlockStart: 'calc(100% + 4px)',
        insetInlineEnd: 0,
        zIndex: 60,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'stretch',
        gap: 0,
        minWidth: '184px',
        padding: '4px',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'var(--SmartThemeBorderColor)',
        borderRadius: '8px',
        backgroundColor: 'rgb(from var(--SmartThemeBlurTintColor) r g b / 1)',
        boxShadow: '0 8px 24px var(--SmartThemeShadowColor)',
        maxHeight: 'min(60vh, 420px)',
        overflowX: 'hidden',
        overflowY: 'auto',
        opacity: 1,
        [NARROW]: {
            minHeight: '36px',
            // Stay inside the message header instead of overflowing the chat column.
            insetInlineStart: 0,
            minWidth: 0,
        },

    },
    actionButton: {
        border: 0,
        backgroundColor: 'transparent',
        color: 'inherit',
        cursor: 'pointer',
        filter: 'none',
        minWidth: 'calc(var(--mainFontSize) * 1.45)',
        minHeight: 'calc(var(--mainFontSize) * 1.45)',
        paddingBlock: '2px',
        paddingInline: '4px',
        borderRadius: '5px',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        opacity: 0.68,
        transition: 'opacity var(--animation-duration-2x) ease-out, background-color var(--animation-duration-2x) ease-out, color var(--animation-duration-2x) ease-out',
        ':hover': {
            opacity: 1,
            backgroundColor: 'color-mix(in srgb, var(--SmartThemeBodyColor) 10%, transparent)',
            color: 'var(--SmartThemeBodyColor)',
        },
        ':focus-visible': {
            opacity: 1,
            backgroundColor: 'color-mix(in srgb, var(--SmartThemeBodyColor) 10%, transparent)',
            color: 'var(--SmartThemeBodyColor)',
            outlineWidth: '1px',
            outlineStyle: 'solid',
            outlineColor: 'var(--interactable-outline-color-faint)',
            outlineOffset: '1px',
        },
        ':active': {
            backgroundColor: 'color-mix(in srgb, var(--SmartThemeBodyColor) 14%, transparent)',
            color: 'var(--SmartThemeBodyColor)',
        },
        [NARROW]: {
            minWidth: 'calc(var(--mainFontSize) * 1.7)',
            minHeight: 'calc(var(--mainFontSize) * 1.7)',
        },
    },
    menuActionButton: {
        width: '100%',
        justifyContent: 'flex-start',
        gap: '8px',
        minHeight: '30px',
        paddingBlock: '4px',
        paddingInline: '8px',
        textAlign: 'start',
        opacity: 0.9,
        '::before': {
            flex: '0 0 16px',
            textAlign: 'center',
        },
        [NARROW]: { minHeight: '36px' },
    },
    destructiveAction: {
        color: 'var(--warning)',
        ':hover': {
            color: 'var(--warning)',
            backgroundColor: 'color-mix(in srgb, var(--warning) 16%, transparent)',
        },
        ':focus-visible': {
            color: 'var(--warning)',
            backgroundColor: 'color-mix(in srgb, var(--warning) 16%, transparent)',
        },
    },
    generationFailure: {
        width: 'fit-content',
        maxWidth: '100%',
        marginBlockStart: '8px',
        paddingBlock: '4px',
        paddingInline: '8px',
        borderRadius: '6px',
        backgroundColor: 'color-mix(in srgb, var(--SmartThemeQuoteColor) 14%, transparent)',
        color: 'var(--SmartThemeBodyColor)',
        fontSize: 'calc(var(--mainFontSize) * 0.92)',
        lineHeight: 1.35,
    },
    retryButton: {
        width: 'auto',
        whiteSpace: 'nowrap',
    },
    retryRow: {
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '8px',
    },
    generationStatus: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '8px',
        maxWidth: '100%',
        marginBlock: '4px',
        paddingBlock: '5px',
        paddingInline: '10px',
        borderRadius: '999px',
        backgroundColor: 'color-mix(in srgb, var(--SmartThemeEmColor) 14%, transparent)',
        color: 'var(--SmartThemeBodyColor)',
        fontSize: '0.9em',
        [MOTION_OK]: {
            animationName: generationStatusEnter,
            animationDuration: 'var(--animation-duration-2x)',
            animationTimingFunction: 'ease-out',
            animationFillMode: 'both',
        },
    },
    generationStatusSpinner: {
        display: 'inline-block',
        [MOTION_OK]: {
            animationName: generationStatusSpin,
            animationDuration: '1.1s',
            animationTimingFunction: 'linear',
            animationIterationCount: 'infinite',
        },
    },
    editButtons: {
        display: 'none',
        flexWrap: 'wrap',
        justifyContent: 'flex-end',
        gap: '4px',
    },
    editButton: {
        cursor: 'pointer',
        padding: '4px',
        fontSize: 'calc(var(--mainFontSize) * 0.85)',
        width: '30px',
        height: '30px',
        marginBlock: 0,
        borderRadius: '5px',
        backgroundColor: 'transparent',
        color: 'var(--SmartThemeBodyColor)',
        display: 'inline-flex',
        justifyContent: 'center',
        alignItems: 'center',
        ':hover': {
            backgroundColor: 'color-mix(in srgb, var(--SmartThemeBodyColor) 10%, transparent)',
        },
    },
    editDone: {
        backgroundColor: 'rgb(200 138 59 / 18%)',
        color: '#E5B679',
        ':hover': { backgroundColor: 'rgb(200 138 59 / 27%)' },
    },
    editCancel: {
        color: 'var(--chat-meta-color)',
    },
    reasoningActions: {
        margin: '0',
        marginBlock: '0.5em',
        gap: '5px',
    },
    reasoningAction: {
        opacity: 1,
        filter: 'brightness(0.7)',
    },
    editTextarea: {
        boxSizing: 'border-box',
        display: 'block',
        width: '100%',
        padding: '6px 8px',
        marginBlock: '6px 0',
        marginInline: 0,
        border: '1px solid var(--chat-message-border-subtle)',
        borderRadius: '5px',
        backgroundColor: 'color-mix(in srgb, var(--SmartThemeBlurTintColor) 85%, black)',
        color: 'var(--SmartThemeBodyColor)',
        fontFamily: 'inherit',
        fontSize: 'inherit',
        lineHeight: 1.75,
        minHeight: '4em',
        maxHeight: '75dvh',
        resize: 'vertical',
        fieldSizing: 'content',
    },
    turnCard: {
        borderRadius: 0,
    },
    turnCardSurface: {
        backgroundColor: 'color-mix(in srgb, var(--chat-bot-bubble-bg) 58%, var(--SmartThemeBlurTintColor) 42%)',
        ':not(.selected)': {
            backgroundColor: 'color-mix(in srgb, var(--chat-bot-bubble-bg) 58%, var(--SmartThemeBlurTintColor) 42%)',
        },
    },
    turnCardMiddle: { marginBlockStart: '-2px' },
    turnCardStart: { borderRadius: '8px 8px 0 0' },
    turnCardSingle: { borderRadius: '8px' },
    turnCardEnd: { borderRadius: '0 0 8px 8px' },
    turnCardBlock: {
        backgroundColor: 'transparent',
    },
    turnCardUserBlock: {
        backgroundColor: '#22201D',
    },

});

export const m3FrameStyles = stylex.create({
    frameSlot: {
        display: 'block',
        borderWidth: 0,
        maxWidth: '100%',
        marginBlock: '0.5em',
    },
    frameIframe: {
        display: 'block',
        width: '100%',
        height: 'clamp(12rem, 50vh, 32rem)',
        borderWidth: 0,
        background: 'transparent',
        colorScheme: 'normal',
    },
    codeCollapseToggle: {
        display: 'inline-block',
        marginBlock: '0.25em',
        padding: 0,
        borderWidth: 0,
        background: 'none',
        color: 'var(--SmartThemeBodyColor, inherit)',
        font: 'inherit',
        fontSize: 'smaller',
        cursor: 'pointer',
        opacity: 0.6,
        userSelect: 'none',
        ':hover': {
            opacity: 1,
            textDecorationLine: 'underline',
        },
    },
});
