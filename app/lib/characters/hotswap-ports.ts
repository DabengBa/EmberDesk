export interface HotswapCharacterPorts {
    getEntitiesList(options?: Record<string, unknown>): unknown[];
    buildAvatarList(...args: unknown[]): unknown;
    setActiveCharacter(entityOrKey: unknown): unknown;
}

export interface HotswapSettingsLifecyclePort {
    setActiveCharacter(entityOrKey: unknown): unknown;
}

export interface RossHotswapPorts extends Omit<HotswapCharacterPorts, 'setActiveCharacter'> {
    settingsLifecycle: HotswapSettingsLifecyclePort;
}

let sharedHotswapPorts: HotswapCharacterPorts | undefined;

export function installSharedHotswapPorts(ports: HotswapCharacterPorts): () => void {
    const previous = sharedHotswapPorts;
    sharedHotswapPorts = ports;
    return () => {
        if (sharedHotswapPorts === ports) sharedHotswapPorts = previous;
    };
}

export function resetSharedHotswapPorts(): void {
    sharedHotswapPorts = undefined;
}

export function getSharedHotswapPorts(): HotswapCharacterPorts {
    return sharedHotswapPorts ?? {
        getEntitiesList: () => [],
        buildAvatarList: () => undefined,
        setActiveCharacter: () => undefined,
    };
}

export function setRossHotswapPorts(ports: RossHotswapPorts): void {
    installSharedHotswapPorts({
        getEntitiesList: ports.getEntitiesList,
        buildAvatarList: ports.buildAvatarList,
        setActiveCharacter: entityOrKey => ports.settingsLifecycle.setActiveCharacter(entityOrKey),
    });
}
