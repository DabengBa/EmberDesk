import toastr from '../notifications.ts';
import { inlineSvgIcon } from '../icons/inline-svg';
import { DOMPurify } from '../shared-libs.ts';
import { eventSource, event_types } from '../events.ts';
import { getTokenCountAsync } from '../tokenizers/index.ts';
import { debounce_timeout } from '../constants.ts';
import { getCurrentUserHandle } from '../user.ts';
import { getComposerValue, setComposerValue, subscribeComposerValue } from '../../stores/composer-store.ts';
import { scrollChatTo } from '../chat/ui-motion.ts';
import { getWorkspaceBulkDeleteController, runDialoguePopupCommand } from '../chat/index.ts';

import { online_status, requestSettingsSave } from '../settings/workspace-settings.ts';
import { menu_type, getHotswapEntitiesList, buildHotswapAvatarList, setHotswapActiveCharacter } from '../characters/workspace-characters.ts';
import {
    is_send_press,
    substituteParams as substituteWorkspaceParams,
    main_api as mainApiBinding,
    max_context as maxContextBinding,
    chat_completion_sources,
    connectProviderConnection,
    oai_settings,
    SECRET_KEYS,
    secret_state,
} from '../generation/runtime.ts';
import { power_user } from '../settings/power-user.ts';
import { debounce, getStringHash, isValidUrl } from '../utils/utils.ts';
import { Popup } from '../dialogs/popup.ts';
import { selectCharacterById } from '../characters/character-lifecycle-service.ts';
import { createDragController, dragElementWithController, getContentSize, setContentSize } from './RossAscends-drag.ts';
import { getHotkeyManager } from '@tanstack/react-hotkeys';
import { processWorkspaceHotkeys } from './RossAscends-hotkeys.ts';
import { parseUserAgent, type ParsedUserAgent } from './user-agent.ts';

let historyRowCommandHandler: (command: string) => any = () => false;

/**
 * Registers the host handler for keyboard-triggered history row commands.
 */
export function registerHistoryRowCommand(handler: (command: string) => any): void {
    historyRowCommandHandler = typeof handler === 'function' ? handler : () => false;
}

const runHistoryRowCommand = (command: string) => historyRowCommandHandler(command);

const setActiveCharacter = (entityOrKey?: any) => setHotswapActiveCharacter(entityOrKey);
const getEntitiesList = (options?: any) => getHotswapEntitiesList(options);
const buildAvatarList = (containers: any, entities: any, options?: any) => buildHotswapAvatarList(containers, entities, options);
const substituteParams = (...args: any[]) => (substituteWorkspaceParams as (...a: any[]) => any)(...args);

let SelectedCharacterTab: HTMLElement | null = null;

let counterNonce = Date.now();

const observerConfig = { childList: true, subtree: true };
const countTokensDebounced = debounce(RA_CountCharTokens, debounce_timeout.relaxed);
const countTokensShortDebounced = debounce(RA_CountCharTokens, debounce_timeout.short);

const observer = new MutationObserver(function (mutations) {
    mutations.forEach(function (mutation) {
        if (mutation.target.nodeType !== Node.ELEMENT_NODE) {
            return;
        }
        const targetElement = mutation.target as Element;
        if (targetElement.parentNode === SelectedCharacterTab) {
            countTokensShortDebounced();
        } else if (targetElement.classList?.contains('mes_text')) {
            for (const element of targetElement.getElementsByTagName('math')) {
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

let parsedUA: ParsedUserAgent | null = null;

export function getParsedUA(): ParsedUserAgent | null {
    if (!parsedUA) {
        try {
            parsedUA = parseUserAgent(navigator.userAgent);
        } catch {
            // In case navigator.userAgent is unavailable in a non-browser environment
        }
    }

    return parsedUA;
}

/**
 * Checks if the device is a mobile device.
 */
export function isMobile(): boolean {
    const mobileTypes = ['mobile', 'tablet'];

    return mobileTypes.includes(getParsedUA()?.platform?.type ?? '');
}

export function shouldSendOnEnter(): boolean {
    // Enter-to-send is fixed to "automatic": enabled on desktop, off on mobile.
    return !isMobile();
}

/**
 * Gets a humanized date time string from a given timestamp.
 */
export function humanizedDateTime(timestamp = Date.now()): string {
    const date = new Date(timestamp);
    const parts: Record<string, string> = {
        year: String(date.getFullYear()).padStart(2, '0'),
        month: String(date.getMonth() + 1).padStart(2, '0'),
        day: String(date.getDate()).padStart(2, '0'),
        hour: String(date.getHours()).padStart(2, '0'),
        minute: String(date.getMinutes()).padStart(2, '0'),
        second: String(date.getSeconds()).padStart(2, '0'),
        millisecond: String(date.getMilliseconds()).padStart(3, '0'),
    };
    return `${parts.year}-${parts.month}-${parts.day}@${parts.hour}h${parts.minute}m${parts.second}s${parts.millisecond}ms`;
}

/**
 * Gets a timestamp for messages in ISO 8601 format.
 */
export function getMessageTimeStamp(timestamp = Date.now()): string {
    const date = new Date(timestamp);
    return date.toISOString();
}

// triggers are bound in initRossMods: their targets are React-mounted after module eval.
export async function RA_CountCharTokens(): Promise<void> {
    counterNonce = Date.now();
    const counterNonceLocal = counterNonce;
    let total_tokens = 0;
    let permanent_tokens = 0;

    const tokenCounters = document.querySelectorAll<HTMLElement>('[data-token-counter]');
    for (const tokenCounter of tokenCounters) {
        if (counterNonceLocal !== counterNonce) {
            return;
        }

        const counter = tokenCounter;
        const targetId = counter.dataset.tokenCounter;
        const input = targetId ? (document.getElementById(targetId) as HTMLInputElement | HTMLTextAreaElement | null) : null;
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

export async function favsToHotswap(): Promise<void> {
    const containers = document.querySelectorAll('#right-nav-panel .hotswap');
    if (!containers.length) return;
    const entities = getEntitiesList({ doFilter: false });

    // Hard limit is required because even if all hotswaps don't fit the screen, their images would still be loaded
    // 25 is roughly calculated as the maximum number of favs that can fit an ultrawide monitor with the default theme
    const FAVS_LIMIT = 25;
    const favs = entities.filter((x: any) => x.item.fav || x.item.fav == 'true').slice(0, FAVS_LIMIT);

    // helpful instruction message if no characters are favorited
    if (favs.length == 0) {
        const label = DOMPurify.sanitize(containers[0]?.getAttribute('no_favs') ?? '');
        containers.forEach(container => { container.innerHTML = `<small><span>${inlineSvgIcon('star')}&nbsp;${label}</span></small>`; });
        return;
    }

    buildAvatarList(containers, favs, { interactable: true, highlightFavs: false });
    for (const container of containers) {
        for (const character of container.querySelectorAll<HTMLElement & { disabled?: boolean }>('.character_select')) {
            character.addEventListener('click', (event: MouseEvent) => {
                if (event.button >= 1 || character.disabled === true) return;
                const characterId = character.getAttribute('data-chid') ?? undefined;
                void selectCharacterById(Number(characterId));
                setActiveCharacter(characterId);
                requestSettingsSave();
            });
        }
    }
}

// changes input bar and send button display depending on connection status
function RA_checkOnlineStatus(): void {
    const legacySendButton = document.querySelector('#send_but:not(#emberdesk-react-composer-host #send_but)');
    if (online_status == 'no_connection') {
        const send_textarea = document.getElementById('send_textarea');
        if (send_textarea?.hasAttribute('no_connection_text')) send_textarea.setAttribute('placeholder', send_textarea.getAttribute('no_connection_text') ?? '');
        document.getElementById('send_form')?.classList.add('no-connection');
        legacySendButton?.classList.add('displayNone');
    } else {
        if (online_status !== undefined && online_status !== 'no_connection') {
            const send_textarea = document.getElementById('send_textarea');
            if (send_textarea?.hasAttribute('connected_text')) send_textarea.setAttribute('placeholder', send_textarea.getAttribute('connected_text') ?? '');
            document.getElementById('send_form')?.classList.remove('no-connection');

            if (!is_send_press) {
                legacySendButton?.classList.remove('displayNone');
            }
        }
    }
}

// Auto-connect to API (when set to kobold, API URL exists, and auto_connect is true)
function RA_autoconnect(_PrevApi?: unknown): void {
    // secrets.js or script.js not loaded
    if (SECRET_KEYS === undefined || online_status === undefined) {
        setTimeout(RA_autoconnect, 100);
        return;
    }
    if (online_status === 'no_connection' && power_user.auto_connect) {
        switch (mainApiBinding) {
            case 'openai':
                // Single-provider contract: only the unified OpenAI-compatible key/endpoint remains.
                if (((secret_state as Record<string, any>)[SECRET_KEYS.OPENAI] || isValidUrl(oai_settings.custom_url))
                    && oai_settings.chat_completion_source == chat_completion_sources.OPENAI) {
                    void connectProviderConnection();
                }
                break;
        }
    }
}

function OpenNavPanels(drawerService: any, { openWorkspaceShellSettings, openWorkspaceShellPromptManager, openWorkspaceShellWorldInfo }: any): void {
    // Below 1000px the mobile stylesheet renders open drawers as full-screen
    // overlays — auto-opening one would cover the whole workspace even on a
    // narrow desktop window, so the auto-open only applies on wide viewports.
    const restorable = new Set(drawerService.getRestorable({ mobile: isMobile(), width: window.innerWidth }));
    // Restore drawers that were open when the shell last unloaded. The
    // restore must not close sibling drawers: these opens land
    // asynchronously and would otherwise clobber whatever the user just
    // opened (including each other).
    const restoreFailed = (label: string) => (error: unknown) => console.warn(`Drawer restore failed (${label}).`, error);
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

const getUserInputKey = (): string => getCurrentUserHandle() + '_userInput';

function restoreUserInput(): void {
    const userInput = localStorage.getItem(getUserInputKey());
    if (userInput && !getComposerValue()) {
        setComposerValue(userInput);
    }
}

function saveUserInput(): void {
    const userInput = getComposerValue();
    localStorage.setItem(getUserInputKey(), userInput);
    console.debug('User Input -- ', userInput);
}
const saveUserInputDebounced = debounce(saveUserInput);

// Matches layout visibility (including zero-sized inline boxes), not CSS visibility.
function isVisible(element: Element | null): boolean {
    if (!element) return false;
    const htmlElement = element as HTMLElement;
    return !!(htmlElement.offsetWidth || htmlElement.offsetHeight || element.getClientRects().length);
}

const dragCleanups = new WeakMap<HTMLElement, () => void>();

/**
 * Make the given element draggable (e.g. zoomed avatars, extension windows).
 */
export function dragElement(element: HTMLElement): void {
    const deps = {
        element,
        elmntName: element.id,
        header: document.getElementById(`${element.id}header`),
        size: getContentSize,
        setSize: setContentSize,
        events: eventSource,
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

export function initRossMods({ drawerService, ...drawerCommands }: Record<string, any> = {}): void {
    SelectedCharacterTab = document.getElementById('rm_button_selected_ch');

    // when any input is made to the create/edit character form textareas
    document.getElementById('rm_ch_create_block')?.addEventListener('input', countTokensDebounced);
    // when any input is made to the advanced editing popup textareas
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

    const hotkeyTargets = {
        'dialogue_popup_input': document.querySelector('#dialogue_popup_input'),
    };
    const hotkeyDeps = {
        document, isMobile, isVisible, drawerService, toastr, runDialoguePopupCommand,
        runHistoryRowCommand, getWorkspaceBulkDeleteController, scrollChatTo, Popup,
        hotkeyTargets, console,
    };
    const processHotkeys = (event: KeyboardEvent) => processWorkspaceHotkeys(event, hotkeyDeps);
    const hotkeyManager = getHotkeyManager();
    const workspaceHotkeyOptions = {
        ignoreInputs: false,
        preventDefault: false,
        stopPropagation: false,
        ignoreDefaultPrevented: true,
        target: document,
    };

    hotkeyManager.register('Control+Shift+ArrowUp', event => { void processHotkeys(event); }, workspaceHotkeyOptions);
    hotkeyManager.register('Control+Shift+ArrowDown', event => { void processHotkeys(event); }, workspaceHotkeyOptions);
    hotkeyManager.register('Enter', event => { void processHotkeys(event); }, workspaceHotkeyOptions);
    // Let the React chat owner consume edit/stop Escape before legacy panels.
    hotkeyManager.register('Escape', event => { void processHotkeys(event); }, {
        ...workspaceHotkeyOptions,
        target: window,
    });
}
