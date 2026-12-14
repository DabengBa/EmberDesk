import path from 'node:path';

import type { Request } from 'express';
import type { UserDirectoryList } from '../user-types.ts';
import type {
    CharacterWriteDependencies,
    RenameCharacterOptions,
} from './character-write-service.ts';

type RenameBody = { avatar_url: string; new_name: string };

function parsePath(dependencies: CharacterWriteDependencies, target: string): Pick<import('node:path').ParsedPath, 'name'> {
    return dependencies.parsePath ? dependencies.parsePath(target) : path.parse(target);
}

function setValue(dependencies: CharacterWriteDependencies, target: object, key: string, value: unknown): void {
    dependencies.setValue(target, key, value);
}

export async function createPreparedRenameData(body: RenameBody, directories: UserDirectoryList, request: Request, dependencies: CharacterWriteDependencies): Promise<RenameCharacterOptions> {
    const oldAvatarName = body.avatar_url;
    const newName = dependencies.sanitizeName(body.new_name);
    const oldInternalName = parsePath(dependencies, oldAvatarName).name;
    const newInternalName = dependencies.getPngName(newName, directories);
    const newAvatarName = `${newInternalName}.png`;

    // Canonical row is the only authority; a leftover PNG is never read back.
    const rawOldData = await dependencies.readCanonicalCharacterData?.(oldAvatarName, directories);
    if (rawOldData === undefined) {
        throw new Error('Failed to read character file');
    }

    const oldData = dependencies.getCharaCardV2(JSON.parse(rawOldData), directories);
    setValue(dependencies, oldData, 'data.name', newName);
    setValue(dependencies, oldData, 'name', newName);

    return {
        directories,
        oldAvatarName,
        oldInternalName,
        newAvatarName,
        newInternalName,
        characterData: JSON.stringify(oldData),
        request,
        dependencies,
    };
}
