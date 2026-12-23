export type StructuredCloneMapOptions = {
    cloneOnGet?: boolean;
    cloneOnSet?: boolean;
};

/**
 * A specialized Map class that provides consistent data storage by performing deep cloning of values.
 */
export class StructuredCloneMap<K = unknown, V = unknown> extends Map<K, V> {
    cloneOnGet: boolean;
    cloneOnSet: boolean;

    constructor({ cloneOnGet = true, cloneOnSet = true }: StructuredCloneMapOptions = {}) {
        super();
        this.cloneOnGet = cloneOnGet;
        this.cloneOnSet = cloneOnSet;
    }

    override set(key: K, value: V): this {
        if (!this.cloneOnSet) {
            return super.set(key, value);
        }

        const clonedValue = structuredClone(value);
        super.set(key, clonedValue);
        return this;
    }

    override get(key: K): V | undefined {
        if (!this.cloneOnGet) {
            return super.get(key);
        }

        const value = super.get(key);
        if (value === undefined) {
            return undefined;
        }
        return structuredClone(value);
    }
}
