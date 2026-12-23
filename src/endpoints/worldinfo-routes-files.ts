import fs from 'node:fs';
import path from 'node:path';
import sanitize from '../util-filename.ts';
import type { UserDirectoryList } from '../user-types.ts';

/** Reads a World Info file, optionally returning an empty book when absent. */
export function readWorldInfoFile(directories: UserDirectoryList, worldInfoName: string, allowDummy: boolean) {
    const dummyObject = allowDummy ? { entries: {} } : null;

    if (!worldInfoName) {
        return dummyObject;
    }

    const filename = sanitize(`${worldInfoName}.json`);
    const pathToWorldInfo = path.join(directories.worlds, filename);

    if (!fs.existsSync(pathToWorldInfo)) {
        console.error(`World info file ${filename} doesn't exist.`);
        return dummyObject;
    }

    const worldInfoText = fs.readFileSync(pathToWorldInfo, 'utf8');
    const worldInfo = JSON.parse(worldInfoText);
    return worldInfo;
}
