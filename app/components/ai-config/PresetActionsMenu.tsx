import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Button, Divider, IconButton, Stack } from '@astryxdesign/core';
import { HiddenFileInput } from '@/components/fields/HiddenFileInput';
import { useHotkey } from '@tanstack/react-hotkeys';
import * as stylex from '@stylexjs/stylex';
import type { PromptPanelBridge } from '../prompt-panel/PromptPanel';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
import { presetActionStyles } from './preset-actions.styles';
import { AppIcon } from '@/components/icons/AppIcon';

/**
 * Save-preset button with built-in dirty awareness. Reads the shared
 * prompt-panel bridge (`presetDirty` = isOpenAIPresetDirty) so it updates
 * whenever the bridge emits after settings or preset events. The button
 * stays clickable even when clean — saving a clean state is a harmless
 * baseline refresh used by tests and users who want to force-write the
 * preset file.
 */
export function PresetSaveButton({ bridge, onSave, disabled }: { bridge: PromptPanelBridge; onSave: () => void; disabled: boolean }) {
    useTranslated('');
    const dirty = useSyncExternalStore(
        listener => bridge.subscribe(listener),
        () => bridge.getState().presetDirty,
        () => bridge.getState().presetDirty,
    );
    const saveStyle = stylex.props(presetActionStyles.saveButton).className ?? '';
    return (
        <IconButton
            id="update_oai_preset"
            variant="ghost"
            size="sm"
            onClick={onSave}
            isDisabled={disabled}
            className={`menu_button preset-save-button${dirty ? ' is-dirty' : ''}${saveStyle ? ` ${saveStyle}` : ''}`}
            tooltip={dirty ? translate('Save changes') : translate('Save')}
            label={dirty ? translate('Save changes to preset') : translate('Save to preset')}
            icon={<AppIcon name="floppy-disk" />}
        />
    );
}

/**
 * Preset actions overflow menu (⋮) for the AI Config panel. The primary
 * Save / New actions live as visible buttons in the preset section row;
 * this menu keeps the lower-frequency Rename / Import / Export / Delete.
 *
 * React owns the actions and menu state; the CSS contract stays intact.
 */
export function PresetActionsMenu({ busy, onRename, onRestore, onDelete, onImport, onExport }: { busy: boolean; onRename: () => void; onRestore: () => void; onDelete: () => void; onImport: (file: File) => void; onExport: () => void }) {
    useTranslated('');
    const [open, setOpen] = useState(false);
    const rootRef = useRef<HTMLElement>(null);
    const fileRef = useRef<HTMLInputElement>(null);

    useHotkey(
        'Escape',
        () => {
            setOpen(false);
            rootRef.current?.querySelector<HTMLElement>('.preset-menu-trigger')?.focus();
        },
        { target: rootRef, enabled: open, ignoreInputs: false, capture: true, stopPropagation: true, conflictBehavior: 'allow' },
    );

    useEffect(() => {
        if (!open) {
            return;
        }
        const onPointerDown = (event: MouseEvent) => {
            if (!rootRef.current?.contains(event.target as Node)) {
                setOpen(false);
            }
        };
        document.addEventListener('mousedown', onPointerDown);
        // Focus the first menu item for keyboard users.
        rootRef.current?.querySelector<HTMLElement>('.preset-popup-menu-item')?.focus();
        return () => {
            document.removeEventListener('mousedown', onPointerDown);
        };
    }, [open]);

    const close = () => setOpen(false);
    const menuStyle = stylex.props(presetActionStyles.menu).className ?? '';
    const triggerStyle = stylex.props(presetActionStyles.trigger).className ?? '';
    const popupStyle = stylex.props(presetActionStyles.popup).className ?? '';

    return (
        <Stack
            ref={rootRef}
            className={`preset-actions-menu${menuStyle ? ` ${menuStyle}` : ''}`}
            onKeyDown={(event) => {
                if (event.key === 'Escape' && open) {
                    event.preventDefault();
                    event.stopPropagation();
                    setOpen(false);
                    rootRef.current?.querySelector<HTMLElement>('.preset-menu-trigger')?.focus();
                }
            }}
        >
            <HiddenFileInput ref={fileRef} id="openai_preset_import_file" accept=".json,.settings" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) onImport(file); }} />
            <IconButton
                variant="ghost"
                size="sm"
                className={`preset-menu-trigger margin0 menu_button menu_button_icon${triggerStyle ? ` ${triggerStyle}` : ''}`}
                tooltip={translate('More preset actions')}
                data-i18n="[title]More preset actions;[aria-label]More preset actions"
                label={translate('More preset actions')}
                aria-haspopup="menu"
                aria-expanded={open}
                isDisabled={busy}
                onClick={() => setOpen(value => !value)}
                icon={<AppIcon name="ellipsis-vertical" />}
            />
            <Stack
                className={`preset-popup-menu${open ? ' show' : ''}${popupStyle ? ` ${popupStyle}` : ''}`}
                role="menu"
                tabIndex={-1}
                onClick={close}
            >
                <Button onClick={onRename} className="preset-popup-menu-item" xstyle={presetActionStyles.popupItem} variant="ghost" label={translate('Rename')} tooltip={translate('Rename current preset')} icon={<AppIcon name="pencil" />} />
                <Button onClick={onRestore} className="preset-popup-menu-item" xstyle={presetActionStyles.popupItem} variant="ghost" label={translate('Restore')} icon={<AppIcon name="rotate-left" />} />
                <Divider />
                <Button onClick={() => fileRef.current?.click()} id="import_oai_preset" className="preset-popup-menu-item" xstyle={presetActionStyles.popupItem} variant="ghost" label={translate('Import')} icon={<AppIcon name="file-import" />} />
                <Button onClick={onExport} id="export_oai_preset" className="preset-popup-menu-item" xstyle={presetActionStyles.popupItem} variant="ghost" label={translate('Export')} icon={<AppIcon name="file-export" />} />
                <Divider />
                <Button onClick={onDelete} id="delete_oai_preset" className="preset-popup-menu-item preset-menu-danger" xstyle={[presetActionStyles.popupItem, presetActionStyles.popupDanger]} variant="ghost" label={translate('Delete')} icon={<AppIcon name="trash-can" />} />
            </Stack>
        </Stack>
    );
}
