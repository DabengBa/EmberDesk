import { IconButton, Stack, TextInput } from '@astryxdesign/core';
import type { ChangeEventHandler } from 'react';
import * as stylex from '@stylexjs/stylex';
import { getSetupPasswordVisibilityState } from '@/lib/setup-helpers';
import { loginStyles } from '@/styles/login.styles';
import { AppIcon } from '@/components/icons/AppIcon';

type SetupPasswordInputProps = {
    id: string;
    toggleId: string;
    label: string;
    value: string;
    placeholder: string;
    visible: boolean;
    disabled?: boolean;
    invalid?: boolean;
    describedBy?: string;
    onChange: ChangeEventHandler<HTMLInputElement>;
    onToggle: () => void;
};

export function SetupPasswordInput({
    id,
    toggleId,
    label,
    value,
    placeholder,
    visible,
    disabled = false,
    invalid = false,
    describedBy,
    onChange,
    onToggle,
}: SetupPasswordInputProps) {
    const state = getSetupPasswordVisibilityState(visible ? 'password' : 'text');

    return (
        <Stack {...stylex.props(loginStyles.field)}>
            <label htmlFor={id} {...stylex.props(loginStyles.fieldLabel)}>{label}</label>
            <Stack {...stylex.props(loginStyles.inputWrap)}>
                <TextInput
                    label={label}
                    isLabelHidden
                    controlXstyle={[loginStyles.input, loginStyles.inputInWrap]}
                    id={id}
                    htmlName={id}
                    type={state.type as 'password' | 'text'}
                    autoComplete="new-password"
                    placeholder={placeholder}
                    aria-invalid={invalid || undefined}
                    aria-describedby={invalid && describedBy ? describedBy : undefined}
                    value={value}
                    onChange={(_value, event) => onChange(event)}
                    isDisabled={disabled}
                />
                <IconButton
                    variant="ghost"
                    size="sm"
                    id={toggleId}
                    {...stylex.props(loginStyles.passwordToggle)}
                    label={state.ariaLabel}
                    aria-pressed={state.ariaPressed === 'true'}
                    isDisabled={disabled}
                    onClick={onToggle}
                    icon={<AppIcon name={state.iconClassName} />}
                />
            </Stack>
        </Stack>
    );
}
