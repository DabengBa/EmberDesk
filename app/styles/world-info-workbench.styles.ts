

import * as stylex from '@stylexjs/stylex';

import { worldInfoWorkbenchStylesPart1 } from './world-info-workbench.world-info-workbench-styles.styles-part1.ts';

import { worldInfoWorkbenchStylesPart2 } from './world-info-workbench.world-info-workbench-styles.styles-part2.ts';

import { worldInfoWorkbenchStylesPart3 } from './world-info-workbench.world-info-workbench-styles.styles-part3.ts';

import { worldInfoNativeEditorStylesPart1 } from './world-info-workbench.world-info-native-editor-styles.styles-part1.ts';

import { worldInfoNativeEditorStylesPart2 } from './world-info-workbench.world-info-native-editor-styles.styles-part2.ts';

import { worldInfoNativeEditorStylesPart3 } from './world-info-workbench.world-info-native-editor-styles.styles-part3.ts';

export const narrowScreen = '@media (max-width: 768px)';

export const legacyDynamicViewportFallback = '@supports not (height: 1dvh)';

export const motionOk = '@media (prefers-reduced-motion: no-preference)';

export const webkitScrollbar = '::-webkit-scrollbar';

export const webkitScrollbarThumb = '::-webkit-scrollbar-thumb';

export const webkitScrollbarThumbHover = '::-webkit-scrollbar-thumb:hover';

export const fadeIn = stylex.keyframes({
    from: { opacity: 0 },
    to: { opacity: 1 },
});

export const pulse = stylex.keyframes({
    '0%, 100%': { opacity: 1 },
    '50%': { opacity: 0.3 },
});

export const wiFocusRing = {
    outline: '2px solid var(--SmartThemeQuoteColor)',
    outlineOffset: '2px',
};

export const wiAccordionOpen = stylex.keyframes({
    from: { opacity: 0, maxHeight: 0 },
    to: { opacity: 1, maxHeight: '2000px' },
});

export const wiAccordionClose = stylex.keyframes({
    from: { opacity: 1, maxHeight: '2000px' },
    to: { opacity: 0, maxHeight: 0 },
});

export const wiCardExpand = stylex.keyframes({
    from: { opacity: 0, maxHeight: 0 },
    to: { opacity: 1, maxHeight: '5000px' },
});

export const wiCardCollapse = stylex.keyframes({
    from: { opacity: 1, maxHeight: '5000px' },
    to: { opacity: 0, maxHeight: 0 },
});

export { worldInfoDrawerGeometryStyles } from './world-info-workbench.world-info-drawer-geometry-styles.styles.ts';

export { worldInfoNativePopupStyles } from './world-info-workbench.world-info-native-popup-styles.styles.ts';

export { worldInfoNativeToolbarStyles } from './world-info-workbench.world-info-native-toolbar-styles.styles.ts';

export const worldInfoWorkbenchStyles = { ...worldInfoWorkbenchStylesPart1, ...worldInfoWorkbenchStylesPart2, ...worldInfoWorkbenchStylesPart3 };

export { globalSelectorStyles } from './world-info-workbench.global-selector-styles.styles.ts';

export { editorSectionStyles } from './world-info-workbench.editor-section-styles.styles.ts';

export const worldInfoNativeEditorStyles = { ...worldInfoNativeEditorStylesPart1, ...worldInfoNativeEditorStylesPart2, ...worldInfoNativeEditorStylesPart3 };
