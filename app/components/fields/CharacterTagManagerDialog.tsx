import { Button, IconButton, Stack, Text } from '@astryxdesign/core';
import { useMemo, useState } from 'react';
import { HotkeysProvider, useHotkey } from '@tanstack/react-hotkeys';
import * as stylex from '@stylexjs/stylex';
import { createPortal } from 'react-dom';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
import { authoringStyles } from '@/styles/workspace-panels.styles.js';

type CharacterTagManagerDialogProps = {
    values: string[];
    onChange: (values: string[]) => void;
    onClose: () => void;
};

export function CharacterTagManagerDialog(props: CharacterTagManagerDialogProps) {
    return (
        <HotkeysProvider scope="tag-manager-dialog" exclusive>
            <CharacterTagManagerDialogBody {...props} />
        </HotkeysProvider>
    );
}

function CharacterTagManagerDialogBody({
    values,
    onChange,
    onClose,
}: CharacterTagManagerDialogProps) {
    useHotkey('Escape', onClose, { ignoreInputs: false });
    useTranslated('');
    const [query, setQuery] = useState('');
    const [pending, setPending] = useState('');
    const [selected, setSelected] = useState<ReadonlySet<number>>(() => new Set());
    const filteredValues = useMemo(() => {
        const normalizedQuery = query.trim().toLocaleLowerCase();
        return values
            .map((value, index) => ({ value, index }))
            .filter(({ value }) => !normalizedQuery || value.toLocaleLowerCase().includes(normalizedQuery));
    }, [query, values]);

    const addTag = () => {
        const pendingValues = pending.split(',').map(value => value.trim()).filter(Boolean);
        const nextValues = pendingValues.filter((value, index) => (
            pendingValues.indexOf(value) === index && !values.includes(value)
        ));
        if (nextValues.length === 0) {
            return;
        }
        onChange([...values, ...nextValues]);
        setPending('');
    };

    const toggleSelected = (index: number, checked: boolean) => {
        setSelected(current => {
            const next = new Set(current);
            if (checked) {
                next.add(index);
            } else {
                next.delete(index);
            }
            return next;
        });
    };

    const removeSelected = () => {
        onChange(values.filter((_, index) => !selected.has(index)));
        setSelected(new Set());
    };

    return createPortal(
        <Stack
            {...stylex.props(authoringStyles.modalOverlay, authoringStyles.tagManagerOverlay)}
            role="presentation"
            onMouseDown={event => {
                if (event.target === event.currentTarget) {
                    onClose();
                }
            }}
        >
            <dialog open aria-modal="true" aria-label={translate('Tags')} {...stylex.props(authoringStyles.modalCard, authoringStyles.tagManagerModal)}>
                <Stack {...stylex.props(authoringStyles.modalHead)}>
                    <Text as="span" {...stylex.props(authoringStyles.modalTitle)}>{translate('Tags')}</Text>
                    <Text as="span" {...stylex.props(authoringStyles.fieldMeta)}>{translate('${0} tags').replace('${0}', String(values.length))}</Text>
                    <IconButton
                        variant="ghost"
                        size="sm"
                        {...stylex.props(authoringStyles.iconAction)}
                        tooltip={translate('Close')}
                        label={translate('Close')}
                        onClick={onClose}
                        icon={<i className="fa-solid fa-xmark" aria-hidden="true" />}
                    />
                </Stack>
                <input
                    type="search"
                    className="text_pole"
                    autoFocus
                    value={query}
                    placeholder={translate('Search tags')}
                    aria-label={translate('Search tags')}
                    {...stylex.props(authoringStyles.control, authoringStyles.tagManagerInput, authoringStyles.tagManagerSearch)}
                    onChange={event => setQuery(event.target.value)}
                />
                <form
                    {...stylex.props(authoringStyles.tagManagerAddRow)}
                    onSubmit={event => {
                        event.preventDefault();
                        addTag();
                    }}
                >
                    <input
                        type="text"
                        className="text_pole"
                        value={pending}
                        placeholder={translate('Add tag')}
                        aria-label={translate('Add tag')}
                        {...stylex.props(authoringStyles.control, authoringStyles.tagManagerInput, authoringStyles.fieldInput)}
                        onChange={event => setPending(event.target.value)}
                    />
                    <Button
                        type="submit"
                        variant="ghost"
                        size="sm"
                        className={`menu_button ${stylex.props(authoringStyles.tagManagerAction, authoringStyles.tagManagerAddAction).className ?? ''}`}
                        isDisabled={!pending.trim() || values.includes(pending.trim())}
                        icon={<i className="fa-solid fa-plus" aria-hidden="true" />}
                        label={translate('Add')}
                    />
                </form>
                <Stack {...stylex.props(authoringStyles.tagManagerList)}>
                    {filteredValues.length > 0 ? filteredValues.map(({ value, index }) => (
                        <Stack key={index} {...stylex.props(authoringStyles.tagManagerRow)}>
                            <label {...stylex.props(authoringStyles.tagManagerChoice)}>
                                <input
                                    type="checkbox"
                                    checked={selected.has(index)}
                                    aria-label={value}
                                    {...stylex.props(authoringStyles.tagManagerCheckbox)}
                                    onChange={event => toggleSelected(index, event.target.checked)}
                                />
                                <span title={value}>{value}</span>
                            </label>
                            <IconButton
                                variant="ghost"
                                size="sm"
                                {...stylex.props(authoringStyles.iconAction)}
                                tooltip={translate('Remove tag ${0}').replace('${0}', value)}
                                label={translate('Remove tag ${0}').replace('${0}', value)}
                                onClick={() => {
                                    onChange(values.filter((_, valueIndex) => valueIndex !== index));
                                    setSelected(new Set());
                                }}
                                icon={<i className="fa-solid fa-xmark" aria-hidden="true" />}
                            />
                        </Stack>
                    )) : (
                        <Stack {...stylex.props(authoringStyles.tagManagerEmpty)}>{translate(values.length ? 'No matching tags' : 'No tags')}</Stack>
                    )}
                </Stack>
                <Stack {...stylex.props(authoringStyles.tagManagerFooter)}>
                    <Button
                        variant="ghost"
                        size="sm"
                        className={`menu_button ${stylex.props(authoringStyles.tagManagerAction).className ?? ''}`}
                        isDisabled={selected.size === 0}
                        onClick={removeSelected}
                        icon={<i className="fa-solid fa-trash" aria-hidden="true" />}
                        label={`${translate('Remove selected')}${selected.size > 0 ? ` (${selected.size})` : ''}`}
                    />
                </Stack>
            </dialog>
        </Stack>,
        document.body,
    );
}
