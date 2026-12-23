import toastr from '../notifications.ts';
import { accountStorage } from './workspace-settings.ts';
import { getStringHash } from '../utils/index.ts';

const storage_keys = { storyStringValidationCache: 'StoryStringValidationCache' };

interface StoryStringValidationCache {
    hashCache: Record<string, { fieldsWarned: Record<string, boolean> }>;
}

/**
 * Validate the story string for possible warnings or issues
 */
export function validateStoryString(storyString: string, params: Record<string, unknown>): void {
    const rawCache = accountStorage.getItem(storage_keys.storyStringValidationCache);
    let parsedCache: unknown = null;
    if (rawCache) {
        try {
            parsedCache = JSON.parse(rawCache);
        } catch {
            parsedCache = null;
        }
    }
    const cache: StoryStringValidationCache = (
        parsedCache
        && typeof parsedCache === 'object'
        && 'hashCache' in parsedCache
        && parsedCache.hashCache
        && typeof parsedCache.hashCache === 'object'
    ) ? (parsedCache as StoryStringValidationCache) : { hashCache: {} };

    const hash = getStringHash(storyString);

    // Initialize the cache for the current hash if it doesn't exist
    if (!cache.hashCache[hash]) {
        cache.hashCache[hash] = { fieldsWarned: {} };
    }

    const currentCache = cache.hashCache[hash];
    const fieldsToWarn: string[] = [];

    function validateMissingField(field: string, fallbackLegacyField: string | null = null): void {
        const contains = storyString.includes(`{{${field}}}`) || (!!fallbackLegacyField && storyString.includes(`{{${fallbackLegacyField}}}`));
        if (!contains && params[field]) {
            const wasLogged = currentCache.fieldsWarned[field];
            if (!wasLogged) {
                fieldsToWarn.push(field);
                currentCache.fieldsWarned[field] = true;
            }
            console.warn(`The story string does not contain {{${field}}}, but it would contain content:\n`, params[field]);
        }
    }

    validateMissingField('description');
    validateMissingField('scenario');
    // validateMissingField('system');
    validateMissingField('wiBefore', 'loreBefore');
    validateMissingField('wiAfter', 'loreAfter');

    if (fieldsToWarn.length > 0) {
        const fieldsList = fieldsToWarn.map(field => `{{${field}}}`).join(', ');
        toastr.warning(`The story string does not contain the following fields, but they would contain content: ${fieldsList}`, 'Story String Validation');
    }

    accountStorage.setItem(storage_keys.storyStringValidationCache, JSON.stringify(cache));
}
