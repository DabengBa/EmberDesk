let negativeLookbehindSupported: boolean | undefined;

export function canUseNegativeLookbehind(): boolean {
    if (typeof negativeLookbehindSupported !== 'boolean') {
        try {
            new RegExp('(?<!_)');
            negativeLookbehindSupported = true;
        } catch {
            negativeLookbehindSupported = false;
        }
    }
    return negativeLookbehindSupported;
}

export function toSafeString(value: unknown, fallback = ''): string {
    if (value == null) return fallback;
    if (typeof value === 'string') return value;
    if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint' || typeof value === 'symbol') {
        return String(value);
    }
    if (value instanceof Error) return value.message || fallback || value.name;
    if (value instanceof Date || value instanceof RegExp || value instanceof URL) return value.toString();
    if (Array.isArray(value)) return value.map(item => toSafeString(item)).join(',');
    return fallback;
}

export function escapeHtml(str: unknown): string {
    return toSafeString(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export function isValidUrl(value: string): boolean {
    try {
        new URL(value);
        return true;
    } catch {
        return false;
    }
}

export function stringFormat(format: string, ...args: unknown[]): string {
    return format.replace(/{(\d+)}/g, (match, number) => {
        const index = Number(number);
        return typeof args[index] !== 'undefined' ? (args[index] === null ? 'null' : toSafeString(args[index])) : match;
    });
}

export function trimSpaces<T>(input: T): T {
    if (!input || typeof input !== 'string') {
        return input;
    }
    return input.trim() as T;
}

export function trimToEndSentence(input: string): string {
    if (!input) {
        return '';
    }

    const isEmoji = (x: string) => /(\p{Emoji_Presentation}|\p{Extended_Pictographic})/gu.test(x);
    const punctuation = new Set(['.', '!', '?', '*', '"', ')', '}', '`', ']', '$', '。', '！', '？', '”', '）', '】', '’', '」', '_']);
    let last = -1;

    const characters = Array.from(input);
    for (let i = characters.length - 1; i >= 0; i--) {
        const char = characters[i];
        const emoji = isEmoji(char);

        if (punctuation.has(char) || emoji) {
            if (!emoji && i > 0 && /[\s\n]/.test(characters[i - 1])) {
                last = i - 1;
            } else {
                last = i;
            }
            break;
        }
    }

    if (last === -1) {
        return input.trimEnd();
    }

    return characters.slice(0, last + 1).join('').trimEnd();
}

export function countOccurrences(str: string, character: string): number {
    let count = 0;
    for (let i = 0; i < str.length; i++) {
        if (str.substring(i, i + character.length) === character) {
            count++;
        }
    }
    return count;
}

export function isTrueBoolean(arg: string | null | undefined): boolean {
    return ['on', 'true', '1'].includes(arg?.trim()?.toLowerCase() ?? '');
}

export function isFalseBoolean(arg: string | null | undefined): boolean {
    return ['off', 'false', '0'].includes(arg?.trim()?.toLowerCase() ?? '');
}

export function convertValueType(value: any, type: unknown): any {
    if (typeof type !== 'string') {
        return value;
    }

    switch (type.trim().toLowerCase()) {
        case 'string':
        case 'str':
            return String(value);

        case 'null':
            return null;

        case 'undefined':
        case 'none':
            return undefined;

        case 'number':
            return Number(value);

        case 'int':
            return parseInt(value, 10);

        case 'float':
            return parseFloat(value);

        case 'boolean':
        case 'bool':
            return isTrueBoolean(value);

        case 'list':
        case 'array':
            try {
                const parsedArray = JSON.parse(value);
                if (Array.isArray(parsedArray)) {
                    return parsedArray;
                }
                return [];
            } catch {
                return [];
            }

        case 'object':
        case 'dict':
        case 'dictionary':
            try {
                const parsedObject = JSON.parse(value);
                if (typeof parsedObject === 'object') {
                    return parsedObject;
                }
                return {};
            } catch {
                return {};
            }

        default:
            return value;
    }
}

export function regexFromString(input: string): RegExp | undefined {
    try {
        const m = input.match(/(\/?)(.+)\1([a-z]*)/i);
        if (!m) return undefined;

        if (m[3] && !/^(?!.*?(.).*?\1)[gmixXsuUAJ]+$/.test(m[3])) {
            return RegExp(input);
        }

        return new RegExp(m[2], m[3]);
    } catch {
        return undefined;
    }
}

function compareIgnoreCaseAndAccents<T>(
    a: string | null | undefined,
    b: string | null | undefined,
    comparisonFunction: (x: string | null | undefined, y: string | null | undefined) => T,
): T {
    if (!a || !b) return comparisonFunction(a, b);
    const normalizedA = a.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const normalizedB = b.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    return comparisonFunction(normalizedA, normalizedB);
}

export function includesIgnoreCaseAndAccents(text: string | null | undefined, searchTerm: string | null | undefined): boolean {
    return compareIgnoreCaseAndAccents(text, searchTerm, (a, b) => b != null && a?.includes(b) === true);
}

export function equalsIgnoreCaseAndAccents(a: string | null | undefined, b: string | null | undefined): boolean {
    return compareIgnoreCaseAndAccents(a, b, (x, y) => x === y);
}

export function uuidv4(): string {
    if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
        return crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = Math.random() * 16 | 0;
        const v = c === 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
    });
}

export function getUniqueName(
    baseName: string,
    exists: (name: string) => boolean,
    {
        nameBuilder = null,
        maxTries = 1000,
        startIndex = 1,
    }: {
        nameBuilder?: ((base: string, index: number) => string) | null;
        maxTries?: number;
        startIndex?: number;
    } = {},
): string | null {
    const build = nameBuilder ?? ((base: string, i: number) => (i === 0 ? base : `${base} (${i})`));
    let i = startIndex;
    while (i < maxTries + startIndex) {
        const name = build(baseName, i);
        if (!exists(name)) {
            return name;
        }
        i++;
    }
    return null;
}

export function getFreeName(
    name: string,
    list: string[],
    numberFormatter: (n: number) => string = (n) => ` #${n}`,
): string {
    if (!list.includes(name)) {
        return name;
    }
    let counter = 1;
    while (list.includes(`${name} #${counter}`)) {
        counter++;
    }
    return `${name}${numberFormatter(counter)}`;
}

export function humanFileSize(bytes: number, si = false, dp = 1): string {
    const thresh = si ? 1000 : 1024;

    if (Math.abs(bytes) < thresh) {
        return `${bytes} B`;
    }

    const units = si
        ? ['kB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB']
        : ['KiB', 'MiB', 'GiB', 'TiB', 'PiB', 'EiB', 'ZiB', 'YiB'];
    let u = -1;
    const r = 10 ** dp;

    let value = bytes;
    do {
        value /= thresh;
        ++u;
    } while (Math.round(Math.abs(value) * r) / r >= thresh && u < units.length - 1);

    return `${value.toFixed(dp)} ${units[u]}`;
}
