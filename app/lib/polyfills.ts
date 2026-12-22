// Runtime polyfills for older Safari engines (Object.hasOwn, Array.prototype.{findLastIndex,toSorted}).
type PolyfilledArrayPrototype = typeof Array.prototype & {
    findLastIndex?: <T>(
        this: T[],
        callback: (value: T, index: number, array: T[]) => unknown,
        thisArg?: unknown,
    ) => number;
    toSorted?: <T>(
        this: T[],
        compareFunction?: (a: T, b: T) => number,
    ) => T[];
};

if (!Object.hasOwn) {
    Object.hasOwn = function hasOwnPolyfill(obj: object, prop: PropertyKey): boolean {
        return Object.prototype.hasOwnProperty.call(obj, prop);
    };
}

const arrayPrototype = Array.prototype as PolyfilledArrayPrototype;

if (!arrayPrototype.findLastIndex) {
    arrayPrototype.findLastIndex = function findLastIndexPolyfill<T>(
        this: T[],
        callback: (value: T, index: number, array: T[]) => unknown,
        thisArg?: unknown,
    ): number {
        for (let i = this.length - 1; i >= 0; i--) {
            if (callback.call(thisArg, this[i], i, this)) return i;
        }
        return -1;
    };
}

if (!arrayPrototype.toSorted) {
    arrayPrototype.toSorted = function toSortedPolyfill<T>(
        this: T[],
        compareFunction?: (a: T, b: T) => number,
    ): T[] {
        return this.slice().sort(compareFunction);
    };
}
