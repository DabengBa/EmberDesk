import { CheckboxInput } from '@astryxdesign/core';
import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import type { InputHTMLAttributes } from 'react';
import { controlStyles } from '@/styles/controls.styles';

/**
 * Shared checkbox wrapper backed by Astryx CheckboxInput.
 * Label/description markup stays with the caller; this owns only the input.
 */
export function FieldCheckbox({
    sx,
    checked,
    disabled,
    onChange,
    'aria-label': ariaLabel,
    id,
    name,
    ...rest
}: {
    sx?: StyleXStyles;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'sx'>) {
    return (
        <CheckboxInput
            id={id}
            htmlName={name}
            label={ariaLabel ?? name ?? ''}
            isLabelHidden
            size="sm"
            value={Boolean(checked)}
            isDisabled={disabled}
            onChange={(_, event) => onChange?.(event)}
            {...(rest as Record<string, unknown>)}
            {...stylex.props(controlStyles.checkbox, sx ?? null)}
        />
    );
}
