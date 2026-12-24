import { Button, IconButton, Stack, Text } from '@astryxdesign/core';
import { useSyncExternalStore } from 'react';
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
    return <Stack xstyle={toolBindingStyles.toolbar}>
        <Stack xstyle={toolBindingStyles.forceControl}>
            <label id="tool_choice_required_label" htmlFor="tool_choice_required">{translate('Force call')}</label>
            <FieldSwitch attrs={{ id: 'tool_choice_required', 'aria-labelledby': 'tool_choice_required_label' }} checked={forceTool} onToggle={value => service.setForceTool(value)} />
        </Stack>
        <Button
            id="open_tool_binding_editor"
            size="sm"
            variant="ghost"
            label={translate('Add tool')}
            icon={<i className="fa-solid fa-plus" aria-hidden="true" />}
            xstyle={[regexSettingsStyles.button, regexSettingsStyles.create, toolBindingStyles.add]}
            onClick={() => void bridge.openEditor(null)}
        />
    </Stack>;
}

export function ToolBindingsPanel({ bridge }: { bridge: ToolBindingsBridge }) {
    const { service } = bridge;
    const { bindings } = useSyncExternalStore(service.subscribe, service.getSnapshot, service.getSnapshot);
    return <Stack id="saved_tool_bindings" xstyle={toolBindingStyles.list}>
        {bindings.length === 0 && <Button
            size="sm"
            variant="ghost"
            label={translate('No tool bindings yet. Click to add.')}
            icon={<i className="fa-solid fa-plus" aria-hidden="true" />}
            xstyle={[regexSettingsStyles.button, toolBindingStyles.emptySlot]}
            onClick={() => void bridge.openEditor(null)}
        />}
        {bindings.map(binding => {
            const name = binding.displayName ? `${binding.displayName} (${binding.name})` : binding.name;
            return <Stack key={binding.id} data-tool-binding-row="" xstyle={toolBindingStyles.row}>
                <Stack data-tool-binding-name="" xstyle={[toolBindingStyles.name, !binding.enabled && toolBindingStyles.disabledName]}>
                    <Text xstyle={toolBindingStyles.nameText} aria-label={name}>{name}</Text>
                    {binding.stealth && <i className="fa-solid fa-ghost fa-sm" title={translate('Stealth: hidden from chat, no follow-up generation')} />}
                </Stack>
                <Stack xstyle={regexSettingsStyles.actions}>
                    <FieldSwitch variant="success" checked={binding.enabled} ariaLabel={`${translate('Enabled')}: ${binding.displayName || binding.name}`} onToggle={enabled => service.save({ ...binding, enabled })} />
                    <IconButton
                        data-tool-binding-edit=""
                        size="sm"
                        variant="ghost"
                        label={translate('Edit')}
                        tooltip={translate('Edit')}
                        icon={<i className="fa-solid fa-pencil" aria-hidden="true" />}
                        xstyle={[regexSettingsStyles.button, regexSettingsStyles.presetAction]}
                        onClick={() => void bridge.openEditor(binding.id)}
                    />
                    <IconButton
                        data-tool-binding-delete=""
                        size="sm"
                        variant="ghost"
                        label={translate('Delete')}
                        tooltip={translate('Delete')}
                        icon={<i className="fa-solid fa-trash" aria-hidden="true" />}
                        xstyle={[regexSettingsStyles.button, regexSettingsStyles.presetAction, regexSettingsStyles.danger]}
                        onClick={() => void bridge.deleteBinding(binding.id)}
                    />
                </Stack>
            </Stack>;
        })}
    </Stack>;
}
