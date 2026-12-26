import { Button } from '@astryxdesign/core';
import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { controlStyles } from '@/styles/controls.styles';

export type SegmentedControlOption<T extends string | number | boolean> = {
    value: T;
    label: ReactNode;
    disabled?: boolean;
};

/**
 * Shared segmented option group: fieldset container of aria-pressed
 * buttons. `fallbackLabel` renders one disabled "pressed" option when the
 * current value is not among `options` (e.g. retired values round-tripping).
 */
export function SegmentedControl<T extends string | number | boolean>({
    options,
    value,
    onSelect,
    ariaLabel,
    attrs,
    fallbackLabel,
    sx,
}: {
    options: ReadonlyArray<SegmentedControlOption<T>>;
    value: T;
    onSelect: (value: T) => void;
    ariaLabel: string;
    /** Extra HTML attributes (data-*, id, name, aria-*) spread onto the root element. */
    attrs?: Record<string, string>;
    fallbackLabel?: ReactNode;
    sx?: StyleXStyles;
}) {
    const hasMatch = options.some(option => option.value === value);
    return (
        <fieldset {...stylex.props(controlStyles.segmented, controlStyles.segmentedGroup, sx ?? null)} aria-label={ariaLabel} {...attrs}>
            {options.map(option => (
                <Button
                    key={String(option.value)}
                    type="button"
                    variant="ghost"
                    size="sm"
                    label={typeof option.label === 'string' ? option.label : String(option.value)}
                    {...stylex.props(
                        controlStyles.segOption,
                        value === option.value ? controlStyles.segOptionOn : null,
                        option.disabled ? controlStyles.segOptionDisabled : null,
                    )}
                    aria-pressed={value === option.value}
                    isDisabled={option.disabled}
                    onClick={() => {
                        if (value !== option.value && !option.disabled) {
                            onSelect(option.value);
                        }
                    }}
                >
                    {option.label}
                </Button>
            ))}
            {!hasMatch && fallbackLabel !== undefined ? (
                <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    label={typeof fallbackLabel === 'string' ? fallbackLabel : String(value)}
                    {...stylex.props(controlStyles.segOption, controlStyles.segOptionDisabled)}
                    isDisabled
                    aria-pressed="true"
                >
                    {fallbackLabel}
                </Button>
            ) : null}
        </fieldset>
    );
}
