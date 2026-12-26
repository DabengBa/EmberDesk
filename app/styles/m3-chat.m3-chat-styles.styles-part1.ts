import * as stylex from '@stylexjs/stylex';

const NARROW = '@media screen and (max-width: 768px)';

const MOBILE = '@media screen and (max-width: 1000px)';

const REDUCED_MOTION = '@media (prefers-reduced-motion: reduce)';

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

export const m3ChatStylesPart1 = stylex.create({
    bulkCheckbox: {
        flex: '0 0 auto',
        width: '13px',
        height: '13px',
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
        ':is(.mes_text) ul': {
            listStyleType: 'disc',
            paddingInlineStart: '1.5em',
            marginBlock: '0.4em',
        },
        ':is(.mes_text) ol': {
            listStyleType: 'decimal',
            paddingInlineStart: '1.5em',
            marginBlock: '0.4em',
        },
        ':is(.mes_text) li': {
            marginBlock: '0.15em',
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
});
