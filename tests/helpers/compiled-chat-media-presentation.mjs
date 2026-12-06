import { jest } from '@jest/globals';

/**
 * Jest-only stand-in for the Vite-compiled StyleX output of the browser
 * presentation module. Jest strips TypeScript but does not run the StyleX
 * Babel plugin, so importing the raw module calls stylex.create at runtime.
 * Keep the real presentation module and its media-class decisions in the
 * import graph; only replace the uncompiled style runtime with deterministic
 * class markers. Ownership stays covered by source-contract tests and browser
 * E2E proof.
 */
jest.unstable_mockModule('@stylexjs/stylex', () => ({
    keyframes: () => 'test-keyframes',
    create: styles => Object.fromEntries(
        Object.entries(styles).map(([name]) => [name, { __compiledName: name }]),
    ),
    props: (...styles) => ({
        className: styles
            .filter(Boolean)
            .map(style => `_m5_${style.__compiledName ?? 'root'}`)
            .join(' '),
    }),
}));

const presentation = await import('../../app/compat/workspace-chat-media-presentation.ts');

export const chatMediaPresentationClasses = presentation.chatMediaPresentationClasses;
export const applyChatMediaPresentation = presentation.applyChatMediaPresentation;
