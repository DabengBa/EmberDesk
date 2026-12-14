/**
 * In-process directory payload cache for /api/settings/get.
 * Key: absolute directory path.
 * Value: { payload, inflight }
 */

const DEFAULT_CACHE_TTL_MS = 5_000;
const MAX_CACHE_ENTRIES = 512;

/** @type {Map<string, { payload: any, inflight: Promise<any> | null, timestamp: number }>} */
const cache = new Map<string, { payload: unknown, inflight: Promise<unknown> | null, timestamp: number }>();
/** @type {Map<string, number>} */
const generations = new Map<string, number>();

/**
 * Get cached payload for a directory, rebuilding if needed.
 * Concurrent callers for the same directory share one rebuild.
 * @param {string} dirPath  Absolute directory path
 * @param {() => Promise<any>} rebuild  Async function that produces the payload
 * @param {{ ttlMs?: number }} [options] Cache options
 * @returns {Promise<any>}
 */
export async function getCachedPayload(dirPath: string, rebuild: () => Promise<unknown>, options: { ttlMs?: number } = {}) {
    const ttlMs = options.ttlMs ?? DEFAULT_CACHE_TTL_MS;
    const entry = cache.get(dirPath);
    if (entry && entry.payload !== undefined && (ttlMs <= 0 || Date.now() - entry.timestamp < ttlMs)) {
        return entry.payload;
    }

    if (entry && entry.inflight) {
        return entry.inflight;
    }

    const generation = generations.get(dirPath) ?? 0;
    const promise = (async () => {
        try {
            const payload = await rebuild();
            const latestEntry = cache.get(dirPath);
            const latestGeneration = generations.get(dirPath) ?? 0;
            if (latestEntry?.inflight === promise! && latestGeneration === generation) {
                cache.set(dirPath, { payload, inflight: null, timestamp: Date.now() });
                pruneCache();
            }
            return payload;
        } catch (err) {
            // Remove broken entry so next request retries
            if (cache.get(dirPath)?.inflight === promise!) {
                cache.delete(dirPath);
            }
            throw err;
        }
    })();

    cache.set(dirPath, { payload: undefined, inflight: promise, timestamp: Date.now() });
    return promise;
}

function pruneCache() {
    while (cache.size > MAX_CACHE_ENTRIES) {
        const oldestKey = cache.keys().next().value;
        cache.delete(oldestKey!);
    }
}

/**
 * Invalidate a cached directory payload.
 * Called after successful EmberDesk writes to a directory.
 * @param {string} dirPath  Absolute directory path
 */
export function invalidateDirectory(dirPath: string) {
    generations.set(dirPath, (generations.get(dirPath) ?? 0) + 1);
    cache.delete(dirPath);
}
