import toastr from '../../notifications.ts';
/** User tool bindings: shell ports and popup/chip compatibility adapters. */
import { openWorkspacePopupPanel } from '../../workspace/popup-panels.ts';
import { requestSettingsSave } from '../../settings/workspace-settings.ts';
import { eventSource, event_types } from '../../events.ts';
import { feature_settings } from '../ui-ports.ts';

import { setComposerValue } from '../../../stores/composer-store.ts';
import { callGenericPopup, Popup, POPUP_RESULT, POPUP_TYPE } from '../ui-ports.ts';
import { t } from '../../i18n/runtime.ts';
import { ToolManager } from './tool-calling.ts';


const ownedToolNames = new Set();
let service: any;
let initialized = false;
const names = () => ToolManager.tools.map(tool => tool.toFunctionOpenAI().function.name);
const store = () => {
    if (!Array.isArray(feature_settings.tool_bindings)) feature_settings.tool_bindings = [];
    return feature_settings.tool_bindings;
};

/** Install the cached workspace bundle factory once, before bootstrap consumers. */
export function installToolBindingsServiceFactory(factory: any) {
    if (service) return service;
    service = factory({ get settings() { return feature_settings; }, save: requestSettingsSave, names,
        register: (tool: any) => ToolManager.registerFunctionTool(tool),
        unregister: (name: any) => ToolManager.unregisterFunctionTool(name), ownedNames: ownedToolNames });
    service.refresh();
    return service;
}

function requireService() {
    if (!service) throw new Error('Tool bindings service factory must be installed before use');
    return service;
}

export function getToolBindings() { return requireService().getBindings(); }
export function reloadUserToolBindings() { requireService().refresh(); }
export function syncPipelineToolBindings(pipelineNames: any, { activate = false }: Record<string, any> = {}) {
    requireService().syncPipeline(pipelineNames, { activate });
}

async function openEditor(id: any) {
    const host = document.createElement('div');
    const bindings = service.getBindings();
    let submit = () => null;
    const controller = {
        submit: () => submit(),
        registerSubmit: (handler: any) => {
            submit = handler;
            return () => { submit = () => null; };
        },
    };
    let result = null;
    const popup = new Popup(host, POPUP_TYPE.CONFIRM, '', {
        okButton: t`Save`, cancelButton: t`Cancel`, allowVerticalScrolling: true,
        onClosing: (popup: any) => popup.result !== POPUP_RESULT.AFFIRMATIVE || Boolean(result = controller.submit()),
    });
    const releasePanel = openWorkspacePopupPanel('toolBindingEditor', { existing: bindings.find((binding: any) => binding.id === id) ?? null, bindings, controller }, host, () => { void popup.completeCancelled(); });
    try {
        const confirmed = await popup.show();
        if (confirmed && result) service.save(result);
    } finally {
        releasePanel();
    }
}
async function deleteBinding(id: any) {
    if (await callGenericPopup(t`Delete this tool binding?`, POPUP_TYPE.CONFIRM)) service.delete(id);
}
/** Shared React mount receives this bridge; the service is installed at bootstrap. */
export function getToolBindingsBridge() {
    if (!service) throw new Error('Tool bindings service factory must be installed before mounting the settings panel');
    return { service, openEditor, deleteBinding };
}
export async function init() {
    if (initialized) return;
    requireService();
    initialized = true;
    store();
    reloadUserToolBindings();
    eventSource.on(event_types.SETTINGS_LOADED, reloadUserToolBindings);
    // Sanitization rewrites classes; retain the data-* hooks.
    document.addEventListener('click', async event => {
        if (!(event.target instanceof Element)) return;
        const respond = event.target.closest('[data-respond-option]');
        if (respond) {
            const text = String(respond.textContent ?? '').replace(/^▸\s*/, '').trim();
            if (text) setComposerValue(text);
        }
        const copy = event.target.closest('[data-copy-option]');
        if (copy) {
            const text = String(copy.getAttribute('data-copy-option') ?? '').trim();
            if (!text) return;
            try { await navigator.clipboard.writeText(text); toastr.success(text, t`已复制`); } catch { toastr.warning(t`剪贴板不可用`); }
        }
    });
    document.getElementById('RegexPanel')?.setAttribute('data-tool-bindings-init', 'true');
}
