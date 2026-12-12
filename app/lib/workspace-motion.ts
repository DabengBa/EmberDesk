export const ANIMATION_DURATION_DEFAULT = 125;
export const animation_easing = 'ease-in-out';
export let animation_duration = ANIMATION_DURATION_DEFAULT;

export function setAnimationDuration(ms: number | null = null): void {
    animation_duration = ms ?? ANIMATION_DURATION_DEFAULT;
    document.documentElement.style.setProperty('--animation-duration', `${animation_duration}ms`);
}
