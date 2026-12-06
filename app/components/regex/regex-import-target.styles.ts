import * as stylex from '@stylexjs/stylex';

const phone = '@media (max-width: 768px)';

/** Import-target styling owned by the React popup control. */
export const regexImportTargetStyles = stylex.create({

    labels: {
        ':is(.regex-import-targets) :is(label)': {
            display: 'grid',
            gridTemplateColumns: 'auto 1fr',
            gap: '5px 10px',
            alignItems: 'center',
            padding: 10,
            border: '1px solid var(--SmartThemeBorderColor)',
            borderRadius: 5,
            minHeight: { default: null, [phone]: 44 },
        },
        ':is(.regex-import-targets) :is(label small)': {
            gridColumn: 2,
            color: 'var(--SmartThemeFadedColor)',
            overflowWrap: 'anywhere',
        },
        ':is(.regex-import-targets) :is(label:has(:disabled))': { opacity: 0.65 },
        ':is(.regex-import-targets) :is(label:has(:checked))': { borderColor: 'var(--SmartThemeQuoteColor)' },
    },
});
