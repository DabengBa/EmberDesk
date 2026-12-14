import path from 'node:path';

import type { Request } from 'express';
import type { UserDirectoryList } from '../user-types.ts';
import type {
    CanonicalWriteOperation,
    CanonicalWritePayload,
    CanonicalWriteResult,
    CharacterWriteDependencies,
    CharacterWriteResult,
    CreateBody,
    EditBody,
    ProjectionOptions,
    ProjectionRepair,
} from './character-write-service.ts';

type UploadFile = { destination: string; filename: string };
type CommonWriteOptions = { request: Request; directories?: UserDirectoryList; dependencies: CharacterWriteDependencies };

export function getUploadFile(file: UploadFile | null, uploadFile: UploadFile | null): UploadFile | null {
    return file ?? uploadFile;
}

export function getDirectories({ request, directories }: Pick<CommonWriteOptions, 'request' | 'directories'>): UserDirectoryList {
    return directories ?? request.user.directories;
}

export function joinPath(dependencies: CharacterWriteDependencies, ...parts: string[]): string {
    return dependencies.joinPath ? dependencies.joinPath(...parts) : path.join(...parts);
}

export function getUploadPath(uploadFile: UploadFile | null, dependencies: CharacterWriteDependencies): string | null {
    return uploadFile ? joinPath(dependencies, uploadFile.destination, uploadFile.filename) : null;
}

export function getAvatarName(internalName: string): string {
    return `${internalName}.png`;
}

export function exists(dependencies: CharacterWriteDependencies, target: string): boolean {
    return dependencies.fileExists ? dependencies.fileExists(target) : dependencies.existsSync(target);
}

export function makeDirectory(dependencies: CharacterWriteDependencies, target: string): unknown {
    return dependencies.makeDirectory ? dependencies.makeDirectory(target) : dependencies.mkdirSync(target);
}

export function unlinkFile(dependencies: CharacterWriteDependencies, target: string): unknown {
    return dependencies.unlinkFile ? dependencies.unlinkFile(target) : dependencies.unlinkSync(target);
}

export function copyDirectory(dependencies: CharacterWriteDependencies, from: string, to: string): void {
    if (dependencies.copyDirectory) {
        dependencies.copyDirectory(from, to);
        return;
    }

    dependencies.cpSync(from, to, { recursive: true });
}

export function removeDirectory(dependencies: CharacterWriteDependencies, target: string): void {
    if (dependencies.removeDirectory) {
        dependencies.removeDirectory(target);
        return;
    }

    dependencies.rmSync(target, { recursive: true, force: true });
}

export function okResult(avatarName: string, details: object = {}): CharacterWriteResult {
    return {
        ok: true,
        avatarName,
        ...details,
    };
}

export function failureResult(reason: string, message: string, avatarName?: string): CharacterWriteResult {
    return {
        ok: false,
        reason,
        message,
        ...(avatarName ? { avatarName } : {}),
    };
}

export function getProjectionWriteOptions(canonicalResult: CanonicalWriteResult, extraOptions: ProjectionOptions | undefined = undefined): ProjectionOptions {
    return {
        ...extraOptions,
        ...(canonicalResult.authorityCommitted ? { skipCanonicalAuditInvalidation: true } : {}),
        ...(canonicalResult.projection ? { projection: canonicalResult.projection } : {}),
    };
}

export function projectionFailedResult(avatarName: string, repairKey: string | null): CharacterWriteResult {
    return {
        ok: false,
        reason: 'projection_failed',
        message: 'Error: character data committed to canonical storage but compatibility projection failed',
        avatarName,
        repairKey,
        authorityCommitted: true,
    };
}

export function canonicalUnavailableResult(avatarName: string): CharacterWriteResult {
    return failureResult(
        'canonical_storage_unavailable',
        'Error: canonical storage is unavailable; the character cannot be persisted',
        avatarName,
    );
}

export async function maybeCommitCanonicalWrite(dependencies: CharacterWriteDependencies, operation: CanonicalWriteOperation, payload: CanonicalWritePayload): Promise<CanonicalWriteResult> {
    if (typeof dependencies.performCanonicalWrite !== 'function') {
        return { enabled: false, authorityCommitted: false, repairKey: null };
    }

    const result = await dependencies.performCanonicalWrite(operation, payload);
    return result ?? { enabled: false, authorityCommitted: false, repairKey: null };
}

export async function maybeRecordProjectionRepair(dependencies: CharacterWriteDependencies, repair: ProjectionRepair): Promise<void> {
    if (typeof dependencies.recordProjectionRepair !== 'function') {
        return;
    }

    await dependencies.recordProjectionRepair(repair);
}

export function buildProjectionRepairDetails(baseDetails: Record<string, unknown> = {}): Record<string, unknown> {
    return Object.fromEntries(Object.entries(baseDetails).filter(([, value]) => value !== undefined));
}

export function createPreparedCharacterData(body: CreateBody, directories: UserDirectoryList, dependencies: CharacterWriteDependencies) {
    const commandBody = {
        ...body,
        ch_name: dependencies.sanitizeName(body.ch_name),
    };

    return {
        body: commandBody,
        characterData: JSON.stringify(dependencies.formatCharacterData(commandBody, directories)),
        internalName: commandBody.file_name || dependencies.getPngName(commandBody.ch_name, directories),
    };
}

export function createPreparedEditData(body: EditBody, directories: UserDirectoryList, dependencies: CharacterWriteDependencies) {
    const character = dependencies.formatCharacterData(body, directories);
    character.chat = body.chat;
    character.create_date = body.create_date;

    const avatarUrl = body.avatar_url.toString();

    return {
        avatarUrl,
        targetFile: avatarUrl.replace('.png', ''),
        characterData: JSON.stringify(character),
    };
}