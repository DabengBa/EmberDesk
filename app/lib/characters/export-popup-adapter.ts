// Character export popup DOM adapter, extracted from the classic composition
// root (`public/script.js`). Layout/controller state is owned here; every
// browser dependency is injected so this owner stays free of native-shell
// imports. Popper and the popup are resolved lazily because React mounts the
// trigger and popup after module evaluation.
export interface ExportPopupPopperInstance {
    update: () => void;
    destroy: () => void;
}

interface ExportPopupController {
    close: (restoreFocus?: boolean) => void;
    toggle: (reference: HTMLElement) => void;
    isOpen: () => boolean;
}

export interface CharacterExportPopupAdapterPorts {
    document: Document;
    HTMLElement: typeof HTMLElement;
    Popper: { createPopper: (reference: HTMLElement, popper: HTMLElement, options?: Record<string, unknown>) => ExportPopupPopperInstance };
    createExportPopupController: (ports: {
        position(trigger: HTMLElement): void;
        show(): void;
        hide(): void;
        update(): void;
        focusFirst(): void;
        restoreFocus(trigger: HTMLElement): void;
    }) => ExportPopupController;
    getPopup?: () => HTMLElement | null;
    getDefaultTrigger?: () => HTMLElement | null;
    getCharacters?: () => Array<{ avatar?: string }>;
    getThisChid?: () => number | undefined;
}

export function createCharacterExportPopupAdapter(ports: CharacterExportPopupAdapterPorts) {
    const {
        document,
        HTMLElement,
        Popper,
        createExportPopupController,
        getPopup = () => document.getElementById('export_format_popup'),
        getDefaultTrigger = () => document.getElementById('export_button'),
    } = ports;

    let exportPopper: ExportPopupPopperInstance | null = null;
    let controller: ExportPopupController | null = null;
    let target: unknown;

    function getExportPopper() {
        if (!exportPopper) {
            const button = getDefaultTrigger();
            const popup = getPopup();
            if (!button || !popup) {
                return null;
            }
            exportPopper = Popper.createPopper(button, popup, { placement: 'left' });
        }
        return exportPopper;
    }

    function updateCharacterExportPopupPosition() {
        getExportPopper()?.update();
    }

    function getController() {
        controller ??= createExportPopupControllerFor({
            document,
            HTMLElement,
            Popper,
            createExportPopupController,
            getPopup,
            updatePosition: updateCharacterExportPopupPosition,
            setPopper: (popper: ExportPopupPopperInstance | null) => { exportPopper = popper; },
            getPopper: () => exportPopper,
        });
        return controller;
    }

    function closeCharacterExportPopup({ restoreFocus = true } = {}) {
        const exportPopup = getPopup();
        if (!(exportPopup instanceof HTMLElement)) {
            return;
        }

        getController()?.close(restoreFocus);
    }

    function toggleCharacterExportPopup(
        referenceElement: HTMLElement | null = getDefaultTrigger(),
        nextTarget: unknown = { avatar: ports.getCharacters?.()[ports.getThisChid?.() ?? -1]?.avatar, presaved: false },
    ) {
        const exportPopup = getPopup();
        if (!(referenceElement instanceof HTMLElement) || !(exportPopup instanceof HTMLElement)) {
            return;
        }

        let resolvedReference = referenceElement;
        if (typeof referenceElement.getBoundingClientRect === 'function') {
            const rect = referenceElement.getBoundingClientRect();
            if (rect.width === 0 && rect.height === 0) {
                const visibleTrigger = getVisibleCharacterExportTrigger();
                if (visibleTrigger instanceof HTMLElement) {
                    resolvedReference = visibleTrigger;
                }
            }
        }

        target = nextTarget;
        getController()?.toggle(resolvedReference);
    }

    function getVisibleCharacterExportTrigger() {
        return findVisibleCharacterExportTrigger({ document, HTMLElement, getDefaultTrigger });
    }

    return {
        getExportPopupController: getController,
        updateCharacterExportPopupPosition,
        closeCharacterExportPopup,
        toggleCharacterExportPopup,
        getVisibleCharacterExportTrigger,
        getExportPopupTarget: () => target,
        getExportPopupOpen: () => controller?.isOpen() ?? false,
    };
}

interface ExportPopupControllerDeps {
    document: Document;
    HTMLElement: typeof HTMLElement;
    Popper: CharacterExportPopupAdapterPorts['Popper'];
    createExportPopupController: CharacterExportPopupAdapterPorts['createExportPopupController'];
    getPopup: () => HTMLElement | null;
    updatePosition: () => void;
    setPopper: (popper: ExportPopupPopperInstance | null) => void;
    getPopper: () => ExportPopupPopperInstance | null;
}

function createExportPopupControllerFor(deps: ExportPopupControllerDeps) {
    const { document, HTMLElement, Popper, createExportPopupController, getPopup, updatePosition, setPopper, getPopper } = deps;
    return createExportPopupController({
        position: (reference: HTMLElement) => {
            getPopper()?.destroy();
            const popup = getPopup();
            if (popup) setPopper(Popper.createPopper(reference, popup, { placement: 'left' }));
        },
        show: () => {
            const popup = getPopup();
            if (popup) popup.style.display = 'block';
        },
        hide: () => {
            getPopper()?.destroy();
            setPopper(null);
            const popup = getPopup();
            if (popup) popup.style.display = 'none';
        },
        update: updatePosition,
        focusFirst: () => (document.querySelector('#export_format_popup .export_format') as HTMLElement | null)?.focus(),
        restoreFocus: (trigger: unknown) => {
            if (trigger instanceof HTMLElement && document.contains(trigger)) trigger.focus();
        },
    });
}

function findVisibleCharacterExportTrigger(deps: { document: Document; HTMLElement: typeof HTMLElement; getDefaultTrigger: () => HTMLElement | null }) {
    const { document, HTMLElement, getDefaultTrigger } = deps;
    const authoringPanel = document.querySelector('[data-react-authoring-owner="characterAuthoring"]');
    const reactExportButton = document.querySelector('#right-nav-panel-tabs button[data-character-export-trigger]')
        ?? authoringPanel?.querySelector('button[data-character-export-trigger]')
        ?? authoringPanel?.querySelector('button[aria-haspopup="menu"]')
        ?? [...(authoringPanel?.querySelectorAll('button') ?? [])]
            .find(button => button.textContent?.trim() === 'Export');

    return reactExportButton instanceof HTMLElement
        ? reactExportButton
        : getDefaultTrigger();
}
