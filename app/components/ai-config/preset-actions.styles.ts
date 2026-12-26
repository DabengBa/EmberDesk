import * as stylex from '@stylexjs/stylex';

/**
 * Presentation owner for the preset action row and its overflow menu.
 * Runtime/query hooks (`preset-actions-row`, `preset-menu-trigger`,
 * `preset-popup-menu`, `is-dirty`, ids) stay on the elements; every visual
 * declaration formerly in public/style.css lives here.
 */
export const presetActionStyles = stylex.create({
    row: {
        display: 'flex',
        alignItems: 'stretch',
        gap: '5px',
        marginTop: '2px',
        ':is(.preset-actions-row) #settings_preset_openai': { flex: '1 1 0', minWidth: 0 },
    },
    rowButton: {
        flex: '0 0 auto',
        margin: '0',
        whiteSpace: 'nowrap',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '5px',
        minWidth: '30px',
        height: '30px',
        padding: '0 8px',
        borderColor: '#22201D',
        borderRadius: '5px',
        backgroundColor: '#1A1816',
    },
    menu: {
        position: 'relative',
        display: 'inline-flex',
        height: '100%',
        flexShrink: 0,
    },
    saveButton: {
        borderColor: '#22201D',
        borderRadius: '5px',
        backgroundColor: '#1A1816',
        ':is(.is-dirty)': {
            color: '#C88A3B',
            borderColor: '#C88A3B',
            fontWeight: 600,
        },
    },
    trigger: {
        cursor: 'pointer',
        height: '100%',
        margin: '0',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        aspectRatio: '1',
        minWidth: '30px',
        borderColor: '#22201D',
        borderRadius: '5px',
        backgroundColor: '#1A1816',
    },
    popup: {
        display: 'none',
        position: 'absolute',
        top: '100%',
        right: '0',
        marginTop: '4px',
        zIndex: 100,
        minWidth: '120px',
        backgroundColor: '#1A1816',
        backdropFilter: 'blur(12px)',
        border: '1px solid #22201D',
        borderRadius: '5px',
        padding: '2px 0',
        boxShadow: '0 2px 10px rgba(0, 0, 0, 0.5)',
        ':is(.show)': {
            display: 'block',
        },
        ':is(hr)': {
            margin: '2px 0',
            opacity: 0.3,
        },
    },
    popupItem: {
        display: 'flex',
        width: '100%',
        alignItems: 'center',
        gap: '6px',
        minHeight: {
            default: 'auto',
            '@media (max-width: 640px)': '36px',
        },
        padding: {
            default: '4px 10px',
            '@media (max-width: 640px)': '8px 12px',
        },
        cursor: 'pointer',
        color: 'var(--SmartThemeBodyColor)',
        fontFamily: 'inherit',
        fontSize: 'calc(var(--mainFontSize) * 0.85)',
        whiteSpace: 'nowrap',
        backgroundColor: {
            default: 'transparent',
            ':hover': 'rgba(0, 0, 0, 0.15)',
        },
    },
    popupDanger: {
        color: 'var(--warning)',
        backgroundColor: {
            default: 'transparent',
            ':hover': 'color-mix(in srgb, var(--warning) 14%, transparent)',
            ':focus-visible': 'color-mix(in srgb, var(--warning) 14%, transparent)',
        },
    },
});
