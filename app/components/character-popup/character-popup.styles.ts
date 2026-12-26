import * as stylex from '@stylexjs/stylex';

export const characterPopupStyles = stylex.create({
    hidden: {
        display: 'none',
    },
    headerRow: {
        alignItems: 'center',
    },
    fieldHeading: {
        display: 'flex',
        alignItems: 'baseline',
        gap: '4px',
    },
    title: {
        marginTop: 0,
        marginBottom: 0,
        marginLeft: 0,
        display: 'inline',
    },
    maximizeButton: {
        cursor: 'pointer',
        marginTop: '3px',
        marginRight: '3px',
        marginBottom: '3px',
        marginLeft: '3px',
        opacity: {
            default: 0.75,
            ':hover': 1,
        },
        filter: 'grayscale(1)',
        transition: 'opacity var(--animation-duration-2x) ease-in-out, filter var(--animation-duration-2x) ease-in-out',
    },
    scenarioTextarea: {
        width: '100%',
        marginLeft: 0,
    },
    confirmButton: {
        cursor: 'pointer',
        display: 'none',
        height: '40px',
        marginTop: '15px',
        marginLeft: '36px',
        backdropFilter: 'blur(var(--SmartThemeBlurStrength))',
        backgroundColor: 'var(--black70a)',
        width: '110px',
        textAlign: 'center',
    },
});
