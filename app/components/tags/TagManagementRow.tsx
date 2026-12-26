import { Button, Stack, Text, TextInput } from '@astryxdesign/core';
import { useEffect, useRef, useState, type MouseEventHandler, type ReactNode } from 'react';
import * as stylex from '@stylexjs/stylex';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
import { tagSurfaceStyles as s } from '../../styles/tags.styles';
import { tagStyles } from '@/styles/character-contract.styles';
import { AppIcon } from '@/components/icons/AppIcon';
import {
    TAG_FOLDER_DEFAULT_VIEW,
    TAG_FOLDER_VIEWS,
    type TagColorField,
    type TagView,
} from './types';

const DEFAULT_TAG_BACKGROUND = 'rgba(0, 0, 0, 0.5)';

function defaultTagTextColor(): string {
    const value = getComputedStyle(document.documentElement).getPropertyValue('--SmartThemeBodyColor').trim();
    return value || '#ffffff';
}

function IconAction({ className, title, ariaLabel, onClick, onMouseDown, tabIndex, children }: {
    className: string;
    title: string;
    ariaLabel: string;
    onClick: () => void;
    onMouseDown?: MouseEventHandler<HTMLButtonElement>;
    tabIndex?: number;
    children?: ReactNode;
}) {
    return (
        <Button
            variant="ghost"
            size="sm"
            label={ariaLabel}
            className={`${className} ${stylex.props(s.focusable).className ?? ''}`}
            tabIndex={tabIndex ?? 0}
            {...{ title }}
            aria-label={ariaLabel}
            onMouseDown={onMouseDown}
            onClick={event => {
                event.stopPropagation();
                onClick();
            }}
        >
            {children}
        </Button>
    );
}

function TagColorPicker({ field, value, onChange }: {
    field: TagColorField;
    value: string;
    onChange: (value: string) => void;
}) {
    const pickerRef = useRef<HTMLElement | null>(null);
    const defaultColor = field === 'color' ? DEFAULT_TAG_BACKGROUND : defaultTagTextColor();


    useEffect(() => {
        const picker = pickerRef.current;
        if (!picker) {
            return;
        }
        const handleChange = (event: Event) => {
            const rgba = (event as CustomEvent<{ rgba: string }>).detail?.rgba;
            if (rgba) onChange(rgba === defaultColor ? '' : rgba);
        };
        picker.addEventListener('change', handleChange);
        return () => picker.removeEventListener('change', handleChange);
    }, [defaultColor, onChange]);

    return (
        <>
            <tag-color-picker
                ref={pickerRef}
                color={value || defaultColor}
                className={field === 'color' ? 'tag-color' : 'tag-color2'}
                data-default-color={defaultColor}
            />
            {value ? (
                <IconAction
                    className={`link_icon right_menu_button ${stylex.props(tagStyles.tagViewColorIcon).className ?? ''}`}
                    title={translate('Link to theme color')}
                    ariaLabel={translate('Link to theme color')}
                    onMouseDown={event => {
                        // Keep the picker's focused field mounted until the
                        // reset click is delivered.
                        event.preventDefault();
                        event.stopPropagation();
                    }}
                    onClick={() => onChange('')}
                >
                    <AppIcon name="link" size="xsm" />
                </IconAction>
            ) : null}
        </>
    );
}

export interface TagManagementRowProps {
    tag: TagView;
    disabled: boolean;
    dragging: boolean;
    onRename: (id: string, name: string) => boolean;
    onDelete: (id: string) => void;
    onCycleFolder: (id: string) => void;
    onToggleHidden: (id: string) => void;
    onColorChange: (id: string, field: TagColorField, value: string) => void;
    onMove: (id: string, direction: -1 | 1) => void;
    onDragStart: (id: string) => void;
    onDragEnd: () => void;
    onDragOver: (id: string) => void;
    onDrop: (id: string) => void;
}

export function TagManagementRow({
    tag,
    disabled,
    dragging,
    onRename,
    onDelete,
    onCycleFolder,
    onToggleHidden,
    onColorChange,
    onMove,
    onDragStart,
    onDragEnd,
    onDragOver,
    onDrop,
}: TagManagementRowProps) {
    useTranslated('');
    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState(tag.name);
    const inputRef = useRef<HTMLInputElement | null>(null);
    const folder = TAG_FOLDER_VIEWS[tag.folder_type ?? ''] ?? TAG_FOLDER_DEFAULT_VIEW;
    const hidden = tag.is_hidden_on_character_card === true;
    const hideTooltip = hidden ? translate('Hide on character card') : translate('Show on character card');

    useEffect(() => {
        if (!editing) {
            return;
        }
        inputRef.current?.focus();
        inputRef.current?.select();
    }, [editing]);

    const startEditing = () => {
        if (disabled) {
            return;
        }
        setDraft(tag.name);
        setEditing(true);
    };

    const commit = () => {
        const nextName = draft.trim();
        if (!nextName || nextName === tag.name) {
            setEditing(false);
            setDraft(tag.name);
            return;
        }
        if (onRename(tag.id, nextName)) {
            setEditing(false);
            return;
        }
        // Rename rejected (empty or duplicate): keep the editor open with the
        // previous value intact; the service reports the reason to the user.
        setDraft(tag.name);
        inputRef.current?.select();
    };

    return (
        <Stack
            direction="horizontal"
            className="tag_view_item"
            xstyle={[tagStyles.tagViewItem, dragging && s.dragging]}
            id={tag.id}
            data-tag-id={tag.id}
            aria-busy={disabled || undefined}
            onDragOver={event => {
                event.preventDefault();
                onDragOver(tag.id);
            }}
            onDrop={event => {
                event.preventDefault();
                onDrop(tag.id);
            }}
        >
            <Button
                variant="ghost"
                size="sm"
                label={translate('Drag to reorder tag')}
                className={`drag-handle ${stylex.props(s.focusable).className ?? ''}`}
                tabIndex={0}
                draggable={!disabled}
                {...{ title: translate('Drag to reorder tag') }}
                aria-label={translate('Drag to reorder tag')}
                onDragStart={event => {
                    event.dataTransfer.effectAllowed = 'move';
                    // Firefox only starts a drag when some data is set.
                    event.dataTransfer.setData('text/plain', tag.id);
                    onDragStart(tag.id);
                }}
                onDragEnd={() => onDragEnd()}
                onKeyDown={event => {
                    if (event.key === 'ArrowUp') {
                        event.preventDefault();
                        onMove(tag.id, -1);
                    } else if (event.key === 'ArrowDown') {
                        event.preventDefault();
                        onMove(tag.id, 1);
                    }
                }}
            >
                ☰
            </Button>
            <IconAction
                className={`tag_as_folder right_menu_button ${stylex.props(tagStyles.tagAsFolder).className ?? ''}`}
                title={translate(folder.tooltip)}
                ariaLabel={translate(folder.tooltip)}
                onClick={() => onCycleFolder(tag.id)}
            >
                <AppIcon name={folder.className} />
                <Text
                    as="span"
                    xstyle={s.folderIconStyle(folder.color || null, `calc(var(--mainFontSize) * ${folder.size})`)}
                >
                    {folder.icon}
                </Text>
            </IconAction>
            <IconAction
                className="right_menu_button eye-toggle"
                title={hideTooltip}
                ariaLabel={hideTooltip}
                onClick={() => onToggleHidden(tag.id)}
            >
                <AppIcon name={hidden ? 'eye-slash' : 'eye'} />
            </IconAction>
            <Stack direction="horizontal" className="tag_view_color_picker" xstyle={[s.pickerAnchor, tagStyles.tagViewColorPicker]} data-value="color">
                <TagColorPicker
                    field="color"
                    value={tag.color ?? ''}
                    onChange={value => onColorChange(tag.id, 'color', value)}
                />
            </Stack>
            <Stack direction="horizontal" className="tag_view_color_picker" xstyle={[s.pickerAnchor, tagStyles.tagViewColorPicker]} data-value="color2">
                <TagColorPicker
                    field="color2"
                    value={tag.color2 ?? ''}
                    onChange={value => onColorChange(tag.id, 'color2', value)}
                />
            </Stack>
            {editing ? (
                <TextInput
                    ref={inputRef}
                    size="sm"
                    label={translate('Tag name')}
                    isLabelHidden
                    controlClassName={`tag_view_name text_pole ${stylex.props(s.nameInput).className ?? ''}`}
                    value={draft}
                    controlStyle={{ backgroundColor: tag.color, color: tag.color2 }}
                    onChange={setDraft}
                    onInput={event => event.stopPropagation()}
                    onBlur={event => {
                        event.stopPropagation();
                        commit();
                    }}
                    onKeyDown={event => {
                        if (event.key === 'Enter') {
                            event.preventDefault();
                            commit();
                        } else if (event.key === 'Escape') {
                            event.preventDefault();
                            event.stopPropagation();
                            setEditing(false);
                            setDraft(tag.name);
                        }
                    }}
                />
            ) : (
                <Button
                    variant="ghost"
                    size="sm"
                    label={tag.name}
                    className={`tag_view_name ${stylex.props(s.focusable, s.name, tagStyles.tagViewName).className ?? ''}`}
                    tabIndex={0}
                    {...{ title: translate('Click name to rename.') }}
                    xstyle={s.tagColors(tag.color || null, tag.color2 || null)}
                    onClick={event => {
                        event.stopPropagation();
                        startEditing();
                    }}
                    onBlur={event => event.stopPropagation()}
                />
            )}
            <Stack direction="horizontal" xstyle={[s.counter, tagStyles.tagViewCounter]}>
                <Text as="span" type="inherit">{tag.count}</Text>&nbsp;
                <Text as="span" type="inherit" data-i18n="tag_entries">{translate('entries')}</Text>
            </Stack>
            <IconAction
                className={`tag_delete right_menu_button ${stylex.props(tagStyles.tagDelete).className ?? ''}`}
                title={translate('Delete tag')}
                ariaLabel={`${translate('Delete tag')}: ${tag.name}`}
                onClick={() => onDelete(tag.id)}
            >
                <AppIcon name="trash-can" />
            </IconAction>
        </Stack>
    );
}
