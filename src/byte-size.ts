const BYTE_UNITS = {
    b: 1,
    kb: 1024,
    mb: 1024 ** 2,
    gb: 1024 ** 3,
    tb: 1024 ** 4,
    pb: 1024 ** 5,
} as const;

type ByteUnitKey = keyof typeof BYTE_UNITS;

const PARSE_PATTERN = /^((-|\+)?(\d+(?:\.\d+)?)) *(kb|mb|gb|tb|pb)$/i;
const TRIM_DECIMALS_PATTERN = /(?:\.0*|(\.[^0]+)0+)$/;

/**
 * Formats a byte count into a human-readable string (e.g. "1.5MB", "256KB").
 * Matches the default output of the `bytes` package.
 */
export function formatByteSize(value: number): string | null {
    if (!Number.isFinite(value)) {
        return null;
    }

    const mag = Math.abs(value);
    let unit: 'B' | 'KB' | 'MB' | 'GB' | 'TB' | 'PB';
    if (mag >= BYTE_UNITS.pb) {
        unit = 'PB';
    } else if (mag >= BYTE_UNITS.tb) {
        unit = 'TB';
    } else if (mag >= BYTE_UNITS.gb) {
        unit = 'GB';
    } else if (mag >= BYTE_UNITS.mb) {
        unit = 'MB';
    } else if (mag >= BYTE_UNITS.kb) {
        unit = 'KB';
    } else {
        unit = 'B';
    }

    const scaled = value / BYTE_UNITS[unit.toLowerCase() as ByteUnitKey];
    const formatted = scaled.toFixed(2).replace(TRIM_DECIMALS_PATTERN, '$1');
    return `${formatted}${unit}`;
}

/**
 * Parses a byte-size string (e.g. "256kb", "8mb", "1 GB") or number into an integer byte count.
 * Matches the behavior of `bytes.parse`.
 */
export function parseByteSize(val: string | number): number | null {
    if (typeof val === 'number') {
        return Number.isFinite(val) ? val : null;
    }

    if (typeof val !== 'string') {
        return null;
    }

    const match = PARSE_PATTERN.exec(val);
    let floatValue: number;
    let unit: ByteUnitKey = 'b';

    if (!match) {
        floatValue = Number.parseInt(val, 10);
    } else {
        floatValue = Number.parseFloat(match[1]);
        unit = match[4].toLowerCase() as ByteUnitKey;
    }

    if (Number.isNaN(floatValue)) {
        return null;
    }

    return Math.floor(BYTE_UNITS[unit] * floatValue);
}
