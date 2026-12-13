

import * as stylex from '@stylexjs/stylex';

export { workspaceShellStyles } from './workspace-shell.styles.ts';

import { authoringStylesPart1 } from './workspace-panels.authoring-styles.styles-part1.ts';

import { authoringStylesPart2 } from './workspace-panels.authoring-styles.styles-part2.ts';

import { authoringStylesPart3 } from './workspace-panels.authoring-styles.styles-part3.ts';

export const narrowScreen = '@media screen and (max-width: 800px)';

export const mobileScreen = '@media screen and (max-width: 1000px)';

export const legacyDynamicViewportFallback = '@supports not (height: 1dvh)';

export const iosTouch = '@supports (-webkit-touch-callout: none)';

export const webkitScrollbar = '::-webkit-scrollbar';

export const shellChromeNarrow = '@container (max-width: 560px)';

export const motionOk = '@media (prefers-reduced-motion: no-preference)';

export const pulse = stylex.keyframes({
    '0%, 100%': { transform: 'scale(1)', filter: 'brightness(1.1)' },
    '50%': { transform: 'scale(1.01)', filter: 'brightness(1.3)' },
});

export const hideScroll = stylex.keyframes({
    'from, to': { overflowY: 'hidden' },
});

export { dragDropStyles } from './workspace-panels.drag-drop-styles.styles.ts';

export { drawerAnimationStyles } from './workspace-panels.drawer-animation-styles.styles.ts';

export { mobileShellStyles } from './workspace-panels.mobile-shell-styles.styles.ts';

export { drawerChromeStyles } from './workspace-panels.drawer-chrome-styles.styles.ts';

export { panelHeaderStyles } from './workspace-panels.panel-header-styles.styles.ts';

export { settingsDrawerStyles } from './workspace-panels.settings-drawer-styles.styles.ts';

export { workspacePanelStyles } from './workspace-panels.workspace-panel-styles.styles.ts';


export const authoringStyles = { ...authoringStylesPart1, ...authoringStylesPart2, ...authoringStylesPart3 };

export { characterLibraryStyles } from './workspace-panels.character-library-styles.styles.ts';
