import { Button, Dialog, Heading, Stack, Text } from '@astryxdesign/core';
import * as stylex from '@stylexjs/stylex';
import {
    HotkeysProvider,
    useAppHotkeyList,
    useCustomHotkeys,
    useFormatForDisplay,
    useHotkey,
    useHotkeyRecorder,
    type AppHotkeyId,
} from '@tanstack/react-hotkeys';
import { useId, useMemo, useRef, useState } from 'react';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
import { hotkeysCheatSheetStyles as s } from './hotkeys-cheatsheet.styles';

function ShortcutItemRow({
    id,
    name,
    description,
    binding,
    isCustom,
}: {
    id: AppHotkeyId;
    name: string;
    description?: string;
    binding: Parameters<ReturnType<typeof useFormatForDisplay>>[0] | null;
    isCustom: boolean;
}) {
    const formatForDisplay = useFormatForDisplay();
    useTranslated('');
    const { findConflicts, setCustomHotkey, resetCustomHotkey } = useCustomHotkeys();
    const [rejection, setRejection] = useState<string | null>(null);

    const recorder = useHotkeyRecorder({
        validate: (hotkey, context) => {
            const [conflict] = findConflicts(id, hotkey, context);
            if (conflict) {
                const conflictLabel = conflict.meta?.name ? translate(conflict.meta.name) : conflict.id;
                return translate('Already used by ${0}').replace('${0}', conflictLabel);
            }
            return true;
        },
        onRecord: (hotkey, context) => {
            setRejection(null);
            setCustomHotkey(id, hotkey, context);
        },
        onReject: (reason) => {
            setRejection(reason.message ?? translate('Shortcut not allowed'));
        },
        onCancel: () => {
            setRejection(null);
        },
        onClear: () => {
            setRejection(null);
            setCustomHotkey(id, null);
        },
    });

    const formatted = binding ? formatForDisplay(binding) : translate('Unassigned');

    return (
        <Stack as="li" direction="horizontal" xstyle={s.row}>
            <Stack xstyle={s.rowInfo}>
                <Text as="span" type="inherit" xstyle={s.rowName}>{translate(name)}</Text>
                {description && <Text as="span" type="inherit" xstyle={s.rowDesc}>{translate(description)}</Text>}
                {rejection && <Text as="span" type="inherit" role="alert" xstyle={s.rowError}>{rejection}</Text>}
            </Stack>
            <Stack direction="horizontal" xstyle={s.rowControls}>
                <kbd {...stylex.props(s.kbd, recorder.isRecording && s.kbdRecording)}>
                    {recorder.isRecording ? translate('Press keys…') : formatted}
                </kbd>
                <Button
                    variant="ghost"
                    xstyle={s.actionButton}
                    label={translate(recorder.isRecording ? 'Cancel' : 'Change')}
                    onClick={() => {
                        setRejection(null);
                        if (recorder.isRecording) recorder.cancelRecording();
                        else recorder.startRecording();
                    }}
                />
                {isCustom && (
                    <Button
                        variant="ghost"
                        xstyle={s.actionButton}
                        label={translate('Reset')}
                        onClick={() => {
                            setRejection(null);
                            resetCustomHotkey(id);
                        }}
                    />
                )}
            </Stack>
        </Stack>
    );
}

function HotkeysCheatSheetBody({ onClose }: { onClose: () => void }) {
    useTranslated('');
    const dialogRef = useRef<HTMLDialogElement>(null);
    const titleId = useId();
    const items = useAppHotkeyList();
    const { customHotkeys, resetCustomHotkeys } = useCustomHotkeys();
    const hasCustom = Object.keys(customHotkeys).length > 0;

    useHotkey('Escape', onClose, { ignoreInputs: false });

    const groups = useMemo(() => {
        const map = new Map<string, typeof items>();
        for (const item of items) {
            const groupName = item.appHotkey.meta?.group ?? 'General';
            const list = map.get(groupName);
            if (list) list.push(item);
            else map.set(groupName, [item]);
        }
        return Array.from(map.entries());
    }, [items]);

    return (
        <Dialog
            isOpen
            onOpenChange={open => { if (!open) onClose(); }}
            padding={0}
            width="auto"
            ref={dialogRef}
            data-hotkeys-cheatsheet
            aria-labelledby={titleId}
            {...stylex.props(s.dialog)}
        >
            <Stack as="header" direction="horizontal" xstyle={s.header}>
                <Stack xstyle={s.headerMeta}>
                    <Heading level={2} id={titleId} {...stylex.props(s.title)}>{translate('Keyboard shortcuts')}</Heading>
                    <Text as="p" type="inherit" xstyle={s.subtitle}>
                        {translate('Click Change on any shortcut to record a custom binding.')}
                    </Text>
                </Stack>
                <Button variant="ghost" xstyle={s.actionButton} label={translate('Close')} onClick={onClose} />
            </Stack>

            <Stack xstyle={s.body}>
                {groups.map(([groupName, groupItems]) => (
                    <Stack as="section" key={groupName} xstyle={s.group}>
                        <Heading level={3} {...stylex.props(s.groupTitle)}>{translate(groupName)}</Heading>
                        <Stack as="ul" xstyle={s.list}>
                            {groupItems.map(item => (
                                <ShortcutItemRow
                                    key={item.appHotkey.id}
                                    id={item.appHotkey.id as AppHotkeyId}
                                    name={item.appHotkey.meta?.name ?? item.appHotkey.id}
                                    description={item.appHotkey.meta?.description}
                                    binding={item.appHotkey.hotkey}
                                    isCustom={item.isCustom}
                                />
                            ))}
                        </Stack>
                    </Stack>
                ))}
            </Stack>

            <Stack as="footer" direction="horizontal" xstyle={s.footer}>
                <Text as="span" type="inherit" xstyle={s.footerHint}>
                    {translate('Press Escape while recording to cancel, or Backspace to unbind.')}
                </Text>
                <Stack direction="horizontal" xstyle={s.footerActions}>
                    {hasCustom && (
                        <Button
                            variant="ghost"
                            xstyle={s.actionButton}
                            label={translate('Reset all')}
                            onClick={() => resetCustomHotkeys()}
                        />
                    )}
                    <Button variant="primary" xstyle={s.actionButton} label={translate('Done')} onClick={onClose} />
                </Stack>
            </Stack>
        </Dialog>
    );
}

export function HotkeysCheatSheetDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
    if (!open) return null;
    return (
        <HotkeysProvider scope="hotkeys-cheatsheet" exclusive>
            <HotkeysCheatSheetBody onClose={onClose} />
        </HotkeysProvider>
    );
}
