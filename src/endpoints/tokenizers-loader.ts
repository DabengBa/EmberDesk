import { record } from '../runtime-log.ts';
import fs from 'node:fs';
import path from 'node:path';
import { Buffer } from 'node:buffer';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import 'express';
import fetch from 'node-fetch';
import { sync as writeFileAtomicSync } from 'write-file-atomic';
import '../prompt-converters.ts';
import { getConfigValue, isValidUrl } from '../util.ts';
import { Tokenizer } from '@agnai/web-tokenizers';
import 'tiktoken';

function toArrayBuffer(buffer: Buffer): ArrayBuffer {
    const bytes = new Uint8Array(buffer.byteLength);
    bytes.set(buffer);
    return bytes.buffer;
}

/**
 * @typedef { (req: import('express').Request, res: import('express').Response) => Promise<any> } TokenizationHandler
 */

/**
 * @type {{[key: string]: import('tiktoken').Tiktoken}} Tokenizers cache
 */
export const tokenizersCache: Record<string, import('tiktoken').Tiktoken> = {};

/**
 * @type {string[]}
 */
const BYTES_PER_TOKEN = 3.35;
const IS_DOWNLOAD_ALLOWED = getConfigValue('enableDownloadableTokenizers', true, 'boolean');
const gunzip = promisify(zlib.gunzip);
export const REMOTE_TOKENIZER_BASE_URL = 'https://cdn.jsdelivr.net/gh/SillyTavern/SillyTavern@release/src/tokenizers';
export const REMOTE_EXTRA_TOKENIZER_BASE_URL = 'https://cdn.jsdelivr.net/gh/SillyTavern/SillyTavern-Tokenizers@main';

/**
 * Guesstimates the token count for a string.
 * @param {string} str String to tokenize.
 * @returns {number} Token count.
 */
export function guesstimate(str: string) {
    const byteLength = Buffer.byteLength(str, 'utf8');
    return Math.ceil(byteLength / BYTES_PER_TOKEN);
}

/**
 * Gets a path to the tokenizer model. Downloads the model if it's a URL.
 * @param {string} model Model URL or path
 * @param {string|undefined} fallbackModel Fallback model path
 * @returns {Promise<string>} Path to the tokenizer model
 */
async function getPathToTokenizer(model: string, fallbackModel: string|undefined) {
    if (!isValidUrl(model)) {
        return model;
    }

    try {
        const url = new URL(model);

        if (!['https:', 'http:'].includes(url.protocol)) {
            throw new Error('Invalid URL protocol');
        }

        const fileName = url.pathname.split('/').pop();

        if (!fileName) {
            throw new Error('Failed to extract the file name from the URL');
        }

        const CACHE_PATH = path.join(globalThis.DATA_ROOT, '_cache');
        if (!fs.existsSync(CACHE_PATH)) {
            fs.mkdirSync(CACHE_PATH, { recursive: true });
        }

        // If an uncompressed version exists, return it
        const isCompressed = path.extname(fileName) === '.gz';
        const uncompressedName = path.basename(fileName, '.gz');
        const uncompressedPath = path.join(CACHE_PATH, uncompressedName);
        if (isCompressed && fs.existsSync(uncompressedPath)) {
            return uncompressedPath;
        }

        const cachedFile = path.join(CACHE_PATH, fileName);
        if (fs.existsSync(cachedFile)) {
            // If the file was downloaded manually
            if (isCompressed) {
                const compressedBuffer = await fs.promises.readFile(cachedFile);
                const decompressedBuffer = await gunzip(compressedBuffer);
                writeFileAtomicSync(uncompressedPath, decompressedBuffer);
                await fs.promises.unlink(cachedFile);
                return uncompressedPath;
            }
            return cachedFile;
        }

        if (!IS_DOWNLOAD_ALLOWED) {
            throw new Error('Downloading tokenizers is disabled, the model is not cached');
        }

        record('tokenizers', `Downloading tokenizer model: ${model}`);
        const response = await fetch(model);
        if (!response.ok) {
            throw new Error(`Failed to fetch the model: ${response.status} ${response.statusText}`);
        }

        const arrayBuffer = await response.arrayBuffer();
        if (isCompressed) {
            const decompressedBuffer = await gunzip(arrayBuffer);
            writeFileAtomicSync(uncompressedPath, decompressedBuffer);
            return uncompressedPath;
        }

        writeFileAtomicSync(cachedFile, Buffer.from(arrayBuffer));
        return cachedFile;
    } catch (error) {
        const getLastSegment = (str: string) => str?.split('/')?.pop() || '';
        if (fallbackModel) {
            console.error(`Could not get a tokenizer from ${getLastSegment(model)}. Reason: ${(error as Error).message}. Using a fallback model: ${getLastSegment(fallbackModel)}.`);
            return fallbackModel;
        }

        throw new Error(`Failed to instantiate a tokenizer and fallback is not provided. Reason: ${(error as Error).message}`);
    }
}

/**
 * Iterates a protobuf message's length-delimited fields without decoding unrelated fields.
 * @param {Buffer} bytes
 * @returns {Generator<[number, Buffer]>}
 */
function* readProtobufBytes(bytes: Buffer): Generator<[number, Buffer]> {
    let offset = 0;
    function readVarint() {
        let value = 0;
        for (let shift = 0; shift < 70; shift += 7) {
            if (offset >= bytes.length) throw new Error('Truncated SentencePiece model varint');
            const byte = bytes[offset++];
            value += (byte & 0x7f) * 2 ** shift;
            if (byte < 0x80) return value;
        }
        throw new Error('Invalid SentencePiece model varint');
    }

    while (offset < bytes.length) {
        const tag = readVarint();
        switch (tag & 7) {
            case 0: readVarint(); break;
            case 1: offset += 8; break;
            case 2: {
                const length = readVarint();
                const start = offset;
                offset += length;
                if (offset > bytes.length) throw new Error('Truncated SentencePiece model field');
                yield [tag >>> 3, bytes.subarray(start, offset)];
                break;
            }
            case 5: offset += 4; break;
            default: throw new Error('Unsupported SentencePiece model wire type');
        }
    }
    if (offset > bytes.length) throw new Error('Truncated SentencePiece model field');
}

/**
 * @typedef {{encodeIds: (text: string) => number[], encodePieces: (text: string) => string[], decodeIds: (ids: number[]) => string}} SentencePieceInstance
 */

/**
 * The raw pieces are stored in ID order in ModelProto.pieces (field 1).
 * Each SentencePiece stores its string in field 1. Decoding IDs would lose
 * markers like U+2581 and byte fallback pieces like <0xF0>.
 * @param {Buffer} model
 * @returns {Promise<SentencePieceInstance>}
 */
type SentencePieceInstance = { encodeIds: (text: string) => number[]; encodePieces: (text: string) => string[]; decodeIds: (ids: number[]) => string };
async function loadSentencePiece(model: Buffer): Promise<SentencePieceInstance> {
    const pieces: string[] = [];
    for (const [field, entry] of readProtobufBytes(model)) {
        if (field !== 1) continue;
        let piece = '';
        for (const [pieceField, bytes] of readProtobufBytes(entry)) {
            if (pieceField === 1) piece = bytes.toString('utf8');
        }
        pieces.push(piece);
    }
    const tokenizer = await Tokenizer.fromSentencePiece(toArrayBuffer(model));
    return {
        encodeIds: text => Array.from(tokenizer.encode(text)),
        encodePieces: text => Array.from(tokenizer.encode(text), id => pieces[id]),
        // The legacy WASM integer conversion maps non-finite and out-of-range
        // inputs to an invalid ID; Int32Array alone would wrap them to ID 0.
        decodeIds: ids => tokenizer.decode(Int32Array.from(ids, id => {
            const number = Number(id);
            const integer = Math.trunc(number);
            return Number.isFinite(integer) && integer >= -2147483648 && integer <= 2147483647 ? integer : -1;
        })),
    };
}

export class SentencePieceTokenizer {
    /**
     * @type {SentencePieceInstance} Sentencepiece tokenizer instance
     */
    #instance: SentencePieceInstance | undefined;
    /**
     * @type {string} Path to the tokenizer model
     */
    #model;
    /**
     * @type {string|undefined} Path to the fallback model
     */
    #fallbackModel;

    /**
     * Creates a new Sentencepiece tokenizer.
     * @param {string} model Path to the tokenizer model
     * @param {string} [fallbackModel] Path to the fallback model
     */
    constructor(model: string, fallbackModel?: string) {
        this.#model = model;
        this.#fallbackModel = fallbackModel;
    }

    /**
     * Gets the Sentencepiece tokenizer instance.
     * @returns {Promise<SentencePieceInstance|null>} Sentencepiece tokenizer instance
     */
    async get() {
        if (this.#instance) {
            return this.#instance;
        }

        try {
            const pathToModel = await getPathToTokenizer(this.#model, this.#fallbackModel);
            this.#instance = await loadSentencePiece(await fs.promises.readFile(pathToModel));
            return this.#instance;
        } catch (error) {
            console.error('Sentencepiece tokenizer failed to load: ' + this.#model, error);
            return null;
        }
    }
}

/**
 * Web tokenizer for tokenizing text.
 */
export class WebTokenizer {
    /**
     * @type {Tokenizer} Web tokenizer instance
     */
    #instance: Tokenizer | undefined;
    /**
     * @type {string} Path to the tokenizer model
     */
    #model;
    /**
     * @type {string|undefined} Path to the fallback model
     */
    #fallbackModel;

    /**
     * Creates a new Web tokenizer.
     * @param {string} model Path to the tokenizer model
     * @param {string} [fallbackModel] Path to the fallback model
     */
    constructor(model: string, fallbackModel?: string) {
        this.#model = model;
        this.#fallbackModel = fallbackModel;
    }

    /**
     * Gets the Web tokenizer instance.
     * @returns {Promise<Tokenizer|null>} Web tokenizer instance
     */
    async get() {
        if (this.#instance) {
            return this.#instance;
        }

        try {
            const pathToModel = await getPathToTokenizer(this.#model, this.#fallbackModel);
            const fileBuffer = await fs.promises.readFile(pathToModel);
            this.#instance = await Tokenizer.fromJSON(toArrayBuffer(fileBuffer));
            return this.#instance;
        } catch (error) {
            console.error('Web tokenizer failed to load: ' + this.#model, error);
            return null;
        }
    }
}
