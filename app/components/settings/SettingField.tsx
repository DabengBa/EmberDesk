import { NumberInput, Selector, Stack, Text, TextArea, TextInput } from '@astryxdesign/core';
import * as stylex from '@stylexjs/stylex';
import { useEffect, useRef } from 'react';
import type { InputHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { getFieldErrorMessage, getValueAtPath } from '@/lib/settings-helpers.ts';
import { numericWheelValue } from '@/lib/workspace-drawer-service';
import { useAutosizeTextareaRef } from '@/lib/autosize-textarea';
import { FieldSwitch } from '@/components/fields/FieldSwitch';
import { settingsStyles } from '@/styles/settings-surface.styles';

let lastSettingsWheel = 0;

function SettingNumber({ onNumberChange, ...props }: InputHTMLAttributes<HTMLInputElement> & { onNumberChange: (value: number) => void }) {
    const ref = useRef<HTMLInputElement>(null);
    useEffect(() => {
        const element = ref.current;
        if (!element) return;
        const onWheel = (event: WheelEvent) => {
            if (document.activeElement !== element || !element.hasAttribute('step')) return;
            const parent = element.closest('.range-block-range-and-counter') ?? element.closest('div') ?? element.parentElement;
            const slider = parent?.querySelector<HTMLInputElement>('input[type="range"]');
            if (event.target !== element && event.target !== slider) return;
            event.stopPropagation();
            event.preventDefault();
            const now = Date.now();
            if (lastSettingsWheel && now - lastSettingsWheel < 25) return;
            lastSettingsWheel = now;
            const next = numericWheelValue(parseFloat(element.value), parseFloat(element.step), parseFloat(element.min), parseFloat(element.max), event.deltaY);
            if (next === null) return;
            element.value = String(next);
            if (slider) slider.value = String(next);
            onNumberChange(next);
            element.dispatchEvent(new Event('input', { bubbles: true }));
        };
        document.addEventListener('wheel', onWheel, { passive: false });
        return () => document.removeEventListener('wheel', onWheel);
    }, [onNumberChange]);
    return (
        <NumberInput
            ref={ref}
            size="sm"
            id={props.id}
            htmlName={props.name}
            label={props.name ?? ''}
            isLabelHidden
            value={Number(props.value ?? 0)}
            min={typeof props.min === 'number' ? props.min : undefined}
            max={typeof props.max === 'number' ? props.max : undefined}
            step={typeof props.step === 'number' ? props.step : undefined}
            isDisabled={props.disabled}
            aria-describedby={props['aria-describedby']}
            controlClassName={props.className}
            onBlur={props.onBlur}
            onChange={next => {
                onNumberChange(next ?? 0);
            }}
            data-workspace-numeric="react"
        />
    );
}

function SettingTextarea({
    value,
    label,
    onChange,
    ...rest
}: { value: string; label: string } & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value'>) {
    const ref = useAutosizeTextareaRef<HTMLTextAreaElement>(value);
    return (
        <TextArea
            ref={ref}
            size="sm"
            id={rest.id}
            htmlName={rest.name}
            label={label}
            isLabelHidden
            placeholder={rest.placeholder}
            isDisabled={rest.disabled}
            aria-describedby={rest['aria-describedby']}
            controlXstyle={[settingsStyles.input, settingsStyles.textarea]}
            value={value}
            onBlur={rest.onBlur}
            onChange={(_, event) => onChange?.(event)}
        />
    );
}

type SettingOption = {
    value: string;
    label: string;
};

type SettingFieldProps = {
    form: any;
    name: string;
    label: string;
    labelBadge?: string;
    layout?: 'wide' | 'inline-number';
    description?: string;
    variant?: 'text' | 'number' | 'textarea' | 'select' | 'toggle';
    selectValueType?: 'string' | 'number';
    placeholder?: string;
    min?: number;
    max?: number;
    step?: number;
    disabled?: boolean;
    options?: SettingOption[];
    onValueChange?: () => void;
};

export function SettingField({
    form,
    name,
    label,
    labelBadge,
    layout,
    description,
    variant = 'text',
    selectValueType = 'string',
    placeholder,
    min,
    max,
    step,
    disabled = false,
    options = [],
    onValueChange,
}: SettingFieldProps) {
    const fieldId = `settings-${name.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
    const descriptionId = description ? `${fieldId}-description` : undefined;

    return (
        <form.Field name={name}>
            {(field: any) => {
                const errorMessage = getFieldErrorMessage(field?.state?.meta?.errors);
                const errorId = errorMessage ? `${fieldId}-error` : undefined;
                const describedBy = [descriptionId, errorId].filter(Boolean).join(' ') || undefined;
                return (
                    <form.Subscribe selector={(state: any) => getValueAtPath(state.values, name)}>
                        {(currentValue: any) => {
                                const textValue = String(currentValue ?? '');
                                const handleTextChange = (event: { target: { value: string } }) => {
                                    field.handleChange(event.target.value);
                                    onValueChange?.();
                                };
                                return (
                            <label {...stylex.props(settingsStyles.field, stylex.defaultMarker(), (variant === 'toggle' || layout !== undefined) && settingsStyles.spanAll, layout === 'inline-number' && settingsStyles.numberRow)}>
                                {variant !== 'toggle' && (
                                    <Stack direction={labelBadge ? 'horizontal' : 'vertical'} xstyle={Boolean(labelBadge) && settingsStyles.headingRow}>
                                        <Text as="span" xstyle={settingsStyles.fieldLabel}>{label}</Text>
                                        {labelBadge && <Text as="span" xstyle={settingsStyles.fieldBadge}>{labelBadge}</Text>}
                                        {description && (
                                            <Text as="span" id={descriptionId} xstyle={settingsStyles.fieldDescription}>
                                                {description}
                                            </Text>
                                        )}
                                    </Stack>
                                )}

                                {variant === 'textarea' && (
                                    <SettingTextarea
                                        id={fieldId}
                                        name={name}
                                        label={label}
                                        value={textValue}
                                        placeholder={placeholder}
                                        disabled={disabled}
                                        aria-describedby={describedBy}
                                        onBlur={field.handleBlur}
                                        onChange={handleTextChange}
                                    />
                                )}

                                {variant === 'text' && (
                                    <TextInput
                                        type="text"
                                        size="sm"
                                        id={fieldId}
                                        htmlName={name}
                                        label={label}
                                        isLabelHidden
                                        controlXstyle={settingsStyles.input}
                                        value={textValue}
                                        placeholder={placeholder}
                                        isDisabled={disabled}
                                        aria-describedby={describedBy}
                                        onBlur={field.handleBlur}
                                        onChange={next => {
                                            field.handleChange(next);
                                            onValueChange?.();
                                        }}
                                    />
                                )}

                                {variant === 'number' && (
                                    <SettingNumber
                                        id={fieldId}
                                        name={name}
                                        {...stylex.props(settingsStyles.input, layout === 'inline-number' && settingsStyles.numberRowInput)}
                                        value={Number(currentValue ?? 0)}
                                        min={min}
                                        max={max}
                                        step={step}
                                        disabled={disabled}
                                        aria-describedby={describedBy}
                                        onBlur={field.handleBlur}
                                        onNumberChange={nextValue => {
                                            field.handleChange(nextValue);
                                            onValueChange?.();
                                        }}
                                    />
                                )}

                                {variant === 'select' && (
                                    <Selector
                                        id={fieldId}
                                        htmlName={name}
                                        label={label}
                                        isLabelHidden
                                        size="sm"
                                        controlXstyle={[settingsStyles.input, settingsStyles.select]}
                                        options={options}
                                        value={String(currentValue ?? '')}
                                        isDisabled={disabled}
                                        aria-describedby={describedBy}
                                        onChange={value => {
                                            const nextValue = selectValueType === 'number'
                                                ? Number(value)
                                                : value;
                                            field.handleChange(nextValue);
                                            onValueChange?.();
                                        }}
                                    />
                                )}

                                {variant === 'toggle' && (
                                    <Stack as="span" direction="horizontal" xstyle={settingsStyles.toggle}>
                                        <Stack as="span" xstyle={settingsStyles.toggleBody}>
                                            <Text as="span" xstyle={settingsStyles.fieldLabel}>{label}</Text>
                                            {description && (
                                                <Text as="span" id={descriptionId} xstyle={settingsStyles.fieldDescription}>
                                                    {description}
                                                </Text>
                                            )}
                                        </Stack>
                                        <FieldSwitch
                                            checked={Boolean(currentValue)}
                                            disabled={disabled}
                                            ariaLabel={label}
                                            attrs={{ id: fieldId, name, ...(describedBy ? { 'aria-describedby': describedBy } : {}) }}
                                            onToggle={next => {
                                                field.handleChange(next);
                                                field.handleBlur();
                                                onValueChange?.();
                                            }}
                                        />
                                    </Stack>
                                )}

                                {errorMessage && <Text as="span" id={errorId} xstyle={settingsStyles.fieldError}>{errorMessage}</Text>}
                            </label>
                                );
                        }}
                    </form.Subscribe>
                );
            }}
        </form.Field>
    );
}
