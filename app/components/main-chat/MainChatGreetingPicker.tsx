import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import * as stylex from '@stylexjs/stylex';

import type { MainChatCommands } from '../../compat/workspace-commands';
import { translate, useTranslated } from '../../compat/i18n.js';
import type { MainChatGreetingsSnapshot } from '../../stores/chat-store';
import { getAdjacentGreetingIndex } from '../../../public/scripts/main-chat-greetings.js';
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
    const sessionRef = useRef(greetings.chatId);
    sessionRef.current = greetings.chatId;
    const searchId = useId();
    const [open, setOpen] = useState(false);
    const [search, setSearch] = useState('');
    const [previewIndex, setPreviewIndex] = useState<number | null>(greetings.selectedIndex);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    const greetingSessionId = greetings.chatId;
    const selectedGreeting = greetings.options.find(option => option.index === greetings.selectedIndex) ?? null;
    const greetingLabel = (index: number) => translate('Greeting ${0}')
        .replace('${0}', String(greetings.options.findIndex(option => option.index === index) + 1));

    const filteredGreetings = useMemo(() => {
        const query = search.trim().toLocaleLowerCase();
        if (!query) return greetings.options;
        return greetings.options.filter(option => (
            `${greetingLabel(option.index)} ${option.text}`.toLocaleLowerCase().includes(query)
        ));
    }, [greetings.options, search]);
    const previewGreeting = filteredGreetings.find(option => option.index === previewIndex)
        ?? filteredGreetings[0]
        ?? null;

    const close = useCallback(() => {
        if (busy) return;
        setOpen(false);
    }, [busy]);

    useEffect(() => {
        operationRef.current++;
        setOpen(false);
        setSearch('');
        setPreviewIndex(greetings.selectedIndex);
        setBusy(false);
        setError('');
    }, [greetingSessionId]);

    useEffect(() => {
        // A same-chat reload can temporarily clear the greeting identity. It
        // is not a selection and must not dismiss an open preview.
        if (busy || open || greetings.selectedIndex === null) return;
        setPreviewIndex(greetings.selectedIndex);
    }, [greetings.selectedIndex]);

    useEffect(() => {
        if (!open) return;
        const dialog = dialogRef.current;
        if (!dialog) return;
        dialog.showModal();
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
        const session = greetingSessionId;
        setBusy(true);
        setError('');
        try {
            const selected = await commands?.selectGreeting(index, greetings.characterId, greetings.chatId);
            if (operation !== operationRef.current || session !== sessionRef.current) return;
            if (selected === true) {
                setOpen(false);
                return;
            }
            setError(translate('Could not use that greeting. The chat state may have changed; try again.'));
        } catch {
            if (operation === operationRef.current && session === sessionRef.current) {
                setError(translate('Could not use that greeting. Check the connection and try again.'));
            }
        } finally {
            if (operation === operationRef.current && session === sessionRef.current) setBusy(false);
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

    return (
        <section data-testid="main-chat-greeting-picker">
            <div {...stylex.props(styles.controls)}>
                <button
                    type="button"
                    className={`menu_button ${stylex.props(styles.arrow, (busy || !greetings.canSelect) && styles.arrowDisabled).className ?? ''}`}
                    aria-label={translate('Previous greeting')}
                    aria-disabled={busy || !greetings.canSelect}
                    onPointerDown={markUserInteraction}
                    onClick={() => switchGreeting(-1)}
                >
                    <i className="fa-solid fa-chevron-left" aria-hidden="true" />
                </button>
                <span {...stylex.props(styles.count)} aria-live="polite">
                    {selectedGreeting ? greetings.options.indexOf(selectedGreeting) + 1 : '—'} / {greetings.options.length}
                </span>
                <button
                    type="button"
                    className={`menu_button ${stylex.props(styles.arrow, (busy || !greetings.canSelect) && styles.arrowDisabled).className ?? ''}`}
                    aria-label={translate('Next greeting')}
                    aria-disabled={busy || !greetings.canSelect}
                    onPointerDown={markUserInteraction}
                    onClick={() => switchGreeting(1)}
                >
                    <i className="fa-solid fa-chevron-right" aria-hidden="true" />
                </button>
                <button
                    ref={triggerRef}
                    data-greeting-picker-trigger=""
                    type="button"
                    className={`menu_button ${stylex.props(styles.arrow, (busy || !greetings.canSelect) && styles.arrowDisabled).className ?? ''}`}
                    aria-haspopup="dialog"
                    aria-expanded={open}
                    aria-label={translate('Select greeting')}
                    aria-keyshortcuts="ArrowLeft ArrowRight"
                    aria-disabled={busy || !greetings.canSelect}
                    onPointerDown={markUserInteraction}
                    onClick={openPicker}
                    onKeyDown={event => {
                        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                        event.preventDefault();
                        markUserInteraction();
                        switchGreeting(event.key === 'ArrowLeft' ? -1 : 1);
                    }}
                >
                    <i className="fa-solid fa-chevron-down" aria-hidden="true" />
                </button>
            </div>
            {open ? (
                <dialog
                    ref={dialogRef}
                    aria-labelledby={`${searchId}-title`}
                    {...stylex.props(styles.overlay)}
                    onCancel={event => {
                        event.preventDefault();
                        close();
                    }}
                    onClick={event => {
                        if (event.target === event.currentTarget) close();
                    }}
                >
                    <div {...stylex.props(styles.panel)}>
                        <div {...stylex.props(styles.header)}>
                            <h2 id={`${searchId}-title`} {...stylex.props(styles.title)}>{translate('Select greeting')}</h2>
                            <button type="button" className={`menu_button ${stylex.props(styles.closeButton).className ?? ''}`} aria-label={translate('Cancel and close')} disabled={busy} onClick={close}>
                                <i className="fa-solid fa-xmark" aria-hidden="true" />
                            </button>
                        </div>
                        <label htmlFor={searchId} className="sr-only">{translate('Search greetings')}</label>
                        <input
                            id={searchId}
                            type="search"
                            autoFocus
                            {...stylex.props(styles.search)}
                            placeholder={translate('Search greetings')}
                            value={search}
                            disabled={busy}
                            onChange={event => setSearch(event.target.value)}
                        />
                        <div {...stylex.props(styles.content)}>
                            <div {...stylex.props(styles.options)} aria-label={translate('Greeting list')}>
                                {filteredGreetings.map(option => {
                                    const active = option.index === previewGreeting?.index;
                                    return (
                                        <button
                                            key={option.index}
                                            type="button"
                                            {...stylex.props(styles.option, active && styles.optionActive)}
                                            aria-pressed={active}
                                            disabled={busy}
                                            onClick={() => {
                                                setPreviewIndex(option.index);
                                                setError('');
                                            }}
                                        >
                                            <span {...stylex.props(styles.optionTitle)}>
                                                {greetingLabel(option.index)}
                                                {option.index === greetings.selectedIndex ? <span {...stylex.props(styles.current)}>{translate('In use')}</span> : null}
                                            </span>
                                            <span {...stylex.props(styles.optionPreview)}>{greetingSummary(option.text, search)}</span>
                                        </button>
                                    );
                                })}
                                {filteredGreetings.length === 0 ? <p {...stylex.props(styles.empty)} role="status">{translate('No matching greetings found.')}</p> : null}
                            </div>
                            <article {...stylex.props(styles.preview)} aria-live="polite">
                                <h3 {...stylex.props(styles.previewTitle)}>{previewGreeting
                    ? translate('Preview · ${0}').replace('${0}', greetingLabel(previewGreeting.index))
                    : translate('No greeting to preview')}</h3>
                                <p {...stylex.props(styles.previewText)}>{previewGreeting?.text ?? translate('Change or clear the search to see more.')}</p>
                            </article>
                        </div>
                        {error ? <p {...stylex.props(styles.status)} role="alert"><i className="fa-solid fa-circle-exclamation" aria-hidden="true" /> {error}</p> : null}
                        <div {...stylex.props(styles.actions)}>
                            <button type="button" className={`menu_button ${stylex.props(styles.action).className ?? ''}`} disabled={busy} onClick={close}>{translate('Cancel')}</button>
                            <button
                                type="button"
                                className={`menu_button ${stylex.props(styles.action, styles.confirmAction).className ?? ''}`}
                                disabled={busy || !greetings.canSelect || previewGreeting === null}
                                onClick={() => void confirmSelection()}
                            >
                                {busy
                        ? translate('Applying…')
                        : previewGreeting
                            ? translate('Use ${0}').replace('${0}', greetingLabel(previewGreeting.index))
                            : translate('Use this greeting')}
                            </button>
                        </div>
                    </div>
                </dialog>
            ) : null}
        </section>
    );
}
