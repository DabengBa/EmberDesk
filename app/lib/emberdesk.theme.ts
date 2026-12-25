import { defineTheme } from '@astryxdesign/core';
import { neutralTheme } from '@astryxdesign/theme-neutral';

/**
 * EmberDesk → Astryx theme bridge.
 *
 * The legacy SmartTheme runtime remains the single source of truth for user
 * themes: `app/lib/settings/power-user.ts` writes `--SmartTheme*` custom
 * properties on `document.documentElement` from theme JSON and user settings,
 * and user custom CSS may override any of them at runtime.
 *
 * Astryx components read `--color-*` design tokens (plain CSS custom
 * properties declared on `[data-astryx-theme]`). This theme maps each Astryx
 * token to a `var(--SmartTheme*, fallback)` reference so runtime theme
 * switches and user custom CSS keep working without re-rendering React.
 */

const smartThemeVar = (name: string, fallback: string) => `var(${name}, ${fallback})`;

// Keep EmberDesk's icons. Inheriting the registry makes the generated
// browser module import the entire Neutral source and Lucide artwork.
const { icons: _icons, ...neutralBase } = neutralTheme;

const userTypography = {
    '--font-family-body': 'var(--mainFontFamily, "Noto Sans", sans-serif)',
    '--font-family-heading': 'var(--mainFontFamily, "Noto Sans", sans-serif)',
    '--font-family-code': 'var(--monoFontFamily, "Noto Sans Mono", "Courier New", Consolas, monospace)',
    '--text-body-size': 'var(--mainFontSize, 15px)',
    '--font-size-base': 'var(--mainFontSize, 15px)',
};

export const colorModes = ['dark'] as const;

export const emberDeskTheme = defineTheme({
    name: 'emberdesk',
    extends: neutralBase,
    // Neutral regenerates the type scale on touch screens. Reapply the user
    // settings after that rule, without discarding the rest of the scale.
    adaptations: {
        rules: [{
            when: { pointer: 'coarse', width: { below: 'lg' } },
            value: { tokens: userTypography },
        }],
    },
    tokens: {
        ...userTypography,
        // Midnight Studio palette with live SmartTheme runtime overrides.
        '--color-accent': smartThemeVar('--SmartThemeBorderColor', '#C88A3B'),
        // SmartTheme's accent can be translucent black, not Neutral's pale blue.
        '--color-on-accent': '#FFFFFF',
        '--color-text-accent': smartThemeVar('--SmartThemeBorderColor', '#D6A36B'),
        '--color-icon-accent': smartThemeVar('--SmartThemeBorderColor', '#C88A3B'),
        '--color-text-primary': smartThemeVar('--SmartThemeBodyColor', '#DCDCD2'),
        '--color-text-secondary': smartThemeVar('--SmartThemeFadedColor', '#919191'),
        '--color-icon-primary': smartThemeVar('--SmartThemeBodyColor', '#DCDCD2'),
        '--color-icon-secondary': smartThemeVar('--SmartThemeFadedColor', '#919191'),
        '--color-background-surface': smartThemeVar('--SmartThemeBlurTintColor', '#1A1816'),
        '--color-background-body': smartThemeVar('--SmartThemeBlurTintColor', '#141312'),
        '--color-background-card': smartThemeVar('--SmartThemeBlurTintColor', '#1A1816'),
        '--color-background-popover': smartThemeVar('--SmartThemeBlurTintColor', '#221F1D'),
        '--color-overlay': smartThemeVar('--SmartThemeBlurTintColor', 'rgba(20, 19, 18, 0.72)'),
        '--color-border': smartThemeVar('--SmartThemeBorderColor', 'rgb(255 244 230 / 10%)'),
        '--color-border-emphasized': smartThemeVar('--SmartThemeBorderColor', 'rgb(255 244 230 / 18%)'),
        '--color-shadow': smartThemeVar('--SmartThemeShadowColor', 'rgba(0, 0, 0, 0.5)'),
        '--color-background-muted': smartThemeVar('--SmartThemeChatTintColor', 'rgba(23, 23, 23, 0.85)'),

        // Midnight Studio radii aligned with workspace cards and controls.
        '--radius-inner': '5px',
        '--radius-element': '6px',
        '--radius-container': '10px',

        // Status colors — legacy runtime vars (--error-color may be unset;
        // --ember-red is the canonical red).
        '--color-error': 'var(--error-color, var(--ember-red, #E5484D))',
        '--color-success': 'var(--success-green, rgb(88, 182, 0))',
        '--color-warning': 'var(--warning, var(--ember-red, #E5484D))',

        // Motion — user animation speed (--animation-duration, power-user).
        '--duration-fast': 'var(--animation-duration, 125ms)',
        '--duration-medium': 'calc(var(--animation-duration, 125ms) * 2)',
        '--duration-slow': 'calc(var(--animation-duration, 125ms) * 4)',
    },
});
