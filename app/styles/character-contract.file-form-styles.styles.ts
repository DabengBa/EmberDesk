import * as stylex from '@stylexjs/stylex';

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
});
