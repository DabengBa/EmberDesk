import { IconButton, Stack } from '@astryxdesign/core';
import type { ChangeEventHandler } from 'react';
import * as stylex from '@stylexjs/stylex';
import { getPasswordVisibilityState } from '@/lib/login-helpers';
import { loginStyles } from '@/styles/login.styles';
import { AppIcon } from '@/components/icons/AppIcon';

type PasswordInputProps = {
    id: string;
    name?: string;
    toggleId?: string;
    label: string;
    value: string;
    autoComplete?: string;
    placeholder?: string;
    visible: boolean;
    disabled?: boolean;
    invalid?: boolean;
    describedBy?: string;
    onChange: ChangeEventHandler<HTMLInputElement>;
    onToggle: () => void;
};

export function PasswordInput({
    id,
    name,
    toggleId,
    label,
    value,
    autoComplete,
    placeholder,
    visible,
    disabled = false,
    invalid = false,
    describedBy,
    onChange,
    onToggle,
}: PasswordInputProps) {
    const state = getPasswordVisibilityState(visible ? 'password' : 'text');

    return (
        <Stack {...stylex.props(loginStyles.field)} id={`${id}Field`}>
            <label htmlFor={id} {...stylex.props(loginStyles.fieldLabel)}>{label}</label>
            <Stack {...stylex.props(loginStyles.inputWrap)}>
                <input
                    {...stylex.props(loginStyles.input, loginStyles.inputInWrap)}
                    id={id}
                    name={name}
                    type={state.type}
                    autoComplete={autoComplete}
                    placeholder={placeholder}
                    aria-invalid={invalid || undefined}
                    aria-describedby={invalid && describedBy ? describedBy : undefined}
                    value={value}
                    onChange={onChange}
                    disabled={disabled}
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
