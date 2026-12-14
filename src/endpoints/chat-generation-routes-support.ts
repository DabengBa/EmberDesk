import fs from 'node:fs';
import path from 'node:path';
import type { Request } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import mime from 'mime-types';
import { resolveUiLocale } from '../../public/scripts/ui-locale.js';
import { isPathUnderParent } from '../util.ts';
import { MEDIA_EXTENSIONS } from '../constants.ts';
import { DEFAULT_GENERATION_USER_NAME, type ServerPromptRuntime } from '../server-prompt.ts';
import { array, record, string } from '../server-prompt/snapshot.ts';
import type { WorldInfoActivation } from '../server-prompt/world-info.ts';
import { readManagedMediaContent } from './canonical-managed-media-read-service.ts';
import { getCanonicalManagedMediaReference } from './canonical-managed-media-store.ts';

export class InvalidAttachmentError extends Error {}
export class InvalidWorldRuntimeError extends Error {}

export type Directories = Request['user']['directories'];

const zhTranslations: Record<string, string> = JSON.parse(fs.readFileSync(new URL('../../public/locales/zh-cn.json', import.meta.url), 'utf8'));

function attachmentReference(db: DatabaseSync, url: string) {
    const match = /^\/?(user\/(?:images|files)|assets)\/([^?#]+)$/.exec(url);
    if (!match) return null;
    let decoded: string;
    try { decoded = decodeURIComponent(match[2]); } catch { return null; }
    const relative = path.posix.normalize(`${match[1]}/${decoded}`);
    if (!relative.startsWith(`${match[1]}/`) || relative.includes('\\')) return null;
    const ref = getCanonicalManagedMediaReference(db, relative);
    return ref?.lifecycleState === 'active' && ref.deletedAtMs == null ? ref : null;
}

function readAttachment(db: DatabaseSync, directories: Directories, url: string) {
    const ref = attachmentReference(db, url);
    if (!ref) return null;
    const file = path.resolve(directories.storage, ref.managedRelativePath);
    if (!fs.existsSync(file) || !isPathUnderParent(fs.realpathSync(directories.storage), fs.realpathSync(file))) return null;
    const blob = readManagedMediaContent(db, directories, ref);
    return blob.ok && blob.contents ? { contents: blob.contents, mediaType: blob.mediaType } : null;
}

export function previewAttachments(value: unknown) {
    const blobs = new Map<string, { contents: Buffer; mediaType: string }>();
    const files: { url: string; name: string }[] = [];
    const media: { url: string; type: string; title: string; source: string }[] = [];
    if (!Array.isArray(value)) throw new InvalidAttachmentError();
    for (const item of value) {
        const { base64, type, extension, name } = record(item);
        if (typeof base64 !== 'string' || typeof name !== 'string') throw new InvalidAttachmentError();
        const url = `draft:${blobs.size}`;
        const contents = Buffer.from(base64, 'base64');
        if (type === undefined) {
            files.push({ url, name });
            blobs.set(url, { contents, mediaType: 'text/plain' });
        } else {
            if (typeof type !== 'string' || typeof extension !== 'string' || !MEDIA_EXTENSIONS.includes(extension)) throw new InvalidAttachmentError();
            const mediaType = mime.lookup(`attachment.${extension}`);
            if (!mediaType || !mediaType.startsWith(`${type}/`)) throw new InvalidAttachmentError();
            media.push({ url, type, title: name, source: 'upload' });
            blobs.set(url, { contents, mediaType });
        }
    }
    return { blobs, extra: { ...(files.length ? { files } : {}),
        ...(media.length ? { media, media_index: media.length - 1, inline_image: true } : {}) } };
}

export function sendAttachments(db: DatabaseSync, value: unknown) {
    const { files, media } = record(value);
    const uploadedFiles = array(files).map(item => {
        const { url, name, size, created } = record(item);
        if (typeof url !== 'string' || !/^\/?user\/files\//.test(url) || !attachmentReference(db, url)) throw new InvalidAttachmentError();
        return { url, name: string(name), size: typeof size === 'number' ? size : undefined, created: typeof created === 'number' ? created : undefined };
    });
    const uploadedMedia = array(media).map(item => {
        const { url, type, title, source } = record(item);
        if (typeof url !== 'string' || typeof type !== 'string' || !/^\/?user\/images\//.test(url)
            || !attachmentReference(db, url)?.mediaType?.startsWith(`${type}/`)) throw new InvalidAttachmentError();
        return { url, type, title: string(title), source: string(source) };
    });
    return {
        ...(uploadedFiles.length ? { files: uploadedFiles } : {}),
        ...(uploadedMedia.length ? { media: uploadedMedia, media_index: uploadedMedia.length - 1, inline_image: true } : {}),
    };
}

export function parseWorldRuntime(worldInfo: unknown, scanPrompts: unknown): Pick<ServerPromptRuntime, 'forceWorldInfo' | 'scanPrompts'> {
    if (worldInfo !== undefined && !Array.isArray(worldInfo)
        || scanPrompts !== undefined && (!Array.isArray(scanPrompts) || !scanPrompts.every(text => typeof text === 'string'))) {
        throw new InvalidWorldRuntimeError();
    }
    const forceWorldInfo = array(worldInfo).map((item): WorldInfoActivation => {
        const { world, uid, content, position, depth, role, order, useProbability, probability } = record(item);
        if (typeof world !== 'string' || !(typeof uid === 'string' || typeof uid === 'number' && Number.isFinite(uid))
            || content !== undefined && typeof content !== 'string'
            || useProbability !== undefined && typeof useProbability !== 'boolean') throw new InvalidWorldRuntimeError();
        const numeric = (value: unknown) => {
            if (value === undefined) return undefined;
            if ((typeof value === 'number' || typeof value === 'string' && value.trim()) && Number.isFinite(Number(value))) return Number(value);
            throw new InvalidWorldRuntimeError();
        };
        const parsedRole = role === 'system' || role === 'user' || role === 'assistant' ? role : numeric(role);
        return { world, uid, content, position: numeric(position), depth: numeric(depth), role: parsedRole,
            order: numeric(order), useProbability, probability: numeric(probability) };
    });
    return { forceWorldInfo, scanPrompts };
}

export type WorldRuntime = ReturnType<typeof parseWorldRuntime>;

export function promptRuntime(db: DatabaseSync, directories: Directories, locale: string, worldRuntime: WorldRuntime,
    draft?: ReturnType<typeof previewAttachments>['blobs']): ServerPromptRuntime {
    return {
        ...worldRuntime,
        translateMemory: text => resolveUiLocale(locale) === 'zh-cn' ? zhTranslations[text] ?? text : text,
        resolveFile: url => (/^\/?user\/files\//.test(url) ? readAttachment(db, directories, url) : draft?.get(url))?.contents.toString('utf8') ?? '',
        async resolveMedia({ url, type }) {
            const blob = draft?.get(url) ?? readAttachment(db, directories, url);
            if (!blob?.mediaType?.startsWith(`${type}/`)) return null;
            return { dataUrl: `data:${blob.mediaType};base64,${blob.contents.toString('base64')}` };
        },
    };
}

export { DEFAULT_GENERATION_USER_NAME };

export const draftHeader = () => ({ user_name: DEFAULT_GENERATION_USER_NAME, chat_metadata: {} });
