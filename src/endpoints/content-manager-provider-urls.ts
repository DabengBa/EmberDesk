const HTTPS = 'https';
const CHUB_API_HOST = 'api.chub.ai';
const PYGMALION_API_HOST = 'server.pygmalion.chat';
const JANNY_API_HOST = 'api.jannyai.com';
const AICC_API_HOST = 'aicharactercards.com';
const RISU_API_HOST = 'realm.risuai.net';

const endpoint = (host: string, pathname: string) => new URL(pathname, `${HTTPS}://${host}`).toString();

export const CHUB_API_ENDPOINT = endpoint(CHUB_API_HOST, '/api/');
export const CHUB_PROJECT_RAW_FILE_ENDPOINT = endpoint(CHUB_API_HOST, '/api/v4/projects/');
export const PYGMALION_CHARACTER_DOWNLOAD_ENDPOINT = endpoint(PYGMALION_API_HOST, '/api/export/character');
export const JANNY_DOWNLOAD_ENDPOINT = endpoint(JANNY_API_HOST, '/api/v1/download');
export const AICC_CHARACTER_DOWNLOAD_ENDPOINT = endpoint(AICC_API_HOST, '/wp-json/pngapi/v1/image');
export const RISU_CHARACTER_DOWNLOAD_ENDPOINT = endpoint(RISU_API_HOST, '/api/v1/download/png-v3');
