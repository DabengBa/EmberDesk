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
    format(pattern?: string): string;
    utc(): MomentLike;
    utcOffset(offset: number): MomentLike;
    locale(loc?: string): MomentLike;
    toString(): string;
}

const MONTH_NAME_MAP: Record<string, string> = {
    jan: '01', january: '01',
    feb: '02', february: '02',
    mar: '03', march: '03',
    apr: '04', april: '04',
    may: '05',
    jun: '06', june: '06',
    jul: '07', july: '07',
    aug: '08', august: '08',
    sep: '09', sept: '09', september: '09',
    oct: '10', october: '10',
    nov: '11', november: '11',
    dec: '12', december: '12',
};

const STRICT_ISO_8601_PATTERN = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

const FORMAT_TOKEN_PATTERN = /\[([^\]]*)\]|YYYY|YY|MMMM|MMM|MM|M|Do|DD|D|dddd|ddd|dd|d|HH|H|hh|h|mm|m|ss|s|SSS|A|a|ZZ|Z|X|x|LLLL|LLL|LL|L|LTS|LT/g;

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
    const fmt = (intlOptions: Intl.DateTimeFormatOptions) =>
        new Intl.DateTimeFormat(locale, {
            ...intlOptions,
            ...(parts.intlTimeZone ? { timeZone: parts.intlTimeZone } : {}),
        }).format(parts.intlDate);

    return pattern.replace(FORMAT_TOKEN_PATTERN, (token, escaped) => {
        if (escaped !== undefined) return escaped;
        const hours12 = parts.hours % 12 || 12;
        switch (token) {
            case 'YYYY': return pad(parts.year, 4);
            case 'YY': return pad(parts.year % 100);
            case 'MMMM': return fmt({ month: 'long' });
            case 'MMM': return fmt({ month: 'short' });
            case 'MM': return pad(parts.month + 1);
            case 'M': return String(parts.month + 1);
            case 'Do': return getOrdinal(parts.day);
            case 'DD': return pad(parts.day);
            case 'D': return String(parts.day);
            case 'dddd': return fmt({ weekday: 'long' });
            case 'ddd': return fmt({ weekday: 'short' });
            case 'dd': return fmt({ weekday: 'short' }).slice(0, 2);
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
            case 'LT': return fmt({ hour: 'numeric', minute: '2-digit' });
            case 'LTS': return fmt({ hour: 'numeric', minute: '2-digit', second: '2-digit' });
            case 'L': return fmt({ year: 'numeric', month: '2-digit', day: '2-digit' });
            case 'LL': return fmt({ year: 'numeric', month: 'long', day: 'numeric' });
            case 'LLL': return fmt({ year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
            case 'LLLL': return fmt({ weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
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
            const raw = (safeDate.getTime() - other.valueOf()) / unitToMs(unit);
            return float ? raw : Math.trunc(raw);
        },
        format: (pattern?: string) => (valid ? formatDate(safeDate, pattern, { locale, utcOffsetMinutes }) : 'Invalid date'),
        utc: () => createTimestampWrapper(valid ? safeDate : null, locale, 0),
        utcOffset: (offset: number) => {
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

const dateCache = new Map<unknown, MomentLike>();

function parseTimestamp(timestamp: unknown): string | undefined {
    if (!timestamp) return undefined;

    if (timestamp instanceof Date) {
        return Number.isNaN(timestamp.getTime()) ? undefined : timestamp.toISOString();
    }

    if (typeof timestamp === 'number' || (typeof timestamp === 'string' && /^\d+$/.test(timestamp))) {
        const unixTime = Number(timestamp);
        const isValid = Number.isFinite(unixTime) && !Number.isNaN(unixTime) && unixTime >= 0;
        if (!isValid) return undefined;
        return new Date(unixTime).toISOString();
    }

    if (typeof timestamp !== 'string') return undefined;

    if (STRICT_ISO_8601_PATTERN.test(timestamp)) {
        const parsed = new Date(timestamp);
        if (!Number.isNaN(parsed.getTime())) {
            return timestamp;
        }
    }

    const convertFromMeridiemBased = ([, month, day, year, hour, minute, meridiem]: RegExpMatchArray) => {
        const monthNum = MONTH_NAME_MAP[month.toLowerCase()];
        if (!monthNum) return undefined;
        const hour24 = meridiem.toLowerCase() === 'pm' ? (parseInt(hour, 10) % 12) + 12 : parseInt(hour, 10) % 12;
        return `${year}-${monthNum}-${day.padStart(2, '0')}T${hour24.toString().padStart(2, '0')}:${minute.padStart(2, '0')}:00`;
    };

    const convertFromHumanized = ([, year, month, day, hour, min, sec, rawMs]: RegExpMatchArray) => {
        const ms = typeof rawMs !== 'undefined' ? `.${rawMs.padStart(3, '0')}` : '';
        return `${year.padStart(4, '0')}-${month.padStart(2, '0')}-${day.padStart(2, '0')}T${hour.padStart(2, '0')}:${min.padStart(2, '0')}:${sec.padStart(2, '0')}${ms}Z`;
    };

    const dtFmt: Array<{ callback: (m: RegExpMatchArray) => string | undefined; pattern: RegExp }> = [
        { callback: convertFromMeridiemBased, pattern: /(\w+)\s(\d{1,2}),\s(\d{4})\s(\d{1,2}):(\d{1,2})(am|pm)/i },
        { callback: convertFromHumanized, pattern: /(\d{4})-(\d{1,2})-(\d{1,2})@(\d{1,2})h(\d{1,2})m(\d{1,2})s(\d{1,3})ms/ },
        { callback: convertFromHumanized, pattern: /(\d{4})-(\d{1,2})-(\d{1,2})@(\d{1,2})h(\d{1,2})m(\d{1,2})s/ },
        { callback: convertFromHumanized, pattern: /(\d{4})-(\d{1,2})-(\d{1,2}) @(\d{1,2})h (\d{1,2})m (\d{1,2})s (\d{1,3})ms/ },
    ];

    for (const x of dtFmt) {
        const rgxMatch = timestamp.match(x.pattern);
        if (!rgxMatch) continue;
        return x.callback(rgxMatch);
    }

    return undefined;
}

export function timestampToMoment(timestamp: unknown): MomentLike {
    if (dateCache.has(timestamp)) {
        return dateCache.get(timestamp)!;
    }

    const iso8601 = parseTimestamp(timestamp);
    const parsed = iso8601 ? new Date(iso8601) : null;
    const objMoment = createTimestampWrapper(parsed, getCurrentLocale());

    dateCache.set(timestamp, objMoment);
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
        return createTimestampWrapper(new Date(input), locale);
    }
    if (typeof input === 'string') {
        const normalized = parseTimestamp(input);
        if (normalized) {
            return createTimestampWrapper(new Date(normalized), locale);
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
