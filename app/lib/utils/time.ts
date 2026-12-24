import { getCurrentLocale } from '../i18n/runtime.ts';

export type DiffUnit = 'milliseconds' | 'ms' | 'seconds' | 's' | 'minutes' | 'm' | 'hours' | 'h' | 'days' | 'd';

export interface MomentLike {
    isValid(): boolean;
    toDate(): Date;
    toISOString(): string | null;
    valueOf(): number;
    unix(): number;
    isBefore(other: MomentLike): boolean;
    isAfter(other: MomentLike): boolean;
    diff(other: MomentLike, unit?: DiffUnit, float?: boolean): number;
    format: (pattern?: string) => string;
    utc(): MomentLike;
    utcOffset(offset: number): MomentLike;
    locale(loc?: string): MomentLike;
    toString(): string;
}

const MONTH_NAME_MAP: Record<string, number> = {
    jan: 1, january: 1,
    feb: 2, february: 2,
    mar: 3, march: 3,
    apr: 4, april: 4,
    may: 5,
    jun: 6, june: 6,
    jul: 7, july: 7,
    aug: 8, august: 8,
    sep: 9, sept: 9, september: 9,
    oct: 10, october: 10,
    nov: 11, november: 11,
    dec: 12, december: 12,
};

const STRICT_ISO_8601_PATTERN = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?(Z|[+-]\d{2}:?\d{2})?)?$/;

const FORMAT_TOKEN_PATTERN = /\[([^\]]*)\]|YYYY|YY|MMMM|MMM|MM|M|Do|DD|D|dddd|ddd|dd|d|HH|H|hh|h|mm|m|ss|s|SSS|A|a|ZZ|Z|X|x|LLLL|LLL|LL|L|LTS|LT/g;

const MAX_DATE_CACHE_SIZE = 2000;
const MAX_INTL_CACHE_SIZE = 256;

const intlFormatCache = new Map<string, Intl.DateTimeFormat>();

function getCachedIntlFormatter(
    locale: string,
    timeZone: string | undefined,
    key: string,
    intlOptions: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
    const cacheKey = `${locale}|${timeZone ?? ''}|${key}`;
    let formatter = intlFormatCache.get(cacheKey);
    if (!formatter) {
        if (intlFormatCache.size >= MAX_INTL_CACHE_SIZE) {
            const oldestKey = intlFormatCache.keys().next().value;
            if (oldestKey !== undefined) {
                intlFormatCache.delete(oldestKey);
            }
        }
        formatter = new Intl.DateTimeFormat(locale, {
            ...intlOptions,
            ...(timeZone ? { timeZone } : {}),
        });
        intlFormatCache.set(cacheKey, formatter);
    }
    return formatter;
}

function pad(value: number, width = 2): string {
    return String(value).padStart(width, '0');
}

function getOrdinal(day: number): string {
    const mod100 = day % 100;
    if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
    switch (day % 10) {
        case 1: return `${day}st`;
        case 2: return `${day}nd`;
        case 3: return `${day}rd`;
        default: return `${day}th`;
    }
}

function resolveLocale(locale?: string): string {
    const candidate = locale || getCurrentLocale() || 'en-US';
    try {
        return Intl.DateTimeFormat.supportedLocalesOf([candidate])[0] ?? 'en-US';
    } catch {
        return 'en-US';
    }
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
    if (month < 1 || month > 12 || day < 1 || day > 31) {
        return false;
    }
    const probe = new Date(Date.UTC(year, month - 1, day));
    return (
        probe.getUTCFullYear() === year
        && probe.getUTCMonth() === month - 1
        && probe.getUTCDate() === day
    );
}

function parseStrictIso8601(input: string): Date | null {
    const match = STRICT_ISO_8601_PATTERN.exec(input);
    if (!match) return null;

    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (!isValidCalendarDate(year, month, day)) {
        return null;
    }

    const hasTime = match[4] !== undefined;
    const hour = hasTime ? Number(match[4]) : 0;
    const minute = hasTime ? Number(match[5]) : 0;
    const second = match[6] !== undefined ? Number(match[6]) : 0;
    const ms = match[7] !== undefined ? Number(match[7].slice(0, 3).padEnd(3, '0')) : 0;

    if (hour > 23 || minute > 59 || second > 59) {
        return null;
    }

    const tz = match[8];
    if (!tz) {
        // Match Moment.js: ISO strings without an explicit timezone offset parse in local time.
        return new Date(year, month - 1, day, hour, minute, second, ms);
    }

    const normalizedTz = tz === 'Z' ? 'Z' : tz.replace(/^([+-]\d{2})(\d{2})$/, '$1:$2');
    const normalizedIso = `${pad(year, 4)}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}:${pad(second)}.${pad(ms, 3)}${normalizedTz}`;
    const parsed = new Date(normalizedIso);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function getDateParts(date: Date, utcOffsetMinutes?: number) {
    if (typeof utcOffsetMinutes === 'number' && Number.isFinite(utcOffsetMinutes)) {
        const shifted = new Date(date.getTime() + utcOffsetMinutes * 60_000);
        return {
            year: shifted.getUTCFullYear(),
            month: shifted.getUTCMonth(),
            day: shifted.getUTCDate(),
            weekday: shifted.getUTCDay(),
            hours: shifted.getUTCHours(),
            minutes: shifted.getUTCMinutes(),
            seconds: shifted.getUTCSeconds(),
            ms: shifted.getUTCMilliseconds(),
            offsetMinutes: utcOffsetMinutes,
            intlDate: shifted,
            intlTimeZone: 'UTC' as const,
        };
    }

    return {
        year: date.getFullYear(),
        month: date.getMonth(),
        day: date.getDate(),
        weekday: date.getDay(),
        hours: date.getHours(),
        minutes: date.getMinutes(),
        seconds: date.getSeconds(),
        ms: date.getMilliseconds(),
        offsetMinutes: -date.getTimezoneOffset(),
        intlDate: date,
        intlTimeZone: undefined,
    };
}

function formatOffset(offsetMinutes: number, withColon: boolean): string {
    const sign = offsetMinutes >= 0 ? '+' : '-';
    const abs = Math.abs(Math.trunc(offsetMinutes));
    const hours = pad(Math.floor(abs / 60));
    const minutes = pad(abs % 60);
    return withColon ? `${sign}${hours}:${minutes}` : `${sign}${hours}${minutes}`;
}

export function formatDate(
    date: Date,
    pattern = 'YYYY-MM-DDTHH:mm:ssZ',
    options: { locale?: string; utcOffsetMinutes?: number } = {},
): string {
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
        return 'Invalid date';
    }

    const locale = resolveLocale(options.locale);
    const parts = getDateParts(date, options.utcOffsetMinutes);
    const fmt = (key: string, intlOptions: Intl.DateTimeFormatOptions) =>
        getCachedIntlFormatter(locale, parts.intlTimeZone, key, intlOptions).format(parts.intlDate);

    return pattern.replace(FORMAT_TOKEN_PATTERN, (token, escaped) => {
        if (escaped !== undefined) return escaped;
        const hours12 = parts.hours % 12 || 12;
        switch (token) {
            case 'YYYY': return pad(parts.year, 4);
            case 'YY': return pad(Math.abs(parts.year) % 100);
            case 'MMMM': return fmt('MMMM', { month: 'long' });
            case 'MMM': return fmt('MMM', { month: 'short' });
            case 'MM': return pad(parts.month + 1);
            case 'M': return String(parts.month + 1);
            case 'Do': return getOrdinal(parts.day);
            case 'DD': return pad(parts.day);
            case 'D': return String(parts.day);
            case 'dddd': return fmt('dddd', { weekday: 'long' });
            case 'ddd': return fmt('ddd', { weekday: 'short' });
            case 'dd': return Array.from(fmt('ddd', { weekday: 'short' })).slice(0, 2).join('');
            case 'd': return String(parts.weekday);
            case 'HH': return pad(parts.hours);
            case 'H': return String(parts.hours);
            case 'hh': return pad(hours12);
            case 'h': return String(hours12);
            case 'mm': return pad(parts.minutes);
            case 'm': return String(parts.minutes);
            case 'ss': return pad(parts.seconds);
            case 's': return String(parts.seconds);
            case 'SSS': return pad(parts.ms, 3);
            case 'A': return parts.hours >= 12 ? 'PM' : 'AM';
            case 'a': return parts.hours >= 12 ? 'pm' : 'am';
            case 'Z': return formatOffset(parts.offsetMinutes, true);
            case 'ZZ': return formatOffset(parts.offsetMinutes, false);
            case 'X': return String(Math.floor(date.getTime() / 1000));
            case 'x': return String(date.getTime());
            case 'LT': return fmt('LT', { hour: 'numeric', minute: '2-digit' });
            case 'LTS': return fmt('LTS', { hour: 'numeric', minute: '2-digit', second: '2-digit' });
            case 'L': return fmt('L', { year: 'numeric', month: '2-digit', day: '2-digit' });
            case 'LL': return fmt('LL', { year: 'numeric', month: 'long', day: 'numeric' });
            case 'LLL': return fmt('LLL', { year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
            case 'LLLL': return fmt('LLLL', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
            default: return token;
        }
    });
}

function unitToMs(unit?: DiffUnit): number {
    switch (unit) {
        case 'seconds':
        case 's':
            return 1000;
        case 'minutes':
        case 'm':
            return 60_000;
        case 'hours':
        case 'h':
            return 3_600_000;
        case 'days':
        case 'd':
            return 86_400_000;
        case 'milliseconds':
        case 'ms':
        default:
            return 1;
    }
}

function createTimestampWrapper(
    date: Date | null,
    locale?: string,
    utcOffsetMinutes?: number,
): MomentLike {
    const valid = date instanceof Date && !Number.isNaN(date.getTime());
    const safeDate = valid ? new Date(date.getTime()) : new Date(NaN);

    return {
        isValid: () => valid,
        toDate: () => new Date(safeDate.getTime()),
        toISOString: () => (valid ? safeDate.toISOString() : null),
        valueOf: () => (valid ? safeDate.getTime() : NaN),
        unix: () => (valid ? Math.floor(safeDate.getTime() / 1000) : NaN),
        isBefore: (other: MomentLike) => valid && other?.isValid() && safeDate.getTime() < other.valueOf(),
        isAfter: (other: MomentLike) => valid && other?.isValid() && safeDate.getTime() > other.valueOf(),
        diff: (other: MomentLike, unit?: DiffUnit, float = false) => {
            if (!valid || !other?.isValid()) return NaN;
            let deltaMs = safeDate.getTime() - other.valueOf();
            if ((unit === 'days' || unit === 'd') && utcOffsetMinutes === undefined) {
                const otherDate = other.toDate();
                deltaMs += (otherDate.getTimezoneOffset() - safeDate.getTimezoneOffset()) * 60_000;
            }
            const raw = deltaMs / unitToMs(unit);
            const result = float ? raw : Math.trunc(raw);
            return Object.is(result, -0) ? 0 : result;
        },
        format: (pattern?: string) => (valid ? formatDate(safeDate, pattern, { locale, utcOffsetMinutes }) : 'Invalid date'),
        utc: () => createTimestampWrapper(valid ? safeDate : null, locale, 0),
        utcOffset: (offset: number) => {
            if (!Number.isFinite(offset)) {
                return createTimestampWrapper(valid ? safeDate : null, locale, utcOffsetMinutes);
            }
            const minutes = Math.abs(offset) < 16 ? offset * 60 : offset;
            return createTimestampWrapper(valid ? safeDate : null, locale, minutes);
        },
        locale: (loc?: string) => createTimestampWrapper(valid ? safeDate : null, loc ?? locale, utcOffsetMinutes),
        toString: () => (valid ? safeDate.toString() : 'Invalid date'),
    };
}

export function formatTime(seconds: number): string {
    if (!isFinite(seconds) || isNaN(seconds)) {
        return '0:00';
    }

    const minutes = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${minutes}:${secs.toString().padStart(2, '0')}`;
}

export function sortMoments(a: MomentLike, b: MomentLike): number {
    if (a.isBefore(b)) {
        return 1;
    } else if (a.isAfter(b)) {
        return -1;
    }
    return 0;
}

const dateCache = new Map<string, MomentLike>();

function parseTimestamp(timestamp: unknown): Date | null {
    if (timestamp === null || timestamp === undefined || timestamp === '') return null;

    if (timestamp instanceof Date) {
        return Number.isNaN(timestamp.getTime()) ? null : new Date(timestamp.getTime());
    }

    if (typeof timestamp === 'number' || (typeof timestamp === 'string' && /^\d+$/.test(timestamp))) {
        const unixTime = Number(timestamp);
        if (!Number.isFinite(unixTime) || unixTime < 0) return null;
        const parsed = new Date(unixTime);
        return Number.isNaN(parsed.getTime()) ? null : parsed;
    }

    if (typeof timestamp !== 'string') return null;

    const strictIso = parseStrictIso8601(timestamp);
    if (strictIso) {
        return strictIso;
    }

    const convertFromMeridiemBased = ([, month, day, year, hour, minute, meridiem]: RegExpMatchArray): Date | null => {
        const monthNum = MONTH_NAME_MAP[month.toLowerCase()];
        const yearNum = Number(year);
        const dayNum = Number(day);
        const hourNum = Number(hour);
        const minNum = Number(minute);
        if (!monthNum || hourNum < 1 || hourNum > 12 || minNum < 0 || minNum > 59 || !isValidCalendarDate(yearNum, monthNum, dayNum)) {
            return null;
        }
        const hour24 = meridiem.toLowerCase() === 'pm' ? (hourNum % 12) + 12 : hourNum % 12;
        return new Date(yearNum, monthNum - 1, dayNum, hour24, minNum, 0, 0);
    };

    const convertFromHumanized = ([, year, month, day, hour, min, sec, rawMs]: RegExpMatchArray): Date | null => {
        const yearNum = Number(year);
        const monthNum = Number(month);
        const dayNum = Number(day);
        const hourNum = Number(hour);
        const minNum = Number(min);
        const secNum = Number(sec);
        const msNum = rawMs !== undefined ? Number(rawMs.padStart(3, '0')) : 0;
        if (!isValidCalendarDate(yearNum, monthNum, dayNum) || hourNum > 23 || minNum > 59 || secNum > 59) {
            return null;
        }
        return new Date(Date.UTC(yearNum, monthNum - 1, dayNum, hourNum, minNum, secNum, msNum));
    };

    const dtFmt: Array<{ callback: (m: RegExpMatchArray) => Date | null; pattern: RegExp }> = [
        { callback: convertFromMeridiemBased, pattern: /(\w+)\s(\d{1,2}),\s(\d{4})\s(\d{1,2}):(\d{1,2})(am|pm)/i },
        { callback: convertFromHumanized, pattern: /(\d{4})-(\d{1,2})-(\d{1,2})@(\d{1,2})h(\d{1,2})m(\d{1,2})s(\d{1,3})ms/ },
        { callback: convertFromHumanized, pattern: /(\d{4})-(\d{1,2})-(\d{1,2})@(\d{1,2})h(\d{1,2})m(\d{1,2})s/ },
        { callback: convertFromHumanized, pattern: /(\d{4})-(\d{1,2})-(\d{1,2}) @(\d{1,2})h (\d{1,2})m (\d{1,2})s (\d{1,3})ms/ },
    ];

    for (const x of dtFmt) {
        const rgxMatch = timestamp.match(x.pattern);
        if (!rgxMatch) continue;
        const result = x.callback(rgxMatch);
        if (result) return result;
    }

    return null;
}

export function timestampToMoment(timestamp: unknown): MomentLike {
    const locale = getCurrentLocale();
    const isPrimitiveCacheable = typeof timestamp === 'string' || typeof timestamp === 'number';
    const cacheKey = isPrimitiveCacheable ? `${locale}::${typeof timestamp}:${timestamp}` : null;

    if (cacheKey !== null && dateCache.has(cacheKey)) {
        return dateCache.get(cacheKey)!;
    }

    const parsed = parseTimestamp(timestamp);
    const objMoment = createTimestampWrapper(parsed, locale);

    if (cacheKey !== null) {
        if (dateCache.size >= MAX_DATE_CACHE_SIZE) {
            const oldestKey = dateCache.keys().next().value;
            if (oldestKey !== undefined) {
                dateCache.delete(oldestKey);
            }
        }
        dateCache.set(cacheKey, objMoment);
    }
    return objMoment;
}

export function createDateWrapper(input?: unknown, options: { locale?: string } = {}): MomentLike {
    const locale = options.locale ?? getCurrentLocale();
    if (input === undefined) {
        return createTimestampWrapper(new Date(), locale);
    }
    if (input instanceof Date) {
        return createTimestampWrapper(input, locale);
    }
    if (typeof input === 'number') {
        return createTimestampWrapper(Number.isFinite(input) ? new Date(input) : null, locale);
    }
    if (typeof input === 'string') {
        const parsedStrict = parseTimestamp(input);
        if (parsedStrict) {
            return createTimestampWrapper(parsedStrict, locale);
        }
        const parsed = new Date(input);
        return createTimestampWrapper(Number.isNaN(parsed.getTime()) ? null : parsed, locale);
    }
    return createTimestampWrapper(null, locale);
}

/**
 * Humanizes a duration in milliseconds using Moment.js relative time thresholds.
 */
export function humanizeDuration(diffMs: number, { withSuffix = false }: { withSuffix?: boolean } = {}): string {
    if (!Number.isFinite(diffMs)) {
        return 'Invalid date';
    }

    const absSeconds = Math.round(Math.abs(diffMs) / 1000);
    const absMinutes = Math.round(absSeconds / 60);
    const absHours = Math.round(absMinutes / 60);
    const absDays = Math.round(absHours / 24);
    const absMonths = Math.round(absDays / 30);
    const absYears = Math.round(absDays / 365);

    let text: string;
    if (absSeconds <= 44) {
        text = 'a few seconds';
    } else if (absSeconds <= 89) {
        text = 'a minute';
    } else if (absMinutes <= 44) {
        text = `${absMinutes} minutes`;
    } else if (absMinutes <= 89) {
        text = 'an hour';
    } else if (absHours <= 21) {
        text = `${absHours} hours`;
    } else if (absHours <= 35) {
        text = 'a day';
    } else if (absDays <= 25) {
        text = `${absDays} days`;
    } else if (absDays <= 45) {
        text = 'a month';
    } else if (absDays <= 319) {
        text = `${Math.max(2, absMonths)} months`;
    } else if (absDays <= 547) {
        text = 'a year';
    } else {
        text = `${Math.max(2, absYears)} years`;
    }

    if (!withSuffix) {
        return text;
    }

    return diffMs < 0 ? `${text} ago` : `in ${text}`;
}
