/* All selectors that should act as interactables / keyboard buttons by default */
const interactableSelectors = [
    '.interactable', // Main interactable class for ALL interactable controls (can also be manually added in code, so that's why its listed here)
    '.custom_interactable', // Manually made interactable controls via code (see 'makeKeyboardInteractable()')
    '.menu_button', // General menu button in ST
    '.right_menu_button', // Button-likes in many menus
    '.inline-drawer-icon:not(button *)', // Native drawer buttons own keyboard focus.
    '.paginationjs-pages li a', // Pagination buttons
    '.character_select, .bogus_folder_select', // Cards to select characters or folders in the character list
    '.tag .tag_remove', // Remove button in removable tags
    '#options a', // Option entries in the popup options menu
    '.mes_buttons .mes_button', // Small inline buttons on the chat messages
    '.extraMesButtons>div:not(.mes_button)', // The extra/extension buttons inline on the chat messages
    '.mes_stop', // Stop button in the chat bar


    '.avatar_load_preview', // Char display avatar selection
    '.select_chat_block', // The blocks to select a past chat in the past chats menu
    '.select_chat_block .exportRawChatButton', // Export raw chat button in the past chats menu
    '.select_chat_block .exportChatButton', // Export chat button in the past chats menu
    '.select_chat_block .PastChat_cross', // Delete chat button in the past chats menu
    '.select_chat_block .renameChatButton', // The button to rename a past chat in the past chats menu
    '[data-respond-option]', // Clickable option chips inside tool-invocation cards
    '[data-copy-option]', // Regex-generated copy-to-clipboard option chips
];

export const INTERACTABLE_CONTROL_CLASS = 'interactable';
const CUSTOM_INTERACTABLE_CONTROL_CLASS = 'custom_interactable';

/** Controls whose own native key activation already produces a click event. */
const nativeKeyboardInteractiveSelector = [
    'button',
    'input:not([type="hidden"])',
    'select',
    'textarea',
    'a[href]',
    'summary',
].join(',');

const NOT_FOCUSABLE_CONTROL_CLASS = 'not_focusable';
const DISABLED_CONTROL_CLASS = 'disabled';

let observer: MutationObserver | null = null;
let keyboardInitialized = false;
const scrollResetBoundElements = new WeakSet<Element>();

function getObserver(): MutationObserver {
    if (!observer) {
        observer = new MutationObserver(mutations => {
            mutations.forEach(mutation => {
                if (mutation.type === 'childList') {
                    mutation.addedNodes.forEach(handleNodeChange);
                }
                if (mutation.type === 'attributes') {
                    const target = mutation.target;
                    if (mutation.attributeName === 'class' && target instanceof Element) {
                        handleNodeChange(target);
                    }
                }
            });
        });
    }
    return observer;
}

function handleNodeChange(node: Node): void {
    if (node.nodeType === Node.ELEMENT_NODE && node instanceof Element) {
        if (isKeyboardInteractable(node)) {
            makeKeyboardInteractable(node);
        }
        initializeInteractables(node);

        if (node.classList.contains('scroll-reset-container')) {
            applyScrollResetBehavior(node);
        }
        initializeScrollResetBehaviors(node);
    }
}

function isKeyboardInteractable(control: Element): boolean {
    return interactableSelectors.some(selector => control.matches(selector));
}

function makeKeyboardInteractable(...interactables: Element[]): void {
    interactables.forEach(interactable => {
        if (!isKeyboardInteractable(interactable)) {
            interactable.classList.add(CUSTOM_INTERACTABLE_CONTROL_CLASS);
        }

        if (!interactable.classList.contains(INTERACTABLE_CONTROL_CLASS)) {
            interactable.classList.add(INTERACTABLE_CONTROL_CLASS);
        }

        const hasDisabledOrNotFocusableAncestor = (el: Element | null): boolean => {
            while (el) {
                if (el.classList.contains(NOT_FOCUSABLE_CONTROL_CLASS) || el.classList.contains(DISABLED_CONTROL_CLASS)) {
                    return true;
                }
                el = el.parentElement;
            }
            return false;
        };

        if (!hasDisabledOrNotFocusableAncestor(interactable)) {
            if (!interactable.hasAttribute('tabindex')) {
                const tabIndex = interactable.getAttribute('data-original-tabindex') ?? '0';
                interactable.setAttribute('tabindex', tabIndex);
            }
        } else {
            if (!interactable.hasAttribute('data-original-tabindex')) {
                const existingTabIndex = interactable.getAttribute('tabindex');
                interactable.setAttribute('data-original-tabindex', existingTabIndex ?? '0');
            }
            interactable.removeAttribute('tabindex');
        }
    });
}

function initializeInteractables(element: Element | Document = document): void {
    const interactables = getAllInteractables(element);
    makeKeyboardInteractable(...interactables);
}

function getAllInteractables(element: Element | Document): HTMLElement[] {
    return ([] as HTMLElement[]).concat(
        ...interactableSelectors.map(selector => Array.from(element.querySelectorAll<HTMLElement>(`${selector}`))),
    );
}

const applyScrollResetBehavior = (container: Element): void => {
    if (scrollResetBoundElements.has(container)) return;
    scrollResetBoundElements.add(container);
    container.addEventListener('focusout', (_e) => {
        setTimeout(() => {
            const focusedElement = document.activeElement;
            if (!container.contains(focusedElement)) {
                container.scrollTop = 0;
                container.scrollLeft = 0;
            }
        }, 0);
    });
};

function initializeScrollResetBehaviors(element: Element | Document = document): void {
    const scrollResetContainers = element.querySelectorAll('.scroll-reset-container');
    scrollResetContainers.forEach(container => applyScrollResetBehavior(container));
}

function handleGlobalKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Enter' || event.key === ' ') {
        if (!(event.target instanceof HTMLElement)) {
            return;
        }

        if (event.altKey || event.ctrlKey || event.shiftKey) {
            return;
        }

        // Traverse up the DOM tree to find the actual interactable element.
        // Native controls dispatch key activation themselves; synthesizing a
        // second click would double-toggle React-mounted buttons.
        if (event.target.closest(nativeKeyboardInteractiveSelector)) {
            return;
        }
        let target: HTMLElement | null = event.target;
        while (target && !isKeyboardInteractable(target)) {
            target = target.parentElement;
        }

        if (target && !target.classList.contains(DISABLED_CONTROL_CLASS)) {
            if (event.key === ' ') {
                event.preventDefault();
            }
            console.debug(`Triggering click on keyboard-focused interactable control via ${event.key === ' ' ? 'Space' : 'Enter'}`, target);
            target.click();
        }
    }
}

export function initKeyboard(): void {
    if (keyboardInitialized) return;
    keyboardInitialized = true;
    getObserver().observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['class'],
    });

    initializeInteractables();
    initializeScrollResetBehaviors();

    document.addEventListener('keydown', handleGlobalKeyDown);
}
