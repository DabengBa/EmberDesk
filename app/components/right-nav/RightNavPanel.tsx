import { Heading, Link, Stack, Text } from '@astryxdesign/core';
import { useLayoutEffect, useRef, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { ContractButton } from '../contract/ContractButton';
import { ContractIconButton } from '../contract/ContractIconButton';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
import { useInlineDrawer } from '../../lib/workspace-drawer-service';
import { characterEditorStyles, characterShellStyles, characterListStyles } from '@/styles/character-contract.styles';
import { mobileShellStyles, panelHeaderStyles } from '@/styles/workspace-panels.styles';

const authoringOwnerStyles = stylex.create({
characterButton: {
        '@media screen and (max-width: 1000px)': { fontSize: 'var(--topBarIconSize)' },
        ':is(#right-nav-panel:has(#rm_characters_block:not([style*="display: none"])) button)': { display: 'none' },
    },
    addAvatar: {
        border: 'var(--avatar-base-border-radius) solid var(--SmartThemeBodyColor)',
        margin: 'var(--avatar-base-border-radius)',
        cursor: 'pointer',
        transition: 'filter var(--animation-duration) ease-in-out',
        ':hover': { filter: 'drop-shadow(0px 0px 5px var(--SmartThemeQuoteColor))' },
    },
    avatarBase: {
        width: 'var(--avatar-base-width)',
        height: 'var(--avatar-base-height)',
        borderRadius: 'var(--avatar-base-border-radius-round)',
        borderStyle: 'none',
        flex: 1,
        transition: 'var(--animation-duration-2x)',
    },
    avatarImage: {
        width: 'var(--avatar-base-width)',
        height: 'var(--avatar-base-height)',
        objectFit: 'cover',
        objectPosition: 'center center',
        backgroundColor: 'var(--SmartThemeBlurTintColor)',
        borderRadius: 'var(--avatar-base-border-radius-round)',
        border: '1px solid var(--SmartThemeBorderColor)',
        boxShadow: '0 0 5px var(--black50a)',
    },
    resultInfo: {
        fontSize: 'calc(var(--mainFontSize) * 0.9)',
        display: 'flex',
        alignItems: 'center',
        gap: '6px',
        padding: '1px 3px',
        '@media screen and (max-width: 1000px)': { fontSize: 'calc(var(--mainFontSize) - .1rem)' },
    },
    resultInfoText: {
        display: 'flex',
        flexDirection: 'column',
        lineHeight: 0.9,
        textAlign: 'right',
    },
    resultInfoButtons: {
        ':is(#result_info) :is(.right_menu_button)': {
            padding: '4px',
        },
    },
    tagInput: {
        height: '26px',
        marginBottom: 0,
    },
    /* The declarative authoring panel is the sole editor; let the drawer body scroll it. */
    hiddenLegacyForm: {
        display: 'none',
    },
    hiddenByAttr: {
        ':is([hidden])': {
            display: 'none',
        },
    },
    createBlockWithDeclarativeAuthoring: {
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        minHeight: 0,
        overflowY: 'visible',
        maxHeight: 'none',
    },

    authoringPanelDrawerScroll: {
        ':is(#right-nav-panel.openDrawer:has([data-react-authoring-owner]))': {
            '@media screen and (max-width: 800px)': {
                background:
                    'linear-gradient(color-mix(in srgb, var(--SmartThemeBlurTintColor) 92%, transparent), color-mix(in srgb, var(--SmartThemeBlurTintColor) 92%, transparent)), color-mix(in srgb, black 92%, var(--SmartThemeBodyColor) 8%)',
            },
        },
    },

});

import { WorkspaceCharacterAuthoringPanel } from '../workspace/WorkspaceCharacterAuthoringPanel';
import { WorkspaceCharacterLibraryPanel } from '../workspace/WorkspaceCharacterLibraryPanel';
import { WorkspaceCharacterExternalImportDialog } from '../workspace/WorkspaceCharacterExternalImportDialog';
/**
 * Right navigation panel markup (React-owned inside #right-nav-panel).
 * Contains the character create/edit form (#form_create), the import form,
 * and the character list chrome. Behavior stays legacy: script.js binds
 * #form_create submit + toolbar buttons, tags.js owns .rm_tag_filter and
 * #tagInput/#tagList, bulk-edit owns the bulk controls, and the character
 * list itself is rendered dynamically into #rm_print_characters_block.
 */
export function RightNavPanel({ onNavigate, onFieldInput, onToggleFavorite, importSelectedCharacterFiles, replaceCharacterFromFile, onExport }: {
    onFieldInput?: (id: string, value: string) => void;
    onToggleFavorite?: () => void;
    onNavigate: (action: 'characters' | 'back' | 'create' | 'current') => void;
    importSelectedCharacterFiles?: (files: File[]) => Promise<void>;
    replaceCharacterFromFile?: (file?: File) => Promise<void>;
    onExport?: (trigger: HTMLElement) => void;
}) {
    const notes = useInlineDrawer();
    const [detailActionsHost, setDetailActionsHost] = useState<HTMLElement | null>(null);
    const shell = stylex.props(characterShellStyles.charactersBlock);
    const fixedTop = stylex.props(characterShellStyles.charListFixedTop);
    const tagControls = stylex.props(characterShellStyles.tagControls);
    const bogusDrilldown = stylex.props(characterShellStyles.bogusDrilldown);

    const list = stylex.props(characterShellStyles.list);
    const temporaryStatus = stylex.props(characterShellStyles.temporaryChatStatus);

    const editorForm = stylex.props(characterEditorStyles.form);
    const editorIdentity = stylex.props(characterEditorStyles.identity);
    const editorName = stylex.props(characterEditorStyles.name);
    const editorNameInput = stylex.props(characterEditorStyles.nameInput);
    const editorNameMeta = stylex.props(characterEditorStyles.nameMeta);
    const editorMain = stylex.props(characterEditorStyles.main);
    const editorHero = stylex.props(characterEditorStyles.hero);
    const editorAvatar = stylex.props(characterEditorStyles.avatar);
    const editorAvatarImage = stylex.props(characterEditorStyles.avatarImage);
    const editorAvatarControls = stylex.props(characterEditorStyles.avatarControls);
    const editorPrimaryActions = stylex.props(characterEditorStyles.primaryActions);
    const editorPrimaryAction = stylex.props(characterEditorStyles.primaryAction);

    const editorActionIcons = stylex.props(characterEditorStyles.actionIcons);
    const editorActionIcon = stylex.props(characterEditorStyles.actionIcon);
    const editorMore = stylex.props(characterEditorStyles.moreMenu);
    const editorMoreSelect = stylex.props(characterEditorStyles.moreSelect);

    const editorTags = stylex.props(characterEditorStyles.tags);
    const editorHiddenActions = stylex.props(characterEditorStyles.hiddenActions);
    const editorEditAction = stylex.props(characterEditorStyles.editAction);

    const editorSection = stylex.props(characterEditorStyles.section);
    const editorSectionHeader = stylex.props(characterEditorStyles.sectionHeader);
    const editorTextarea = stylex.props(characterEditorStyles.sectionTextarea);
    const editorDescription = stylex.props(characterEditorStyles.description);
    const editorFirstMessage = stylex.props(characterEditorStyles.firstMessage);
    const editorTokenCounter = stylex.props(characterEditorStyles.tokenCounter);
    const editorNotes = stylex.props(characterEditorStyles.notes);
    const editorIconLabel = stylex.props(characterEditorStyles.iconLabel);
    const editorIconButton = stylex.props(characterEditorStyles.iconButton);
    const editorEmptyNotes = stylex.props(characterEditorStyles.emptyNotes);
    const createBlock = stylex.props(characterEditorStyles.createBlock);
    const avatarPanel = useRef<HTMLDivElement>(null);
    const avatarMotion = useRef<{ animation?: Animation; hidden: boolean; overflow: string }>({ hidden: false, overflow: '' });
    useLayoutEffect(() => () => { avatarMotion.current.animation?.cancel(); }, []);

    function toggleAvatarPanel() {
        const panel = avatarPanel.current;
        if (!panel) return;
        const hidden = avatarMotion.current.animation ? avatarMotion.current.hidden : getComputedStyle(panel).display === 'none';
        avatarMotion.current.hidden = !hidden;
        if (avatarMotion.current.animation) {
            avatarMotion.current.animation.cancel();
            avatarMotion.current.animation = undefined;
            panel.style.overflow = avatarMotion.current.overflow;
        }
        if (hidden) panel.style.display = '';
        if (hidden && getComputedStyle(panel).display === 'none') panel.style.display = 'block';
        avatarMotion.current.overflow = panel.style.overflow;
        if (!panel.animate || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
            panel.style.display = hidden ? panel.style.display : 'none';
            return;
        }
        panel.style.overflow = 'hidden';
        const height = `${panel.scrollHeight}px`;
        const animation = panel.animate(hidden ? [{ height: '0px' }, { height }] : [{ height }, { height: '0px' }], { duration: 400, easing: 'ease' });
        avatarMotion.current.animation = animation;
        animation.finished.then(() => {
            if (avatarMotion.current.animation !== animation) return;
            if (!hidden) panel.style.display = 'none';
            panel.style.overflow = avatarMotion.current.overflow;
            avatarMotion.current.animation = undefined;
        }).catch(() => {});
    }
    useTranslated('');
    return (
        <>

                {/* Keep this wrapper stable for the right navigation panel. */}
                <Stack id="rm_PinAndTabs" xstyle={characterShellStyles.pinAndTabs}>
                    <Stack id="right-nav-panel-tabs" direction="horizontal" className="workspace-panel-header" xstyle={[panelHeaderStyles.header, characterShellStyles.headerTabs]}>

                        <Stack direction="horizontal" className="workspace-panel-title" xstyle={[panelHeaderStyles.title, characterShellStyles.libraryTitle]}>
                            <Text as="span" className="workspace-panel-title-label">{translate('Character library')}</Text>
                            <button type="button" className="character-detail-back" onClick={() => onNavigate('characters')}>
                                <i className="fa-solid fa-arrow-left" aria-hidden="true" />
                                <Text as="span">{translate('Character library')}</Text>
                            </button>
                        </Stack>
                        <Stack id="rm_button_selected_ch" direction="horizontal" className={stylex.props(characterShellStyles.selectedCharacter).className}>
                            <Heading level={2} id="selected_character_heading" {...stylex.props(characterShellStyles.selectedCharacterHeading)}>
                                <Text as="span">{translate('Selected character')}</Text>
                            </Heading>
                            <Text as="span" id="temporary_chat_status" className={`temporary-chat-status ${temporaryStatus.className ?? ''}`} aria-live="polite" aria-hidden="true" hidden>{translate('Temporary chat')}</Text>
                            <button type="button" id="selected_character_action" aria-labelledby="rm_button_selected_ch" {...stylex.props(characterShellStyles.selectedCharacterAction)} onClick={() => onNavigate('current')} />
                        </Stack>
                        <Stack direction="horizontal" className="workspace-panel-actions" xstyle={panelHeaderStyles.actions}>
                            <Stack id="result_info" direction="horizontal" className={`flex-container ${stylex.props(authoringOwnerStyles.resultInfo, authoringOwnerStyles.resultInfoButtons).className ?? ''}`} style={{ display: 'none' }}>
                                <div id="result_info_text" className={stylex.props(authoringOwnerStyles.resultInfoText).className} title="Token counts may be inaccurate and provided just for reference." data-i18n="[title]Token counts may be inaccurate and provided just for reference.">
                                    <Stack direction="horizontal">
                                        <strong id="result_info_total_tokens" title="Total tokens" data-i18n="[title]Total tokens"><Text as="span">{translate('Calculating...')}</Text></strong>{'\u00a0'}<Text as="span">{translate('Tokens')}</Text>
                                    </Stack>
                                    <Stack direction="horizontal">
                                        <small title="Permanent tokens" data-i18n="[title]Permanent tokens">
                                            (<Stack as="span" direction="horizontal" id="result_info_permanent_tokens" />{'\u00a0'}<Text as="span">{translate('Permanent')}</Text>)
                                        </small>
                                    </Stack>
                                </div>
                                <Link id="chartokenwarning" className="right_menu_button fa-solid fa-triangle-exclamation" href="usage/core-concepts/characterdesign/#character-tokens" target="_blank" rel="noreferrer" aria-label="About Token 'Limits'" data-i18n="[title]About Token 'Limits';[aria-label]About Token 'Limits'">{''}</Link>
                                <ContractIconButton onClick={toggleAvatarPanel} id="hideCharPanelAvatarButton" className="right_menu_button" label="Toggle character info panel" nativeTitle title="Toggle character info panel" icon={<i className="fa-solid fa-eye" aria-hidden="true" />} />
                            </Stack>
                            <ContractIconButton id="rm_button_characters" tabIndex={0} className={`right_menu_button ${stylex.props(authoringOwnerStyles.characterButton).className}`} label="Characters" nativeTitle title="Select/Create Characters" icon={<i className="fa-solid fa-list-ul" aria-hidden="true" />} onClick={() => onNavigate('characters')} />
                        </Stack>
                        <Stack ref={setDetailActionsHost} direction="horizontal" className="character-detail-header-actions" />
                    </Stack>
                </Stack>
                {/* end right navigation panel wrapper */}

                <Stack className={`scrollableInner ${stylex.props(mobileShellStyles.scrollableInner, mobileShellStyles.sidePanel, authoringOwnerStyles.authoringPanelDrawerScroll).className ?? ''}`}>
                    <Stack {...{ name: 'Solo Char Create/Edit Panel' }} id="rm_ch_create_block" className={`right_menu flex-container flexFlowColumn character-detail-panel ${createBlock.className ?? ''}`} xstyle={authoringOwnerStyles.createBlockWithDeclarativeAuthoring} style={{ display: 'none' }}>
                        <WorkspaceCharacterAuthoringPanel detailActionsHost={detailActionsHost} />
                        <form id="form_create" method="post" encType="multipart/form-data" className={`${editorForm.className ?? ''} ${stylex.props(authoringOwnerStyles.hiddenLegacyForm).className ?? ''}`} onSubmit={(event) => event.preventDefault()}>
                            <Stack ref={avatarPanel} id="avatar-and-name-block" className={`character-detail-identity ${editorIdentity.className ?? ''}`}>
                                <Stack id="name_div" className={`character-detail-name ${editorName.className ?? ''}`}>
                                    <input id="character_name_pole" onInput={event => onFieldInput?.(event.currentTarget.id, event.currentTarget.value)} name="ch_name" className={`text_pole ${editorNameInput.className ?? ''}`} data-i18n="[placeholder]Name this character" placeholder="Name this character" defaultValue="" autoComplete="off" />
                                    <Stack direction="horizontal" className={`extension_token_counter character-detail-name-meta ${editorNameMeta.className ?? ''}`}>
                                        <Text as="span">{translate('Tokens:')}</Text> <Text as="span" data-token-counter="character_name_pole" data-token-permanent="true">counting...</Text>
                                    </Stack>
                                </Stack>
                                <Stack className={`flex-container flexFlowColumn expander flexNoGap character-detail-main ${editorMain.className ?? ''}`}>
                                    <Stack id="avatar_div" direction="horizontal" className={`avatar_div buttons_block alignitemsflexstart justifySpaceBetween flexnowrap character-detail-hero ${editorHero.className ?? ''}`}>
                                        <Stack id="avatar_div_div" direction="horizontal" className={`add_avatar avatar character-detail-avatar ${editorAvatar.className ?? ''}`} xstyle={[authoringOwnerStyles.addAvatar, authoringOwnerStyles.avatarBase]}>
                                            <img id="avatar_load_preview" className={`${stylex.props(authoringOwnerStyles.avatarImage).className ?? ''} ${editorAvatarImage.className ?? ''}`} src="img/ai4.png" alt="avatar" />
                                        </Stack>
                                        <Stack direction="horizontal" className={`flex-container ${editorAvatarControls.className ?? ''}`} id="avatar_controls">
                                            <Stack direction="horizontal" className={`form_create_bottom_buttons_block buttons_block character-detail-primary-actions ${editorPrimaryActions.className ?? ''}`}>
                                                <ContractIconButton id="rm_button_back" className={`menu_button ${editorPrimaryAction.className ?? ''}`} label="Back" icon={<i className="fa-solid fa-left-long" aria-hidden="true" />} onClick={() => onNavigate('back')} />
                                                {/* <ContractIconButton id="renameCharButton" className="menu_button" label="Rename Character" nativeTitle title="Rename Character" icon={<i className="fa-solid fa-user-pen" aria-hidden="true" />} /> */}
                                                <Stack direction="horizontal" className={`character-detail-action-icons ${editorActionIcons.className ?? ''}`}>
                                                    <ContractIconButton id="favorite_button" onClick={onToggleFavorite} className={`menu_button ${editorActionIcon.className ?? ''}`} label="Add to Favorites" nativeTitle title="Add to Favorites" icon={<i className="fa-solid fa-star" aria-hidden="true" />} />
                                                    <ContractIconButton id="world_button" className={`menu_button ${editorActionIcon.className ?? ''}`} label="Character Lore" nativeTitle title={"Character Lore\n\nClick to load\nShift/Alt-click or long-press to open 'Link to World Info' popup"} titleKey="world_button_title" icon={<i className="fa-solid fa-globe" aria-hidden="true" />} />
                                                    <button id="delete_button" type="button" className="menu_button fa-solid fa-skull red_button" title="Delete Character" aria-label="Delete Character" data-i18n="[title][aria-label]Delete Character"></button>
                                                </Stack>
                                                <input type="hidden" id="fav_checkbox" name="fav" />
                                                <label htmlFor="create_button" id="create_button_label" className="menu_button fa-solid fa-user-check" title="Create Character" data-i18n="[title]Create Character">
                                                    <Text as="span" className={`sr-only ${editorIconLabel.className ?? ''}`}>{translate('Create Character')}</Text>
                                                    <input type="submit" id="create_button" name="create_button" />
                                                </label>
                                                <label className={`character-detail-more ${editorMore.className ?? ''}`} htmlFor="char-management-dropdown">
                                                    <Text as="span" className={`sr-only ${editorIconLabel.className ?? ''}`}>Character actions</Text>
                                                    <select id="char-management-dropdown" className={`text_pole ${editorMoreSelect.className ?? ''}`} defaultValue="default">
                                                        <option value="default" disabled >{translate('More...')}</option>

                                                        <option id="set_character_world" >{translate('Link to World Info')}</option>
                                                        <option id="character_action_chat_lorebook" >{translate('Chat Lore')}</option>
                                                        <option id="import_character_info" >{translate('Import Card Lore')}</option>
                                                        <option id="set_chat_character_settings" >{translate('Character Settings Overrides')}</option>
                                                        <option id="renameCharButton" >{translate('Rename')}</option>

                                                        <option id="replace_update" >{translate('Replace / Update')}</option>
                                                        <option id="import_tags" >{translate('Import Tags')}</option>
                                                        <option id="character_action_export" className={`character-detail-edit-action ${editorEditAction.className ?? ''}`} >{translate('Export')}</option>
                                                        <option id="character_action_duplicate" className={`character-detail-edit-action ${editorEditAction.className ?? ''}`} >{translate('Duplicate')}</option>
                                                        <option id="delete_from_dropdown" className={`red_button character-detail-edit-action ${editorEditAction.className ?? ''}`} >{translate('Delete Character')}</option>
                                                    </select>
                                                </label>
                                            </Stack>
                                            <Stack direction="horizontal" className={`character-detail-hidden-actions ${editorHiddenActions.className ?? ''}`} aria-hidden="true">

                                                <ContractIconButton className="chat_lorebook_button menu_button" label="Chat Lore" nativeTitle title={"Chat Lore\n\nClick to load\nShift/Alt-click or long-press to open 'Link to Chat Lorebook' popup"} titleKey="chat_lorebook_button_title" icon={<i className="fa-solid fa-passport" aria-hidden="true" />} />
                                                <ContractIconButton id="export_button" onClick={event => onExport?.(event.currentTarget)} className="menu_button" label="Export and Download" nativeTitle title="Export and Download" icon={<i className="fa-solid fa-file-export" aria-hidden="true" />} />
                                                <ContractIconButton id="dupe_button" className="menu_button" label="Duplicate Character" nativeTitle title="Duplicate Character" icon={<i className="fa-solid fa-clone" aria-hidden="true" />} />
                                            </Stack>
                                        </Stack>
                                    </Stack>
                                    <Stack id="tags_div" className={editorTags.className}>
                                        <Stack direction="horizontal" className={`tag_controls ${tagControls.className ?? ''}`}>
                                            <input id="tagInput" className={`text_pole textarea_compact tag_input wide100p margin0 ${stylex.props(authoringOwnerStyles.tagInput).className ?? ''}`} data-i18n="[placeholder]Search / Create Tags" placeholder="Search / Create tags" />
                                            <ContractIconButton className="tags_view menu_button" label="View all tags" title="View all tags" nativeTitle icon={<i className="fa-solid fa-tags" aria-hidden="true" />} />
                                        </Stack>
                                        <Stack id="tagList" direction="horizontal" className="tags" />
                                    </Stack>
                                </Stack>
                            </Stack>
                            <Stack id="spoiler_free_desc" className={`inline-drawer flex-container flexFlowColumn flexNoGap character-detail-section character-detail-notes ${editorSection.className ?? ''} ${editorNotes.className ?? ''}`}>
                                <Stack id="creators_notes_div" direction="horizontal" className={`inline-drawer-header padding0 gap5px standoutHeader title_restorable wide100p character-detail-section-header ${editorSectionHeader.className ?? ''}`}>
                                    <button type="button" className="inline-drawer-toggle flex1 padding0" data-workspace-inline="react" aria-expanded={notes.open} onClick={notes.onClick}>
                                        {translate("Creator's Notes")}
                                        <Stack as="span" direction="horizontal" aria-hidden="true" className={`inline-drawer-icon fa-solid ${notes.open ? 'fa-circle-chevron-up up' : 'fa-circle-chevron-down down'}`} />
                                    </button>
                                    <ContractIconButton id="creators_note_styles_button" className={`margin0 menu_button ${editorIconButton.className ?? ''}`} label="Allow / Forbid the use of global styles for this character." nativeTitle title="Allow / Forbid the use of global styles for this character." icon={<i className="fa-solid fa-palette fa-fw" aria-hidden="true" />} />
                                    <ContractIconButton id="spoiler_free_desc_button" className={`margin0 menu_button ${editorIconButton.className ?? ''}`} label="Show / Hide Description and First Message" nativeTitle title="Show / Hide Description and First Message" icon={<i className="fa-solid fa-eye fa-fw" aria-hidden="true" />} />
                                </Stack>
                                <Stack ref={notes.content} hidden={!notes.open} xstyle={!notes.open ? authoringOwnerStyles.hiddenLegacyForm : undefined} className={`inline-drawer-content${notes.open ? ' openInlineDrawer' : ''}`}>
                                    <Stack id="creator_notes_spoiler" />
                                    <Stack id="creator_notes_empty" className={editorEmptyNotes.className}>{translate("No Creator's Notes provided.")}</Stack>
                                </Stack>
                            </Stack>
                            <small id="creators_note_desc_hidden">{translate('Character details are hidden.')}</small>
                            <Stack id="descriptionWrapper" className={`flex-container flexFlowColumn flex1 character-detail-section ${editorSection.className ?? ''}`}>
                                <Stack id="description_div" direction="horizontal" className={`title_restorable character-detail-section-header ${editorSectionHeader.className ?? ''}`}>
                                    <Stack direction="horizontal" className="flex-container alignitemscenter">
                                        <Text as="span" className="mdhotkey_location">{translate('Description')}</Text>
                                        <ContractIconButton className="editor_maximize right_menu_button" data-for="description_textarea" label="Expand the editor" title="Expand the editor" nativeTitle icon={<i className="fa-solid fa-expand" aria-hidden="true" />} />
                                        <Link href="usage/core-concepts/characterdesign/#character-description" className="notes-link" target="_blank" rel="noreferrer" aria-label="Character description documentation">
                                            <Stack as="span" direction="horizontal" className="fa-solid fa-circle-question note-link-span" aria-hidden="true" />
                                        </Link>
                                    </Stack>

                                </Stack>
                                <textarea id="description_textarea" className={`${editorTextarea.className ?? ''} ${editorDescription.className ?? ''}`} onInput={event => onFieldInput?.(event.currentTarget.id, event.currentTarget.value)} data-macros data-i18n="[placeholder]Description" placeholder="Description" name="description"></textarea>
                                <Stack direction="horizontal" className={`extension_token_counter ${editorTokenCounter.className ?? ''}`}>
                                    <Text as="span">{translate('Tokens:')}</Text> <Text as="span" data-token-counter="description_textarea" data-token-permanent="true">counting...</Text>
                                </Stack>
                            </Stack>
                            <Stack id="firstMessageWrapper" className={`flex-container flexFlowColumn flex1 character-detail-section ${editorSection.className ?? ''}`}>
                                <Stack id="first_message_div" direction="horizontal" className={`title_restorable character-detail-section-header ${editorSectionHeader.className ?? ''}`}>
                                    <Stack direction="horizontal" className="flex-container alignitemscenter flex1">
                                        <Text as="span" className="mdhotkey_location">{translate('First message')}</Text>
                                        <ContractIconButton className="editor_maximize right_menu_button" data-for="firstmessage_textarea" label="Expand the editor" title="Expand the editor" nativeTitle icon={<i className="fa-solid fa-expand" aria-hidden="true" />} />
                                        <Link href="usage/core-concepts/characterdesign/#first-message" className="notes-link" target="_blank" rel="noreferrer" aria-label="First message documentation">
                                            <Stack as="span" direction="horizontal" className="fa-solid fa-circle-question note-link-span" aria-hidden="true" />
                                        </Link>
                                    </Stack>
                                    <ContractButton className={`menu_button menu_button_icon open_alternate_greetings margin0 ${editorIconButton.className ?? ''}`} label="Alt. Greetings" ariaLabel="Alternate greetings" title="Click to set additional greeting messages" nativeTitle icon={<i className="fa-solid fa-message" aria-hidden="true" />} />
                                </Stack>
                                <textarea id="firstmessage_textarea" className={`${editorTextarea.className ?? ''} ${editorFirstMessage.className ?? ''}`} onInput={event => onFieldInput?.(event.currentTarget.id, event.currentTarget.value)} data-macros data-i18n="[placeholder]First message" placeholder="First message" name="first_mes"></textarea>
                                <Stack direction="horizontal" className={`extension_token_counter ${editorTokenCounter.className ?? ''}`}>
                                    <Text as="span">{translate('Tokens:')}</Text> <Text as="span" data-token-counter="firstmessage_textarea">counting...</Text>
                                </Stack>
                            </Stack>
                            {/* these divs are invisible and used for server communication purposes */}
                            <Stack id="hidden-divs">
                                <input id="character_json_data" name="json_data" type="hidden" />
                                <input id="avatar_url_pole" name="avatar_url" type="hidden" />
                                <input id="selected_chat_pole" name="chat" type="hidden" />
                                <input id="create_date_pole" name="create_date" type="hidden" />
                                <input id="last_mes_pole" name="last_mes" type="hidden" />
                                <input id="character_world" name="world" type="hidden" />
                            </Stack>
                            {/* now back to normal divs for display purposes*/}
                        </form>
                    </Stack>
                    <Stack id="rm_character_import" className="right_menu" style={{ display: 'none' }}>
                        <form id="form_import" method="post" encType="multipart/form-data" onSubmit={(event) => event.preventDefault()}>
                            <input multiple type="file" id="character_import_file" accept=".json, image/png, .yaml, .yml, .charx, .byaf" name="avatar" onChange={event => {
                                const input = event.currentTarget;
                                const files = Array.from(input.files ?? []);
                                input.value = '';
                                if (files.length) void importSelectedCharacterFiles?.(files);
                            }} />
                            <input id="character_import_file_type" name="file_type" className="text_pole" defaultValue="" autoComplete="off" />
                        </form>
                        <input type="file" id="character_replace_file" accept=".json, image/png, .yaml, .yml, .charx, .byaf" name="replace_avatar" hidden onChange={event => {
                            const input = event.currentTarget;
                            const file = input.files?.[0];
                            input.value = '';
                            void replaceCharacterFromFile?.(file);
                        }} />
                    </Stack>
                    <Stack {...{ name: 'Character List Panel' }} id="rm_characters_block" className={`right_menu ${shell.className ?? ''} ${stylex.props(characterShellStyles.toolbarBackground).className ?? ''}`}>
                        <Stack id="charListFixedTop" className={fixedTop.className}>
                            <WorkspaceCharacterLibraryPanel part="toolbar" />
                            <Stack className={`rm_tag_controls ${tagControls.className ?? ''}`}>
                                <Stack direction="horizontal" className="tags rm_tag_filter" data-react-tag-filters-owner="react" />
                                <Stack direction="horizontal" className={`tags rm_tag_bogus_drilldown ${bogusDrilldown.className ?? ''}`} />
                            </Stack>
                        </Stack>

                        <Stack id="rm_print_characters_pagination" hidden className={stylex.props(authoringOwnerStyles.hiddenByAttr).className} />
                        <Stack id="rm_print_characters_block" className={`flexFlowColumn ${list.className ?? ''}`} xstyle={characterListStyles.listScrollbar}><WorkspaceCharacterLibraryPanel part="list" /></Stack>
                    </Stack>
                    <WorkspaceCharacterExternalImportDialog />
                </Stack>
        </>
    );
}
