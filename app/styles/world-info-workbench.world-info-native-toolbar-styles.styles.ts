import * as stylex from '@stylexjs/stylex';

export const worldInfoNativeToolbarStyles = stylex.create({
    toolbar: {
        ':is(#world_toolbar)': {
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            gap: 'var(--spacing-md, 10px)',
            marginBottom: 'var(--spacing-sm, 5px)',
            flexWrap: 'wrap',
        },
    },
    group: {
        display: 'flex',
        alignItems: 'center',
        gap: 'var(--spacing-sm, 5px)',
        minWidth: 0,
    },
    worldGroup: {
        flex: '0 1 300px',
    },
    filterGroup: {
        flex: '1 1 360px',
    },
    createButton: {
        ':is(#world_create_button[aria-disabled="true"])': {
            opacity: 0.55,
            cursor: 'not-allowed',
            filter: 'grayscale(0.6)',
        },
    },
    search: {
        ':is(#world_info_search)': {
            flex: 1,
            minWidth: '12em',
        },
    },
    sort: {
        ':is(#world_info_sort_order)': {
            minWidth: '6em',
            maxWidth: '140px',
        },
    },
    moreWrapper: {
        ':is(#world_more_menu_wrapper)': {
            position: 'relative',
            zIndex: 3200,
        },
    },
    dropdown: {
        ':is(#world_more_menu_dropdown)': {
            position: 'absolute',
            top: 'calc(100% + var(--spacing-xs, 2px))',
            right: 0,
            zIndex: 3201,
            minWidth: '220px',
            maxWidth: 'min(310px, calc(100vw - 24px))',
            maxHeight: 'min(340px, calc(100vh - 180px))',
            overflowY: 'auto',
            backgroundColor: 'color-mix(in oklch, var(--SmartThemeBlurTintColor), black 14%)',
            backdropFilter: 'blur(calc(var(--SmartThemeBlurStrength, 10) * 1px))',
            border: 'none',
            borderRadius: 'var(--rounded-md, 5px)',
            padding: 'var(--spacing-xs, 2px) 0',
            boxShadow: '0 0 10px rgba(0, 0, 0, 0.5)',
        },
    },
    menuItem: {
        ':is(#world_more_menu_dropdown .options-menu)': {
            display: 'flex',
            alignItems: 'center',
            gap: 'var(--spacing-sm, 5px)',
            minHeight: '30px',
            padding: 'var(--spacing-xs, 2px) var(--spacing-md, 10px)',
            cursor: 'pointer',
            transition: 'background-color 0.15s ease',
            whiteSpace: 'normal',
            lineHeight: 1.25,
        },
        ':is(#world_more_menu_dropdown .options-menu[aria-disabled="true"])': {
            cursor: 'wait',
            opacity: 0.65,
            pointerEvents: 'none',
        },
        ':is(#world_more_menu_dropdown .options-menu:hover)': {
            backgroundColor: 'rgba(255, 255, 255, 0.08)',
        },
    },
    menuIcon: {
        ':is(#world_more_menu_dropdown .options-menu i)': {
            color: 'var(--SmartThemeFadedColor)',
            flexShrink: 0,
        },
        ':is(#world_more_menu_dropdown .options-menu i:first-child)': {
            minWidth: '20px',
        },
        ':is(#world_more_menu_dropdown .options-menu span)': {
            verticalAlign: 'middle',
        },
    },
    menuDivider: {
        ':is(#world_more_menu_dropdown .options-content-hr)': {
            borderTopWidth: '1px',
            borderTopStyle: 'solid',
            borderTopColor: 'var(--SmartThemeBorderColor)',
            borderRightWidth: 0,
            borderBottomWidth: 0,
            borderLeftWidth: 0,
            background: 'none',
            margin: 'var(--spacing-xs, 2px) 0',
        },
    },
});
