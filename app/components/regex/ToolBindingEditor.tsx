import { Heading } from '@astryxdesign/core';
import { useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import * as stylex from '@stylexjs/stylex';
import { isValidToolName, sanitizeToolParameters } from '../../lib/tool-bindings-core';
import type { ToolBinding } from '@/lib/tool-bindings-service';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
import { toolBindingEditorStyles as styles } from './tool-bindings.styles';

type ToolBindingEditorController = import('../../lib/workspace/popup-panels').WorkspacePopupPanelProps['toolBindingEditor']['controller'];
export type ToolBindingEditorProps = { existing: ToolBinding | null; bindings: ToolBinding[]; controller: ToolBindingEditorController };

export function ToolBindingEditor({ existing, bindings, controller }: ToolBindingEditorProps) {
    useTranslated('');
    const [draft, setDraft] = useState(() => ({ name: existing?.name ?? '', displayName: existing?.displayName ?? '', description: existing?.description ?? '', parameters: JSON.stringify(existing?.parameters ?? { type: 'object', properties: {} }, null, 2), actionBody: existing?.actionBody ?? '', formatMessageBody: existing?.formatMessageBody ?? '', enabled: existing?.enabled ?? true, stealth: existing?.stealth ?? false }));
    const [errors, setErrors] = useState({ name: '', parameters: '' });
    const nameInput = useRef<HTMLInputElement>(null);
    const parametersInput = useRef<HTMLTextAreaElement>(null);
    useLayoutEffect(() => {
        return controller.registerSubmit(() => {
            const name = draft.name.trim();
            let nameError = isValidToolName(name) ? '' : translate('Enter a tool name (1-64 chars: letters, digits, _ and -).');
            if (name && bindings.some(binding => binding.name === name && binding.id !== existing?.id)) nameError = translate('A tool with this name already exists.');
            let parameters: object = { type: 'object', properties: {} };
            let parametersError = '';
            try {
                if (draft.parameters.trim()) parameters = sanitizeToolParameters(JSON.parse(draft.parameters));
            } catch {
                parametersError = translate('Parameters must be a valid JSON Schema object.');
            }
            flushSync(() => setErrors({ name: nameError, parameters: parametersError }));
            if (nameError || parametersError) { (nameError ? nameInput : parametersInput).current?.focus(); return null; }
            return { ...draft, id: existing?.id ?? `tb_${Date.now()}_${Math.random().toString(36).slice(2)}`, name, displayName: draft.displayName.trim(), parameters };
        });
    }, [bindings, controller, draft, existing]);
    const control = stylex.props(styles.control);
    const multiline = stylex.props(styles.control, styles.multiline);
    const code = stylex.props(styles.control, styles.multiline, styles.code);
    return (
        <div id="tool_binding_editor_template" {...stylex.props(styles.editor)}>
            <Heading level={3} {...stylex.props(styles.title)}>{translate('Tool binding editor')}</Heading>
            <small {...stylex.props(styles.intro)}>
                {translate('Registers a function tool on generation requests. When the model calls it, the action runs (receiving only args); the result is written back as a tool message and generation continues.')}
            </small>

            <div {...stylex.props(styles.field)}>
                <label htmlFor="tb_name">
                    <small>{translate('Tool name (tools[].function.name)')}</small>
                </label>
                <input id="tb_name" value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} ref={nameInput} aria-invalid={Boolean(errors.name)} {...control} type="text" required aria-describedby="tb_name_error" aria-label="Tool name" />
                <small id="tb_name_error" {...stylex.props(styles.error)} role="alert" hidden={!errors.name}>{errors.name}</small>
            </div>
            <div {...stylex.props(styles.field)}>
                <label htmlFor="tb_display_name">
                    <small>{translate('Display name (optional)')}</small>
                </label>
                <input id="tb_display_name" value={draft.displayName} onChange={event => setDraft({ ...draft, displayName: event.target.value })} {...control} type="text" aria-label="Display name" />
            </div>
            <div {...stylex.props(styles.field)}>
                <label htmlFor="tb_description">
                    <small>{translate('Description (sent to the model)')}</small>
                </label>
                <textarea id="tb_description" value={draft.description} onChange={event => setDraft({ ...draft, description: event.target.value })} {...multiline} rows={2} aria-label={translate('Description')} placeholder={translate('The model uses this to decide when to call the tool')} />
            </div>
            <div {...stylex.props(styles.field)}>
                <label htmlFor="tb_parameters">
                    <small>{translate('Parameter JSON Schema')}</small>
                </label>
                <textarea id="tb_parameters" value={draft.parameters} onChange={event => setDraft({ ...draft, parameters: event.target.value })} ref={parametersInput} aria-invalid={Boolean(errors.parameters)} {...code} rows={5} aria-describedby="tb_parameters_error" aria-label="Parameters JSON Schema" placeholder='{"type":"object","properties":{}}' spellCheck={false} />
                <small id="tb_parameters_error" {...stylex.props(styles.error)} role="alert" hidden={!errors.parameters}>{errors.parameters}</small>
            </div>
            <div {...stylex.props(styles.field)}>
                <label htmlFor="tb_action_body">
                    <small>{translate('Action (async (args) => result; receives only args)')}</small>
                </label>
                <textarea id="tb_action_body" value={draft.actionBody} onChange={event => setDraft({ ...draft, actionBody: event.target.value })} {...code} rows={5} aria-label="Action body" placeholder={'return JSON.stringify({ ok: true });'} spellCheck={false} />
            </div>
            <div {...stylex.props(styles.field)}>
                <label htmlFor="tb_format_message">
                    <small>{translate('Call hint format (optional, (parameters) => string)')}</small>
                </label>
                <textarea id="tb_format_message" value={draft.formatMessageBody} onChange={event => setDraft({ ...draft, formatMessageBody: event.target.value })} {...code} rows={2} aria-label="Format message body" spellCheck={false} />
            </div>
            <fieldset {...stylex.props(styles.options)}>
                <legend>{translate('Options')}</legend>
                <div {...stylex.props(styles.optionRow)}>
                    <label {...stylex.props(styles.option)} title={translate('Send this tool with generation requests when enabled')}>
                        <input {...stylex.props(styles.checkbox)} type="checkbox" name="tb_enabled" checked={draft.enabled} onChange={event => setDraft({ ...draft, enabled: event.target.checked })} />
                        <span>{translate('Enable')}</span>
                    </label>
                    <label {...stylex.props(styles.option)} title={translate('Calls are hidden from the chat and do not continue generation')}>
                        <input {...stylex.props(styles.checkbox)} type="checkbox" name="tb_stealth" checked={draft.stealth} onChange={event => setDraft({ ...draft, stealth: event.target.checked })} />
                        <span>{translate('Stealth (hidden calls, no continuation)')}</span>
                    </label>
                </div>
            </fieldset>
        </div>
    );
}
