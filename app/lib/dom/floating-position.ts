type FloatingPlacement = 'top-start' | 'bottom-start' | 'left' | 'right';

interface FloatingOffsetModifier {
    name: string;
    options?: {
        offset?: [number, number];
    };
}

interface FloatingPositionOptions {
    placement?: FloatingPlacement;
    modifiers?: FloatingOffsetModifier[];
}

interface FloatingPositionInstance {
    update: () => Promise<void>;
    destroy: () => void;
}

const VIEWPORT_MARGIN = 8;

function getOffset(modifiers?: FloatingOffsetModifier[]): [number, number] {
    if (!Array.isArray(modifiers)) {
        return [0, 0];
    }
    const offsetModifier = modifiers.find(modifier => modifier?.name === 'offset');
    const offset = offsetModifier?.options?.offset;
    if (Array.isArray(offset) && offset.length >= 2) {
        return [Number(offset[0]) || 0, Number(offset[1]) || 0];
    }
    return [0, 0];
}

function clamp(value: number, min: number, max: number): number {
    if (max < min) {
        return min;
    }
    return Math.min(Math.max(value, min), max);
}

/**
 * Lightweight viewport-aware floating element positioner replacing @popperjs/core
 * for the workspace menus and popups that only need fixed-position placement,
 * offset, automatic flip, and viewport clamping.
 */
export function createPopper(
    reference: Element,
    floating: HTMLElement,
    options: FloatingPositionOptions = {},
): FloatingPositionInstance {
    const preferredPlacement: FloatingPlacement = options.placement ?? 'bottom-start';
    const [skidding, distance] = getOffset(options.modifiers);
    let destroyed = false;

    const position = () => {
        if (destroyed) {
            return;
        }
        const refRect = reference.getBoundingClientRect();
        const floatRect = floating.getBoundingClientRect();
        const floatWidth = floatRect.width || floating.offsetWidth || 0;
        const floatHeight = floatRect.height || floating.offsetHeight || 0;
        const vw = typeof window !== 'undefined' ? window.innerWidth : 0;
        const vh = typeof window !== 'undefined' ? window.innerHeight : 0;

        let placement: FloatingPlacement = preferredPlacement;
        let left = 0;
        let top = 0;

        if (placement === 'top-start' || placement === 'bottom-start') {
            const topCandidate = refRect.top - floatHeight - distance;
            const bottomCandidate = refRect.bottom + distance;

            if (placement === 'top-start' && topCandidate < VIEWPORT_MARGIN && vh - refRect.bottom > refRect.top) {
                placement = 'bottom-start';
            } else if (placement === 'bottom-start' && bottomCandidate + floatHeight > vh - VIEWPORT_MARGIN && refRect.top > vh - refRect.bottom) {
                placement = 'top-start';
            }

            left = refRect.left + skidding;
            top = placement === 'top-start' ? topCandidate : bottomCandidate;
        } else {
            const leftCandidate = refRect.left - floatWidth - distance;
            const rightCandidate = refRect.right + distance;

            if (placement === 'left' && leftCandidate < VIEWPORT_MARGIN && vw - refRect.right > refRect.left) {
                placement = 'right';
            } else if (placement === 'right' && rightCandidate + floatWidth > vw - VIEWPORT_MARGIN && refRect.left > vw - refRect.right) {
                placement = 'left';
            }

            left = placement === 'left' ? leftCandidate : rightCandidate;
            top = refRect.top + (refRect.height - floatHeight) / 2 + skidding;
        }

        if (vw > 0) {
            left = clamp(left, VIEWPORT_MARGIN, vw - floatWidth - VIEWPORT_MARGIN);
        }
        if (vh > 0) {
            top = clamp(top, VIEWPORT_MARGIN, vh - floatHeight - VIEWPORT_MARGIN);
        }

        floating.style.position = 'fixed';
        floating.style.left = `${Math.round(left)}px`;
        floating.style.top = `${Math.round(top)}px`;
        floating.style.margin = '0';
        floating.setAttribute('data-popper-placement', placement);
    };

    const onReposition = () => {
        if (!destroyed) {
            position();
        }
    };

    if (typeof window !== 'undefined') {
        window.addEventListener('resize', onReposition, { passive: true });
        window.addEventListener('scroll', onReposition, { capture: true, passive: true });
    }

    position();

    return {
        update: async () => {
            position();
        },
        destroy: () => {
            if (destroyed) {
                return;
            }
            destroyed = true;
            if (typeof window !== 'undefined') {
                window.removeEventListener('resize', onReposition);
                window.removeEventListener('scroll', onReposition, { capture: true });
            }
            floating.removeAttribute('data-popper-placement');
        },
    };
}
