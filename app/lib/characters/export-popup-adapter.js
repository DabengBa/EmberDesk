// Character export popup DOM adapter, extracted from the classic composition
// root (`public/script.js`). Layout/controller state is owned here; every
// browser dependency is injected so this owner stays free of native-shell
// imports. Popper and the popup are resolved lazily because React mounts the
// trigger and popup after module evaluation.
export function createCharacterExportPopupAdapter(ports) {
    const {
        document,
        HTMLElement,
        Popper,
        createExportPopupController,
        getPopup = () => document.getElementById('export_format_popup'),
        getDefaultTrigger = () => document.getElementById('export_button'),
    } = ports;

    let exportPopper = null;
    let controller = null;
    let target;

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
            setPopper: popper => { exportPopper = popper; },
            getPopper: () => exportPopper,
        });
        return controller;
    }

    function closeCharacterExportPopup({ restoreFocus = true } = {}) {
        const exportPopup = getPopup();
        if (!(exportPopup instanceof HTMLElement)) {
            return;
        }

        getController().close(restoreFocus);
    }

    function toggleCharacterExportPopup(referenceElement = getDefaultTrigger(), nextTarget = { avatar: ports.getCharacters?.()[ports.getThisChid?.()]?.avatar, presaved: false }) {
        const exportPopup = getPopup();
        if (!(referenceElement instanceof HTMLElement) || !(exportPopup instanceof HTMLElement)) {
            return;
        }

        target = nextTarget;
        getController().toggle(referenceElement);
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

function createExportPopupControllerFor(deps) {
    const { document, HTMLElement, Popper, createExportPopupController, getPopup, updatePosition, setPopper, getPopper } = deps;
    return createExportPopupController({
        position: reference => {
            getPopper()?.destroy();
            setPopper(Popper.createPopper(reference, getPopup(), { placement: 'left' }));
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
        focusFirst: () => document.querySelector('#export_format_popup .export_format')?.focus(),
        restoreFocus: trigger => {
            if (trigger instanceof HTMLElement && document.contains(trigger)) trigger.focus();
        },
    });
}

function findVisibleCharacterExportTrigger(deps) {
    const { document, HTMLElement, getDefaultTrigger } = deps;
    const authoringPanel = document.querySelector('[data-react-authoring-owner="characterAuthoring"]');
    const reactExportButton = document.querySelector('#right-nav-panel-tabs button[data-character-export-trigger]')
        ?? authoringPanel?.querySelector('button[data-character-export-trigger]')
        ?? [...(authoringPanel?.querySelectorAll('button') ?? [])]
            .find(button => button.textContent?.trim() === 'Export');

    return reactExportButton instanceof HTMLElement
        ? reactExportButton
        : getDefaultTrigger();
}
