import { MEDIA_DISPLAY, MEDIA_TYPE, SCROLL_BEHAVIOR } from '/react/login/workspace/foundation.js';
import { requireMessageShellContext } from '/react/login/workspace/foundation.js';

const scheduleMainChatMessageListPanelRefresh = (...args) => requireMessageShellContext().scheduleMainChatMessageListPanelRefresh(...args);


/**
 * Determines if a property of an object is a plain property (not a getter/setter or non-enumerable).
 * @param {object} obj Object to check
 * @param {string} name Property name
 * @returns {boolean} True if the property is a plain property, false otherwise
 */
export function isPlainObjectProperty(obj, name) {
    const hasProperty = Object.hasOwn(obj, name);
    if (hasProperty) {
        const descriptor = Object.getOwnPropertyDescriptor(obj, name);
        return descriptor && descriptor.enumerable && descriptor.configurable && descriptor.writable;
    }
    return false;
}
/**
 * Determines if a property of an object is a getter (not a plain property).
 * @param {object} obj Object to check
 * @param {string} name Property name
 * @returns {boolean} True if the property is a getter, false otherwise
 */
export function isGetterObjectProperty(obj, name) {
    const hasProperty = Object.hasOwn(obj, name);
    if (hasProperty) {
        const descriptor = Object.getOwnPropertyDescriptor(obj, name);
        return descriptor && typeof descriptor.get === 'function';
    }
    return false;
}

/**
 * Adds a plain property to an object that wraps around an array property.
 * @param {object} obj Object to add property to
 * @param {string} plainProperty Plain property name
 * @param {string} arrayProperty Array property to back the plain property
 * @param {(value: any) => boolean} [filterFn] Optional filter function to apply when getting/setting the plain property
 * @param {(value: any) => any} [mapFn] Optional map function to apply when getting/setting the plain property
 */
export function addArrayAutoWrapper(obj, plainProperty, arrayProperty, filterFn = () => true, mapFn = (t) => t) {
    // If the plain property is already a getter, do nothing.
    const hasGetterProperty = isGetterObjectProperty(obj, plainProperty);
    if (hasGetterProperty) {
        return;
    }

    // Define the plain property as a getter/setter that wraps around the array property.
    Object.defineProperty(obj, plainProperty, {
        // Getting the plain property returns the first item in the array property, or undefined if the array is empty.
        get: function () {
            console.trace(`Attempting to GET an array-wrapped property '${plainProperty}'. Use the array property '${arrayProperty}' instead.`);
            const array = Array.isArray(this[arrayProperty]) ? this[arrayProperty].filter(filterFn).map(mapFn) : [];
            return array.length > 0 ? array[0] : void 0;
        },
        // Setting the plain property is not supported, as it would be ambiguous.
        set: function () {
            console.trace(`Attempting to SET an array-wrapped property '${plainProperty}'. Use the array property '${arrayProperty}' instead.`);
        },
        // Exclude the property from JSON serialization and from being listed in for...in loops.
        enumerable: false,
        // Make the property non-configurable to prevent deletion or redefinition.
        configurable: false,
    });
}

/**
 * Migrates image swipes from a single image property to an array.
 * @param {ChatMessageExtra} obj
 */
export function migrateMediaToArray(obj) {
    if (isPlainObjectProperty(obj, 'file')) {
        if (!Array.isArray(obj.files)) {
            obj.files = [];
        }
        const fileValue = obj.file;
        delete obj.file;
        if (fileValue) {
            obj.files.push(fileValue);
        }
    }

    if (Array.isArray(obj.image_swipes)) {
        if (!Array.isArray(obj.media)) {
            obj.media = [];
        }
        for (const swipe of obj.image_swipes) {
            if (swipe && typeof swipe === 'string') {
                obj.media_display = MEDIA_DISPLAY.GALLERY;
                obj.media.push({ type: MEDIA_TYPE.IMAGE, url: swipe });
            }
        }
        delete obj.image_swipes;
    }

    if (isPlainObjectProperty(obj, 'image')) {
        if (!Array.isArray(obj.media)) {
            obj.media = [];
        }
        const imageValue = obj.image;
        delete obj.image;
        if (imageValue && typeof imageValue === 'string') {
            obj.media.push({ type: MEDIA_TYPE.IMAGE, url: imageValue });
        }
        if (obj.media_display === MEDIA_DISPLAY.GALLERY) {
            const selectedIndex = obj.media.findIndex(t => t.url === imageValue);
            if (selectedIndex > -1) {
                obj.media_index = selectedIndex;
            }
        }
        obj.media = obj.media.filter((v, i, a) => i === a.findIndex(t => t.url === v.url));
    }

    if (isPlainObjectProperty(obj, 'video')) {
        if (!Array.isArray(obj.media)) {
            obj.media = [];
        }
        const videoValue = obj.video;
        delete obj.video;
        if (videoValue && typeof videoValue === 'string') {
            obj.media.push({ type: MEDIA_TYPE.VIDEO, url: videoValue });
        }
    }
}

/**
 * Ensures that the message media properties are arrays, adding getters/setters for single media items.
 * @param {ChatMessage} mes Message object
 */
export function ensureMessageMediaIsArray(mes) {
    if (!mes || !mes.extra || typeof mes.extra !== 'object') {
        return;
    }

    migrateMediaToArray(mes.extra);
    addArrayAutoWrapper(mes.extra, 'file', 'files');
    addArrayAutoWrapper(mes.extra, 'image', 'media', (t) => t.type === MEDIA_TYPE.IMAGE, (t) => t.url);
    addArrayAutoWrapper(mes.extra, 'video', 'media', (t) => t.type === MEDIA_TYPE.VIDEO, (t) => t.url);
}

/**
 * Gets the media display setting for a message.
 * @param {ChatMessage} mes Message object
 * @returns {MEDIA_DISPLAY} Media display setting
 */
export function getMediaDisplay(mes) {
    const value = mes?.extra?.media_display || MEDIA_DISPLAY.LIST;
    return Object.values(MEDIA_DISPLAY).includes(value) ? value : MEDIA_DISPLAY.LIST;
}

/**
 * Gets the media index for a message.
 * @param {ChatMessage} mes Message object
 * @returns {number} Media index
 */
export function getMediaIndex(mes) {
    if (!Array.isArray(mes?.extra?.media)) {
        return 0;
    }
    const value = mes.extra?.media_index;
    if (isNaN(value) || value < 0 || value >= mes.extra.media.length) {
        return 0;
    }
    return value;
}

/**
 * Appends image or file to the message element.
 * @param {ChatMessage} mes Message object
 * @param {HTMLElement|null} messageElement Message element
 * @param {string} [scrollBehavior] Scroll behavior when adjusting scroll position
 */
export function appendMediaToMessage(mes, _messageElement, _scrollBehavior = SCROLL_BEHAVIOR.ADJUST) {
    ensureMessageMediaIsArray(mes);
    scheduleMainChatMessageListPanelRefresh();
}
