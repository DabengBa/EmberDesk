export const shiftUpByOne = (e: number, i: number, a: number[]): number => (a[i] = e + 1);

export const shiftDownByOne = (e: number, i: number, a: number[]): number => (a[i] = e - 1);

export function onlyUnique<T>(value: T, index: number, array: T[]): boolean {
    return array.indexOf(value) === index;
}

export function removeFromArray<T>(array: T[], item: T): boolean {
    const index = array.indexOf(item);
    if (index === -1) return false;
    array.splice(index, 1);
    return true;
}

export function normalizeArray<T>(arr: T[] | null | undefined): T[] {
    return [...new Set((arr ?? []).map(s => (typeof s === 'string' ? s.trim() : s) as T).filter(Boolean))];
}

export function shuffle<T>(array: T[]): T[] {
    let currentIndex = array.length;
    let randomIndex: number;

    while (currentIndex !== 0) {
        randomIndex = Math.floor(Math.random() * currentIndex);
        currentIndex--;
        [array[currentIndex], array[randomIndex]] = [
            array[randomIndex],
            array[currentIndex],
        ];
    }
    return array;
}
