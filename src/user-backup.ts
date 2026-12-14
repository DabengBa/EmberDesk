import { record } from './runtime-log.ts';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import type { Response } from 'express';
import { ZipArchive } from 'archiver';
import { generateTimestamp } from './util.ts';
import { getUserDirectories } from './user-directories.ts';
import { stageUserExport } from './user-backup-staging.ts';

/**
 * Creates an archive of the user's data root directory.
 * @param {string} handle User handle
 * @param {import('express').Response} response Express response object to write to
 * @returns {Promise<void>} Promise that resolves when the archive is created
 */
export async function createBackupArchive(handle: string, response: Response) {
    const directories = getUserDirectories(handle);

    // Stage compatibility files separately so SQLite and secret history never
    // enter the ordinary user export; canonical rows replace projections.
    const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'emberdesk-user-export-'));
    let staging: string;
    try {
        staging = stageUserExport(handle, temporary, directories);
    } catch (error) {
        fs.rmSync(temporary, { recursive: true, force: true });
        throw error;
    }

    record('backup', `Backup requested for ${handle}`);
    const archive = new ZipArchive();

    response.once('close', () => {
        archive.abort();
        fs.rmSync(temporary, { recursive: true, force: true });
    });

    archive.on('error', function (err) {
        response.status(500).send({ error: err.message });
    });

    // On stream closed we can end the request
    archive.on('end', function () {
        record('backup', `Archive wrote ${archive.pointer()} bytes`);
        response.end(); // End the Express response
    });

    const timestamp = generateTimestamp();

    // Set the archive name
    response.attachment(`${handle}-${timestamp}.zip`);

    // This is the streaming magic
    // @ts-ignore
    archive.pipe(response);

    archive.glob('**/*', { cwd: staging, follow: false, stat: true, dot: true });
    archive.finalize();
}
