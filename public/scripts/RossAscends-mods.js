import toastr from '/react/login/workspace/notifications.js';
import { DOMPurify, Bowser } from '/react/login/workspace/foundation.js';
import { getWorkspaceBulkDeleteController, runDialoguePopupCommand } from '/react/login/workspace/chat.js';
import { runHistoryRowCommand } from './workspace-interaction-commands.js';

import { online_status, requestSettingsSave } from '/react/login/workspace/settings.js';
import { menu_type, getHotswapEntitiesList, buildHotswapAvatarList, setHotswapActiveCharacter } from '/react/login/workspace/characters.js';
import { is_send_press } from '/react/login/workspace/generation-runtime.js';
import { substituteParams as substituteWorkspaceParams } from '/react/login/workspace/generation-runtime.js';
import { main_api as mainApiBinding, max_context as maxContextBinding, chat_completion_sources, connectProviderConnection, oai_settings } from '/react/login/workspace/generation-runtime.js';

import { eventSource, event_types } from '/react/login/workspace/foundation.js';
import {
    power_user,
} from './power-user.js';

import {
    SECRET_KEYS,
    secret_state,
} from '/react/login/workspace/generation-runtime.js';
import { debounce, getStringHash, isValidUrl } from './utils.js';
import { getTokenCountAsync } from '/react/login/workspace/foundation.js';
import { debounce_timeout } from '/react/login/workspace/foundation.js';

import { Popup } from './popup.js';

import { getCurrentUserHandle } from '/react/login/workspace/foundation.js';
import { getComposerValue, setComposerValue, subscribeComposerValue } from '/react/login/workspace/foundation.js';
import { scrollChatTo } from '/react/login/workspace/foundation.js';
import { selectCharacterById } from '/react/login/workspace/character-lifecycle.js';
import { createDragController, dragElementWithController, getContentSize, setContentSize } from './util/RossAscends-drag.js';
import { processWorkspaceHotkeys } from './util/RossAscends-hotkeys.js';


const setActiveCharacter = (...args) => setHotswapActiveCharacter(...args);
const getEntitiesList = (...args) => getHotswapEntitiesList(...args);
const buildAvatarList = (...args) => buildHotswapAvatarList(...args);
const substituteParams = (...args) => substituteWorkspaceParams(...args);


var SelectedCharacterTab = null;

var connection_made = false;
var retry_delay = 500;
let counterNonce = Date.now();

const observerConfig = { childList: true, subtree: true };
const countTokensDebounced = debounce(RA_CountCharTokens, debounce_timeout.relaxed);
const countTokensShortDebounced = debounce(RA_CountCharTokens, debounce_timeout.short);

const observer = new MutationObserver(function (mutations) {
    mutations.forEach(function (mutation) {
        if (!(mutation.target instanceof HTMLElement)) {
            return;
        }
        if (mutation.target.parentNode === SelectedCharacterTab) {
            countTokensShortDebounced();
        } else if (mutation.target.classList.contains('mes_text')) {
            for (const element of mutation.target.getElementsByTagName('math')) {
                element.childNodes.forEach(function (child) {
                    if (child.nodeType === Node.TEXT_NODE) {
                        child.textContent = '';
                    }
                });
            }
        }
    });
});

observer.observe(document.documentElement, observerConfig);


/**
 * DON'T OPTIMIZE, don't change this to a const or let, it needs to be a var.
 */
var parsedUA = null;

export function getParsedUA() {
    if (!parsedUA) {
        try {
            parsedUA = Bowser.parse(navigator.userAgent);
        } catch {
            // In case the user agent is an empty string or Bowser can't parse it for some other reason
        }
    }

    return parsedUA;
}

/**
 * Checks if the device is a mobile device.
 * @returns {boolean} - True if the device is a mobile device, false otherwise.
 */
export function isMobile() {
    const mobileTypes = ['mobile', 'tablet'];

    return mobileTypes.includes(getParsedUA()?.platform?.type);
}

export function shouldSendOnEnter() {
    // Enter-to-send is fixed to "automatic": enabled on desktop, off on mobile.
    return !isMobile();
}

/**
 * Gets a humanized date time string from a given timestamp.
 * @param {number} timestamp Timestamp in milliseconds
 * @returns {string} Humanized date time string in the format `YYYY-MM-DD@HHhMMmSSsMSms`
 */
export function humanizedDateTime(timestamp = Date.now()) {
    const date = new Date(timestamp);
    const dt = {
        year: date.getFullYear(),
        month: date.getMonth() + 1,
        day: date.getDate(),
        hour: date.getHours(),
        minute: date.getMinutes(),
        second: date.getSeconds(),
        millisecond: date.getMilliseconds(),
    };
    for (const key in dt) {
        const padLength = key === 'millisecond' ? 3 : 2;
        dt[key] = dt[key].toString().padStart(padLength, '0');
    }
    return `${dt.year}-${dt.month}-${dt.day}@${dt.hour}h${dt.minute}m${dt.second}s${dt.millisecond}ms`;
}

/**
 * Gets a timestamp for messages in ISO 8601 format.
 * @param {number} timestamp - optional timestamp in milliseconds
 * @returns {string} ISO 8601 formatted timestamp
 */
export function getMessageTimeStamp(timestamp = Date.now()) {
    const date = new Date(timestamp);
    return date.toISOString();
}


// triggers are bound in initRossMods: their targets are React-mounted after module eval.
//function:
export async function RA_CountCharTokens() {
    counterNonce = Date.now();
    const counterNonceLocal = counterNonce;
    let total_tokens = 0;
    let permanent_tokens = 0;

    const tokenCounters = document.querySelectorAll('[data-token-counter]');
    for (const tokenCounter of tokenCounters) {
        if (counterNonceLocal !== counterNonce) {
            return;
        }

        const counter = tokenCounter;
        const input = document.getElementById(counter.dataset.tokenCounter);
        const isPermanent = counter.dataset.tokenPermanent === 'true';

        if (!input) {
            counter.textContent = 'Invalid input reference';
            continue;
        }
        const value = String(input.value);

        if (!value) {
            delete input.dataset.lastValueHash;
            counter.textContent = '0';
            continue;
        }

        const valueHash = getStringHash(value);

        if (input.dataset.lastValueHash === String(valueHash)) {
            total_tokens += Number(counter.textContent);
            permanent_tokens += isPermanent ? Number(counter.textContent) : 0;
        } else {
            // We substitute macro for existing characters, but not for the character being created
            const valueToCount = menu_type === 'create' ? value : substituteParams(value);
            const tokens = await getTokenCountAsync(valueToCount);

            if (counterNonceLocal !== counterNonce) {
                return;
            }

            counter.textContent = String(tokens);
            total_tokens += tokens;
            permanent_tokens += isPermanent ? tokens : 0;
            input.dataset.lastValueHash = String(valueHash);
        }
    }

    // Warn if total tokens exceeds the limit of half the max context
    const tokenLimit = Math.max(((mainApiBinding !== 'openai' ? maxContextBinding : oai_settings.openai_max_context) / 2), 1024);
    const showWarning = (total_tokens > tokenLimit);
    const total = document.getElementById('result_info_total_tokens');
    const permanent = document.getElementById('result_info_permanent_tokens');
    if (total) total.textContent = String(total_tokens);
    if (permanent) permanent.textContent = String(permanent_tokens);
    document.getElementById('result_info_text')?.classList.toggle('neutral_warning', showWarning);
    const warning = document.getElementById('chartokenwarning');
    if (warning) warning.style.display = showWarning ? '' : 'none';
}
export async function favsToHotswap() {
    const containers = document.querySelectorAll('#right-nav-panel .hotswap');
    if (!containers.length) return;
    const entities = getEntitiesList({ doFilter: false });

    // Hard limit is required because even if all hotswaps don't fit the screen, their images would still be loaded
    // 25 is roughly calculated as the maximum number of favs that can fit an ultrawide monitor with the default theme
    const FAVS_LIMIT = 25;
    const favs = entities.filter(x => x.item.fav || x.item.fav == 'true').slice(0, FAVS_LIMIT);


    //helpful instruction message if no characters are favorited
    if (favs.length == 0) {
        const label = DOMPurify.sanitize(containers[0]?.getAttribute('no_favs'));
        containers.forEach(container => { container.innerHTML = `<small><span><i class="fa-solid fa-star"></i>&nbsp;${label}</span></small>`; });
        return;
    }

    buildAvatarList(containers, favs, { interactable: true, highlightFavs: false });
    for (const container of containers) {
        for (const character of container.querySelectorAll('.character_select')) {
            character.addEventListener('click', event => {
                if (event.button >= 1 || character.disabled === true) return;
                const characterId = character.getAttribute('data-chid') ?? undefined;
                void selectCharacterById(Number(characterId));
                setActiveCharacter(characterId);
                requestSettingsSave();
            });
        }
    }
}

//changes input bar and send button display depending on connection status
function RA_checkOnlineStatus() {
    const legacySendButton = document.querySelector('#send_but:not(#emberdesk-react-composer-host #send_but)');
    if (online_status == 'no_connection') {
        const send_textarea = document.getElementById('send_textarea');
        if (send_textarea?.hasAttribute('no_connection_text')) send_textarea.setAttribute('placeholder', send_textarea.getAttribute('no_connection_text'));
        document.getElementById('send_form')?.classList.add('no-connection');
        legacySendButton?.classList.add('displayNone');
        connection_made = false;
    } else {
        if (online_status !== undefined && online_status !== 'no_connection') {
            const send_textarea = document.getElementById('send_textarea');
            if (send_textarea?.hasAttribute('connected_text')) send_textarea.setAttribute('placeholder', send_textarea.getAttribute('connected_text'));
            document.getElementById('send_form')?.classList.remove('no-connection');
            connection_made = true;
            retry_delay = 100;

            if (!is_send_press) {
                legacySendButton?.classList.remove('displayNone');
            }
        }
    }
}
//Auto-connect to API (when set to kobold, API URL exists, and auto_connect is true)

function RA_autoconnect(_PrevApi) {
    // secrets.js or script.js not loaded
    if (SECRET_KEYS === undefined || online_status === undefined) {
        setTimeout(RA_autoconnect, 100);
        return;
    }
    if (online_status === 'no_connection' && power_user.auto_connect) {
        switch (mainApiBinding) {
            case 'openai':
                // Single-provider contract: only the unified OpenAI-compatible key/endpoint remains.
                if ((secret_state[SECRET_KEYS.OPENAI] || isValidUrl(oai_settings.custom_url))
                    && oai_settings.chat_completion_source == chat_completion_sources.OPENAI) {
                    void connectProviderConnection();
                }
                break;
        }

        if (!connection_made) {
            retry_delay = Math.min(retry_delay * 2, 30000); // double retry delay up to to 30 secs
            // console.log('connection attempts: ' + RA_AC_retries + ' delay: ' + (retry_delay / 1000) + 's');
            // setTimeout(RA_autoconnect, retry_delay);
        }
    }
}

function OpenNavPanels(drawerService, { openWorkspaceShellSettings, openWorkspaceShellPromptManager, openWorkspaceShellWorldInfo }) {
    // Below 1000px the mobile stylesheet renders open drawers as full-screen
    // overlays — auto-opening one would cover the whole workspace even on a
    // narrow desktop window, so the auto-open only applies on wide viewports.
    {
        const restorable = new Set(drawerService.getRestorable({ mobile: isMobile(), width: window.innerWidth }));
        // Restore drawers that were open when the shell last unloaded. The
        // restore must not close sibling drawers: these opens land
        // asynchronously and would otherwise clobber whatever the user just
        // opened (including each other).
        const restoreFailed = label => error => console.warn(`Drawer restore failed (${label}).`, error);
        if (restorable.has('left-nav-panel')) {
            void openWorkspaceShellPromptManager({ preserveOpenDrawers: true }).catch(restoreFailed('left-nav-panel'));
        }

        if (restorable.has('right-nav-panel')) {
            void drawerService.open('right-nav-panel', { preserveOpenDrawers: true }).catch(restoreFailed('right-nav-panel'));
        }

        if (restorable.has('WorldInfo')) {
            console.debug('RA -- opening WI panel');
            void openWorkspaceShellWorldInfo({ preserveOpenDrawers: true }).catch(restoreFailed('WorldInfo'));
        }

        if (restorable.has('RegexPanel')) {
            void drawerService.open('RegexPanel', { preserveOpenDrawers: true }).catch(restoreFailed('RegexPanel'));
        }

        if (restorable.has('SettingsPanel')) {
            void openWorkspaceShellSettings({ preserveOpenDrawers: true }).catch(restoreFailed('SettingsPanel'));
        }
    }
}

const getUserInputKey = () => getCurrentUserHandle() + '_userInput';

function restoreUserInput() {
    const userInput = localStorage.getItem(getUserInputKey());
    if (userInput && !getComposerValue()) {
        setComposerValue(userInput);
    }
}

function saveUserInput() {
    const userInput = getComposerValue();
    localStorage.setItem(getUserInputKey(), userInput);
    console.debug('User Input -- ', userInput);
}
const saveUserInputDebounced = debounce(saveUserInput);

// Matches layout visibility (including zero-sized inline boxes), not CSS visibility.
function isVisible(element) {
    return !!element && !!(element.offsetWidth || element.offsetHeight || element.getClientRects().length);
}

const dragCleanups = new WeakMap();

// Make the DIV element draggable:

/**
 * Make the given element draggable (e.g. zoomed avatars, extension windows).
 * @param {HTMLElement} element - The element to make draggable.
 */
export function dragElement(element) {
    const deps = {
        element,
        elmntName: element.id,
        header: document.getElementById(`${element.id}header`),
        size: getContentSize,
        setSize: setContentSize,
        eventSource,
        window,
        isVisible,
        isMobile,
        getComputedStyle,
        document,
        dragCleanups,
        MutationObserver,
    };
    dragElementWithController(element, createDragController(deps));
}

// ---------------------------------------------------

export function initRossMods({ drawerService, ...drawerCommands } = {}) {
    SelectedCharacterTab = document.getElementById('rm_button_selected_ch');


    //when any input is made to the create/edit character form textareas
    document.getElementById('rm_ch_create_block')?.addEventListener('input', countTokensDebounced);
    //when any input is made to the advanced editing popup textareas
    document.getElementById('character_popup')?.addEventListener('input', countTokensDebounced);

    // initial status check
    RA_checkOnlineStatus();
    eventSource.on(event_types.ONLINE_STATUS_CHANGED, () => RA_checkOnlineStatus());

    if (power_user.auto_connect) {
        RA_autoconnect();
    }

    drawerService.initializePins({ mobile: isMobile(), width: window.innerWidth });

    // Drawer open/closed persistence (NavOpened/WINavOpened) is written by
    // openWorkspaceChildSlotHost/closeWorkspaceChildSlotHost.

    // Restore persisted drawers synchronously: accountStorage and drawer hosts
    // are ready by now, and landing before APP_READY removes the old 300ms
    // race window where a nav click could interleave with the restore.
    OpenNavPanels(drawerService, drawerCommands);


    subscribeComposerValue(saveUserInputDebounced);

    restoreUserInput();

    document.addEventListener('keydown', async function (event) {
        if (event.key !== 'Escape') await processHotkeys(event);
    });
    // Let the React chat owner consume edit/stop Escape before legacy panels.
    window.addEventListener('keydown', async function (event) {
        if (event.key === 'Escape' && !event.defaultPrevented) await processHotkeys(event);
    });

    const hotkeyTargets = {
        'dialogue_popup_input': document.querySelector('#dialogue_popup_input'),
    };
    const hotkeyDeps = {
        document, isMobile, isVisible, drawerService, toastr, runDialoguePopupCommand,
        runHistoryRowCommand, getWorkspaceBulkDeleteController, scrollChatTo, Popup,
        hotkeyTargets, console,
    };
    const processHotkeys = event => processWorkspaceHotkeys(event, hotkeyDeps);
}
