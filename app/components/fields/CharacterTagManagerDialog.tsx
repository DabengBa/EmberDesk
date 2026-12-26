import { Button, CheckboxInput, Dialog, IconButton, Stack, Text, TextInput } from '@astryxdesign/core';
import { useMemo, useState } from 'react';
import { HotkeysProvider, useHotkey } from '@tanstack/react-hotkeys';
import * as stylex from '@stylexjs/stylex';
import { createPortal } from 'react-dom';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
import { authoringStyles } from '@/styles/workspace-panels.styles.js';
import { AppIcon } from '@/components/icons/AppIcon';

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
            <Dialog isOpen isInline onOpenChange={open => { if (!open) onClose(); }} aria-label={translate('Tags')} padding={0} {...stylex.props(authoringStyles.modalCard, authoringStyles.tagManagerModal)}>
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
                        icon={<AppIcon name="xmark" />}
                    />
                </Stack>
                <TextInput
                    type="search"
                    size="sm"
                    width="100%"
                    hasAutoFocus
                    label={translate('Search tags')}
                    isLabelHidden
                    value={query}
                    placeholder={translate('Search tags')}
                    controlClassName={`text_pole ${stylex.props(authoringStyles.control, authoringStyles.tagManagerInput, authoringStyles.tagManagerSearch).className ?? ''}`.trim()}
                    onChange={setQuery}
                />
                <form
                    {...stylex.props(authoringStyles.tagManagerAddRow)}
                    onSubmit={event => {
                        event.preventDefault();
                        addTag();
                    }}
                >
                    <TextInput
                        type="text"
                        size="sm"
                        width="100%"
                        label={translate('Add tag')}
                        isLabelHidden
                        value={pending}
                        placeholder={translate('Add tag')}
                        controlClassName={`text_pole ${stylex.props(authoringStyles.control, authoringStyles.tagManagerInput, authoringStyles.fieldInput).className ?? ''}`.trim()}
                        onChange={setPending}
                    />
                    <Button
                        type="submit"
                        variant="ghost"
                        size="sm"
                        className={`menu_button ${stylex.props(authoringStyles.tagManagerAction, authoringStyles.tagManagerAddAction).className ?? ''}`}
                        isDisabled={!pending.trim() || values.includes(pending.trim())}
                        icon={<AppIcon name="plus" />}
                        label={translate('Add')}
                    />
                </form>
                <Stack {...stylex.props(authoringStyles.tagManagerList)}>
                    {filteredValues.length > 0 ? filteredValues.map(({ value, index }) => (
                        <Stack key={index} {...stylex.props(authoringStyles.tagManagerRow)}>
                            <Stack direction="horizontal" {...stylex.props(authoringStyles.tagManagerChoice)}>
                                <CheckboxInput
                                    size="sm"
                                    value={selected.has(index)}
                                    label={value}
                                    onChange={checked => toggleSelected(index, checked)}
                                />
                            </Stack>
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
                                icon={<AppIcon name="xmark" />}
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
                        icon={<AppIcon name="trash" />}
                        label={`${translate('Remove selected')}${selected.size > 0 ? ` (${selected.size})` : ''}`}
                    />
                </Stack>
            </Dialog>
        </Stack>,
        document.body,
    );
}
