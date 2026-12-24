import { getCharactersOwner } from '../../stores/characters-store.ts';
import { getRequestHeaders } from '../request-context.ts';

export function getCharaFilename(
    chid: string | number | null = null,
    { manualAvatarKey = null }: { manualAvatarKey?: string | null } = {},
): string | null {
    if (manualAvatarKey != null) {
        return manualAvatarKey.replace(/\.[^/.]+$/, '');
    }

    const owner = getCharactersOwner();
    const resolvedChid = chid ?? owner.getCharacterId();
    const characters = owner.getCharacters();
    const numericChid = (resolvedChid !== '' && resolvedChid != null) ? Number(resolvedChid) : Number.NaN;
    const avatar = Number.isInteger(numericChid)
        ? (characters[numericChid] as { avatar?: string } | undefined)?.avatar
        : undefined;

    return avatar?.replace(/\.[^/.]+$/, '') ?? null;
}

export async function parseJsonFile<T = any>(file: Blob): Promise<T> {
    return new Promise((resolve, reject) => {
        const fileReader = new FileReader();
        fileReader.readAsText(file);
        fileReader.onload = (event) => {
            try {
                resolve(JSON.parse(typeof event.target?.result === 'string' ? event.target.result : ''));
            } catch (error) {
                reject(error);
            }
        };
        fileReader.onerror = (error) => reject(error);
    });
}

export function download(content: BlobPart, fileName: string, contentType: string): void {
    const a = document.createElement('a');
    const file = new Blob([content], { type: contentType });
    a.href = URL.createObjectURL(file);
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(a.href);
}

export function isSameFile(a: File, b: File): boolean {
    return a.lastModified === b.lastModified && a.name === b.name && a.size === b.size && a.type === b.type;
}

export function getFileText(file: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsText(file);
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.onerror = (error) => reject(error);
    });
}

export function getFileBuffer(file: Blob): Promise<ArrayBuffer> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsArrayBuffer(file);
        reader.onload = () => resolve(reader.result as ArrayBuffer);
        reader.onerror = (error) => reject(error);
    });
}

export function getBase64Async(file: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.onerror = (error) => reject(error);
    });
}

export function getFileExtension(file: { name: string }): string {
    return file.name.substring((file.name.lastIndexOf('.') + file.name.length) % file.name.length + 1).toLowerCase().trim();
}

export function convertTextToBase64(text: string): string {
    const encoder = new TextEncoder();
    const utf8Bytes = encoder.encode(text) as Uint8Array & { toBase64?: () => string };
    if (typeof utf8Bytes.toBase64 === 'function') {
        return utf8Bytes.toBase64();
    }
    let binaryString = '';
    const chunkSize = 8192;
    for (let i = 0; i < utf8Bytes.length; i += chunkSize) {
        binaryString += String.fromCharCode(...utf8Bytes.subarray(i, i + chunkSize));
    }
    return globalThis.btoa(binaryString);
}

export function isDataURL(str: unknown): boolean {
    const regex = /^data:([a-z]+\/[a-z0-9-+.]+(;[a-z-]+=[a-z0-9-]+)*;?)?(base64)?,([a-z0-9!$&',()*+;=\-_%.~:@/?#]+)?$/i;
    return typeof str === 'string' && regex.test(str);
}

export function getImageSizeFromDataURL(dataUrl: string): Promise<{ width: number; height: number }> {
    const image = new Image();
    image.src = dataUrl;
    return new Promise((resolve, reject) => {
        image.onload = () => resolve({ width: image.width, height: image.height });
        image.onerror = () => reject(new Error('Failed to load image'));
    });
}

export function getVideoDurationFromDataURL(dataUrl: string): Promise<number> {
    const video = document.createElement('video');
    video.src = dataUrl;
    return new Promise((resolve, reject) => {
        video.onloadedmetadata = () => resolve(video.duration);
        video.onerror = () => reject(new Error('Failed to load video'));
    });
}

export function getAudioDurationFromDataURL(dataUrl: string): Promise<number> {
    const audio = document.createElement('audio');
    audio.src = dataUrl;
    return new Promise((resolve, reject) => {
        audio.onloadedmetadata = () => resolve(audio.duration);
        audio.onerror = () => reject(new Error('Failed to load audio'));
    });
}

function calculateThumbnailSize(
    width: number,
    height: number,
    maxWidth: number | null,
    maxHeight: number | null,
): { thumbnailWidth: number; thumbnailHeight: number } {
    const aspectRatio = width / height;
    const resolvedMaxWidth = maxWidth ?? width;
    const resolvedMaxHeight = maxHeight ?? height;
    let thumbnailWidth = resolvedMaxWidth;
    let thumbnailHeight = resolvedMaxHeight;

    if (width <= resolvedMaxWidth && height <= resolvedMaxHeight) {
        thumbnailWidth = width;
        thumbnailHeight = height;
    } else if (width > height) {
        thumbnailHeight = resolvedMaxWidth / aspectRatio;
    } else {
        thumbnailWidth = resolvedMaxHeight * aspectRatio;
    }

    return { thumbnailWidth: Math.round(thumbnailWidth), thumbnailHeight: Math.round(thumbnailHeight) };
}

export function createThumbnail(
    dataUrl: string,
    maxWidth: number | null = null,
    maxHeight: number | null = null,
    type = 'image/jpeg',
): Promise<string> {
    const src = dataUrl.includes('data:') ? dataUrl : `data:image/jpeg;base64,${dataUrl}`;

    return new Promise((resolve, reject) => {
        const img = new Image();
        img.src = src;
        img.onload = () => {
            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d');
            if (!ctx) {
                reject(new Error('Failed to get canvas context.'));
                return;
            }
            const { thumbnailWidth, thumbnailHeight } = calculateThumbnailSize(img.width, img.height, maxWidth, maxHeight);

            canvas.width = thumbnailWidth;
            canvas.height = thumbnailHeight;
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.fillStyle = 'white';
            ctx.fillRect(0, 0, thumbnailWidth, thumbnailHeight);
            ctx.drawImage(img, 0, 0, thumbnailWidth, thumbnailHeight);

            resolve(canvas.toDataURL(type));
        };

        img.onerror = () => reject(new Error('Failed to load the image.'));
    });
}

const supportedImageMimeTypes = Object.freeze([
    'image/jpeg',
    'image/png',
    'image/bmp',
    'image/tiff',
    'image/gif',
    'image/apng',
    'image/webp',
    'image/avif',
]);

async function convertImageFile(inputFile: File, type = 'image/png'): Promise<File> {
    const base64 = await getBase64Async(inputFile);
    const thumbnail = await createThumbnail(base64, null, null, type);
    const blob = await fetch(thumbnail).then(res => res.blob());
    return new File([blob], inputFile.name, { type });
}

export async function ensureImageFormatSupported(file: File): Promise<File> {
    if (supportedImageMimeTypes.includes(file.type) || !file.type.startsWith('image/')) {
        return file;
    }
    return await convertImageFile(file, 'image/png');
}

export async function saveBase64AsFile(
    base64Data: string,
    subFolder: string,
    fileName: string,
    extension: string,
): Promise<string> {
    const requestBody = {
        image: base64Data,
        format: extension,
        ch_name: subFolder,
        filename: String(fileName).replace(/\./g, '_'),
    };

    const response = await fetch('/api/images/upload', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify(requestBody),
    });

    if (response.ok) {
        const responseData = await response.json();
        return responseData.path;
    }

    const errorData = await response.json();
    throw new Error(errorData.error || 'Failed to upload the image to the server');
}

export async function getSanitizedFilename(fileName: string): Promise<string> {
    try {
        const result = await fetch('/api/files/sanitize-filename', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify({ fileName }),
        });

        if (!result.ok) {
            const error = await result.text();
            throw new Error(error);
        }

        const responseData = await result.json();
        return responseData.fileName;
    } catch (error) {
        void import('../notifications.ts').then(({ default: toastr }) => {
            toastr.error(String(error), 'Could not sanitize fileName');
        }).catch(() => {});
        console.error('Could not sanitize fileName', error);
        throw error;
    }
}
