import { useSyncExternalStore } from 'react';
import * as stylex from '@stylexjs/stylex';
import { translate } from '@/compat/i18n.js';
import type { ToolBindingsService } from '@/lib/tool-bindings-service';
import { FieldSwitch } from '../fields/FieldSwitch';
import { regexSettingsStyles } from './regex-settings.styles';
import { toolBindingStyles } from './tool-bindings.styles';

export type ToolBindingsBridge = {
    service: ToolBindingsService;
    openEditor: (id: string | null) => void | Promise<void>;
    deleteBinding: (id: string) => void | Promise<void>;
};

export function ToolBindingsToolbar({ bridge }: { bridge: ToolBindingsBridge }) {
    const { service } = bridge;
    const { forceTool } = useSyncExternalStore(service.subscribe, service.getSnapshot, service.getSnapshot);
    return <div {...stylex.props(toolBindingStyles.toolbar)}>
        <div {...stylex.props(toolBindingStyles.forceControl)}>
            <label id="tool_choice_required_label" htmlFor="tool_choice_required">{translate('Force call')}</label>
            <FieldSwitch attrs={{ id: 'tool_choice_required', 'aria-labelledby': 'tool_choice_required_label' }} checked={forceTool} onToggle={value => service.setForceTool(value)} />
        </div>
        <button type="button" id="open_tool_binding_editor" {...stylex.props(regexSettingsStyles.button, regexSettingsStyles.create, toolBindingStyles.add)} onClick={() => void bridge.openEditor(null)}>
            <i className="fa-solid fa-plus" aria-hidden="true" /><span>{translate('Add tool')}</span>
        </button>
    </div>;
}

export function ToolBindingsPanel({ bridge }: { bridge: ToolBindingsBridge }) {
    const { service } = bridge;
    const { bindings } = useSyncExternalStore(service.subscribe, service.getSnapshot, service.getSnapshot);
    return <>
        <style>{`
            input.enable_scoped.tool-binding-enabled { display: block !important; }
            .tool-binding-toggle:has(.tool-binding-enabled:focus-visible) {
                outline: 2px solid var(--SmartThemeQuoteColor);
                outline-offset: 2px;
            }
        `}</style>
        <div id="saved_tool_bindings" className={`flex-container regex-script-container flexFlowColumn ${stylex.props(toolBindingStyles.list).className ?? ''}`}>
            {bindings.length === 0 && <button type="button" {...stylex.props(regexSettingsStyles.button, toolBindingStyles.emptySlot)} onClick={() => void bridge.openEditor(null)}>
                <i className="fa-solid fa-plus" aria-hidden="true" />{translate('No tool bindings yet. Click to add.')}
            </button>}
            {bindings.map(binding => <div key={binding.id} className="regex-script-label tool-binding-label flex-container flexnowrap">
                <div className={`regex_script_name tool-binding-name flex1 overflow-hidden ${stylex.props(!binding.enabled && toolBindingStyles.disabledName).className ?? ''}`} title={binding.name}>{binding.displayName ? `${binding.displayName} (${binding.name})` : binding.name}{binding.stealth && <i className="fa-solid fa-ghost fa-sm marginLeft5" title={translate('Stealth: hidden from chat, no follow-up generation')} />}</div>
                <div className="flex-container flexnowrap">
                    <label className="checkbox flex-container margin-r5 tool-binding-toggle" title={translate('Enabled')}><input type="checkbox" className="sr-only enable_scoped tool-binding-enabled" aria-label={`${translate('Enabled')}: ${binding.displayName || binding.name}`} checked={binding.enabled} onChange={event => service.save({ ...binding, enabled: event.target.checked })} /><span className={`tool-binding-toggle-on fa-solid fa-toggle-on ${stylex.props(toolBindingStyles.toggleOn, !binding.enabled && toolBindingStyles.hidden).className}`} title={translate('Enabled')} /><span className={`tool-binding-toggle-off fa-solid fa-toggle-off ${stylex.props(toolBindingStyles.toggleOff, binding.enabled && toolBindingStyles.hidden).className}`} title={translate('Disabled')} /></label>
                    <button type="button" className="menu_button tool-binding-edit" title={translate('Edit')} aria-label={translate('Edit')} onClick={() => void bridge.openEditor(binding.id)}><i className="fa-solid fa-pencil" /></button>
                    <button type="button" className="menu_button tool-binding-delete" title={translate('Delete')} aria-label={translate('Delete')} onClick={() => void bridge.deleteBinding(binding.id)}><i className="fa-solid fa-trash" /></button>
                </div>
            </div>)}
        </div>
    </>;
}
