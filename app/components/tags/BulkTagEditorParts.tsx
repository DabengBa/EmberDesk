import { Button, IconButton, Stack, Text, TextInput } from '@astryxdesign/core';
import type { RefObject } from 'react';
import * as stylex from '@stylexjs/stylex';
import { translate } from '../../lib/i18n/index.ts';
import { tagStyles, characterListStyles, characterOverlayStyles } from '@/styles/character-contract.styles';
import { tagSurfaceStyles as s } from '@/styles/tags.styles';
import { AppIcon } from '@/components/icons/AppIcon';
import type { TagView } from './types';

export type BulkSuggestion = { type: 'create'; name: string } | { type: 'existing'; tag: TagView };

export interface BulkTagEditorAvatarsProps {
    avatars: Array<{ id: string; name: string; url: string; isFav: boolean }>;
}

/** Selected character avatars shown above the bulk tag editor. */
export function BulkTagEditorAvatars({ avatars }: BulkTagEditorAvatarsProps) {
    return (
        <Stack
            id="bulk_tags_avatars_block"
            direction="horizontal"
            className={`avatars_inline avatars_inline_small tags tags_inline ${stylex.props(tagStyles.tags, tagStyles.tagsInline, characterOverlayStyles.bulkAvatars, characterListStyles.inlineAvatarStrip, characterListStyles.inlineAvatarSmall, characterListStyles.bogusFolderAvatarBlock).className ?? ''}`}
        >
            {avatars.map(avatar => (
                <Stack
                    key={avatar.id}
                    direction="horizontal"
                    className={`avatar inline_avatar flex alignitemscenter textAlignCenter${avatar.isFav ? ' is_fav' : ''}`}
                    xstyle={characterListStyles.inlineAvatar}
                    {...{ title: avatar.name }}
                >
                    <img {...stylex.props(characterListStyles.inlineAvatarImage)} src={avatar.url} alt={avatar.name} loading="lazy" decoding="async" />
                </Stack>
            ))}
        </Stack>
    );
}

export interface BulkTagEditorInputProps {
    inputRef: RefObject<HTMLInputElement | null>;
    query: string;
    suggestions: BulkSuggestion[];
    activeIndex: number;
    showSuggestions: boolean;
    setQuery: (value: string) => void;
    setActiveIndex: (value: number | ((current: number) => number)) => void;
    setShowSuggestions: (value: boolean) => void;
    commitQuery: () => void;
    selectSuggestion: (suggestion: BulkSuggestion) => void;
}

/** Search/create input with its suggestion dropdown and keyboard handling. */
export function BulkTagEditorInput({ inputRef, query, suggestions, activeIndex, showSuggestions, setQuery, setActiveIndex, setShowSuggestions, commitQuery, selectSuggestion }: BulkTagEditorInputProps) {
    const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'ArrowDown') {
            event.preventDefault();
            setShowSuggestions(true);
            setActiveIndex(current => Math.min(current + 1, suggestions.length - 1));
        } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            setActiveIndex(current => Math.max(current - 1, -1));
        } else if (event.key === 'Enter') {
            event.preventDefault();
            commitQuery();
        } else if (event.key === 'Escape') {
            if (query || showSuggestions) {
                event.preventDefault();
                event.stopPropagation();
                setQuery('');
                setActiveIndex(-1);
                setShowSuggestions(false);
            }
        }
    };
    return (
        <Stack xstyle={s.suggestionAnchor}>
            <TextInput
                ref={inputRef}
                id="bulkTagInput"
                size="sm"
                label={translate('Search / Create tags')}
                isLabelHidden
                controlClassName="text_pole tag_input wide100p margin0"
                placeholder={translate('Search / Create tags')}
                aria-controls={showSuggestions && suggestions.length ? 'bulkTagSuggestions' : undefined}
                autoComplete="off"
                type="search"
                value={query}
                onInput={event => event.stopPropagation()}
                onChange={next => { setQuery(next.slice(0, 25)); setActiveIndex(-1); setShowSuggestions(true); }}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => setShowSuggestions(false)}
                onKeyDown={onKeyDown}
            />
            {showSuggestions && suggestions.length > 0 && (
                <BulkTagEditorSuggestions suggestions={suggestions} activeIndex={activeIndex} query={query} inputRef={inputRef} selectSuggestion={selectSuggestion} />
            )}
        </Stack>
    );
}

const suggestionId = (suggestion: BulkSuggestion): string =>
    suggestion.type === 'create' ? 'bulkTagSuggestion-create' : `bulkTagSuggestion-${suggestion.tag.id}`;

interface BulkTagEditorSuggestionsProps {
    suggestions: BulkSuggestion[];
    activeIndex: number;
    query: string;
    inputRef: RefObject<HTMLInputElement | null>;
    selectSuggestion: (suggestion: BulkSuggestion) => void;
}

function BulkTagEditorSuggestions({ suggestions, activeIndex, query, inputRef, selectSuggestion }: BulkTagEditorSuggestionsProps) {
    return (
        <Stack id="bulkTagSuggestions" xstyle={s.suggestionList}>
            <output {...stylex.props(s.activeSuggestion)}>
                {suggestions[activeIndex]?.type === 'existing' ? suggestions[activeIndex].tag.name : activeIndex >= 0 ? `${translate('Create')}: ${query}` : ''}
            </output>
            {suggestions.map((suggestion, index) => {
                const label = suggestion.type === 'create' ? `${translate('Create')}: ${suggestion.name}` : suggestion.tag.name;
                return (
                <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    label={label}
                    key={suggestionId(suggestion)}
                    id={suggestionId(suggestion)}
                    tabIndex={-1}
                    onMouseDown={event => event.preventDefault()}
                    aria-current={index === activeIndex ? 'true' : undefined}
                    {...stylex.props(s.suggestionItem, index === activeIndex && s.suggestionActive)}
                    onClick={event => {
                        event.preventDefault();
                        event.stopPropagation();
                        selectSuggestion(suggestion);
                        inputRef.current?.focus();
                    }}
                />
                );
            })}
        </Stack>
    );
}

export interface BulkTagEditorTagListProps {
    tags: TagView[];
    removeTag: (id: string) => void;
}

export function BulkTagEditorTagList({ tags, removeTag }: BulkTagEditorTagListProps) {
    return (
        <Stack id="bulkTagList" direction="horizontal" className="m-t-1 tags" xstyle={tagStyles.tags}>
            {tags.map(tag => (
                <Stack key={tag.id} direction="horizontal" className="tag" xstyle={[tagStyles.tag, tagStyles.tagSelected, s.tagColors(tag.color || null, tag.color2 || null)]} id={tag.id}>
                    <Text as="span" className="tag_name" xstyle={tagStyles.tagName}>{tag.name}</Text>
                    <IconButton type="button" variant="ghost" size="sm" className={`tag_remove ${stylex.props(s.focusable).className ?? ''}`} tabIndex={0} tooltip={translate('Remove tag')} label={`${translate('Remove tag')}: ${tag.name}`} icon={<AppIcon name="circle-xmark" size="sm" />} onClick={event => { event.stopPropagation(); removeTag(tag.id); }} />
                </Stack>
            ))}
        </Stack>
    );
}
