import { useEffect, useMemo, useRef, useState, type ChangeEvent, type TextareaHTMLAttributes } from 'react';
import { Button, IconButton, Stack, Text, TextArea, Tooltip } from '@astryxdesign/core';
import { useHotkey } from '@tanstack/react-hotkeys';
import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
import { useAutosizeTextareaRef } from '../../lib/autosize-textarea';
import { authoringStyles } from '../../styles/workspace-panels.styles.js';
import { AppIcon } from '@/components/icons/AppIcon';

export interface AuthoringWorkspacePanelState {
    externalMediaAllowed?: boolean;
    mode?: 'create' | 'edit';
    title?: string;
    subtitle?: string;
    dirty?: boolean;
    unsupportedFields?: string[];
    draft?: Record<string, unknown>;
    avatarUrl?: string;
    tokenSummary?: { total?: string; permanent?: string };
    candidates?: AuthoringCandidateState[];
    tagOptions?: AuthoringCandidateState[];
    managementActions?: AuthoringManagementAction[];
    worldNames?: string[];
    auxWorldNames?: string[];
}

export interface AuthoringManagementAction {
    id: string;
    label: string;
    danger?: boolean;
    editAction?: boolean;
}

type AuthoringCandidateState = { id: string; label: string };

export function AuthoringActionsMenu({ actions, disabled, onRun, onOpen }: {
    actions: AuthoringManagementAction[];
    disabled: boolean;
    onRun: (actionId: string) => void;
    onOpen?: () => void;
}) {
    useTranslated('');
    const [open, setOpen] = useState(false);
    const [menuElement, setMenuElement] = useState<HTMLDivElement | null>(null);
    const wrapRef = useRef<HTMLDivElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const orderedActions = useMemo(
        () => [...actions.filter(action => !action.danger), ...actions.filter(action => action.danger)],
        [actions],
    );
    useHotkey(
        'Escape',
        () => {
            setOpen(false);
            triggerRef.current?.focus({ preventScroll: true });
        },
        {
            target: menuElement,
            enabled: open && Boolean(menuElement),
            capture: true,
            ignoreInputs: false,
            stopPropagation: true,
        },
    );

    useEffect(() => {
        if (!open) return;
        const firstItem = menuRef.current?.querySelector('button');
        if (firstItem instanceof HTMLElement) firstItem.focus({ preventScroll: true });
        const onPointerDown = (event: PointerEvent) => {
            if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
        };
        document.addEventListener('pointerdown', onPointerDown, true);
        return () => {
            document.removeEventListener('pointerdown', onPointerDown, true);
        };
    }, [open]);
    if (orderedActions.length === 0) return null;
    return (
        <Stack ref={wrapRef} direction="horizontal" xstyle={authoringStyles.actionMenuWrap}>
            <IconButton
                ref={triggerRef}
                type="button"
                size="sm"
                variant="ghost"
                className="menu_button"
                xstyle={[authoringStyles.toolAction, authoringStyles.toolbarButton]}
                isDisabled={disabled}
                label={translate('More character actions')}
                tooltip={translate('More character actions')}
                aria-haspopup="menu"
                aria-expanded={open}
                icon={<AppIcon name="ellipsis" />}
                onClick={() => {
                    const next = !open;
                    if (next) onOpen?.();
                    setOpen(next);
                }}
            />
            {open ? (
                <Stack
                    ref={(node: HTMLDivElement | null) => {
                        menuRef.current = node;
                        setMenuElement(node);
                    }}
                    role="menu"
                    xstyle={authoringStyles.actionMenu}
                    onKeyDown={(event) => {
                        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Home' && event.key !== 'End') return;
                        const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? []);
                        if (items.length === 0) return;
                        event.preventDefault();
                        const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
                        if (event.key === 'Home') {
                            items[0].focus({ preventScroll: true });
                        } else if (event.key === 'End') {
                            items[items.length - 1].focus({ preventScroll: true });
                        } else if (event.key === 'ArrowDown') {
                            items[(currentIndex + 1 + items.length) % items.length].focus({ preventScroll: true });
                        } else {
                            items[(currentIndex - 1 + items.length) % items.length].focus({ preventScroll: true });
                        }
                    }}
                >
                    {orderedActions.map(action => (
                        <Button
                            key={action.id}
                            type="button"
                            size="sm"
                            variant="ghost"
                            role="menuitem"
                            xstyle={[authoringStyles.actionMenuItem, action.danger ? authoringStyles.actionMenuItemDanger : null]}
                            label={action.label}
                            onClick={() => {
                                setOpen(false);
                                triggerRef.current?.focus({ preventScroll: true });
                                onRun(action.id);
                            }}
                        />
                    ))}
                </Stack>
            ) : null}
        </Stack>
    );
}

export function AuthoringFieldLabel({ text, dirty, meta, onExpand }: { text: string; dirty?: boolean; meta?: string; onExpand?: () => void }) {
    useTranslated('');
    return (
        <Stack as="span" direction="horizontal" xstyle={authoringStyles.fieldLabel}>
            {translate(text)}
            {dirty ? <Tooltip content={translate('Unsaved change')}><Stack as="output" direction="horizontal" tabIndex={0} xstyle={authoringStyles.dirtyDot} aria-label={translate('Unsaved change')} /></Tooltip> : null}
            {meta ? <Text as="span" xstyle={authoringStyles.fieldMeta}>{meta}</Text> : null}
            {onExpand ? (
                <IconButton
                    type="button"
                    size="sm"
                    variant="ghost"
                    xstyle={[authoringStyles.iconAction, authoringStyles.fieldExpandButton]}
                    label={translate('Maximize editing ${0}').replace('${0}', translate(text))}
                    tooltip={translate('Maximize editing')}
                    icon={<AppIcon name="expand" />}
                    onClick={onExpand}
                />
            ) : null}
        </Stack>
    );
}

export function AuthoringTextarea({
    value,
    onChange,
    rows = 2,
    fill = false,
    hasAutoFocus,
    xstyle,
    ...rest
}: {
    value: string;
    rows?: number;
    fill?: boolean;
    hasAutoFocus?: boolean;
    xstyle?: StyleXStyles;
    onChange: (event: ChangeEvent<HTMLTextAreaElement>) => void;
} & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange' | 'rows'>) {
    const autosizeRef = useAutosizeTextareaRef<HTMLTextAreaElement>(value);
    const { id, placeholder, disabled, readOnly, autoFocus, 'aria-label': ariaLabel } = rest;
    const styledClass = stylex.props(authoringStyles.control, fill ? authoringStyles.textareaFit : authoringStyles.textareaAuto, xstyle).className;
    return (
        <TextArea
            ref={fill ? undefined : autosizeRef}
            id={id}
            size="sm"
            label={ariaLabel ?? translate('Text')}
            isLabelHidden
            controlClassName={styledClass ? `text_pole ${styledClass}` : 'text_pole'}
            rows={rows}
            value={value}
            placeholder={placeholder}
            isDisabled={disabled}
            isReadOnly={readOnly}
            hasAutoFocus={hasAutoFocus ?? autoFocus}
            onChange={(_next, event) => onChange(event)}
        />
    );
}
