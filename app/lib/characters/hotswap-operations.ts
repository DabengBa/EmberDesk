import { getSharedHotswapPorts } from './hotswap-ports.ts';

export function getHotswapEntitiesList(options?: Record<string, unknown>) {
    return getSharedHotswapPorts().getEntitiesList(options);
}

export function buildHotswapAvatarList(...args: unknown[]) {
    return getSharedHotswapPorts().buildAvatarList(...args);
}

export function setHotswapActiveCharacter(entityOrKey: unknown) {
    return getSharedHotswapPorts().setActiveCharacter(entityOrKey);
}
