export type OptionsMenuBranchVisibilityState = {
    showBackToMain: boolean;
};

const listeners = new Set<() => void>();
let state: OptionsMenuBranchVisibilityState = { showBackToMain: false };

export function getOptionsMenuBranchVisibilityState(): OptionsMenuBranchVisibilityState {
    return state;
}

export function subscribeOptionsMenuBranchVisibility(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

export function setOptionsMenuBranchVisibility(show: boolean): boolean {
    const showBackToMain = Boolean(show);
    state = { showBackToMain };
    listeners.forEach(listener => listener());
    return true;
}

export type OptionsMenuAvailability = { canRegenerate: boolean; canContinue: boolean };

let availability: OptionsMenuAvailability = { canRegenerate: false, canContinue: false };
const availabilityListeners = new Set<() => void>();

export const optionsMenuCloseRef: { current: (() => void) | null } = { current: null };

export function closeOptionsMenu() {
    optionsMenuCloseRef.current?.();
}

export function getOptionsMenuAvailability() {
    return availability;
}

export function subscribeOptionsMenuAvailability(listener: () => void) {
    availabilityListeners.add(listener);
    return () => { availabilityListeners.delete(listener); };
}

export function updateOptionsMenuState(patch: Partial<OptionsMenuAvailability>): boolean {
    if (availabilityListeners.size === 0) return false;
    const keys = Object.keys(patch) as (keyof OptionsMenuAvailability)[];
    if (keys.every(key => patch[key] === availability[key])) return true;
    availability = { ...availability, ...patch };
    availabilityListeners.forEach(listener => listener());
    return true;
}

