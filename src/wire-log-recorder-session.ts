import { truncateBody } from './wire-log-store.ts';
import { createSseAssembler } from './wire-log-tap.ts';
import { extractUsage } from './wire-log-recorder.ts';
import type { WireLogResponse, WireRecord } from './wire-log-store.ts';
import { toSafeString } from './object-utils.ts';

type StreamOptions = { captureBody: boolean; maxFileBytes: number; redact: string[] };
type ErrorSink = (message: string, error: unknown) => void;
type ResponseDetails = { status?: number; statusText?: string; headers?: Record<string, unknown>; body?: unknown; durationMs?: number; bytes?: number; usage?: WireLogResponse['usage'] };


function buildNonStreamResponse(details: ResponseDetails = {}, options: StreamOptions, startedAt: number): WireLogResponse {
    const { status, statusText = '', headers = {}, durationMs, bytes, usage } = details;
    const hasBody = Object.hasOwn(details, 'body');
    const responseBody = hasBody ? details.body : null;
    const serializedBytes = hasBody ? truncateBody(responseBody, Number.POSITIVE_INFINITY).bytes : 0;
    const truncated = truncateBody(options.captureBody ? responseBody : null, options.maxFileBytes);
    return {
        status: Number.isFinite(status) ? status : null,
        statusText: String(statusText ?? ''),
        headers: redactResponseHeaders(headers, options.redact),
        streamed: false,
        body: truncated.value,
        usage: usage ?? extractUsage(responseBody),
        bytes: bytes ?? serializedBytes,
        truncated: truncated.truncated,
        durationMs: Number.isFinite(durationMs) ? durationMs : Math.round(performance.now() - startedAt),
        ttftMs: null,
        chunks: null,
    };
}


function createStream({ status, statusText = '', headers = {} }: ResponseDetails, captureBody: boolean, options: StreamOptions, startedAt: number, onError: ErrorSink, settle: (status: string, response: WireLogResponse) => void, setSnapshot: (snapshot: () => WireLogResponse, finish: () => void) => void) {
    const assembler = options.captureBody && captureBody ? createSseAssembler() : null;
    const chunks: Buffer[] = [];
    let capturedBytes = 0;
    let bytes = 0;
    let count = 0;
    let ttftMs: number | null = null;
    let usage: WireLogResponse['usage'] = null;
    const responseMeta = {
        status: Number.isFinite(status) ? status : null,
        statusText: String(statusText ?? ''),
        headers: redactResponseHeaders(headers, options.redact),
    };

    /**
     * @param {Buffer|string} chunk Raw response bytes
     */
    function onChunk(chunk: Buffer | string) {
        try {
            const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk ?? ''), 'utf8');
            bytes += buffer.byteLength;
            count += 1;
            if (ttftMs === null) {
                ttftMs = Math.round(performance.now() - startedAt);
            }
            if (!assembler) {
                return;
            }
            const remaining = Math.max(0, options.maxFileBytes - capturedBytes);
            if (remaining > 0) {
                const captured = buffer.subarray(0, remaining);
                chunks.push(Buffer.from(captured));
                assembler.push(captured);
                capturedBytes += captured.byteLength;
            }
        } catch (error) {
            onError('wire log chunk capture failed', error);
        }
    }

    /**
     * Builds the response projection from whatever has arrived so far.
     * Used both for normal completion and for aborted streams, so an
     * interrupted generation still records its partial evidence.
     * @returns {object} Response projection
     */
    function buildResponse() {
        const assembled = assembler ? assembler.finish() : null;
        const raw = assembler ? Buffer.concat(chunks).toString('utf8') : '';
        const rawTruncated = bytes > options.maxFileBytes
            ? { value: { __truncated: true, bytes, limit: options.maxFileBytes }, truncated: true }
            : { value: raw, truncated: false };
        return {
            ...responseMeta,
            streamed: true,
            body: assembler
                ? { kind: 'sse', raw: rawTruncated.value, rawTruncated: rawTruncated.truncated, assembled }
                : null,
            // A provider that never sends a usage event leaves this null.
            usage: usage ?? assembled?.usage ?? null,
            bytes,
            durationMs: Math.round(performance.now() - startedAt),
            ttftMs,
            chunks: count,
            truncated: bytes > options.maxFileBytes,
        };
    }

    setSnapshot(buildResponse, finishStream);

    /**
     * Finalizes the streaming record. Safe to call once; later calls
     * are ignored through `settle`.
     */
    function finishStream() {
        try {
            settle('completed', buildResponse());
        } catch (error) {
            onError('wire log stream finalize failed', error);
        }
    }

    return { onChunk, finishStream, onUsage(value: WireLogResponse['usage']) { if (value) usage = value; } };
}


function redactResponseHeaders(headers: unknown, redact: string[]): Record<string, string> {
    if (!headers || typeof headers !== 'object') {
        return {};
    }
    /** @type {Record<string, string>} */
    const result: Record<string, string> = {};
    const masked = new Set(redact);
    for (const [key, value] of Object.entries(headers)) {
        result[key] = masked.has(key.toLowerCase()) ? '***redacted***' : String(value);
    }
    return result;
}


export function createRecordSession(record: WireRecord, options: StreamOptions, onError: ErrorSink, scheduleWrite: (record: WireRecord) => void) {
    const startedAt = performance.now();
    let settled = false;
    /** @type {null | (() => object)} Set once streaming starts, so a
     * failure can still preserve everything captured before the abort. */
    let snapshotPartial: null | (() => WireLogResponse) = null;
    /** @type {null | (() => void)} Set once streaming starts. */
    let streamFinisher: null | (() => void) = null;

    /**
     * @param {string} status Terminal status
     * @param {object} response Response projection
     */
    function settle(status: string, response: WireLogResponse) {
        if (settled) {
            return;
        }
        settled = true;
        record.status = status;
        record.response = response;
        scheduleWrite(record);
    }

    /**
     * Records a non-streaming response.
     * @param {object} args
     * @param {number} args.status HTTP status
     * @param {string} [args.statusText] HTTP status text
     * @param {Record<string, unknown>} [args.headers] Response headers
     * @param {unknown} [args.body] Parsed response body
     * @param {number} [args.durationMs] Observed duration
     */
    function complete(details: ResponseDetails) {
        try {
            settle('completed', buildNonStreamResponse(details, options, startedAt));
        } catch (error) {
            onError('wire log completion failed', error);
        }
    }

    function stream(details: ResponseDetails, captureBody = options.captureBody) {
        return createStream(details, captureBody, options, startedAt, onError, settle, (snapshot, finish) => {
            snapshotPartial = snapshot;
            streamFinisher = finish;
        });
    }

    /**
     * Records a transport or generation failure. A partially captured
     * stream is preserved as evidence.
     * @param {Error|unknown} error Failure cause
     */
    function fail(error: unknown, responseDetails: ResponseDetails | null = null) {
        try {
            if (settled) {
                return;
            }
            const response = snapshotPartial
                ? snapshotPartial()
                : responseDetails
                    ? buildNonStreamResponse(responseDetails, options, startedAt)
                    : buildNonStreamResponse(undefined, options, startedAt);
            settle('error', response);
            const failure = error as { message?: unknown; code?: unknown } | null | undefined;
            record.error = {
                message: (toSafeString(failure?.message ?? error, 'unknown error') || 'unknown error').slice(0, 2000),
                code: typeof failure?.code === 'string' ? failure.code : null,
            };
        } catch (innerError) {
            onError('wire log failure recording failed', innerError);
        }
    }

    return {
        /** @type {object} The mutable record, exposed for testing and stream finalization */
        record,
        stream,
        complete,
        fail,
        /** Finalizes a streaming record; alias so callers do not have to
         * reach through the tap object. */
        completeStream: () => {
            streamFinisher?.();
        },
    };
}
