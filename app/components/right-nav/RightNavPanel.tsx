import { useLayoutEffect, useRef } from 'react';
import * as stylex from '@stylexjs/stylex';
import { ContractButton } from '../contract/ContractButton';
import { ContractIconButton } from '../contract/ContractIconButton';
import { translate, useTranslated } from '@/compat/i18n.js';
import { useInlineDrawer } from '../../lib/workspace-drawer-service';
import { characterEditorStyles, characterShellStyles } from '@/styles/character-contract.styles';
/**
 * Right navigation panel markup (React-owned inside #right-nav-panel).
 * Contains the character create/edit form (#form_create), the import form,
 * and the character list chrome. Behavior stays legacy: script.js binds
 * #form_create submit + toolbar buttons, tags.js owns .rm_tag_filter and
 * #tagInput/#tagList, bulk-edit owns the bulk controls, and the character
 * list itself is rendered dynamically into #rm_print_characters_block.
 */
export type CharacterSortSelection = { field: string; order: string | undefined; rule: string | undefined };

export function RightNavPanel({ onCharacterSortChange, onNavigate, onFieldInput, onToggleFavorite, openCharacterFilePicker, openExternalCharacterImport, importSelectedCharacterFiles, replaceCharacterFromFile, onExport }: {
    onFieldInput?: (id: string, value: string) => void;
    onToggleFavorite?: () => void;
    onCharacterSortChange: (selection: CharacterSortSelection) => void;
    onNavigate: (action: 'characters' | 'back' | 'create' | 'current') => void;
    openCharacterFilePicker?: () => void;
    openExternalCharacterImport?: () => void;
    importSelectedCharacterFiles?: (files: File[]) => Promise<void>;
    replaceCharacterFromFile?: (file?: File) => Promise<void>;
    onExport?: (trigger: HTMLElement) => void;
}) {
    const notes = useInlineDrawer();
    const shell = stylex.props(characterShellStyles.charactersBlock);
    const fixedTop = stylex.props(characterShellStyles.charListFixedTop);
    const buttonBar = stylex.props(characterShellStyles.buttonBar);
    const toolGroup = stylex.props(characterShellStyles.toolGroup);
    const createGroup = stylex.props(characterShellStyles.createGroup);
    const sortGroup = stylex.props(characterShellStyles.sortGroup);
    const viewGroup = stylex.props(characterShellStyles.viewGroup);
    const bulkGroup = stylex.props(characterShellStyles.bulkGroup);
    const sortLabel = stylex.props(characterShellStyles.sortLabel);

    const bulkHint = stylex.props(characterShellStyles.bulkSelectionHint);
    const bulkCount = stylex.props(characterShellStyles.bulkSelectedCount);
    const searchForm = stylex.props(characterShellStyles.searchForm);
    const searchSort = stylex.props(characterShellStyles.searchSort);
    const searchBar = stylex.props(characterShellStyles.searchBar);
    const searchButton = stylex.props(characterShellStyles.searchButton);
    const searchStatus = stylex.props(characterShellStyles.searchStatus);
    const tagControls = stylex.props(characterShellStyles.tagControls);
    const bogusDrilldown = stylex.props(characterShellStyles.bogusDrilldown);
    const listPagination = stylex.props(characterShellStyles.listPagination);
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
    const toolbarAction = stylex.props(characterShellStyles.toolbarAction);
    const sortSelect = stylex.props(characterShellStyles.sortSelect);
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
                <div id="right-nav-panelheader" className="fa-solid fa-grip drag-grabber" aria-hidden="true"></div>

                {/* Keep this wrapper stable for the right navigation panel. */}
                <div id="rm_PinAndTabs">
                    <div id="right-nav-panel-tabs" className="workspace-panel-header">
                        <div className="workspace-panel-title">
                            <span className="workspace-panel-title-label" >{translate('Characters')}</span>
                            <div id="rm_button_selected_ch" onClick={() => onNavigate('current')}>
                                {/* Legacy fills this heading with the selected
                                    character name; stays empty until one is
                                    selected so the panel title shows "Characters". */}
                                <h2 className="interactable"></h2>
                                <span id="temporary_chat_status" className={`temporary-chat-status ${temporaryStatus.className ?? ''}`}  aria-live="polite" aria-hidden="true" hidden>{translate('Temporary chat')}</span>
                            </div>
                        </div>
                        <div className="workspace-panel-actions">
                            <div id="result_info" className="flex-container" style={{ "display": "none" }}>
                                <div id="result_info_text" title="Token counts may be inaccurate and provided just for reference." data-i18n="[title]Token counts may be inaccurate and provided just for reference.">
                                    <div>
                                        <strong id="result_info_total_tokens" title="Total tokens" data-i18n="[title]Total tokens"><span >{translate('Calculating...')}</span></strong>{'\u00a0'}<span >{translate('Tokens')}</span>
                                    </div>
                                    <div>
                                        <small title="Permanent tokens" data-i18n="[title]Permanent tokens">
                                            (<span id="result_info_permanent_tokens"></span>{'\u00a0'}<span >{translate('Permanent')}</span>)
                                        </small>
                                    </div>
                                </div>
                                <a id="chartokenwarning" className="right_menu_button fa-solid fa-triangle-exclamation" href="usage/core-concepts/characterdesign/#character-tokens" target="_blank" rel="noreferrer" title="About Token 'Limits'" aria-label="About Token 'Limits'" data-i18n="[title]About Token 'Limits';[aria-label]About Token 'Limits'"></a>
                                <ContractIconButton onClick={toggleAvatarPanel} id="hideCharPanelAvatarButton" className="right_menu_button" label="Toggle character info panel" nativeTitle title="Toggle character info panel" icon={<i className="fa-solid fa-eye" aria-hidden="true" />} />
                            </div>
                            <ContractIconButton id="rm_button_characters" tabIndex={0} className="right_menu_button" label="Characters" nativeTitle title="Select/Create Characters" icon={<i className="fa-solid fa-list-ul" aria-hidden="true" />} onClick={() => onNavigate('characters')} />
                        </div>
                    </div>
                </div>
                {/* end right navigation panel wrapper */}

                <div id="CharListButtonAndHotSwaps" className="flex-container flexnowrap">
                    <div id="HotSwapWrapper" className="alignitemscenter flex-container margin0auto wide100p">
                        <div className="hotswap avatars_inline scroll-reset-container expander" data-i18n="[no_favs]Favorite characters to add them to HotSwaps" no_favs="Favorite characters to add them to HotSwaps">
                        </div>
                    </div>
                </div>

                <div className="scrollableInner">
                    <div name="Solo Char Create/Edit Panel" id="rm_ch_create_block" className={`right_menu flex-container flexFlowColumn character-detail-panel ${createBlock.className ?? ''}`} style={{ "display": "none" }}>
                        <form id="form_create" method="post" encType="multipart/form-data" className={editorForm.className} onSubmit={(event) => event.preventDefault()}>
                            <div ref={avatarPanel} id="avatar-and-name-block" className={`character-detail-identity ${editorIdentity.className ?? ''}`}>
                                <div id="name_div" className={`character-detail-name ${editorName.className ?? ''}`}>
                                    <input id="character_name_pole" onInput={event => onFieldInput?.(event.currentTarget.id, event.currentTarget.value)} name="ch_name" className={`text_pole ${editorNameInput.className ?? ''}`} data-i18n="[placeholder]Name this character" placeholder="Name this character" defaultValue="" autoComplete="off" />
                                    <div className={`extension_token_counter character-detail-name-meta ${editorNameMeta.className ?? ''}`}>
                                        <span >{translate('Tokens:')}</span> <span data-token-counter="character_name_pole" data-token-permanent="true">counting...</span>
                                    </div>
                                </div>
                                <div className={`flex-container flexFlowColumn expander flexNoGap character-detail-main ${editorMain.className ?? ''}`}>
                                    <div id="avatar_div" className={`avatar_div buttons_block alignitemsflexstart justifySpaceBetween flexnowrap character-detail-hero ${editorHero.className ?? ''}`}>
                                        <div id="avatar_div_div" className={`add_avatar avatar character-detail-avatar ${editorAvatar.className ?? ''}`}>
                                            <img id="avatar_load_preview" className={editorAvatarImage.className} src="img/ai4.png" alt="avatar" />
                                        </div>
                                        <div className={`flex-container ${editorAvatarControls.className ?? ''}`} id="avatar_controls">
                                            <div className={`form_create_bottom_buttons_block buttons_block character-detail-primary-actions ${editorPrimaryActions.className ?? ''}`}>
                                                <ContractIconButton id="rm_button_back" className={`menu_button ${editorPrimaryAction.className ?? ''}`} label="Back" icon={<i className="fa-solid fa-left-long" aria-hidden="true" />} onClick={() => onNavigate('back')} />
                                                {/* <ContractIconButton id="renameCharButton" className="menu_button" label="Rename Character" nativeTitle title="Rename Character" icon={<i className="fa-solid fa-user-pen" aria-hidden="true" />} /> */}
                                                <div className={`character-detail-action-icons ${editorActionIcons.className ?? ''}`}>
                                                    <ContractIconButton id="favorite_button" onClick={onToggleFavorite} className={`menu_button ${editorActionIcon.className ?? ''}`} label="Add to Favorites" nativeTitle title="Add to Favorites" icon={<i className="fa-solid fa-star" aria-hidden="true" />} />
                                                    <ContractIconButton id="world_button" className={`menu_button ${editorActionIcon.className ?? ''}`} label="Character Lore" nativeTitle title={"Character Lore\n\nClick to load\nShift/Alt-click or long-press to open 'Link to World Info' popup"} titleKey="world_button_title" icon={<i className="fa-solid fa-globe" aria-hidden="true" />} />
                                                    <button id="delete_button" type="button" className="menu_button fa-solid fa-skull red_button" title="Delete Character" aria-label="Delete Character" data-i18n="[title][aria-label]Delete Character"></button>
                                                </div>
                                                <input type="hidden" id="fav_checkbox" name="fav" />
                                                <label htmlFor="create_button" id="create_button_label" className="menu_button fa-solid fa-user-check" title="Create Character" data-i18n="[title]Create Character">
                                                    <span className={`sr-only ${editorIconLabel.className ?? ''}`} >{translate('Create Character')}</span>
                                                    <input type="submit" id="create_button" name="create_button" />
                                                </label>
                                                <label className={`character-detail-more ${editorMore.className ?? ''}`} htmlFor="char-management-dropdown">
                                                    <span className={`sr-only ${editorIconLabel.className ?? ''}`}>Character actions</span>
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
                                            </div>
                                            <div className={`character-detail-hidden-actions ${editorHiddenActions.className ?? ''}`} aria-hidden="true">

                                                <ContractIconButton className="chat_lorebook_button menu_button" label="Chat Lore" nativeTitle title={"Chat Lore\n\nClick to load\nShift/Alt-click or long-press to open 'Link to Chat Lorebook' popup"} titleKey="chat_lorebook_button_title" icon={<i className="fa-solid fa-passport" aria-hidden="true" />} />
                                                <ContractIconButton id="export_button" onClick={event => onExport?.(event.currentTarget)} className="menu_button" label="Export and Download" nativeTitle title="Export and Download" icon={<i className="fa-solid fa-file-export" aria-hidden="true" />} />
                                                <ContractIconButton id="dupe_button" className="menu_button" label="Duplicate Character" nativeTitle title="Duplicate Character" icon={<i className="fa-solid fa-clone" aria-hidden="true" />} />
                                            </div>
                                        </div>
                                    </div>
                                    <div id="tags_div" className={editorTags.className}>
                                        <div className={`tag_controls ${tagControls.className ?? ''}`}>
                                            <input id="tagInput" className="text_pole textarea_compact tag_input wide100p margin0" data-i18n="[placeholder]Search / Create Tags" placeholder="Search / Create tags" />
                                            <ContractIconButton className="tags_view menu_button" label="View all tags" title="View all tags" nativeTitle icon={<i className="fa-solid fa-tags" aria-hidden="true" />} />
                                        </div>
                                        <div id="tagList" className="tags"></div>
                                    </div>
                                </div>
                            </div>
                            <div id="spoiler_free_desc" className={`inline-drawer flex-container flexFlowColumn flexNoGap character-detail-section character-detail-notes ${editorSection.className ?? ''} ${editorNotes.className ?? ''}`}>
                                <div className="inline-drawer-toggle inline-drawer-header padding0 gap5px standoutHeader" data-workspace-inline="react" role="button" tabIndex={0} aria-expanded={notes.open} onClick={notes.onClick} onKeyDown={notes.onKeyDown}>
                                    <div id="creators_notes_div" className={`title_restorable flexGap5 wide100p character-detail-section-header ${editorSectionHeader.className ?? ''}`}>
                                        <span className="flex1" >{translate("Creator's Notes")}</span>
                                        <ContractIconButton id="creators_note_styles_button" className={`margin0 menu_button ${editorIconButton.className ?? ''}`} label="Allow / Forbid the use of global styles for this character." nativeTitle title="Allow / Forbid the use of global styles for this character." icon={<i className="fa-solid fa-palette fa-fw" aria-hidden="true" />} />
                                        <ContractIconButton id="spoiler_free_desc_button" className={`margin0 menu_button ${editorIconButton.className ?? ''}`} label="Show / Hide Description and First Message" nativeTitle title="Show / Hide Description and First Message" icon={<i className="fa-solid fa-eye fa-fw" aria-hidden="true" />} />
                                    </div>
                                    <div className="flex-container widthFitContent">
                                        <div className={`inline-drawer-icon fa-solid interactable ${notes.open ? 'fa-circle-chevron-up up' : 'fa-circle-chevron-down down'}`}></div>
                                    </div>
                                </div>
                                <div ref={notes.content} className={`inline-drawer-content${notes.open ? ' openInlineDrawer' : ''}`}>
                                    <div id="creator_notes_spoiler"></div>
                                    <div id="creator_notes_empty" className={editorEmptyNotes.className}>{translate("No Creator's Notes provided.")}</div>
                                </div>
                            </div>
                            <small id="creators_note_desc_hidden" >{translate('Character details are hidden.')}</small>
                            <div id="descriptionWrapper" className={`flex-container flexFlowColumn flex1 character-detail-section ${editorSection.className ?? ''}`}>
                                <div id="description_div" className={`title_restorable character-detail-section-header ${editorSectionHeader.className ?? ''}`}>
                                    <div className="flex-container alignitemscenter">
                                        <span  className="mdhotkey_location">{translate('Description')}</span>
                                        <ContractIconButton className="editor_maximize right_menu_button" data-for="description_textarea" label="Expand the editor" title="Expand the editor" nativeTitle icon={<i className="fa-solid fa-expand" aria-hidden="true" />} />
                                        <a href="usage/core-concepts/characterdesign/#character-description" className="notes-link" target="_blank" rel="noreferrer" aria-label="Character description documentation">
                                            <span className="fa-solid fa-circle-question note-link-span" aria-hidden="true"></span>
                                        </a>
                                    </div>

                                </div>
                                <textarea id="description_textarea" className={`${editorTextarea.className ?? ''} ${editorDescription.className ?? ''}`} onInput={event => onFieldInput?.(event.currentTarget.id, event.currentTarget.value)} data-macros data-i18n="[placeholder]Description" placeholder="Description" name="description"></textarea>
                                <div className={`extension_token_counter ${editorTokenCounter.className ?? ''}`}>
                                    <span >{translate('Tokens:')}</span> <span data-token-counter="description_textarea" data-token-permanent="true">counting...</span>
                                </div>
                            </div>
                            <div id="firstMessageWrapper" className={`flex-container flexFlowColumn flex1 character-detail-section ${editorSection.className ?? ''}`}>
                                <div id="first_message_div" className={`title_restorable character-detail-section-header ${editorSectionHeader.className ?? ''}`}>
                                    <div className="flex-container alignitemscenter flex1">
                                        <span  className="mdhotkey_location">{translate('First message')}</span>
                                        <ContractIconButton className="editor_maximize right_menu_button" data-for="firstmessage_textarea" label="Expand the editor" title="Expand the editor" nativeTitle icon={<i className="fa-solid fa-expand" aria-hidden="true" />} />
                                        <a href="usage/core-concepts/characterdesign/#first-message" className="notes-link" target="_blank" rel="noreferrer" aria-label="First message documentation">
                                            <span className="fa-solid fa-circle-question note-link-span" aria-hidden="true"></span>
                                        </a>
                                    </div>
                                    <ContractButton className={`menu_button menu_button_icon open_alternate_greetings margin0 ${editorIconButton.className ?? ''}`} label="Alt. Greetings" ariaLabel="Alternate greetings" title="Click to set additional greeting messages" nativeTitle icon={<i className="fa-solid fa-message" aria-hidden="true" />} />
                                </div>
                                <textarea id="firstmessage_textarea" className={`${editorTextarea.className ?? ''} ${editorFirstMessage.className ?? ''}`} onInput={event => onFieldInput?.(event.currentTarget.id, event.currentTarget.value)} data-macros data-i18n="[placeholder]First message" placeholder="First message" name="first_mes"></textarea>
                                <div className={`extension_token_counter ${editorTokenCounter.className ?? ''}`}>
                                    <span >{translate('Tokens:')}</span> <span data-token-counter="firstmessage_textarea">counting...</span>
                                </div>
                            </div>
                            {/* these divs are invisible and used for server communication purposes */}
                            <div id="hidden-divs">
                                <input id="character_json_data" name="json_data" type="hidden" />
                                <input id="avatar_url_pole" name="avatar_url" type="hidden" />
                                <input id="selected_chat_pole" name="chat" type="hidden" />
                                <input id="create_date_pole" name="create_date" type="hidden" />
                                <input id="last_mes_pole" name="last_mes" type="hidden" />
                                <input id="character_world" name="world" type="hidden" />
                            </div>
                            {/* now back to normal divs for display purposes*/}
                        </form>
                    </div>
                    <div id="rm_character_import" className="right_menu" style={{ "display": "none" }}>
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
                    </div>
                    <div name="Character List Panel" id="rm_characters_block" className={`right_menu ${shell.className ?? ''}`}>
                        <div id="charListFixedTop" className={fixedTop.className}>
                            <div id="rm_button_bar" className={buttonBar.className}>
                                <div className={`character-list-tool-group character-list-create-group ${toolGroup.className ?? ''} ${createGroup.className ?? ''}`}>
                                    <ContractButton id="rm_button_create" className={`menu_button character-list-action ${toolbarAction.className ?? ''}`} label="New" labelKey="Character Toolbar New" labelClassName="character-list-action-label" ariaLabel="Create New Character" title="Create New Character" nativeTitle icon={<i className="fa-solid fa-user-plus" aria-hidden="true" />} onClick={() => onNavigate('create')} />
                                    <ContractButton id="character_import_button" onClick={openCharacterFilePicker} className={`menu_button character-list-action ${toolbarAction.className ?? ''}`} label="File" labelKey="Character Toolbar File" labelClassName="character-list-action-label" ariaLabel="Import Character from File" title="Import Character from File" nativeTitle icon={<i className="fa-solid fa-file-import" aria-hidden="true" />} />
                                    <ContractButton id="external_import_button" onClick={openExternalCharacterImport} className={`menu_button character-list-action ${toolbarAction.className ?? ''}`} label="URL" labelKey="Character Toolbar URL" labelClassName="character-list-action-label" ariaLabel="Import content from external URL" title="Import content from external URL" nativeTitle icon={<i className="fa-solid fa-cloud-arrow-down" aria-hidden="true" />} />
                                    <div id="rm_buttons_container">
                                        {/* Container for additional buttons added by extensions */}
                                    </div>
                                </div>
                                <div className={`character-list-tool-group character-list-sort-group ${toolGroup.className ?? ''} ${sortGroup.className ?? ''}`}>
                                    <label htmlFor="character_sort_order" className={`character-list-sort-label ${sortLabel.className ?? ''}`} >{translate('Sort')}</label>
                                    <select id="character_sort_order" className={`flex1 text_pole textarea_compact ${searchSort.className ?? ''} ${sortSelect.className ?? ''}`} title="Characters sorting order" data-i18n="[title]Characters sorting order" onChange={event => {
                                        const option = event.currentTarget.selectedOptions[0];
                                        if (option) onCharacterSortChange({ field: String(option.dataset.field), order: option.dataset.order, rule: option.dataset.rule });
                                    }}>
                                        <option data-field="search" data-order="desc"  hidden>{translate('Search')}</option>
                                        <option data-field="name" data-order="asc" >{translate('A-Z')}</option>
                                        <option data-field="name" data-order="desc" >{translate('Z-A')}</option>
                                        <option data-field="create_date" data-order="desc" >{translate('Newest')}</option>
                                        <option data-field="create_date" data-order="asc" >{translate('Oldest')}</option>
                                        <option data-field="fav" data-order="desc" data-rule="boolean" >{translate('Favorites')}</option>
                                        <option data-field="date_last_chat" data-order="desc" >{translate('Recent')}</option>
                                        <option data-field="chat_size" data-order="desc" >{translate('Most chats')}</option>
                                        <option data-field="chat_size" data-order="asc" >{translate('Least chats')}</option>
                                        <option data-field="data_size" data-order="desc" >{translate('Most tokens')}</option>
                                        <option data-field="data_size" data-order="asc" >{translate('Least tokens')}</option>
                                        <option data-field="name" data-order="random" >{translate('Random')}</option>
                                    </select>
                                </div>
                                <div className={`character-list-tool-group character-list-view-group ${toolGroup.className ?? ''} ${viewGroup.className ?? ''}`}>
                                    <ContractButton id="rm_button_search" className={`right_menu_button character-list-action ${searchButton.className ?? ''} ${toolbarAction.className ?? ''}`} label="Find" labelKey="Character Toolbar Find" labelClassName="character-list-action-label" ariaLabel="Toggle search bar" title="Toggle search bar" nativeTitle icon={<i className="fa-fw fa-solid fa-search" aria-hidden="true" />} />
                                    <ContractButton id="bulkEditButton" className={`menu_button bulkEditButton character-list-action ${toolbarAction.className ?? ''}`} label="Bulk" labelKey="Character Toolbar Bulk" labelClassName="character-list-action-label" ariaLabel="Bulk edit characters" title={"Bulk edit characters\r\rClick to toggle characters\rShift + Click to select/deselect a range of characters\rRight-click for actions"} titleKey="Bulk_edit_characters" nativeTitle tabIndex={0} icon={<i className="fa-solid fa-edit" aria-hidden="true" />} />
                                </div>
                                <div className={`character-list-tool-group character-list-bulk-actions ${toolGroup.className ?? ''} ${bulkGroup.className ?? ''}`} aria-live="polite">
                                    <span id="bulkSelectionHint" className={`bulkEditOptionElement character-list-bulk-hint ${bulkHint.className ?? ''}`} style={{ "display": "none" }}>{translate('Click character cards to select')}</span>
                                    <output id="bulkSelectedCount" className={`bulkEditOptionElement paginationjs-nav ${bulkCount.className ?? ''}`} style={{ "display": "none" }}></output>
                                    <ContractButton id="bulkSelectAllButton" className={`menu_button bulkEditOptionElement bulkSelectAllButton character-list-action ${toolbarAction.className ?? ''}`} label="All" labelKey="Character Toolbar All" labelClassName="character-list-action-label" ariaLabel="Bulk select all characters" title="Bulk select all characters" nativeTitle style={{ "display": "none" }} icon={<i className="fa-solid fa-check-double" aria-hidden="true" />} />
                                    <ContractButton id="bulkDeleteButton" className={`menu_button bulkEditOptionElement bulkDeleteButton character-list-action ${toolbarAction.className ?? ''}`} label="Del" labelKey="Character Toolbar Delete" labelClassName="character-list-action-label" ariaLabel="Bulk delete characters" title="Bulk delete characters" nativeTitle style={{ "display": "none" }} icon={<i className="fa-solid fa-trash" aria-hidden="true" />} />
                                </div>
                            </div>
                            <div id="form_character_search_form" className={searchForm.className}>
                                <input id="character_search_bar" className={`text_pole textarea_compact width100p ${searchBar.className ?? ''}`} type="search" data-i18n="[placeholder]Search..." placeholder="Search..." />
                                <div id="character_search_status" className={`character_search_status ${searchStatus.className ?? ''}`}  aria-live="polite" hidden>{translate('Filtering characters…')}</div>
                            </div>
                            <div className={`rm_tag_controls ${tagControls.className ?? ''}`}>
                                <div className="tags rm_tag_filter" data-react-tag-filters-owner="react"></div>
                                <div className={`tags rm_tag_bogus_drilldown ${bogusDrilldown.className ?? ''}`}></div>
                            </div>
                        </div>

                        <div id="rm_print_characters_pagination" className={listPagination.className}>
                        </div>
                        <div id="rm_print_characters_block" className={`flexFlowColumn ${list.className ?? ''}`}></div>
                    </div>
                </div>
        </>
    );
}
