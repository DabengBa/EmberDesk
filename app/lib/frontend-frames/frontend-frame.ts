export {
    FRONTEND_CODE_COLLAPSED_ATTR, FRONTEND_CODE_TOGGLE_CLASS,
    FRONTEND_FRAME_COLLAPSE_MODES, FRONTEND_FRAME_EVENTS,
    FRONTEND_FRAME_IFRAME_CLASS, FRONTEND_FRAME_MARKERS,
    FRONTEND_FRAME_SLOT_ATTR, FRONTEND_FRAME_SLOT_CLASS,
    FRONTEND_FRAMES_CHANGED_EVENT, DEFAULT_FRONTEND_FRAME_SETTINGS,
} from './frontend-frame-base.ts';
export type {
    ComputeDepthEligibleOptions,
    FrontendFrameCollapseMode,
    FrontendFrameSettings,
} from './frontend-frame-base.ts';
export {
    computeDepthEligible, findFrontendBlocks, isFrontendContent,
    normalizeFrontendFramesSettings, unmountFrontendFrames, unmountFrontendSlot,
} from './frontend-frame-base.ts';
export {
    clearFrontendFrameHeightCache, getCachedFrontendFrameHeight, setCachedFrontendFrameHeight,
} from './frontend-frame-cache.ts';
export { mountFrontendFrames } from './frontend-frame-mount.ts';
export type { FrontendFrameContext, FrontendFramePresentationClasses } from './frontend-frame-mount.ts';
