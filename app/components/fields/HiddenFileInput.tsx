import type { ChangeEventHandler, Ref } from 'react';

export interface HiddenFileInputProps {
    id?: string;
    name?: string;
    accept?: string;
    multiple?: boolean;
    ariaLabel?: string;
    ref?: Ref<HTMLInputElement>;
    onChange?: ChangeEventHandler<HTMLInputElement>;
}

/**
 * Single centralized native `<input type="file" hidden />` used by programmatic
 * file-picker triggers across the workspace (imperative `.click()` or legacy DOM ids).
 */
export function HiddenFileInput({
    id,
    name,
    accept,
    multiple,
    ariaLabel,
    ref,
    onChange,
}: HiddenFileInputProps) {
    return (
        <input
            ref={ref}
            id={id}
            name={name}
            type="file"
            accept={accept}
            multiple={multiple}
            aria-label={ariaLabel}
            hidden
            onChange={onChange}
        />
    );
}
