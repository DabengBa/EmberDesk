import { CheckboxInput, Heading, Stack, TextArea, TextInput } from '@astryxdesign/core';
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
    return (
        <Stack id="tool_binding_editor_template" xstyle={styles.editor}>
            <Heading level={3} xstyle={styles.title}>{translate('Tool binding editor')}</Heading>
            <small {...stylex.props(styles.intro)}>
                {translate('Registers a function tool on generation requests. When the model calls it, the action runs (receiving only args); the result is written back as a tool message and generation continues.')}
            </small>

            <Stack xstyle={styles.field}>
                <label htmlFor="tb_name">
                    <small>{translate('Tool name (tools[].function.name)')}</small>
                </label>
                <TextInput
                    id="tb_name"
                    ref={nameInput}
                    size="sm"
                    label="Tool name"
                    isLabelHidden
                    isRequired
                    value={draft.name}
                    onChange={value => setDraft({ ...draft, name: value })}
                    status={errors.name ? { type: 'error' } : undefined}
                    aria-describedby="tb_name_error"
                    aria-invalid={Boolean(errors.name)}
                    controlXstyle={styles.control}
                />
                <small id="tb_name_error" {...stylex.props(styles.error)} role="alert" hidden={!errors.name}>{errors.name}</small>
            </Stack>
            <Stack xstyle={styles.field}>
                <label htmlFor="tb_display_name">
                    <small>{translate('Display name (optional)')}</small>
                </label>
                <TextInput
                    id="tb_display_name"
                    size="sm"
                    label="Display name"
                    isLabelHidden
                    value={draft.displayName}
                    onChange={value => setDraft({ ...draft, displayName: value })}
                    controlXstyle={styles.control}
                />
            </Stack>
            <Stack xstyle={styles.field}>
                <label htmlFor="tb_description">
                    <small>{translate('Description (sent to the model)')}</small>
                </label>
                <TextArea
                    id="tb_description"
                    size="sm"
                    label={translate('Description')}
                    isLabelHidden
                    rows={2}
                    value={draft.description}
                    onChange={value => setDraft({ ...draft, description: value })}
                    placeholder={translate('The model uses this to decide when to call the tool')}
                    controlXstyle={[styles.control, styles.multiline]}
                />
            </Stack>
            <Stack xstyle={styles.field}>
                <label htmlFor="tb_parameters">
                    <small>{translate('Parameter JSON Schema')}</small>
                </label>
                <TextArea
                    id="tb_parameters"
                    ref={parametersInput}
                    size="sm"
                    label="Parameters JSON Schema"
                    isLabelHidden
                    rows={5}
                    value={draft.parameters}
                    onChange={value => setDraft({ ...draft, parameters: value })}
                    status={errors.parameters ? { type: 'error' } : undefined}
                    aria-describedby="tb_parameters_error"
                    aria-invalid={Boolean(errors.parameters)}
                    placeholder='{"type":"object","properties":{}}'
                    hasSpellCheck={false}
                    controlXstyle={[styles.control, styles.multiline, styles.code]}
                />
                <small id="tb_parameters_error" {...stylex.props(styles.error)} role="alert" hidden={!errors.parameters}>{errors.parameters}</small>
            </Stack>
            <Stack xstyle={styles.field}>
                <label htmlFor="tb_action_body">
                    <small>{translate('Action (async (args) => result; receives only args)')}</small>
                </label>
                <TextArea
                    id="tb_action_body"
                    size="sm"
                    label="Action body"
                    isLabelHidden
                    rows={5}
                    value={draft.actionBody}
                    onChange={value => setDraft({ ...draft, actionBody: value })}
                    placeholder={'return JSON.stringify({ ok: true });'}
                    hasSpellCheck={false}
                    controlXstyle={[styles.control, styles.multiline, styles.code]}
                />
            </Stack>
            <Stack xstyle={styles.field}>
                <label htmlFor="tb_format_message">
                    <small>{translate('Call hint format (optional, (parameters) => string)')}</small>
                </label>
                <TextArea
                    id="tb_format_message"
                    size="sm"
                    label="Format message body"
                    isLabelHidden
                    rows={2}
                    value={draft.formatMessageBody}
                    onChange={value => setDraft({ ...draft, formatMessageBody: value })}
                    hasSpellCheck={false}
                    controlXstyle={[styles.control, styles.multiline, styles.code]}
                />
            </Stack>
            <fieldset {...stylex.props(styles.options)}>
                <legend>{translate('Options')}</legend>
                <Stack xstyle={styles.optionRow}>
                    <CheckboxInput
                        size="sm"
                        htmlName="tb_enabled"
                        label={translate('Enable')}
                        value={draft.enabled}
                        onChange={checked => setDraft({ ...draft, enabled: checked })}
                        xstyle={styles.option}
                    />
                    <CheckboxInput
                        size="sm"
                        htmlName="tb_stealth"
                        label={translate('Stealth (hidden calls, no continuation)')}
                        value={draft.stealth}
                        onChange={checked => setDraft({ ...draft, stealth: checked })}
                        xstyle={styles.option}
                    />
                </Stack>
            </fieldset>
        </Stack>
    );
}
