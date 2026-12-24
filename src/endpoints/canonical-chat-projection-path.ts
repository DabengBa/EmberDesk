import fs from 'node:fs';
import path from 'node:path';

import { isPathUnderParent } from '../util.ts';

export type CanonicalChatProjectionPathInput = {
    directories: { root?: string; chats?: string } | null | undefined;
    ownerType: string;
    ownerId: unknown;
    sourcePath: unknown;
};

function assertNoSymlinkComponents(root: string, filePath: string): void {
    const relativePath = path.relative(root, filePath);
    let currentPath = root;
    for (const component of relativePath.split(path.sep).slice(0, -1)) {
        currentPath = path.join(currentPath, component);
        try {
            if (fs.lstatSync(currentPath).isSymbolicLink()) {
                throw new Error(`Canonical chat projection path contains a symbolic link: ${currentPath}`);
            }
        } catch (error) {
            if ((error as NodeJS.ErrnoException | null | undefined)?.code !== 'ENOENT') {
                throw error;
            }
            break;
        }
    }
}

export function resolveCanonicalChatProjectionPath({
    directories,
    ownerType,
    ownerId,
    sourcePath,
}: CanonicalChatProjectionPathInput): string {
    if (!directories?.root) {
        throw new Error('Canonical chat projection root is required.');
    }

    const filePath = path.resolve(directories.root, String(sourcePath));
    if (path.extname(filePath).toLowerCase() !== '.jsonl') {
        throw new Error(`Canonical chat projection must be a JSONL file: ${String(sourcePath)}`);
    }

    if (ownerType === 'character') {
        if (!directories.chats) {
            throw new Error('Canonical character chat projection directory is required.');
        }
        const ownerRoot = path.resolve(directories.chats, String(ownerId));
        if (!isPathUnderParent(directories.chats, ownerRoot)
            || path.dirname(filePath) !== ownerRoot) {
            throw new Error(`Canonical character chat projection path is invalid: ${String(sourcePath)}`);
        }
        assertNoSymlinkComponents(directories.chats, filePath);
        return filePath;
    }

    if (ownerType === 'group') {
        const groupChatsDir = path.resolve(directories.root, 'group chats');
        if (path.dirname(filePath) !== groupChatsDir
            || path.parse(filePath).name !== String(ownerId)) {
            throw new Error(`Canonical group chat projection path is invalid: ${String(sourcePath)}`);
        }
        assertNoSymlinkComponents(groupChatsDir, filePath);
        return filePath;
    }

    throw new Error(`Canonical chat owner type is invalid: ${ownerType}`);
}
