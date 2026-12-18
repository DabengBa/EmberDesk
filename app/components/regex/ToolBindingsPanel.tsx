import { useSyncExternalStore } from 'react';
import * as stylex from '@stylexjs/stylex';
import { translate } from '../../lib/i18n/index.ts';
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
    return <div id="saved_tool_bindings" {...stylex.props(toolBindingStyles.list)}>
        {bindings.length === 0 && <button type="button" {...stylex.props(regexSettingsStyles.button, toolBindingStyles.emptySlot)} onClick={() => void bridge.openEditor(null)}>
            <i className="fa-solid fa-plus" aria-hidden="true" />{translate('No tool bindings yet. Click to add.')}
        </button>}
        {bindings.map(binding => {
            const name = binding.displayName ? `${binding.displayName} (${binding.name})` : binding.name;
            return <div key={binding.id} data-tool-binding-row {...stylex.props(toolBindingStyles.row)}>
                <div data-tool-binding-name {...stylex.props(toolBindingStyles.name, !binding.enabled && toolBindingStyles.disabledName)}>
                    <span {...stylex.props(toolBindingStyles.nameText)} title={name}>{name}</span>
                    {binding.stealth && <i className="fa-solid fa-ghost fa-sm" title={translate('Stealth: hidden from chat, no follow-up generation')} />}
                </div>
                <div {...stylex.props(regexSettingsStyles.actions)}>
                    <FieldSwitch variant="success" checked={binding.enabled} ariaLabel={`${translate('Enabled')}: ${binding.displayName || binding.name}`} onToggle={enabled => service.save({ ...binding, enabled })} />
                    <button type="button" data-tool-binding-edit {...stylex.props(regexSettingsStyles.button, regexSettingsStyles.presetAction)} title={translate('Edit')} aria-label={translate('Edit')} onClick={() => void bridge.openEditor(binding.id)}><i className="fa-solid fa-pencil" aria-hidden="true" /></button>
                    <button type="button" data-tool-binding-delete {...stylex.props(regexSettingsStyles.button, regexSettingsStyles.presetAction, regexSettingsStyles.danger)} title={translate('Delete')} aria-label={translate('Delete')} onClick={() => void bridge.deleteBinding(binding.id)}><i className="fa-solid fa-trash" aria-hidden="true" /></button>
                </div>
            </div>;
        })}
    </div>;
}
