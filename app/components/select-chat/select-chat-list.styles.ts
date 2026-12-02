import * as stylex from '@stylexjs/stylex';

const TOUCH_OR_NARROW = '@media (max-width: 600px), (pointer: coarse)';

export const selectChatListStyles = stylex.create({
    empty: {
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '10px',
        minHeight: '120px',
        padding: '20px',
        textAlign: 'center',
        opacity: 0.75,
    },
    emptyButton: {
        minWidth: 'max-content',
        whiteSpace: 'nowrap',
    },
    wrapper: {
        cursor: 'pointer',
    },
    block: {
        display: 'grid',
        gridTemplateColumns: '48px minmax(0, 1fr)',
        columnGap: '10px',
        minWidth: 0,
        borderRadius: '5px',
        marginTop: '5px',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'var(--SmartThemeBorderColor)',
        paddingBlock: '5px',
        paddingInline: '7px',
        backgroundColor: {
            default: 'transparent',
            ':hover': 'var(--white30a)',
        },
    },
    blockHighlighted: {
        backgroundColor: 'var(--cobalt30a)',
    },
    avatar: {
        gridRow: 'span 2',
    },
    nameWrapper: {
        display: 'flex',
        flexDirection: 'column',
        gap: '5px',
        minWidth: 0,
        width: '100%',
    },
    title: {
        display: 'flex',
        alignItems: 'center',
        gap: '5px',
        minWidth: 0,
    },
    details: {
        display: 'flex',
        alignItems: 'center',
        gap: '5px',
        minWidth: 0,
        flexWrap: 'wrap',
        justifyContent: 'space-between',
    },
    info: {
        gap: '5px',
        flexWrap: 'wrap',
        minWidth: 0,
        color: 'var(--SmartThemeBodyColor)',
    },
    filenameItem: {
        opacity: 1,
        width: 'fit-content',
    },
    openButton: {
        display: 'block',
        flex: 1,
        minWidth: 0,
        color: 'inherit',
        backgroundColor: 'transparent',
        borderWidth: 0,
        paddingBlock: '5px',
        paddingInline: 0,
        fontFamily: 'inherit',
        fontSize: 'inherit',
        textAlign: 'start',
        cursor: 'pointer',
        overflow: 'hidden',
        outline: {
            default: 'none',
            ':focus-visible': '2px solid var(--interactable-outline-color)',
        },
        outlineOffset: {
            default: 0,
            ':focus-visible': '-2px',
        },
    },
    filename: {
        width: '100%',
        display: 'block',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
        fontWeight: 600,
    },
    actionButton: {
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        width: '32px',
        height: '32px',
        minWidth: {
            default: 'auto',
            [TOUCH_OR_NARROW]: '44px',
        },
        minHeight: {
            default: 'auto',
            [TOUCH_OR_NARROW]: '44px',
        },
        padding: '5px',
        opacity: 1,
        borderWidth: 0,
        borderRadius: '5px',
        color: 'var(--SmartThemeBodyColor)',
        backgroundColor: {
            default: 'transparent',
            ':hover': 'var(--white20a)',
            ':focus-visible': 'var(--white20a)',
        },
        cursor: 'pointer',
        outline: {
            default: 'none',
            ':focus-visible': '2px solid var(--interactable-outline-color)',
        },
        outlineOffset: {
            default: 0,
            ':focus-visible': '-2px',
        },
    },
    deleteAction: {
        color: {
            default: 'var(--SmartThemeBodyColor)',
            ':hover': 'var(--clay-warning)',
            ':focus-visible': 'var(--clay-warning)',
        },
        backgroundColor: {
            default: 'transparent',
            ':hover': 'var(--crimson-hover)',
            ':focus-visible': 'var(--crimson-hover)',
        },
    },
    preview: {
        fontSize: 'calc(var(--mainFontSize) - 0.25rem)',
        display: '-webkit-box',
        WebkitLineClamp: 3,
        WebkitBoxOrient: 'vertical',
        lineClamp: 3,
        overflow: 'hidden',
    },
});
