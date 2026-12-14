

import type { Request, Response } from 'express';
import type { UserDirectoryList } from '../user-types.ts';
import { createPreparedRenameData } from './character-write-service-rename.ts';

type MaybePromise<T> = T | Promise<T>;
type UploadFile = { destination: string; filename: string };
export type CharacterCrop = { x: number; y: number; width: number; height: number; want_resize: boolean };
type CharacterBody = Record<string, unknown>;
export type CreateBody = CharacterBody & { ch_name: string; file_name?: string };
export type EditBody = CharacterBody & { avatar_url: { toString(): string }; chat?: unknown; create_date?: unknown };
type RenameBody = CharacterBody & { avatar_url: string; new_name: string };
type FormattedCharacter = Record<string, unknown>;
export type CanonicalWriteOperation = 'create' | 'edit' | 'rename' | 'delete';
export type CanonicalWritePayload = { directories: UserDirectoryList; request: Request; avatarName?: string; internalName?: string; characterData?: string; expectedCardJson?: string; response?: Response | null; oldAvatarName?: string; oldInternalName?: string; newAvatarName?: string; newInternalName?: string; deleteChats?: boolean; deleteWorlds?: string[] };
type WorldCleanup = { deletedWorlds?: string[]; worldCleanupWarning?: boolean };
export type CanonicalWriteResult = WorldCleanup & { enabled: boolean; authorityCommitted: boolean; repairKey: string | null; projection?: string; mediaAuthorization?: unknown; settingsRevision?: number; cardVersion?: string };
export type ProjectionRepair = { repairKey: string | null; repairType: 'character_projection'; avatarName: string; operation: CanonicalWriteOperation; reason: 'projection_failed'; directories: UserDirectoryList; handle: string | null; details: Record<string, unknown> };
export type ProjectionOptions = { shouldRegenerateThumbnail?: boolean; skipCanonicalAuditInvalidation?: boolean; projection?: string };
type FileOperations =
    ({ fileExists: (target: string) => boolean; existsSync?: (target: string) => boolean } | { fileExists?: undefined; existsSync: (target: string) => boolean }) &
    ({ makeDirectory: (target: string) => unknown; mkdirSync?: (target: string) => unknown } | { makeDirectory?: undefined; mkdirSync: (target: string) => unknown }) &
    ({ unlinkFile: (target: string) => unknown; unlinkSync?: (target: string) => unknown } | { unlinkFile?: undefined; unlinkSync: (target: string) => unknown }) &
    ({ copyDirectory: (from: string, to: string) => unknown; cpSync?: (from: string, to: string, options: { recursive: true }) => unknown } | { copyDirectory?: undefined; cpSync: (from: string, to: string, options: { recursive: true }) => unknown }) &
    ({ removeDirectory: (target: string) => MaybePromise<unknown>; rmSync?: (target: string, options: { recursive: true; force: true }) => unknown } | { removeDirectory?: undefined; rmSync: (target: string, options: { recursive: true; force: true }) => unknown });
export type CharacterWriteDependencies = FileOperations & {
    defaultAvatarPath: string;
    sanitizeName: (name: string) => string;
    formatCharacterData: (body: CharacterBody, directories: UserDirectoryList) => FormattedCharacter;
    getPngName: (name: string, directories: UserDirectoryList) => string;
    readCharacterData?: (inputFile: string, inputFormat?: string) => Promise<string | undefined>;
    readCanonicalCharacterData?: (avatarName: string, directories: UserDirectoryList) => MaybePromise<string | undefined>;
    characterExists?: (directories: UserDirectoryList, avatarName: string) => MaybePromise<boolean>;
    getCharaCardV2: typeof import('./character-card-v2.ts').getCharaCardV2;
    setValue: (target: object, key: string, value: unknown) => unknown;

    joinPath?: (...parts: string[]) => string;
    parsePath?: (target: string) => Pick<import('node:path').ParsedPath, 'name'>;
    writeCharacterData: (input: string | Buffer, data: string, output: string, request: Request, crop?: CharacterCrop, options?: ProjectionOptions) => MaybePromise<unknown>;
    invalidateCanonicalAudit?: (handle: string | null, directories: UserDirectoryList, source: string) => unknown;
    performCanonicalWrite?: (operation: CanonicalWriteOperation, payload: CanonicalWritePayload) => MaybePromise<CanonicalWriteResult | null | undefined>;
    recordProjectionRepair?: (repair: ProjectionRepair) => MaybePromise<unknown>;
    removeCompatibilityLedgerEntry?: (target: string, directories: UserDirectoryList, handle: string | null) => unknown;
    invalidateThumbnail?: (directories: UserDirectoryList, type: 'avatar', avatarName: string) => unknown;
    bustCache?: ((request: Request, response: Response | null) => unknown) | null;
};
type CommonWriteOptions = { request: Request; directories?: UserDirectoryList; dependencies: CharacterWriteDependencies };
type FileWriteOptions = { file?: UploadFile | null; uploadFile?: UploadFile | null; crop?: CharacterCrop };
export type CreateCharacterOptions = CommonWriteOptions & FileWriteOptions & { sourceImage?: string | Buffer; ensureChatsDirectory?: boolean } & ({ body: CreateBody; internalName?: string; characterData?: string } | { body?: null; internalName: string; characterData: string });
export type EditCharacterOptions = CommonWriteOptions & FileWriteOptions & { response?: Response | null; expectedCardJson?: string } & ({ body: EditBody; avatarUrl?: string; targetFile?: string; characterData?: string } | { body?: null; avatarUrl: string; targetFile: string; characterData: string });
type PreparedRename = { directories: UserDirectoryList; oldAvatarName: string; oldInternalName: string; newAvatarName: string; newInternalName: string; characterData: string; body?: null };
export type RenameCharacterOptions = CommonWriteOptions & ({ body: RenameBody } | PreparedRename);
export type DeleteCharacterOptions = Omit<CommonWriteOptions, 'dependencies'> & { dependencies: CharacterWriteDependencies & { removeDirectory: (target: string) => MaybePromise<unknown> }; avatarName?: string | null; deleteChats?: boolean; deleteWorlds?: string[] };
export type CharacterWriteResult = WorldCleanup & { ok: boolean; avatarName?: string; internalName?: string; reason?: string; message?: string; avatarPath?: string; authorityCommitted?: boolean; repairKey?: string | null; mediaAuthorization?: unknown; settingsRevision?: number; cardVersion?: string };

import {
    buildProjectionRepairDetails,
    canonicalUnavailableResult,
    copyDirectory,
    createPreparedCharacterData,
    createPreparedEditData,
    exists,
    failureResult,
    getAvatarName,
    getDirectories,
    getProjectionWriteOptions,
    getUploadFile,
    getUploadPath,
    joinPath,
    makeDirectory,
    maybeCommitCanonicalWrite,
    maybeRecordProjectionRepair,
    okResult,
    projectionFailedResult,
    removeDirectory,
    unlinkFile,
} from './character-write-service-helpers.ts';

/**
 * @param {object} options
 * @param {import('../user-types.ts').UserDirectoryList} options.directories
 * @param {string} options.internalName
 * @param {string} options.characterData
 * @param {import('express').Request} options.request
 * @param {object} [options.body]
 * @param {{ destination: string, filename: string }} [options.uploadFile]
 * @param {{ destination: string, filename: string }} [options.file]
 * @param {string|Buffer} [options.sourceImage]
 * @param {boolean} [options.ensureChatsDirectory]
 * @param {object} [options.crop]
 * @param {object} options.dependencies
 * @returns {Promise<{ ok: boolean, avatarName?: string, internalName?: string, reason?: string, message?: string }>}
 */
export async function createCharacterCard({
    request,
    directories,
    body = null,
    internalName,
    characterData,
    file = null,
    uploadFile = null,
    sourceImage = undefined,
    ensureChatsDirectory = true,
    crop = undefined,
    dependencies,
}: CreateCharacterOptions): Promise<CharacterWriteResult> {
    const userDirectories = getDirectories({ request, directories });
    const prepared = body
        ? createPreparedCharacterData(body, userDirectories, dependencies)
        : { internalName, characterData } as { internalName: string; characterData: string };
    const avatarName = getAvatarName(prepared.internalName);
    const chatsPath = joinPath(dependencies, userDirectories.chats, prepared.internalName);
    const uploadPath = getUploadPath(getUploadFile(file, uploadFile), dependencies);
    const inputFile = sourceImage ?? uploadPath ?? dependencies.defaultAvatarPath;

    if (ensureChatsDirectory && !exists(dependencies, chatsPath)) {
        makeDirectory(dependencies, chatsPath);
    }

    const canonicalResult = await maybeCommitCanonicalWrite(dependencies, 'create', {
        avatarName,
        internalName: prepared.internalName,
        characterData: prepared.characterData,
        directories: userDirectories,
        request,
    });

    // No file-backed fallback remains: an uncommitted canonical write means
    // storage is frozen/unavailable and the character cannot persist at all.
    if (!canonicalResult.authorityCommitted) {
        if (uploadPath) {
            unlinkFile(dependencies, uploadPath);
        }
        return canonicalUnavailableResult(avatarName);
    }

    const result = await dependencies.writeCharacterData(
        inputFile,
        prepared.characterData,
        prepared.internalName,
        request,
        crop,
        getProjectionWriteOptions(canonicalResult),
    );
    if (uploadPath) {
        unlinkFile(dependencies, uploadPath);
    }

    if (!result) {
        await maybeRecordProjectionRepair(dependencies, {
            repairKey: canonicalResult.repairKey,
            repairType: 'character_projection',
            avatarName,
            operation: 'create',
            reason: 'projection_failed',
            directories: userDirectories,
            handle: request.user.profile?.handle ?? null,
            details: buildProjectionRepairDetails({
                internalName: prepared.internalName,
                sourceImage: typeof inputFile === 'string' ? inputFile : 'buffer',
                chatsDirectoryName: prepared.internalName,
            }),
        });
        return projectionFailedResult(avatarName, canonicalResult.repairKey);
    }

    return okResult(avatarName, { internalName: prepared.internalName });
}

/**
 * @param {object} options
 * @param {import('../user-types.ts').UserDirectoryList} options.directories
 * @param {string} options.avatarUrl
 * @param {string} options.targetFile
 * @param {string} options.characterData
 * @param {string} [options.expectedCardJson] Canonical snapshot required for conditional edits
 * @param {import('express').Request} options.request
 * @param {import('express').Response} [options.response]
 * @param {object} [options.body]
 * @param {{ destination: string, filename: string }} [options.uploadFile]
 * @param {{ destination: string, filename: string }} [options.file]
 * @param {object} [options.crop]
 * @param {object} options.dependencies
 * @returns {Promise<{ ok: boolean, avatarName?: string, reason?: string, message?: string, avatarPath?: string }>}
 */
export async function editCharacterCard({
    request,
    response = null,
    directories,
    body = null,
    avatarUrl,
    targetFile,
    characterData,
    expectedCardJson = undefined,
    file = null,
    uploadFile = null,
    crop = undefined,
    dependencies,
}: EditCharacterOptions): Promise<CharacterWriteResult> {
    const userDirectories = getDirectories({ request, directories });
    const prepared = body
        ? createPreparedEditData(body, userDirectories, dependencies)
        : { avatarUrl, targetFile, characterData } as { avatarUrl: string; targetFile: string; characterData: string };
    const uploadPath = getUploadPath(getUploadFile(file, uploadFile), dependencies);
    const avatarPath = joinPath(dependencies, userDirectories.characters, prepared.avatarUrl);

    // Existence must be checked before the canonical write: an edit upsert
    // would otherwise create a row for a character that never existed. A
    // replacement-avatar upload is exempt — it creates the card image.
    if (!uploadPath
        && !exists(dependencies, avatarPath)
        && !(await dependencies.characterExists?.(userDirectories, prepared.avatarUrl))) {
        return {
            ...failureResult('missing_avatar', 'Error: character file does not exist'),
            avatarPath,
        };
    }

    let canonicalResult: CanonicalWriteResult;
    try {
        canonicalResult = await maybeCommitCanonicalWrite(dependencies, 'edit', {
            avatarName: prepared.avatarUrl,
            internalName: prepared.targetFile,
            characterData: prepared.characterData,
            expectedCardJson,
            directories: userDirectories,
            request,
            response,
        });
    } catch (error) {
        if (uploadPath) unlinkFile(dependencies, uploadPath);
        throw error;
    }

    if (!canonicalResult.authorityCommitted) {
        if (uploadPath) {
            unlinkFile(dependencies, uploadPath);
        }
        return canonicalUnavailableResult(prepared.avatarUrl);
    }

    const projectionInput = uploadPath ?? avatarPath;
    const projectionCrop = uploadPath ? crop : undefined;
    const projectionOptions = uploadPath
        ? getProjectionWriteOptions(canonicalResult)
        : getProjectionWriteOptions(canonicalResult, { shouldRegenerateThumbnail: false });
    const projectionResult = await dependencies.writeCharacterData(
        projectionInput,
        prepared.characterData,
        prepared.targetFile,
        request,
        projectionCrop,
        projectionOptions,
    );
    if (uploadPath) {
        unlinkFile(dependencies, uploadPath);
    }
    if (!projectionResult) {
        await maybeRecordProjectionRepair(dependencies, {
            repairKey: canonicalResult.repairKey,
            repairType: 'character_projection',
            avatarName: prepared.avatarUrl,
            operation: 'edit',
            reason: 'projection_failed',
            directories: userDirectories,
            handle: request.user.profile?.handle ?? null,
            details: buildProjectionRepairDetails({
                internalName: prepared.targetFile,
                sourceAvatarName: prepared.avatarUrl,
                sourceImage: projectionInput,
            }),
        });
        return { ...projectionFailedResult(prepared.avatarUrl, canonicalResult.repairKey), cardVersion: canonicalResult.cardVersion };
    }

    if (uploadPath) {
        dependencies.bustCache?.(request, response);
    }
    return okResult(prepared.avatarUrl, { cardVersion: canonicalResult.cardVersion });
}

/**
 * @param {object} options
 * @param {import('../user-types.ts').UserDirectoryList} options.directories
 * @param {string} options.oldAvatarName
 * @param {string} options.oldInternalName
 * @param {string} options.newAvatarName
 * @param {string} options.newInternalName
 * @param {string} options.characterData
 * @param {import('express').Request} options.request
 * @param {object} [options.body]
 * @param {object} options.dependencies
 * @returns {Promise<{ ok: boolean, avatarName?: string, reason?: string, message?: string }>}
 */
export async function renameCharacterCard(options: RenameCharacterOptions): Promise<CharacterWriteResult> {
    if (options.body) {
        return renameCharacterCard(await createPreparedRenameData(
            options.body,
            getDirectories(options),
            options.request,
            options.dependencies,
        ));
    }

    const {
        directories,
        oldAvatarName,
        oldInternalName,
        newAvatarName,
        newInternalName,
        characterData,
        request,
        dependencies,
    } = options;
    const oldAvatarPath = joinPath(dependencies, directories.characters, oldAvatarName);
    const oldChatsPath = joinPath(dependencies, directories.chats, oldInternalName);
    const newChatsPath = joinPath(dependencies, directories.chats, newInternalName);

    const canonicalResult = await maybeCommitCanonicalWrite(dependencies, 'rename', {
        oldAvatarName,
        oldInternalName,
        newAvatarName,
        newInternalName,
        characterData,
        directories,
        request,
    });

    if (!canonicalResult.authorityCommitted) {
        return canonicalUnavailableResult(newAvatarName);
    }

    const result = await dependencies.writeCharacterData(
        oldAvatarPath,
        characterData,
        newInternalName,
        request,
        undefined,
        getProjectionWriteOptions(canonicalResult),
    );
    if (!result) {
        await maybeRecordProjectionRepair(dependencies, {
            repairKey: canonicalResult.repairKey,
            repairType: 'character_projection',
            avatarName: newAvatarName,
            operation: 'rename',
            reason: 'projection_failed',
            directories,
            handle: request.user.profile?.handle ?? null,
            details: buildProjectionRepairDetails({
                oldAvatarName,
                newAvatarName,
                oldInternalName,
                newInternalName,
                oldChatsPath,
                newChatsPath,
                sourceImage: oldAvatarPath,
            }),
        });
        return projectionFailedResult(newAvatarName, canonicalResult.repairKey);
    }

    if (exists(dependencies, oldChatsPath) && !exists(dependencies, newChatsPath)) {
        copyDirectory(dependencies, oldChatsPath, newChatsPath);
        removeDirectory(dependencies, oldChatsPath);
    }

    // Under projection 'off' the old PNG may not exist — removal is best-effort.
    try {
        unlinkFile(dependencies, oldAvatarPath);
    } catch (error) {
        if (canonicalResult.projection !== 'off') {
            throw error;
        }
    }
    dependencies.removeCompatibilityLedgerEntry?.(oldAvatarPath, directories, request.user.profile?.handle ?? null);
    return { ...okResult(newAvatarName), mediaAuthorization: canonicalResult.mediaAuthorization, settingsRevision: canonicalResult.settingsRevision };
}


export { deleteCharacterCard } from './character-write-service-delete.ts';
