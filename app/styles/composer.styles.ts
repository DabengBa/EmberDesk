import * as stylex from '@stylexjs/stylex';

export const composerStyles = stylex.create({
    /**
     * Idle-hidden control. Class-level (not !important) so legacy jQuery
     * `.css('display', …)` inline writes — showStopButton/hideStopButton —
     * still override it.
     */
    idleHidden: {
        display: 'none',
    },
    connectionHint: {
        color: 'var(--SmartThemeBodyColor)',
        fontSize: 'calc(var(--mainFontSize) * 0.85)',
        lineHeight: 1.2,
        opacity: 0.72,
        padding: '0 6px 4px',
        whiteSpace: 'normal',
        overflowWrap: 'anywhere',
    },
    connectionHintVisible: {
        display: 'block',
    },
    connectionHintHidden: {
        display: 'none',
    },
    connectLink: {
        color: 'var(--frost-blue)',
        opacity: 1,
        textDecoration: 'none',
        ':hover': { textDecoration: 'underline' },
        ':focus-visible': { textDecoration: 'underline' },
    },
});
