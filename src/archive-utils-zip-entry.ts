import { Buffer } from 'node:buffer';

import yauzl from 'yauzl';

type ZipFile = import('yauzl').ZipFile;

function zipBuffer(source: ArrayBufferLike | Buffer) {
    return Buffer.isBuffer(source) ? Buffer.copyBytesFrom(source) : Buffer.from(source);
}

/**
 * Opens a ZIP buffer with lazy entry reading and reports open failures.
 * Kept here so all ZIP extraction paths share the same conversion/error behavior.
 */
export function openZipBuffer(
    archiveBuffer: ArrayBufferLike | Buffer,
    onOpen: (error: Error | null, zipfile: ZipFile) => void,
) {
    yauzl.fromBuffer(zipBuffer(archiveBuffer), { lazyEntries: true }, onOpen);
}

/** Collects a read stream's chunks; a read error is reported by the caller's handler. */
export function collectReadStream(readStream: NodeJS.ReadableStream, onChunk: (chunk: Buffer) => void) {
    readStream.on('data', (chunk) => {
        onChunk(chunk);
    });
}

/** Attaches the shared end/error handlers used when reading a matching ZIP entry. */
export function onMatchedZipEntry<T>(
    readStream: NodeJS.ReadableStream,
    onEnd: () => T,
    onError: (error: Error) => void,
    onEntryDone: () => void,
): void {
    readStream.on('end', () => {
        onEnd();
        onEntryDone();
    });
    readStream.on('error', onError);
}
