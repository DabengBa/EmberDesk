import { getSharedHotswapPorts } from './hotswap-ports.ts';

export function getHotswapEntitiesList(options) {
    return getSharedHotswapPorts().getEntitiesList(options);
}

export function buildHotswapAvatarList(...args) {
    return getSharedHotswapPorts().buildAvatarList(...args);
}

export function setHotswapActiveCharacter(entityOrKey) {
    return getSharedHotswapPorts().setActiveCharacter(entityOrKey);
}
