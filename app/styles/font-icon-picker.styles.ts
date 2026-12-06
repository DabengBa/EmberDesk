import * as stylex from '@stylexjs/stylex';

/** Presentation for the native Font Awesome picker and its popup host. */
export const fontIconPickerStyles = stylex.create({
    popup: { ':is(.popup:has(.faPicker))': { height: '70%' } },
    content: { ':is(.popup .popup-content)': { display: 'flex', flexDirection: 'column' } },
    container: { ':is(.faPicker-container)': { display: 'flex', flexDirection: 'column', overflow: 'hidden' } },
    search: { ':is(.faQuery-container)': { flex: '0 0 auto' } },
    grid: {
        ':is(.faPicker)': {
            flex: '1 1 auto', overflow: 'auto', gap: '1em', display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(3.5em, 1fr))',
        },
        ':is(.faPicker:not(:has(:not(.hidden))))::after': {
            content: '"No icons found"', color: 'var(--SmartThemeBodyColor)', opacity: 0.7, width: 'max-content',
        },
    },
    option: {
        ':is(.faPicker .menu_button)': {
            aspectRatio: '1 / 1', fontSize: '2em', height: '1lh', lineHeight: 1.2,
            padding: '0.25em', width: 'unset', boxSizing: 'content-box',
        },
        ':is(.faPicker .menu_button.hidden)': { display: 'none' },
    },
});
