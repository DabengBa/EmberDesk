export interface DialogueState {
    open: boolean;
    type: string;
    input: string;
    rows: number;
}

export interface DialoguePresentationPorts {
    show(): void;
    fadeIn(): void;
    fadeOut(): void;
    hide(kind: 'confirm' | 'cancel'): void;
    schedule(callback: () => void): void;
}

export function createDialoguePresentationController(ports: DialoguePresentationPorts) {
    let state: { content: unknown; revision: number } = { content: undefined, revision: 0 };
    let generation = 0;
    const listeners = new Set<() => void>();
    return {
        getSnapshot: () => state,
        subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
        open(content: unknown) {
            generation++;
            state = { content, revision: state.revision + 1 };
            listeners.forEach(listener => listener());
            ports.show();
            ports.fadeIn();
        },
        close(kind: 'confirm' | 'cancel') {
            const closingGeneration = ++generation;
            ports.fadeOut();
            ports.schedule(() => {
                if (generation === closingGeneration) ports.hide(kind);
            });
        },
    };
}


/**
 * Owns the legacy popup chrome, DOM content and animation while delegating all
 * popup state and resolution to the injected DialogueController.
 */
export function createLegacyDialogueRuntime(ports: {
    controller: ReturnType<typeof createDialogueController> | null;
    document: Document;
    presentation: { open(content: unknown): void; close(kind: 'confirm' | 'cancel'): void } | null;
    transitionOpacity(element: Element, options: {
        opacity: number;
        duration: number;
        easing: string;
        complete?: () => void;
    }): void;
    getAnimationDuration(): number;
    getAnimationEasing(): string;
    translate(strings: TemplateStringsArray, ...values: unknown[]): string;
    isNode(content: unknown): content is Node;
}) {
    let popupType = '';
    let showGeneration = 0;

    function element(id: string) {
        return ports.document.getElementById(id) as HTMLElement | null;
    }

    function replaceDialogueContent(content: unknown) {
        const textElement = element('dialogue_popup_text');
        textElement?.replaceChildren();
        if (ports.isNode(content)) textElement?.append(content);
        else if (typeof content === 'string') textElement?.insertAdjacentHTML('beforeend', content);
    }

    function fadeShadow(opacity: 0 | 1, complete?: () => void) {
        const shadow = element('shadow_popup');
        if (!shadow) return;
        ports.transitionOpacity(shadow, {
            opacity,
            duration: ports.getAnimationDuration(),
            easing: ports.getAnimationEasing(),
            ...(complete ? { complete } : {}),
        });
    }

    function hideShadow(closeKind: 'confirm' | 'cancel', generation: number) {
        if (generation !== showGeneration) return;
        const shadow = element('shadow_popup');
        if (shadow) shadow.style.display = 'none';
        const popup = element('dialogue_popup');
        popup?.classList.remove('large_dialogue_popup');
        if (closeKind === 'confirm') popup?.classList.remove('wide_dialogue_popup');
    }

    function closePopup(closeKind: 'confirm' | 'cancel') {
        const generation = ++showGeneration;

        if (ports.presentation) {
            ports.presentation.close(closeKind);
        } else {
            fadeShadow(0, () => {
                if (generation === showGeneration) hideShadow(closeKind, generation);
            });
        }

        const controller = ports.controller;
        if (!controller?.getSnapshot().open) return;
        if (closeKind === 'confirm') {
            if (popupType === 'input') {
                const input = element('dialogue_popup_input') as HTMLInputElement | null;
                if (input?.getAttribute('data-react-dialogue-input') !== 'true') {
                    controller.setInput(String(input?.value ?? ''));
                    if (input) input.value = '';
                }
            }
            controller.confirmDialoguePopup();
        } else {
            if (closeKind === 'cancel') popupType = '';
            controller.cancelDialoguePopup();
        }
    }

    function okButtonText() {
        let strings: TemplateStringsArray;
        if (popupType === 'text' || popupType === 'char_not_selected') strings = ['Ok'] as unknown as TemplateStringsArray;
        else if (popupType === 'delete_extension') strings = ['Ok'] as unknown as TemplateStringsArray;
        else if (popupType === 'new_chat' || popupType === 'confirm') strings = ['Yes'] as unknown as TemplateStringsArray;
        else if (popupType === 'input') strings = ['Save'] as unknown as TemplateStringsArray;
        else strings = ['Delete'] as unknown as TemplateStringsArray;
        return ports.translate(strings);
    }

    function callPopup(text: unknown, type?: string, inputValue = '', {
        okButton, rows, wide, wider, large, allowHorizontalScrolling, allowVerticalScrolling,
    }: {
        okButton?: string;
        rows?: number;
        wide?: boolean;
        wider?: boolean;
        large?: boolean;
        allowHorizontalScrolling?: boolean;
        allowVerticalScrolling?: boolean;
    } = {}): Promise<string | boolean> {
        const controller = ports.controller;
        if (!controller) return Promise.reject(new Error('Dialogue controller is not initialized'));

        const generation = showGeneration;
        if (type) popupType = type;

        const popup = element('dialogue_popup');
        const cancel = element('dialogue_popup_cancel');
        popup?.classList.toggle('wide_dialogue_popup', Boolean(wide));
        popup?.classList.toggle('wider_dialogue_popup', Boolean(wider));
        popup?.classList.toggle('large_dialogue_popup', Boolean(large));
        popup?.classList.toggle('horizontal_scrolling_dialogue_popup', Boolean(allowHorizontalScrolling));
        popup?.classList.toggle('vertical_scrolling_dialogue_popup', Boolean(allowVerticalScrolling));
        if (cancel) cancel.style.display = popupType === 'text' || popupType === 'char_not_selected' ? 'none' : 'inline-block';
        const label = element('dialogue_popup_ok')?.querySelector('.dialogue-popup-btn-label');
        if (label) label.textContent = okButton ?? okButtonText();
        else {
            const button = element('dialogue_popup_ok');
            if (button) button.textContent = okButton ?? okButtonText();
        }

        const input = element('dialogue_popup_input') as HTMLInputElement | null;
        if (input?.getAttribute('data-react-dialogue-input') !== 'true') {
            if (input) {
                input.style.display = popupType === 'input' ? 'inline-block' : 'none';
                input.value = String(inputValue ?? '');
                if (rows != null) input.setAttribute('rows', String(rows));
            }
        }

        if (ports.presentation) {
            ports.presentation.open(text);
        } else {
            replaceDialogueContent(text);
            const shadow = element('shadow_popup');
            if (shadow) shadow.style.display = 'block';
            if (popupType === 'input') input?.focus();
            fadeShadow(1, () => {
                if (shadow && generation !== showGeneration) shadow.style.display = 'none';
            });
        }
        return controller.callPopup(popupType, String(inputValue ?? ''), rows ?? 1);
    }

    return {
        callPopup,
        replaceDialogueContent,
        confirmDialoguePopup() { closePopup('confirm'); },
        cancelDialoguePopup() { closePopup('cancel'); },
        runDialoguePopupCommand(command: string) {
            if (command === 'confirmDialoguePopup') return closePopup('confirm');
            if (command === 'cancelDialoguePopup') return closePopup('cancel');
            throw new Error(`Dialogue command unavailable: ${command}`);
        },
    };
}

export interface BulkDeleteState {
    active: boolean;
    selected: number | null;
    busy: boolean;
    summary: string;
    ariaLabel: string;
}

export function createBulkDeleteController() {
    let state: BulkDeleteState = { active: false, selected: null, busy: false, summary: '', ariaLabel: 'Delete' };
    const listeners = new Set<() => void>();
    function update(patch: Partial<BulkDeleteState>) {
        const snapshot = state = { ...state, ...patch };
        listeners.forEach(listener => listener());
        return snapshot;
    }
    return {
        getSnapshot: () => state,
        subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
        open(summary: string) { if (!state.active) update({ active: true, selected: null, busy: false, summary, ariaLabel: 'Delete' }); },
        select(selected: number, summary: string, ariaLabel: string) {
            if (state.active && !state.busy) update({ selected, summary, ariaLabel });
        },
        async confirm(summary: string, operation: (selected: number) => unknown) {
            if (!state.active || state.busy || state.selected === null) return;
            const selected = state.selected;
            const confirming = update({ busy: true, summary });
            try {
                await operation(selected);
            } finally {
                if (state === confirming) update({ active: false, selected: null, busy: false });
            }
        },

        finish() { update({ active: false, selected: null, busy: false }); },
    };
}

let workspaceBulkDeleteController: ReturnType<typeof createBulkDeleteController> | undefined;
export function getWorkspaceBulkDeleteController() {
    return workspaceBulkDeleteController ??= createBulkDeleteController();
}

/** The DOM adapter supplies popup text and chrome; this owns its result. */
export function createDialogueController() {
    let state: DialogueState = { open: false, type: '', input: '', rows: 1 };
    let resolve: ((value: string | boolean) => void) | null = null;
    const listeners = new Set<() => void>();
    function update(patch: Partial<DialogueState>) {
        state = { ...state, ...patch };
        listeners.forEach(listener => listener());
    }
    function callPopup(type?: string, input = '', rows = 1): Promise<string | boolean> {
        return new Promise(done => {
            resolve = done;
            update({ open: true, type: type || state.type, input, rows });
        });
    }
    function confirmDialoguePopup() {
        const value = state.type === 'input' ? state.input : true;
        const done = resolve;
        resolve = null;
        update({ open: false, ...(state.type === 'input' ? { input: '' } : {}) });
        done?.(value);
    }
    function cancelDialoguePopup() {
        const done = resolve;
        resolve = null;
        update({ open: false, type: '' });
        done?.(false);
    }
    return {
        getSnapshot: () => state,
        subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
        callPopup,
        setInput(input: string) { update({ input }); },
        confirmDialoguePopup,
        cancelDialoguePopup,
    };
}
