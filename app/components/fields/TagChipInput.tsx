import { Button, Stack, TextInput } from '@astryxdesign/core';
import { useRef, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { chipInputStyles as s } from '@/styles/fields.styles';
import { translate, useTranslated } from '../../lib/i18n/index.ts';

/**
 * Shared chip-style list editor: Enter/comma/blur commits, Backspace on empty
 * removes the last chip, clicking the box focuses the input. Duplicates are
 * ignored. Pass `inputProps` for host-specific hooks such as
 * `data-world-info-react-field`.
 */
export function TagChipInput({
    values,
    onCommit,
    placeholder,
    inputAriaLabel,
    removeAriaLabel = (tag: string) => translate('Remove tag ${0}').replace('${0}', tag),
    inputProps,
    splitInput = (input: string) => input.split(','),
    onPendingChange,
}: {
    values: string[];
    onCommit: (values: string[]) => void;
    placeholder?: string;
    inputAriaLabel?: string;
    removeAriaLabel?: (tag: string) => string;
    inputProps?: Record<string, string>;
    /** Complete tokens followed by the still-pending input. */
    splitInput?: (input: string) => string[];
    onPendingChange?: (pending: string) => void;
}) {
    useTranslated('');
    const [pending, setPending] = useState('');
    const inputRef = useRef<HTMLInputElement | null>(null);

    const updatePending = (value: string) => {
        onPendingChange?.(value);
        setPending(value);
    };

    const addValues = (parts: string[]) => {
        const next = [...values];
        for (const part of parts) {
            const cleaned = part.trim();
            if (cleaned && !next.includes(cleaned)) {
                next.push(cleaned);
            }
        }
        if (next.length !== values.length) {
            onCommit(next);
        }
    };

    const flushPending = () => {
        addValues([pending]);
        updatePending('');
    };

    return (
        <Stack
            {...stylex.props(s.box)}
            role="presentation"
            onClick={() => inputRef.current?.focus()}
        >
            {values.map((value, index) => (
                <Stack as="span" direction="horizontal" key={value} {...stylex.props(s.chip)}>
                    {value}
                    <Button
                        variant="ghost"
                        size="sm"
                        {...stylex.props(s.chipRemove)}
                        aria-label={removeAriaLabel(value)}
                        onMouseDown={event => event.preventDefault()}
                        onClick={event => {
                            event.stopPropagation();
                            onCommit(values.filter((_, i) => i !== index));
                        }}
                        label="×"
                    />
                </Stack>
            ))}
            <TextInput
                ref={inputRef}
                size="sm"
                controlXstyle={s.input}
                {...inputProps}
                value={pending}
                label={inputAriaLabel ?? placeholder ?? translate('Tags')}
                isLabelHidden
                placeholder={placeholder}
                onChange={(raw, event) => {
                    const nativeEvent = event.nativeEvent;
                    if ('isComposing' in nativeEvent && nativeEvent.isComposing) {
                        updatePending(raw);
                        return;
                    }
                    if (!raw.includes(',')) {
                        updatePending(raw);
                        return;
                    }
                    const pieces = splitInput(raw);
                    addValues(pieces.slice(0, -1));
                    updatePending((pieces[pieces.length - 1] ?? '').trimStart());
                }}
                onKeyDown={event => {
                    if (event.nativeEvent.isComposing) {
                        return;
                    }
                    if (event.key === 'Enter') {
                        event.preventDefault();
                        flushPending();
                    } else if (event.key === 'Backspace' && pending === '' && values.length > 0) {
                        onCommit(values.slice(0, -1));
                    }
                }}
                onBlur={flushPending}
            />
        </Stack>
    );
}
