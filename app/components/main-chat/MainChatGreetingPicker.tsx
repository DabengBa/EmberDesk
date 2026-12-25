import { Button, Heading, IconButton, Stack, Text } from '@astryxdesign/core';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import * as stylex from '@stylexjs/stylex';

import type { MainChatCommands } from '../../lib/workspace/commands';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
import type { MainChatGreetingsSnapshot } from '../../stores/chat-store';
import { getAdjacentGreetingIndex } from '../../lib/chat/greetings';
import { mainChatGreetingPickerStyles as styles } from './MainChatGreetingPicker.styles';

function greetingSummary(text: string, query: string) {
    const normalized = text.replace(/\s+/g, ' ').trim();
    const needle = query.replace(/\s+/g, ' ').trim();
    const match = needle ? normalized.toLocaleLowerCase().indexOf(needle.toLocaleLowerCase()) : -1;
    const start = match > 35 ? match - 35 : 0;
    const end = Math.min(normalized.length, Math.max(start + 100, match + needle.length));
    const before = start > 0 ? '…' : '';
    const after = end < normalized.length ? '…' : '';
    if (match < 0) return `${normalized.slice(0, 100)}${normalized.length > 100 ? '…' : ''}`;
    return <>{before}{normalized.slice(start, match)}<mark {...stylex.props(styles.match)}>{normalized.slice(match, match + needle.length)}</mark>{normalized.slice(match + needle.length, end)}{after}</>;
}

export function MainChatGreetingPicker({
    greetings,
    commands,
}: {
    greetings: MainChatGreetingsSnapshot;
    commands?: MainChatCommands;
}) {
    useTranslated('');
    const dialogRef = useRef<HTMLDialogElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const focusRestoreRef = useRef<HTMLElement | null>(null);
    const operationRef = useRef(0);
    const searchId = useId();
    const [open, setOpen] = useState(false);
    const [search, setSearch] = useState('');
    const [previewIndex, setPreviewIndex] = useState<number | null>(greetings.selectedIndex);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    const selectedGreeting = greetings.options.find(option => option.index === greetings.selectedIndex) ?? null;
    const greetingLabel = (index: number) => translate('Greeting ${0}')
        .replace('${0}', String(greetings.options.findIndex(option => option.index === index) + 1));

    const query = search.trim().toLocaleLowerCase();
    const filteredGreetings = query ? greetings.options.filter(option => (
        `${greetingLabel(option.index)} ${option.text}`.toLocaleLowerCase().includes(query)
    )) : greetings.options;
    const previewGreeting = filteredGreetings.find(option => option.index === previewIndex)
        ?? filteredGreetings[0]
        ?? null;

    const close = useCallback(() => {
        if (busy) return;
        setOpen(false);
    }, [busy]);

    // The parent keys this picker by chatId. Invalidate pending saves on unmount.
    useLayoutEffect(() => () => { operationRef.current++; }, []);

    useEffect(() => {
        if (!open) return;
        const dialog = dialogRef.current;
        if (!dialog) return;
        dialog.showModal();
        dialog.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
        return () => dialog.close();
    }, [open]);

    useEffect(() => {
        if (open) return;
        const target = focusRestoreRef.current;
        focusRestoreRef.current = null;
        if (target?.isConnected) target.focus();
    }, [open]);

    useEffect(() => {
        const dialog = dialogRef.current;
        if (open && !busy && dialog && !dialog.contains(document.activeElement)) {
            dialog.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
        }
    }, [open, busy]);

    const openPicker = () => {
        if (busy || !greetings.canSelect) return;
        focusRestoreRef.current = triggerRef.current;
        setSearch('');
        setPreviewIndex(greetings.selectedIndex ?? greetings.options[0]?.index ?? null);
        setError('');
        setOpen(true);
    };

    const applyGreeting = async (index: number | null) => {
        if (busy || index === null || !greetings.canSelect || !greetings.characterId || !greetings.chatId) return;
        const operation = ++operationRef.current;
        setBusy(true);
        setError('');
        try {
            const selected = await commands?.selectGreeting(index, greetings.characterId, greetings.chatId);
            if (operation !== operationRef.current) return;
            if (selected === true) {
                setOpen(false);
                return;
            }
            setError(translate('Could not use that greeting. The chat state may have changed; try again.'));
        } catch {
            if (operation === operationRef.current) {
                setError(translate('Could not use that greeting. Check the connection and try again.'));
            }
        } finally {
            if (operation === operationRef.current) setBusy(false);
        }
    };

    const confirmSelection = async () => {
        await applyGreeting(previewGreeting?.index ?? null);
    };

    const switchGreeting = (direction: -1 | 1) => {
        void applyGreeting(getAdjacentGreetingIndex(greetings.options, greetings.selectedIndex, direction));
    };

    const markUserInteraction = () => {
        const picker = document.querySelector<HTMLElement>('[data-testid="main-chat-greeting-picker"]');
        if (picker) picker.dataset.userInteracted = 'true';
    };

    // A pending save can temporarily disable selection in a refreshed snapshot.
    // Keep the controls and an open dialog mounted until our selection finishes.
    if (!open && !busy && (!greetings.canSelect || greetings.options.length < 2)) return null;

    const confirmLabel = busy
        ? translate('Applying…')
        : previewGreeting
            ? translate('Use ${0}').replace('${0}', greetingLabel(previewGreeting.index))
            : translate('Use this greeting');

    return (
        <Stack as="section" data-testid="main-chat-greeting-picker">
            <Stack direction="horizontal" xstyle={styles.controls}>
                <IconButton
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="menu_button"
                    xstyle={[styles.arrow, (busy || !greetings.canSelect) && styles.arrowDisabled]}
                    label={translate('Previous greeting')}
                    aria-disabled={busy || !greetings.canSelect}
                    icon={<i className="fa-solid fa-chevron-left" aria-hidden="true" />}
                    onPointerDown={markUserInteraction}
                    onClick={() => switchGreeting(-1)}
                />
                <Text as="span" xstyle={styles.count} aria-live="polite">
                    {selectedGreeting ? greetings.options.indexOf(selectedGreeting) + 1 : '—'} / {greetings.options.length}
                </Text>
                <IconButton
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="menu_button"
                    xstyle={[styles.arrow, (busy || !greetings.canSelect) && styles.arrowDisabled]}
                    label={translate('Next greeting')}
                    aria-disabled={busy || !greetings.canSelect}
                    icon={<i className="fa-solid fa-chevron-right" aria-hidden="true" />}
                    onPointerDown={markUserInteraction}
                    onClick={() => switchGreeting(1)}
                />
                <IconButton
                    ref={triggerRef}
                    data-greeting-picker-trigger=""
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="menu_button"
                    xstyle={[styles.arrow, (busy || !greetings.canSelect) && styles.arrowDisabled]}
                    aria-haspopup="dialog"
                    aria-expanded={open}
                    label={translate('Select greeting')}
                    aria-keyshortcuts="ArrowLeft ArrowRight"
                    aria-disabled={busy || !greetings.canSelect}
                    icon={<i className="fa-solid fa-chevron-down" aria-hidden="true" />}
                    onPointerDown={markUserInteraction}
                    onClick={openPicker}
                    onKeyDown={event => {
                        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                        event.preventDefault();
                        markUserInteraction();
                        switchGreeting(event.key === 'ArrowLeft' ? -1 : 1);
                    }}
                />
            </Stack>
            {open ? (
                <dialog
                    ref={dialogRef}
                    aria-labelledby={`${searchId}-title`}
                    {...stylex.props(styles.overlay)}
                    onCancel={event => {
                        event.preventDefault();
                        close();
                    }}
                    onClickCapture={event => {
                        if (event.target === event.currentTarget) close();
                    }}
                >
                    <Stack xstyle={styles.panel}>
                        <Stack direction="horizontal" xstyle={styles.header}>
                            <Heading level={2} id={`${searchId}-title`} xstyle={styles.title}>{translate('Select greeting')}</Heading>
                            <IconButton
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="menu_button"
                                xstyle={styles.closeButton}
                                label={translate('Cancel and close')}
                                isDisabled={busy}
                                icon={<i className="fa-solid fa-xmark" aria-hidden="true" />}
                                onClick={close}
                            />
                        </Stack>
                        <label htmlFor={searchId} className="sr-only">{translate('Search greetings')}</label>
                        <input
                            id={searchId}
                            type="search"
                            {...stylex.props(styles.search)}
                            placeholder={translate('Search greetings')}
                            value={search}
                            disabled={busy}
                            onChange={event => setSearch(event.target.value)}
                        />
                        <Stack xstyle={styles.content}>
                            <Stack xstyle={styles.options} aria-label={translate('Greeting list')}>
                                {filteredGreetings.map(option => {
                                    const active = option.index === previewGreeting?.index;
                                    const optLabel = greetingLabel(option.index);
                                    return (
                                        <Button
                                            key={option.index}
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            label={optLabel}
                                            xstyle={[styles.option, active && styles.optionActive]}
                                            aria-pressed={active}
                                            isDisabled={busy}
                                            onClick={() => {
                                                setPreviewIndex(option.index);
                                                setError('');
                                            }}
                                        >
                                            <Stack as="span" direction="horizontal" xstyle={styles.optionTitle}>
                                                {optLabel}
                                                {option.index === greetings.selectedIndex ? <Text as="span" xstyle={styles.current}>{translate('In use')}</Text> : null}
                                            </Stack>
                                            <Text as="span" xstyle={styles.optionPreview}>{greetingSummary(option.text, search)}</Text>
                                        </Button>
                                    );
                                })}
                                {filteredGreetings.length === 0 ? <output {...stylex.props(styles.empty)}>{translate('No matching greetings found.')}</output> : null}
                            </Stack>
                            <Stack as="article" xstyle={styles.preview} aria-live="polite">
                                <Heading level={3} xstyle={styles.previewTitle}>{previewGreeting
                    ? translate('Preview · ${0}').replace('${0}', greetingLabel(previewGreeting.index))
                    : translate('No greeting to preview')}</Heading>
                                <Text as="p" xstyle={styles.previewText}>{previewGreeting?.text ?? translate('Change or clear the search to see more.')}</Text>
                            </Stack>
                        </Stack>
                        {error ? <Text as="p" xstyle={styles.status} role="alert"><i className="fa-solid fa-circle-exclamation" aria-hidden="true" /> {error}</Text> : null}
                        <Stack direction="horizontal" xstyle={styles.actions}>
                            <Button type="button" variant="secondary" size="sm" label={translate('Cancel')} className="menu_button" xstyle={styles.action} isDisabled={busy} onClick={close}>{translate('Cancel')}</Button>
                            <Button
                                type="button"
                                variant="primary"
                                size="sm"
                                label={confirmLabel}
                                className="menu_button"
                                xstyle={[styles.action, styles.confirmAction]}
                                isDisabled={busy || !greetings.canSelect || previewGreeting === null}
                                onClick={() => void confirmSelection()}
                            >
                                {confirmLabel}
                            </Button>
                        </Stack>
                    </Stack>
                </dialog>
            ) : null}
        </Stack>
    );
}
