import { toSafeString } from '../utils/string.ts';
/** Renders message HTML in opaque-origin iframes inside the owning row. */

export const FRONTEND_FRAME_MARKERS = Object.freeze(['html>', '<head>', '<body'] as const);

export const FRONTEND_FRAME_SLOT_CLASS = 'ed-frontend-frame';
export const FRONTEND_FRAME_SLOT_ATTR = 'data-frontend-slot';
export const FRONTEND_FRAME_IFRAME_CLASS = 'ed-frontend-frame__iframe';
export const FRONTEND_CODE_TOGGLE_CLASS = 'ed-code-collapse-toggle';
export const FRONTEND_CODE_COLLAPSED_ATTR = 'data-ed-code-collapsed';

export const FRONTEND_FRAME_EVENTS = Object.freeze({
    started: 'frontend_frame_render_started',
    ended: 'frontend_frame_render_ended',
} as const);

/** Document-level signal asking mounted rows to re-run their frame scan. */
export const FRONTEND_FRAMES_CHANGED_EVENT = 'ed:frontend-frames-changed';

export const FRONTEND_FRAME_COLLAPSE_MODES = Object.freeze(['all', 'none'] as const);
export type FrontendFrameCollapseMode = (typeof FRONTEND_FRAME_COLLAPSE_MODES)[number];

export interface FrontendFrameSettings {
    enabled: boolean;
    depth: number;
    auto_turns: number;
    depth_ignore_hidden: boolean;
    collapse_code_block: FrontendFrameCollapseMode;
    skip_highlight: boolean;
}

export const DEFAULT_FRONTEND_FRAME_SETTINGS: Readonly<FrontendFrameSettings> = Object.freeze({
    enabled: true,
    depth: 0,
    auto_turns: 5,
    depth_ignore_hidden: true,
    collapse_code_block: 'none',
    skip_highlight: true,
});

function isCollapseMode(value: unknown): value is FrontendFrameCollapseMode {
    return typeof value === 'string' && (FRONTEND_FRAME_COLLAPSE_MODES as readonly string[]).includes(value);
}

/**
 * Normalizes a persisted `power_user.frontend_frames` value. The settings load
 * path shallow-assigns `power_user`, so stored partial/garbage values must be
 * rebuilt against defaults here.
 */
export function normalizeFrontendFramesSettings(value: unknown): FrontendFrameSettings {
    const defaults = DEFAULT_FRONTEND_FRAME_SETTINGS;
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return { ...defaults };
    }
    const input = value as Record<string, unknown>;
    const boolOr = (key: 'enabled' | 'depth_ignore_hidden' | 'skip_highlight'): boolean =>
        typeof input[key] === 'boolean' ? input[key] : defaults[key];
    return {
        enabled: boolOr('enabled'),
        auto_turns: typeof input.auto_turns === 'number' && Number.isInteger(input.auto_turns) && input.auto_turns > 0
            ? input.auto_turns : defaults.auto_turns,
        depth: typeof input.depth === 'number' && Number.isInteger(input.depth) && input.depth >= 0
            ? input.depth : defaults.depth,
        depth_ignore_hidden: boolOr('depth_ignore_hidden'),
        collapse_code_block: isCollapseMode(input.collapse_code_block)
            ? input.collapse_code_block
            : defaults.collapse_code_block,
        skip_highlight: boolOr('skip_highlight'),
    };
}

/**
 * Upstream-compatible detection: a `<pre>` is a frontend document when its text
 * content contains `html>`, `<head>`, or `<body`.
 */
export function isFrontendContent(text: unknown): boolean {
    const value = toSafeString(text ?? '');
    return FRONTEND_FRAME_MARKERS.some(marker => value.includes(marker));
}

/**
 * Lists `<pre>` blocks under `rootEl` that qualify as frontend documents and are
 * not already wrapped in a frame slot. Visibility is intentionally NOT a filter:
 * blocks inside closed `<details>` still render, matching upstream.
 */
export function findFrontendBlocks(rootEl: ParentNode | null | undefined): HTMLPreElement[] {
    if (!rootEl || typeof rootEl.querySelectorAll !== 'function') {
        return [];
    }
    return Array.from(rootEl.querySelectorAll<HTMLPreElement>('pre'))
        .filter(pre => !pre.closest(`.${FRONTEND_FRAME_SLOT_CLASS}`) && isFrontendContent(pre.textContent));
}

export interface ComputeDepthEligibleOptions {
    messageId?: string | number;
    renderedIds?: ReadonlyArray<string | number>;
    isSystemById?: Record<string, boolean>;
    depth?: number;
    depthIgnoreHidden?: boolean;
}

/**
 * Computes whether a message may mount frames under the render-depth window.
 * `depth` counts floors from the newest rendered message backwards; `0` means
 * all rendered floors. With `depthIgnoreHidden`, `is_system` floors neither
 * render frames nor consume depth budget.
 */
export function computeDepthEligible({
    messageId,
    renderedIds,
    isSystemById = {},
    depth = 0,
    depthIgnoreHidden = true,
}: ComputeDepthEligibleOptions = {}): boolean {
    if (messageId == null) {
        return false;
    }
    const id = String(messageId);
    const ids = Array.isArray(renderedIds) ? renderedIds.map(String) : [];
    if (!ids.includes(id)) {
        return false;
    }
    if (depthIgnoreHidden && isSystemById[id] === true) {
        return false;
    }
    if (!Number.isFinite(depth) || depth <= 0) {
        return true;
    }
    let counted = 0;
    for (let index = ids.length - 1; index >= 0; index--) {
        const rowId = ids[index];
        if (depthIgnoreHidden && isSystemById[rowId] === true) {
            continue;
        }
        counted += 1;
        if (rowId === id) {
            return counted <= depth;
        }
        if (counted > depth) {
            return false;
        }
    }
    return false;
}

export function appendPresentationClass(element: Element, className: string | undefined): void {
    if (className) {
        const current = typeof element.className === 'string' ? element.className : '';
        element.className = `${current} ${className}`.trim();
    }
}

/**
 * Removes one mounted frame slot: the inert source `<pre>` is restored to the
 * slot's position and the iframe subtree is destroyed.
 */
export function unmountFrontendSlot(slot: Element): void {
    const template = slot.querySelector<HTMLTemplateElement>(':scope > template');
    const pre = template?.content?.firstElementChild;
    if (pre instanceof HTMLElement) {
        slot.replaceWith(pre);
    } else {
        slot.remove();
    }
}

/**
 * Undoes all frame slots and generic code-collapse decorations under `rootEl`.
 */
export function unmountFrontendFrames(rootEl: ParentNode | null | undefined): void {
    if (!rootEl || typeof rootEl.querySelectorAll !== 'function') {
        return;
    }
    rootEl.querySelectorAll(`.${FRONTEND_FRAME_SLOT_CLASS}`).forEach(slot => unmountFrontendSlot(slot));
    rootEl.querySelectorAll(`.${FRONTEND_CODE_TOGGLE_CLASS}`).forEach(toggle => toggle.remove());
    rootEl.querySelectorAll(`pre[${FRONTEND_CODE_COLLAPSED_ATTR}]`).forEach(pre => {
        if (pre instanceof HTMLElement) {
            pre.style.display = '';
        }
        pre.removeAttribute(FRONTEND_CODE_COLLAPSED_ATTR);
    });
}
