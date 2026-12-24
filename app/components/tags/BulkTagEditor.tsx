import { Heading } from '@astryxdesign/core';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useHotkey } from '@tanstack/react-hotkeys';
import * as stylex from '@stylexjs/stylex';
import { ContractButton } from '../contract/ContractButton';
import { t, translate, useTranslated } from '../../lib/i18n/index.ts';
import { characterOverlayStyles, tagStyles } from '@/styles/character-contract.styles';
import type { BulkTagEditorRuntime } from './types';
import { BulkTagEditorAvatars, BulkTagEditorInput, BulkTagEditorTagList, type BulkSuggestion } from './BulkTagEditorParts';

type ToastrLike = {
    error?(message: string): void;
};

function reportFailure(action: string, error: unknown) {
    console.error(`[BulkTagEditor] ${action} failed`, error);
    const toastr = (globalThis as { emberDeskNotifications?: ToastrLike }).emberDeskNotifications;
    toastr?.error?.(translate('Tag operation failed.'));
}

export interface BulkTagEditorProps {
    runtime: BulkTagEditorRuntime;
    avatars?: Array<{ id: string; name: string; url: string; isFav: boolean }>;
    /** Provided by the host that owns the popup shell. */
    onClose?: () => void;
    onOpenTagManager?: () => void;
}

const normalizeName = (value: string) => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
type Suggestion = BulkSuggestion;

/**
 * Bulk tag popup content bound to a set of already-captured characters.
 * React owns markup/input; the runtime owns the tag map and persistence.
 */
export function BulkTagEditor({ runtime, avatars = [], onClose, onOpenTagManager }: BulkTagEditorProps) {
    useHotkey('Escape', () => {
        if (!document.querySelector('dialog[open]')) {
            onClose?.();
        }
    }, { enabled: Boolean(onClose), ignoreInputs: false });
    useTranslated('');
    const snapshot = useSyncExternalStore(runtime.subscribe, runtime.getSnapshot, runtime.getSnapshot);
    const { commands } = runtime;
    const [query, setQuery] = useState('');
    const [showSuggestions, setShowSuggestions] = useState(false);
    const [activeIndex, setActiveIndex] = useState(-1);
    const [busy, setBusy] = useState<string | null>(null);
    const inputRef = useRef<HTMLInputElement | null>(null);

    useEffect(() => {
        inputRef.current?.focus();
    }, []);

    const run = useCallback(async (key: string, action: () => Promise<void>) => {
        setBusy(key);
        try {
            await action();
        } catch (error) {
            reportFailure(key, error);
        } finally {
            setBusy(current => (current === key ? null : current));
        }
    }, []);

    const suggestions = useMemo(() => {
        const selectedIds = new Set(snapshot.selectedTags.map(tag => tag.id));
        const name = query.trim();
        const matches = snapshot.availableTags.filter(tag => !selectedIds.has(tag.id) && normalizeName(tag.name).includes(normalizeName(name)));
        const exact = snapshot.availableTags.some(tag => normalizeName(tag.name) === normalizeName(name));
        const choices: Suggestion[] = matches.map(tag => ({ type: 'existing', tag }));
        if (name && !exact) choices.unshift({ type: 'create', name });
        return choices;
    }, [query, snapshot.availableTags, snapshot.selectedTags]);

    const selectSuggestion = (suggestion: Suggestion) => {
        setQuery('');
        setActiveIndex(-1);
        setShowSuggestions(false);
        try {
            if (suggestion.type === 'existing') commands.addTag(suggestion.tag.id);
            else commands.createAndAddTag(suggestion.name);
        } catch (error) {
            reportFailure('add', error);
        }
    };

    const commitQuery = () => {
        const name = query.trim();
        if (!name) {
            return;
        }
        const exact = snapshot.availableTags.find(tag => normalizeName(tag.name) === normalizeName(name));
        const picked = activeIndex >= 0 ? suggestions[activeIndex] : undefined;
        selectSuggestion(picked ?? (exact ? { type: 'existing', tag: exact } : { type: 'create', name }));
    };

    const disabled = busy !== null;

    return (
        <div id="bulk_tag_popup_holder" className={stylex.props(characterOverlayStyles.bulkPopup).className}>
            <Heading level={3} id="bulk_tag_popup_title" className="marginBot5">
                {t`Modify tags of ${snapshot.characterCount} characters`}
            </Heading>
            <small className="bulk_tags_desc m-b-1">
                {translate('Add or remove the mutual tags of all selected characters. Import all or existing tags for all selected characters.')}
            </small>
            <BulkTagEditorAvatars avatars={avatars} />
            <br />
            <div
                id="bulk_tags_div"
                className="marginBot5"
                data-character-count={String(snapshot.characterCount)}
            >
                <div className={`tag_controls ${stylex.props(tagStyles.tagControls).className ?? ''}`}>
                    <BulkTagEditorInput
                        inputRef={inputRef}
                        query={query}
                        suggestions={suggestions}
                        activeIndex={activeIndex}
                        showSuggestions={showSuggestions}
                        setQuery={setQuery}
                        setActiveIndex={setActiveIndex}
                        setShowSuggestions={setShowSuggestions}
                        commitQuery={commitQuery}
                        selectSuggestion={selectSuggestion}
                    />
                    <ContractButton
                        className="tags_view menu_button"
                        label="View all tags"
                        title="View all tags"
                        iconOnly
                        nativeTitle
                        icon={<i className="fa-solid fa-tags" aria-hidden="true" />}
                        onClick={event => {
                            // Legacy document delegate for .tags_view would
                            // reopen the manager; the host owns that call now.
                            event.stopPropagation();
                            onOpenTagManager?.();
                        }}
                    />
                </div>
                <BulkTagEditorTagList tags={snapshot.selectedTags} removeTag={id => commands.removeTag(id)} />
            </div>
            <div id="dialogue_popup_controls" className="m-t-1">
                <ContractButton
                    id="bulk_tag_popup_reset"
                    xstyle={characterOverlayStyles.bulkDanger}
                    className="menu_button"
                    label="Remove all"
                    title="Remove all tags from the selected characters"
                    nativeTitle
                    disabled={disabled}
                    icon={<i className="fa-solid fa-trash-can margin-right-10px" aria-hidden="true" />}
                    onClick={() => void run('reset', () => commands.resetTags())}
                />
                <ContractButton
                    id="bulk_tag_popup_remove_mutual"
                    xstyle={characterOverlayStyles.bulkDanger}
                    className="menu_button"
                    label="Remove mutual"
                    title="Remove all mutual tags from the selected characters"
                    nativeTitle
                    disabled={disabled}
                    icon={<i className="fa-solid fa-trash-can margin-right-10px" aria-hidden="true" />}
                    onClick={() => void run('removeMutual', () => commands.removeMutualTags())}
                />
                <ContractButton
                    id="bulk_tag_popup_import_all_tags"
                    className="menu_button"
                    label="Import All"
                    title="Import all tags from selected characters"
                    nativeTitle
                    disabled={disabled}
                    onClick={() => void run('importAll', () => commands.importAllTags())}
                />
                <ContractButton
                    id="bulk_tag_popup_import_existing_tags"
                    className="menu_button"
                    label="Import Existing"
                    title="Import existing tags from selected characters"
                    nativeTitle
                    disabled={disabled}
                    onClick={() => void run('importExisting', () => commands.importExistingTags())}
                />
                <ContractButton
                    id="bulk_tag_popup_cancel"
                    className="menu_button"
                    label="Close"
                    onClick={onClose}
                />
            </div>
        </div>
    );
}
