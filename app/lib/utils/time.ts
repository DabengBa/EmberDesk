import moment, { type Moment } from 'moment';
import { getCurrentLocale } from '../i18n/runtime.ts';

export function formatTime(seconds: number): string {
    if (!isFinite(seconds) || isNaN(seconds)) {
        return '0:00';
    }

    const minutes = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${minutes}:${secs.toString().padStart(2, '0')}`;
}

export function sortMoments(a: Moment, b: Moment): number {
    if (a.isBefore(b)) {
        return 1;
    } else if (a.isAfter(b)) {
        return -1;
    }
    return 0;
}

const dateCache = new Map<unknown, Moment>();

function parseTimestamp(timestamp: unknown): string | undefined {
    if (!timestamp) return undefined;

    if (timestamp instanceof Date) {
        return timestamp.toISOString();
    }

    if (typeof timestamp === 'number' || (typeof timestamp === 'string' && /^\d+$/.test(timestamp))) {
        const unixTime = Number(timestamp);
        const isValid = Number.isFinite(unixTime) && !Number.isNaN(unixTime) && unixTime >= 0;
        if (!isValid) return undefined;
        return new Date(unixTime).toISOString();
    }

    if (typeof timestamp !== 'string') return undefined;

    if (moment(timestamp, moment.ISO_8601, true).isValid()) {
        return timestamp;
    }

    const convertFromMeridiemBased = ([, month, day, year, hour, minute, meridiem]: RegExpMatchArray) => {
        const monthNum = moment().month(month).format('MM');
        const hour24 = meridiem.toLowerCase() === 'pm' ? (parseInt(hour, 10) % 12) + 12 : parseInt(hour, 10) % 12;
        return `${year}-${monthNum}-${day.padStart(2, '0')}T${hour24.toString().padStart(2, '0')}:${minute.padStart(2, '0')}:00`;
    };

    const convertFromHumanized = ([, year, month, day, hour, min, sec, rawMs]: RegExpMatchArray) => {
        const ms = typeof rawMs !== 'undefined' ? `.${rawMs.padStart(3, '0')}` : '';
        return `${year.padStart(4, '0')}-${month.padStart(2, '0')}-${day.padStart(2, '0')}T${hour.padStart(2, '0')}:${min.padStart(2, '0')}:${sec.padStart(2, '0')}${ms}Z`;
    };

    const dtFmt: Array<{ callback: (m: RegExpMatchArray) => string; pattern: RegExp }> = [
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

export function timestampToMoment(timestamp: unknown): Moment {
    if (dateCache.has(timestamp)) {
        return dateCache.get(timestamp)!;
    }

    const iso8601 = parseTimestamp(timestamp);
    const objMoment = iso8601 ? moment(iso8601).locale(getCurrentLocale()) : moment.invalid();

    dateCache.set(timestamp, objMoment);
    return objMoment;
}
