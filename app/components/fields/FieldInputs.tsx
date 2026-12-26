import { Selector, Stack, TextArea, TextInput } from '@astryxdesign/core';
import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { Children, isValidElement, type ChangeEvent, type ComponentPropsWithRef, type ReactElement, type ReactNode } from 'react';

function mergedClassName(sx: StyleXStyles | undefined, className: string | undefined) {
    const sxClass = sx ? stylex.props(sx).className ?? '' : '';
    return ['text_pole', sxClass, className].filter(Boolean).join(' ');
}

function extractSelectOptions(children: ReactNode): Array<{ value: string; label: string; isDisabled?: boolean }> {
    const options: Array<{ value: string; label: string; isDisabled?: boolean }> = [];
    const visit = (nodes: ReactNode) => {
        Children.forEach(nodes, child => {
            if (!isValidElement(child)) return;
            const el = child as ReactElement<{ value?: string | number; label?: string; disabled?: boolean; children?: ReactNode }>;
            if (el.type === 'option') {
                const text = typeof el.props.children === 'string' || typeof el.props.children === 'number'
                    ? String(el.props.children)
                    : String(el.props.value ?? '');
                options.push({
                    value: String(el.props.value ?? text),
                    label: text,
                    isDisabled: el.props.disabled,
                });
            } else if (el.props.children) {
                visit(el.props.children);
            }
        });
    };
    visit(children);
    return options;
}

/**
 * Field wrappers around Astryx form controls preserving the `text_pole` theme
 * skin and StyleX override props.
 */
function splitSharedTextFieldProps<T extends {
    sx?: StyleXStyles;
    className?: string;
    value?: string | number | readonly string[];
    defaultValue?: string | number | readonly string[];
    disabled?: boolean;
    readOnly?: boolean;
    autoFocus?: boolean;
    name?: string;
    'aria-label'?: string;
    placeholder?: string;
    onChange?: unknown;
}>(props: T) {
    const {
        sx,
        className,
        value,
        defaultValue,
        disabled,
        readOnly,
        autoFocus,
        name,
        'aria-label': ariaLabel,
        placeholder,
        onChange: _onChange,
        ...rest
    } = props;
    return {
        shared: {
            size: 'sm' as const,
            label: ariaLabel ?? placeholder ?? name ?? '',
            isLabelHidden: true,
            htmlName: name,
            placeholder,
            value: String(value ?? defaultValue ?? ''),
            isDisabled: disabled,
            isReadOnly: readOnly,
            hasAutoFocus: autoFocus,
            controlClassName: mergedClassName(sx, className),
        },
        rest,
    };
}

export function FieldTextInput(props: { sx?: StyleXStyles } & ComponentPropsWithRef<'input'>) {
    const { onChange, type, ...inputProps } = props;
    const { shared, rest } = splitSharedTextFieldProps(inputProps);
    return (
        <TextInput
            {...shared}
            type={type as 'text' | 'search' | 'email' | 'password' | 'tel' | 'url' | undefined}
            onChange={(_, event) => onChange?.(event)}
            {...(rest as Record<string, unknown>)}
        />
    );
}

export function FieldTextArea(props: { sx?: StyleXStyles } & ComponentPropsWithRef<'textarea'>) {
    const { onChange } = props;
    const { shared, rest } = splitSharedTextFieldProps(props);
    return (
        <TextArea
            {...shared}
            onChange={(_, event) => onChange?.(event)}
            {...(rest as Record<string, unknown>)}
        />
    );
}

export function FieldSelect({
    sx,
    xstyle,
    className,
    children,
    value,
    defaultValue,
    onChange,
    disabled,
    name,
    'aria-label': ariaLabel,
    ...rest
}: {
    sx?: StyleXStyles;
    xstyle?: StyleXStyles;
} & ComponentPropsWithRef<'select'>) {
    const options = extractSelectOptions(children);
    const selector = (
        <Selector
            size="sm"
            label={ariaLabel ?? name ?? ''}
            isLabelHidden
            htmlName={name}
            options={options}
            value={String(value ?? defaultValue ?? '')}
            isDisabled={disabled}
            controlClassName={mergedClassName(sx, className)}
            onChange={next => {
                if (!onChange) return;
                const synthetic = { target: { value: next }, currentTarget: { value: next } } as ChangeEvent<HTMLSelectElement>;
                onChange(synthetic);
            }}
            {...(rest as Record<string, unknown>)}
        />
    );
    return xstyle ? <Stack xstyle={xstyle}>{selector}</Stack> : selector;
}
