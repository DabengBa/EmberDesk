import * as stylex from '@stylexjs/stylex';

export const popupControlStyles = stylex.create({
    inputs: { ':is(.popup-inputs)': { marginTop: '10px', fontSize: 'smaller' } },
    input: { ':is(.popup-input)': { marginTop: '10px' } },
    close: {
        ':is(.popup .popup-button-close)': {
            position: 'absolute',
            top: '-6px',
            right: '-6px',
            width: '24px',
            height: '24px',
            fontSize: '20px',
            padding: '2px 3px 3px 2px',
            filter: 'brightness(0.8)',
            backfaceVisibility: 'hidden',
        },
        ':is(.popup:has(.regex-import-targets) .popup-button-close)': {
            background: 'transparent',
            color: 'var(--SmartThemeBodyColor)',
            border: 0,
            padding: 10,
            minWidth: 44,
            minHeight: 44,
        },
        ':is(.popup:has(.img_enlarged.zoomed) .popup-button-close)': {
            top: '10px',
            right: '10px',
            zIndex: 3,
        },
    },
});
