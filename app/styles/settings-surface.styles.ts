

import { settingsStylesPart1 } from './settings-surface.settings-styles.styles-part1.ts';

import { settingsStylesPart2 } from './settings-surface.settings-styles.styles-part2.ts';

export const reducedMotion = '@media (prefers-reduced-motion: reduce)';

export const narrow = '@media (max-width: 720px)';

export const medium = '@media (max-width: 960px)';

export const settingsStyles = { ...settingsStylesPart1, ...settingsStylesPart2 };
