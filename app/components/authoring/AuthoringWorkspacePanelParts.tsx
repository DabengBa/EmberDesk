import { useEffect, useMemo, useRef, useState, type ChangeEvent, type TextareaHTMLAttributes } from 'react';
import { useHotkey } from '@tanstack/react-hotkeys';
import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
import { useAutosizeTextareaRef } from '../../lib/autosize-textarea';
import { authoringStyles } from '../../styles/workspace-panels.styles.js';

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
        <div ref={wrapRef} {...stylex.props(authoringStyles.actionMenuWrap)}>
            <button
                ref={triggerRef}
                type="button"
                className={`menu_button ${stylex.props(authoringStyles.toolAction, authoringStyles.toolbarButton).className ?? ''}`}
                disabled={disabled}
                title="More character actions"
                aria-label="More character actions"
                aria-haspopup="menu"
                aria-expanded={open}
                data-i18n="[title]More...;[aria-label]More..."
                onClick={() => {
                    const next = !open;
                    if (next) onOpen?.();
                    setOpen(next);
                }}
            >
                <i className="fa-solid fa-ellipsis" aria-hidden="true" />
            </button>
            {open ? (
                <div
                    ref={(node) => {
                        menuRef.current = node;
                        setMenuElement(node);
                    }}
                    role="menu"
                    {...stylex.props(authoringStyles.actionMenu)}
                >
                    {orderedActions.map(action => (
                        <button
                            key={action.id}
                            type="button"
                            role="menuitem"
                            {...stylex.props(authoringStyles.actionMenuItem, action.danger ? authoringStyles.actionMenuItemDanger : null)}
                            onClick={() => {
                                setOpen(false);
                                triggerRef.current?.focus({ preventScroll: true });
                                onRun(action.id);
                            }}
                        >
                            {action.label}
                        </button>
                    ))}
                </div>
            ) : null}
        </div>
    );
}

export function AuthoringFieldLabel({ text, dirty, meta, onExpand }: { text: string; dirty?: boolean; meta?: string; onExpand?: () => void }) {
    useTranslated('');
    return (
        <span {...stylex.props(authoringStyles.fieldLabel)}>
            {translate(text)}
            {dirty ? <span {...stylex.props(authoringStyles.dirtyDot)} title={translate('Unsaved change')} aria-label={translate('Unsaved change')} /> : null}
            {meta ? <span {...stylex.props(authoringStyles.fieldMeta)}>{meta}</span> : null}
            {onExpand ? (
                <button
                    type="button"
                    {...stylex.props(authoringStyles.iconAction, authoringStyles.fieldExpandButton)}
                    title={translate('Maximize editing')}
                    aria-label={translate('Maximize editing ${0}').replace('${0}', translate(text))}
                    onClick={onExpand}
                >
                    <i className="fa-solid fa-expand" aria-hidden="true" />
                </button>
            ) : null}
        </span>
    );
}

export function AuthoringTextarea({
    value,
    onChange,
    rows = 2,
    fill = false,
    xstyle,
    ...rest
}: {
    value: string;
    rows?: number;
    fill?: boolean;
    xstyle?: StyleXStyles;
    onChange: (event: ChangeEvent<HTMLTextAreaElement>) => void;
} & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange' | 'rows'>) {
    const autosizeRef = useAutosizeTextareaRef<HTMLTextAreaElement>(value);
    return (
        <textarea
            ref={fill ? undefined : autosizeRef}
            className="text_pole"
            rows={rows}
            value={value}
            onChange={onChange}
            {...stylex.props(authoringStyles.control, fill ? authoringStyles.textareaFit : authoringStyles.textareaAuto, xstyle)}
            {...rest}
        />
    );
}
