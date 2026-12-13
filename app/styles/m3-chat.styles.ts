

/**
 * M3 ownership for the React-rendered main chat surface. Legacy class names
 * and DOM contracts (including `#chat`, `.mes[mesid]`, `.mes_text`, media
 * hooks and `ed-frontend-frame`) remain in the markup for scripts, frames and
 * E2E selectors; compiled class names supply the migration visuals.
 */

import * as stylex from '@stylexjs/stylex';

import { m3ChatStylesPart1 } from './m3-chat.m3-chat-styles.styles-part1.ts';

import { m3ChatStylesPart2 } from './m3-chat.m3-chat-styles.styles-part2.ts';

import { m3ChatStylesPart3 } from './m3-chat.m3-chat-styles.styles-part3.ts';

export const NARROW = '@media screen and (max-width: 768px)';

export const MOBILE = '@media screen and (max-width: 1000px)';

export const REDUCED_MOTION = '@media (prefers-reduced-motion: reduce)';

export const MOTION_OK = '@media (prefers-reduced-motion: no-preference)';

export const EDGE_MASK = '20px';

export const edgeMaskReveal = 'linear-gradient(black, black)';

export const edgeMaskTop = `linear-gradient(transparent, black ${EDGE_MASK}, black)`;

export const edgeMaskBottom = `linear-gradient(black, black calc(100% - ${EDGE_MASK}), transparent)`;

export const edgeMaskBoth = `linear-gradient(transparent, black ${EDGE_MASK}, black calc(100% - ${EDGE_MASK}), transparent)`;

export const chatScrollEdgeMask = {
    maskImage: edgeMaskReveal,
    WebkitMaskImage: edgeMaskReveal,
    '@supports (animation-timeline: scroll(self))': {
        animationName: 'var(--chat-edge-mask-name)',
        animationTimeline: 'scroll(self)',
        animationFillMode: 'both',
        animationTimingFunction: 'step-end',
    },
};

export const chatEdgeMaskFade = stylex.keyframes({
    from: { maskImage: edgeMaskBottom, WebkitMaskImage: edgeMaskBottom },
    '0.01%': { maskImage: edgeMaskBoth, WebkitMaskImage: edgeMaskBoth },
    to: { maskImage: edgeMaskTop, WebkitMaskImage: edgeMaskTop },
});

export const generationStatusEnter = stylex.keyframes({
    from: { transform: 'translateY(3px)' },
    to: { transform: 'translateY(0)' },
});

export const generationStatusSpin = stylex.keyframes({
    from: { transform: 'rotate(0deg)' },
    to: { transform: 'rotate(360deg)' },
});

export const m3ChatStyles = { ...m3ChatStylesPart1, ...m3ChatStylesPart2, ...m3ChatStylesPart3 };

export { m3FrameStyles } from './m3-chat.m3-frame-styles.styles.ts';
