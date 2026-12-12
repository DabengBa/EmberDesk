import * as stylex from '@stylexjs/stylex';

export const libraryRefinementStyles = stylex.create({
    toolbar: {
        backgroundColor: 'transparent',
        borderRadius: '10px',
        ':is(.emberdesk-react-character-library-toolbar) .rm_tag_controls': {
            display: 'flex', flexWrap: 'nowrap',
        },
        ':is(.emberdesk-react-character-library-toolbar) .rm_tag_filter': {
            display: 'flex', alignItems: 'center', flexWrap: 'nowrap', gap: '3px', minWidth: 0,
        },
        ':is(.emberdesk-react-character-library-toolbar) .character-tag-filter-picker-label': {
            position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clipPath: 'inset(50%)',
        },
        ':is(.emberdesk-react-character-library-toolbar) .rm_tag_filter button': {
            background: 'rgb(255 255 255 / 4%)', border: '1px solid rgb(255 244 230 / 8%)', borderRadius: '5px', paddingInline: '4px',
        },
        ':is(.emberdesk-react-character-library-toolbar) input, :is(.emberdesk-react-character-library-toolbar) select': {
            backgroundColor: '#22201D', border: '1px solid rgb(255 244 230 / 8%)', color: '#EAE4DC', borderRadius: '5px',
        },
        ':is(.emberdesk-react-character-library-toolbar) input[type="search"], :is(.emberdesk-react-character-library-toolbar) select, :is(.emberdesk-react-character-library-toolbar) .character-library-bulk-selected-count': {
            fontVariantNumeric: 'tabular-nums',
        },
        ':is(.emberdesk-react-character-library-toolbar) .character-library-bulk-selected-count': {
            borderColor: 'rgb(255 244 230 / 8%)',
            boxShadow: 'inset 0 1px 2px rgba(0, 0, 0, 0.4), inset 0 -1px 0 rgb(255 244 230 / 4%)',
        },
    },
    control: {
        backgroundColor: '#22201D',
        borderRadius: '5px',
    },
    searchRow: { order: -1, gap: '4px' },
    manageRow: { gap: '4px' },
    manageActions: {
        width: '100%', gap: '4px',
        ':is(.emberdesk-react-character-library-toolbar) button:first-child': { marginInlineEnd: 'auto' },
    },
    sortSelect: {
        fieldSizing: 'fixed', width: '4.8rem', paddingInline: '4px',
    },
    row: {
        backgroundColor: { default: '#1A1816', ':hover': 'color-mix(in srgb, var(--SmartThemeBodyColor) 8%, transparent)' },
        borderRadius: '10px',
    },
    currentRow: {
        backgroundColor: { default: '#22201D', ':hover': '#22201D' },
        borderColor: 'transparent',
    },
});
