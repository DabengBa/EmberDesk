import { Button, Heading, Stack, Text } from '@astryxdesign/core';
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
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
        maxSteps: Infinity,
        validate: (hotkey, context) => {
            const [conflict] = findConflicts(id, hotkey, context);
            if (conflict) {
                return translate('Already used by ${0}').replace('${0}', conflict.meta?.name ?? conflict.id);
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
        <Stack as="li" xstyle={s.row}>
            <Stack {...stylex.props(s.rowInfo)}>
                <Text as="span" {...stylex.props(s.rowName)}>{translate(name)}</Text>
                {description && <Text as="span" {...stylex.props(s.rowDesc)}>{translate(description)}</Text>}
                {rejection && <Text as="span" role="alert" {...stylex.props(s.rowError)}>{rejection}</Text>}
            </Stack>
            <Stack {...stylex.props(s.rowControls)}>
                <kbd {...stylex.props(s.kbd, recorder.isRecording && s.kbdRecording)}>
                    {recorder.isRecording ? translate('Press keys…') : formatted}
                </kbd>
                <Button
                    variant="ghost"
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

    useLayoutEffect(() => {
        const element = dialogRef.current;
        if (element && !element.open) element.showModal();
        return () => {
            if (element?.open) element.close();
        };
    }, []);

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
        <dialog
            ref={dialogRef}
            data-hotkeys-cheatsheet
            aria-labelledby={titleId}
            {...stylex.props(s.dialog)}
            onCancel={event => {
                event.preventDefault();
                onClose();
            }}
            onClick={event => {
                if (event.target === event.currentTarget) onClose();
            }}
        >
            <Stack as="header" xstyle={s.header}>
                <Stack>
                    <Heading level={2} id={titleId} {...stylex.props(s.title)}>{translate('Keyboard shortcuts')}</Heading>
                    <Text as="p" {...stylex.props(s.subtitle)}>
                        {translate('Click Change on any shortcut to record a custom binding.')}
                    </Text>
                </Stack>
                <Button variant="ghost" label={translate('Close')} onClick={onClose} />
            </Stack>

            <Stack {...stylex.props(s.body)}>
                {groups.map(([groupName, groupItems]) => (
                    <Stack as="section" key={groupName} {...stylex.props(s.group)}>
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

            <Stack as="footer" {...stylex.props(s.footer)}>
                <Text as="span" {...stylex.props(s.footerHint)}>
                    {translate('Press Escape while recording to cancel, or Backspace to unbind.')}
                </Text>
                <Stack {...stylex.props(s.footerActions)}>
                    {hasCustom && (
                        <Button
                            variant="ghost"
                            label={translate('Reset all')}
                            onClick={() => resetCustomHotkeys()}
                        />
                    )}
                    <Button variant="primary" label={translate('Done')} onClick={onClose} />
                </Stack>
            </Stack>
        </dialog>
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
