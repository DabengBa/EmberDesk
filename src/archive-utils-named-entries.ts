import type yauzl from 'yauzl';

import { openZipBuffer, collectReadStream, onMatchedZipEntry } from './archive-utils-zip-entry.ts';

/** Reads requested entries from a ZIP buffer into results without changing stream event order. */
export function collectNamedZipEntries(
    archiveBuffer: ArrayBufferLike | Buffer,
    targets: Map<string, boolean>,
    results: Map<string, Buffer>,
    resolve: (results: Map<string, Buffer>) => void,
    normalizeZipEntryPath: (entryName: unknown) => string | null,
) {
    openZipBuffer(archiveBuffer, (err, zipfile) => {
        if (err) {
            console.warn(`Error opening ZIP file: ${err.message}`);
            return resolve(results);
        }

        collectZipEntryStreams(zipfile, targets, results, resolve, normalizeZipEntryPath);
    });
}

function collectZipEntryStreams(
    zipfile: yauzl.ZipFile,
    targets: Map<string, boolean>,
    results: Map<string, Buffer>,
    resolve: (results: Map<string, Buffer>) => void,
    normalizeZipEntryPath: (entryName: unknown) => string | null,
) {
    let finished = false;
    const finalize = () => {
        if (finished) {
            return;
        }
        finished = true;
        resolve(results);
    };

    zipfile.readEntry();
    zipfile.on('entry', (entry) => collectNamedEntry(zipfile, entry, targets, results, finalize, normalizeZipEntryPath));
    zipfile.on('error', (zipError) => {
        console.warn('ZIP processing error', zipError);
        finalize();
    });
    zipfile.on('close', finalize);
    zipfile.on('end', finalize);
}

function collectNamedEntry(
    zipfile: yauzl.ZipFile,
    entry: yauzl.Entry,
    targets: Map<string, boolean>,
    results: Map<string, Buffer>,
    finalize: () => void,
    normalizeZipEntryPath: (entryName: unknown) => string | null,
) {
    const normalizedEntry = normalizeZipEntryPath(entry.fileName);
    if (!normalizedEntry || !targets.has(normalizedEntry)) {
        return zipfile.readEntry();
    }

    zipfile.openReadStream(entry, (streamErr, readStream) => {
        if (streamErr) {
            console.warn(`Error opening read stream: ${streamErr.message}`);
            return zipfile.readEntry();
        }

        const chunks: Buffer[] = [];
        collectReadStream(readStream, (chunk) => {
            chunks.push(chunk);
        });

        onMatchedZipEntry(readStream, () => {
            results.set(normalizedEntry, Buffer.concat(chunks));
            targets.delete(normalizedEntry);
            if (targets.size === 0) {
                finalize();
            } else {
                zipfile.readEntry();
            }
        }, (readError) => {
            console.warn(`Error reading stream: ${readError.message}`);
            zipfile.readEntry();
        }, () => {});
    });
}
