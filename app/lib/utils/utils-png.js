/**
 * Extracts a JSON object from a PNG file.
 * Taken from https://github.com/LostRuins/lite.koboldai.net/blob/main/index.html
 * Adapted from png-chunks-extract under MIT license
 * @param {Uint8Array} data The PNG data to extract the JSON from.
 * @param {string} identifier The identifier to look for in the PNG tEXT data.
 * @returns {object} The extracted JSON object.
 */
export function extractDataFromPng(data, identifier = 'chara') {
    console.log('Attempting PNG import...');
    const chunks = readPngChunks(data);
    const found = chunks.filter(x => isTextChunk(x, identifier));
    return decodeTextChunk(found, identifier);
}

function readPngChunks(data) {
    const uint8 = new Uint8Array(4);
    const uint32 = new Uint32Array(uint8.buffer);
    if (!hasPngHeader(data)) {
        console.log('PNG header invalid');
        return [];
    }

    let ended = false;
    const chunks = [];
    let idx = 8;
    while (idx < data.length) {
        const length = readChunkLength(data, uint8, uint32, () => idx++);
        idx += 4;
        const chunk = new Uint8Array(length);
        chunk[0] = data[idx++];
        chunk[1] = data[idx++];
        chunk[2] = data[idx++];
        chunk[3] = data[idx++];
        const name = String.fromCharCode(chunk[0], chunk[1], chunk[2], chunk[3]);
        if (!chunks.length && name !== 'IHDR') {
            console.log('Warning: IHDR header missing');
        }
        if (name === 'IEND') {
            ended = true;
            chunks.push({ name: name, data: new Uint8Array(0) });
            break;
        }
        for (let i = 4; i < length; i++) {
            chunk[i] = data[idx++];
        }
        readChunkLength(data, uint8, uint32, () => idx++);
        chunks.push({ name: name, data: new Uint8Array(chunk.buffer.slice(4)) });
    }
    if (!ended) {
        console.log('.png file ended prematurely: no IEND header was found');
    }
    return chunks;
}

function hasPngHeader(data) {
    return !!data && data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4E && data[3] === 0x47 && data[4] === 0x0D && data[5] === 0x0A && data[6] === 0x1A && data[7] === 0x0A;
}

function readChunkLength(data, uint8, uint32, next) {
    uint8[3] = data[next()];
    uint8[2] = data[next()];
    uint8[1] = data[next()];
    uint8[0] = data[next()];
    return uint32[0] + 4;
}

function isTextChunk(chunk, identifier) {
    return chunk.name === 'tEXt'
        && chunk.data.length > identifier.length
        && chunk.data.slice(0, identifier.length).every((v, i) => String.fromCharCode(v) === identifier[i]);
}

function decodeTextChunk(found, identifier) {
    if (found.length === 0) {
        console.log('PNG Image contains no data');
        return null;
    }
    try {
        let b64buf = '';
        const bytes = found[0].data;
        for (let i = identifier.length + 1; i < bytes.length; i++) {
            b64buf += String.fromCharCode(bytes[i]);
        }
        const decoded = JSON.parse(atob(b64buf));
        console.log(decoded);
        return decoded;
    } catch (e) {
        console.log('Error decoding b64 in image: ' + e);
        return null;
    }
}
