import { useEffect, useState, type CSSProperties } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { useLocation, useNavigate } from '@tanstack/react-router';
import * as stylex from '@stylexjs/stylex';
import { WorldEntryTemplate } from './WorldEntryTemplate';
import { composerStyles } from '../../styles/composer.styles';
import { characterShellStyles } from '../../styles/character-contract.styles';
import type { CompiledStyles, StyleXStyles } from '@stylexjs/stylex';
import { translate } from '../../compat/i18n';
import {
    applyWorkspaceRouteTarget,
    getWorkspaceSessionStore,
    installWorkspaceRouteNavigator,
    parseWorkspaceRoutePath,
} from '../../stores/workspace-session-store';
import {
    teardownWorkspacePopupPanels as teardownDeclarativePopupPanels,
    activateDeclarativePopupPanels,
} from '../../compat/declarative-popup-panels';
import {
    teardownWorkspacePopupPanels as teardownWorkspacePopupPanelsStore,
    activateWorkspacePopupPanels,
} from '../../compat/workspace-popup-panels';
import { startWorkspace, useWorkspacePresentation, type WorkspacePanelProps } from './workspace-entry';
import { useWorkspaceDrawerState } from '../../lib/workspace-drawer-state';
import { ChatComposer } from '../composer/ChatComposer';
import { CharacterPopup } from '../character-popup/CharacterPopup';
import { RightNavPanel } from '../right-nav/RightNavPanel';
import { CharacterContextMenu } from '../context-menu/CharacterContextMenu';
import { ExportFormatPopup } from '../export-format/ExportFormatPopup';
import { WorkspacePromptPanel } from './WorkspacePromptPanel';
import { SelectChatPopup } from '../select-chat/SelectChatPopup';
import { ReactWorkspaceShellChrome, WorkspaceOptionsMenu } from '../../workspace-panels';
import { WorldInfoPanel } from '../panels/WorldInfoPanel';
import { WorkspaceRegexPanel } from './WorkspaceRegexPanel';
import { regexSettingsStyles } from '../regex/regex-settings.styles';
import { WorkspaceSettingsPanel } from './WorkspaceSettingsPanel';
import { WorkspaceMainChat } from './WorkspaceMainChat';
import { WorkspaceAuxiliaryPanels } from './WorkspaceAuxiliaryPanels';
import { WorkspaceDeclarativePopupPanels } from './WorkspaceDeclarativePopupPanels';
import { WorkspaceWorkspacePopupPanels } from './WorkspaceWorkspacePopupPanels';
import { DialogueDelMesControls, DialoguePopupContent, DialoguePopupControls, DialoguePopupInput } from '../dialogue-popups/DialoguePopups';
import { workspaceStartupStyles as startupStyles } from './workspace-startup.styles';
import { workspaceBackgroundStyles } from './workspace-background.styles';
import { characterListStyles, characterOverlayStyles, fileFormStyles, tagStyles } from '@/styles/character-contract.styles';
import { m3ChatStyles } from '../../styles/m3-chat.styles';
import { chatMediaPresentationClasses } from '../../compat/workspace-chat-media-presentation';
import { m3PopupStyles, m3SelectChatStyles } from '../../styles/m3-dialogues.styles';
import { popupSafariStyles } from '../local-dialogs/popup-safari.styles';
import { drawerAnimationStyles, dragDropStyles, mobileShellStyles, settingsDrawerStyles, workspaceShellStyles as shellStyles } from '@/styles/workspace-panels.styles';
import { worldInfoDrawerGeometryStyles } from '@/styles/world-info-workbench.styles';
import { optionsMenuStyles } from '../options-menu/options-menu.styles';

type MergeStyleArg = StyleXStyles | CompiledStyles | string | false | null | undefined;

function splitStyleArgs(styleList: ReadonlyArray<MergeStyleArg>): [string[], Exclude<MergeStyleArg, string>[]] {
    const classes: string[] = [];
    const styles: Exclude<MergeStyleArg, string>[] = [];
    for (const item of styleList) {
        if (typeof item === 'string') classes.push(item);
        else styles.push(item);
    }
    return [classes, styles];
}

function mergeSx(
    legacyClass: string,
    ...styleList: MergeStyleArg[]
): { className: string; style?: CSSProperties } {
    const [classes, styles] = splitStyleArgs(styleList);
    const sx = stylex.props(...styles);
    return withLegacyClass([legacyClass, ...classes].filter(Boolean).join(' '), sx);
}

function withLegacyClass(legacyClass: string, sx: ReturnType<typeof stylex.props>) {
    return {
        className: sx.className ? `${legacyClass} ${sx.className}` : legacyClass,
        style: sx.style as CSSProperties | undefined,
    };
}

function drawerLegacyClass(id: string, baseClass: string, drawerState: ReadonlyMap<string, { open: boolean; pinned: boolean }>): string {
    const drawer = drawerState.get(id);
    const classes = [baseClass];
    if (drawer?.open) {
        classes.push('openDrawer');
    } else {
        classes.push('closedDrawer');
    }
    if (drawer?.pinned) classes.push('pinnedOpen');
    return classes.join(' ');
}

export function WorkspaceHost() {
    const [panels, setPanels] = useState<WorkspacePanelProps>();
    const [draggableTemplate, setDraggableTemplate] = useState<HTMLTemplateElement | null>(null);
    const [startup, setStartup] = useState<'loading' | 'ready' | 'failed'>('loading');
    const ready = startup === 'ready';
    const drawerState = useWorkspaceDrawerState();
    const navigate = useNavigate();
    const routePathname = useLocation({ select: loc => loc.pathname });
    useWorkspacePresentation();

    useEffect(() => installWorkspaceRouteNavigator((path, options) => {
        void navigate({ to: path as never, replace: Boolean(options?.replace) });
    }), [navigate]);

    useEffect(() => {
        activateDeclarativePopupPanels();
        activateWorkspacePopupPanels();
        return () => {
            teardownDeclarativePopupPanels();
            teardownWorkspacePopupPanelsStore();
        };
    }, []);

    useEffect(() => {
        if (!ready) return;
        const state = getWorkspaceSessionStore().getState();
        if (!state.routeHydrated) return;
        const parsed = parseWorkspaceRoutePath(routePathname);
        if (parsed.characterAvatar !== state.characterAvatar || parsed.chatId !== state.chatId) {
            void applyWorkspaceRouteTarget(parsed);
        }
    }, [ready, routePathname]);

    const chrome = panels?.chrome;
    const chromeStatus = chrome?.state?.status ?? (chrome?.state?.activeContext === 'none' || !chrome?.state?.activeContext ? 'empty' : 'success');

    useEffect(() => {
        // The native template fragment and all React panel props are committed
        // before startup is revealed; no imperative chrome root is needed.
        if (!draggableTemplate) return;
        let active = true;
        void startWorkspace(value => flushSync(() => setPanels(value)), () => {
            // Commit the interactive hosts before notifying native APP_READY listeners.
            flushSync(() => setStartup('ready'));
        }).catch(error => {
            if (!active) return;
            console.error('Failed to start the workspace:', error);
            setStartup('failed');
        });
        return () => { active = false; };
    }, [draggableTemplate]);

    return (
        <>
            <meta name="theme-color" content="#333" />

            <div id="bg1" {...stylex.props(workspaceBackgroundStyles.background)}></div>
            <div
                id="emberdesk-react-workspace-shell-chrome-host"
                data-react-workspace-shell-chrome-status={chromeStatus}
                data-doc-id="feature.next_workspace_shell page.chat_workspace"
                {...stylex.props(shellStyles.shellChromeHost, !ready && shellStyles.startupHidden)}
            >
                {panels && <ReactWorkspaceShellChrome {...chrome} />}
            </div>
            <div id="character_context_menu" className={`hidden ${stylex.props(characterOverlayStyles.contextMenu).className ?? ''}`}>
                {panels && <CharacterContextMenu />}
            </div>
            <div id="top-settings-holder" inert={!ready} {...stylex.props(shellStyles.topSettingsHolder, !ready && shellStyles.topSettingsHolderInert)}>
                <div id="WI-SP-button" {...mergeSx('drawer', shellStyles.drawer)}>
                    <div id="WorldInfo" {...withLegacyClass(drawerLegacyClass('WorldInfo', 'drawer-content', drawerState), stylex.props(shellStyles.drawerContent, drawerAnimationStyles.open, worldInfoDrawerGeometryStyles.drawer))}>
                        <WorldInfoPanel selectorRuntime={ready ? panels?.worldInfoSelector : undefined} />
                    </div>
                </div>
                <div id="settings-panel-button" className={`drawer ${stylex.props(shellStyles.drawer).className ?? ''}`}>
                    <div id="SettingsPanel" {...withLegacyClass(drawerLegacyClass('SettingsPanel', 'drawer-content', drawerState), stylex.props(shellStyles.drawerContent, drawerAnimationStyles.open, settingsDrawerStyles.drawer, settingsDrawerStyles.legacyMaxHeight, settingsDrawerStyles.drawerLayout, settingsDrawerStyles.narrow))}>
                        <WorkspaceSettingsPanel />
                    </div>
                </div>
                <div id="regex-panel-button" className={`drawer ${stylex.props(shellStyles.drawer).className ?? ''}`}>
                    <div id="RegexPanel" {...withLegacyClass(drawerLegacyClass('RegexPanel', 'drawer-content', drawerState), stylex.props(shellStyles.drawerContent, drawerAnimationStyles.open, settingsDrawerStyles.narrow, regexSettingsStyles.drawer))}>
                        <WorkspaceRegexPanel />
                    </div>
                </div>
                <div id="leftNavHolder" className={`drawer ${stylex.props(shellStyles.drawer).className ?? ''}`}>
                    <nav id="left-nav-panel" {...withLegacyClass(drawerLegacyClass('left-nav-panel', 'drawer-content fillLeft', drawerState), stylex.props(shellStyles.drawerContent, shellStyles.leftNavGeometry, drawerAnimationStyles.open))}>
                        {panels && <div id="emberdesk-react-prompt-panel-host" {...stylex.props(mobileShellStyles.promptHost)}><WorkspacePromptPanel {...panels.prompt} /></div>}
                    </nav>
                </div>
                <div id="rightNavHolder" className={`drawer ${stylex.props(shellStyles.drawer).className ?? ''}`}>
                    <nav id="right-nav-panel" {...withLegacyClass(drawerLegacyClass('right-nav-panel', 'drawer-content fillRight', drawerState), stylex.props(shellStyles.drawerContent, drawerAnimationStyles.open, shellStyles.rightNavPanel, characterShellStyles.authoringPanelDrawer))}>
                        {panels && <div id="emberdesk-react-right-nav-host" {...stylex.props(characterShellStyles.rightNavHost)}><RightNavPanel {...panels.library} /></div>}
                    </nav>
                </div>
            </div>
            {/* various fullscreen popups */}
            <div {...{ name: 'templatesAndPopupsWrapper' }}> {/* this div is just for IDE sanity for quick collapsing */}
                {/* Point to this element when you need a no-op selector */}
                <template id="NULL_SELECTOR" className="displayNone"></template>
                <div id="export_format_popup" {...mergeSx('list-group', shellStyles.exportFormatPopup)}>
                    {panels && <ExportFormatPopup onExport={panels.exportCharacter} />}
                </div>
                <div id="zoomed_avatar_template" className="template_element">
                    <div {...mergeSx('zoomed_avatar', shellStyles.zoomedAvatar)}>
                        <div className="panelControlBar flex-container">
                            <button type="button" {...mergeSx('fa-fw fa-solid fa-circle-xmark dragClose', shellStyles.zoomedAvatarClose)} id="closeZoom" aria-label="Close avatar preview" title="Close avatar preview" data-i18n="[aria-label][title]Close avatar preview"></button>
                        </div>
                        <div className="zoomed_avatar_container">
                            <img className="zoomed_avatar_img" src="/img/No-Image-Placeholder.svg" alt="" />
                        </div>
                    </div>
                </div>
                <template id="generic_draggable_template" ref={setDraggableTemplate} />
                {draggableTemplate && createPortal(
                    <div className="draggable">
                        <div className="dragTitle"></div>
                        <div className="panelControlBar flex-container">
                            <div {...mergeSx('fa-fw fa-solid fa-grip drag-grabber', mobileShellStyles.dragHandle)}></div>
                            <div className="fa-fw fa-solid fa-circle-xmark dragClose"></div>
                        </div>
                    </div>,
                    draggableTemplate.content,
                )}

                <div id="shadow_popup" {...stylex.props(m3PopupStyles.overlay)}>
                    <div id="dialogue_popup" {...stylex.props(m3PopupStyles.shell)}>
                        <div id="dialogue_popup_holder" {...stylex.props(m3PopupStyles.holder)}>
                            <div id="dialogue_popup_text" {...stylex.props(m3PopupStyles.content)}>
                                <h3 className="margin0">text</h3>
                            </div>
                            {panels && <DialoguePopupInput {...panels.dialogue.input} />}
                            <div id="dialogue_popup_controls" {...stylex.props(m3PopupStyles.controls)}>
                                {panels && <>
                                    <DialoguePopupControls commands={panels.dialogue.commands} />
                                    <DialoguePopupContent {...panels.dialogue.content} />
                                </>}
                            </div>
                        </div>
                    </div>
                </div>
                <div id="character_popup" className={mergeSx('flex-container flexFlowColumn flexNoGap', characterShellStyles.popupShell).className}>
                    {panels && <CharacterPopup {...panels.character} />}
                </div>

                <dialog id="shadow_select_chat_popup" {...stylex.props(m3SelectChatStyles.shadow)} aria-labelledby="selectChatPopupHeaderText">
                    <div id="select_chat_popup" {...stylex.props(m3SelectChatStyles.shell, popupSafariStyles.selectChat, dragDropStyles.target)}>
                        <div {...stylex.props(m3SelectChatStyles.host)} id="emberdesk-react-select-chat-host">
                            {panels && <SelectChatPopup {...panels.history} />}
                        </div>
                    </div>
                </dialog>
                {/* templates for JS to reuse when needed */}


                <div id="tag_view_template" className="template_element">
                    <div className={`tag_view_item ${stylex.props(tagStyles.tagViewItem).className ?? ''}`}>
                        <div className="drag-handle" data-i18n="[title]Drag to reorder tag">☰</div>
                        <div title="Tag as folder" className="tag_as_folder fa-solid fa-folder-open right_menu_button" data-i18n="[title]Use tag as folder">
                            <span className="tag_folder_indicator"></span>
                        </div>
                        <div className="right_menu_button fa-solid fa-eye fa-fw eye-toggle"></div>
                        <div className={`tag_view_color_picker ${stylex.props(tagStyles.tagViewColorPicker).className ?? ''}`} data-value="color"></div>
                        <div className={`tag_view_color_picker ${stylex.props(tagStyles.tagViewColorPicker).className ?? ''}`} data-value="color2"></div>
                        <div className={`tag_view_name ${stylex.props(tagStyles.tagViewName).className ?? ''}`} contentEditable="true"></div>
                        <div className={`tag_view_counter ${stylex.props(tagStyles.tagViewCounter).className ?? ''}`}><span className="tag_view_counter_value"></span>&nbsp;<span data-i18n="tag_entries">entries</span></div>
                        <div title="Delete tag" className={`tag_delete fa-solid fa-trash-can right_menu_button ${stylex.props(tagStyles.tagDelete).className ?? ''}`} data-i18n="[title]Delete tag"></div>
                    </div>
                </div>
                <WorldEntryTemplate />
            </div>
            <div id="character_template" className="template_element">
                <div className="character_select entity_block flex-container wide100p alignitemsflexstart" {...{ chid: '' }} id="">
                    <div {...mergeSx('avatar', characterListStyles.inlineAvatar)} title="">
                        <img alt="" src="/img/No-Image-Placeholder.svg" loading="lazy" decoding="async" />
                        <i className="ch_fav_icon fa-solid fa-star" aria-hidden="true"></i>
                    </div>
                    <div className="flex-container wide100pLess70px character_select_container">
                        <div className="wide100p character_name_block">
                            <span className="ch_name"></span>
                            <small className="ch_additional_info ch_add_placeholder">+++</small>
                        </div>
                        <input className="ch_fav" defaultValue="" hidden />
                        <div className="ch_description"></div>
                        <div className="tags tags_inline"></div>
                    </div>
                </div>
            </div>
            <div id="tag_template" className="template_element">
                <span id="" className="tag">
                    <span className="tag_name"></span>
                    <i className="fa-solid fa-circle-xmark tag_remove"></i>
                </span>
            </div>
            <div id="message_template" className="template_element">
                <div {...mergeSx('mes', m3ChatStyles.openMenuRow)} {...{ mesid: '', ch_name: '', is_user: '', is_system: '' }}>
                    <div className="for_checkbox"></div><input type="checkbox" className="del_checkbox" />
                    <div className="mesAvatarWrapper">
                        <div {...mergeSx('avatar', characterListStyles.inlineAvatar)}>
                            <img alt="" src="/img/No-Image-Placeholder.svg" />
                        </div>
                        <div className="mes_timer"></div>
                    </div>
                    <div {...mergeSx('mes_block', m3ChatStyles.openMenuBlock)}>
                        <div className="ch_name flex-container justifySpaceBetween">
                            <div className="flex-container flex1 alignitemscenter">
                                <div className="flex-container alignItemsBaseline">
                                    <span className="name_text">{'${characterName}'}</span>

                                    <small {...mergeSx('timestamp', m3ChatStyles.timestampToggle)}></small>
                                </div>
                            </div>
                            <div {...mergeSx('mes_buttons', m3ChatStyles.openMenuActions)}>
                                <div title="Message Actions" className="mes_button extraMesButtonsHint fa-solid fa-ellipsis" data-i18n="[title]Message Actions;[aria-label]Message Actions" role="button" aria-label="Message Actions" tabIndex={0}></div>
                                <div className="extraMesButtons">
                                    <div title="Translate message" {...mergeSx('mes_button mes_translate fa-solid fa-language', m3ChatStyles.translateAction)} data-i18n="[title]Translate message;[aria-label]Translate message" role="button" aria-label="Translate message" tabIndex={0}></div>
                                    <div title="Generate Image" {...mergeSx('mes_button sd_message_gen fa-solid fa-paintbrush', m3ChatStyles.generateImageAction)} data-i18n="[title]Generate Image;[aria-label]Generate Image" role="button" aria-label="Generate Image" tabIndex={0}></div>
                                    <div title="Narrate" {...mergeSx('mes_button mes_narrate fa-solid fa-bullhorn', m3ChatStyles.narrateAction)} data-i18n="[title]Narrate;[aria-label]Narrate" role="button" aria-label="Narrate" tabIndex={0}></div>

                                    <div title="Create branch" className="mes_button mes_create_branch fa-regular fa-code-branch" data-i18n="[title]Create Branch;[aria-label]Create branch" role="button" aria-label="Create branch" tabIndex={0}></div>
                                    <div title="Copy" className="mes_button mes_copy fa-solid fa-copy " data-i18n="[title]Copy;[aria-label]Copy" role="button" aria-label="Copy" tabIndex={0}></div>
                                </div>
                                <div title="Edit" className="mes_button mes_edit fa-solid fa-pencil " data-i18n="[title]Edit;[aria-label]Edit" role="button" aria-label="Edit" tabIndex={0}></div>
                            </div>
                            <div className="mes_edit_buttons">
                                <div className="mes_edit_done menu_button  fa-solid fa-check" title="Confirm" data-i18n="[title]Confirm;[aria-label]Confirm" role="button" aria-label="Confirm" tabIndex={0}></div>
                                <div className="mes_edit_copy menu_button  fa-solid fa-copy" title="Copy this message" data-i18n="[title]Copy this message;[aria-label]Copy this message" role="button" aria-label="Copy this message" tabIndex={0}></div>
                                <div className="mes_edit_add_reasoning menu_button fa-solid fa-lightbulb" title="Add a reasoning block" data-i18n="[title]Add a reasoning block;[aria-label]Add a reasoning block" role="button" aria-label="Add a reasoning block" tabIndex={0}></div>
                                <div className="mes_edit_delete menu_button  fa-solid fa-trash-can" title="Delete this message" data-i18n="[title]Delete this message;[aria-label]Delete this message" role="button" aria-label="Delete this message" tabIndex={0}></div>
                                <div className="mes_edit_up menu_button  fa-solid fa-chevron-up " title="Move message up" data-i18n="[title]Move message up;[aria-label]Move message up" role="button" aria-label="Move message up" tabIndex={0}></div>
                                <div className="mes_edit_down menu_button  fa-solid fa-chevron-down" title="Move message down" data-i18n="[title]Move message down;[aria-label]Move message down" role="button" aria-label="Move message down" tabIndex={0}></div>
                                <div className="mes_edit_cancel menu_button  fa-solid fa-xmark" title="Cancel" data-i18n="[title]Cancel;[aria-label]Cancel" role="button" aria-label="Cancel" tabIndex={0} data-action="cancel-edit"></div>
                            </div>
                        </div>
                        <details className="mes_reasoning_details">
                            <summary className="mes_reasoning_summary flex-container">
                                <div className="mes_reasoning_header_block flex-container">
                                    <div className="mes_reasoning_header flex-container">
                                        <span className="mes_reasoning_header_title" data-i18n="Thought for some time">Thought for some time</span>
                                        <div className="mes_reasoning_arrow fa-solid fa-chevron-up"></div>
                                    </div>
                                </div>
                                <div className="mes_reasoning_actions flex-container">
                                    <div className="mes_reasoning_edit_done menu_button edit_button fa-solid fa-check" title="Confirm" data-i18n="[title]Confirm Edit;[aria-label]Confirm Edit" role="button" aria-label="Confirm Edit" tabIndex={0}></div>
                                    <div className="mes_reasoning_delete menu_button edit_button fa-solid fa-trash-can" title="Remove reasoning" data-i18n="[title]Remove reasoning;[aria-label]Remove reasoning" role="button" aria-label="Remove reasoning" tabIndex={0}></div>
                                    <div className="mes_reasoning_edit_cancel menu_button edit_button fa-solid fa-xmark" title="Cancel edit" data-i18n="[title]Cancel edit;[aria-label]Cancel edit" role="button" aria-label="Cancel edit" tabIndex={0}></div>
                                    <div className="mes_reasoning_close_all mes_button fa-solid fa-minimize" title="Collapse all reasoning blocks" data-i18n="[title]Collapse all reasoning blocks;[aria-label]Collapse all reasoning blocks" role="button" aria-label="Collapse all reasoning blocks" tabIndex={0}></div>
                                    <div className="mes_reasoning_copy mes_button fa-solid fa-copy" title="Copy reasoning" data-i18n="[title]Copy reasoning;[aria-label]Copy reasoning" role="button" aria-label="Copy reasoning" tabIndex={0}></div>
                                    <div className="mes_reasoning_edit mes_button fa-solid fa-pencil" title="Edit reasoning" data-i18n="[title]Edit reasoning;[aria-label]Edit reasoning" role="button" aria-label="Edit reasoning" tabIndex={0}></div>
                                </div>
                            </summary>
                            <div className="mes_reasoning"></div>
                        </details>
                        <div className="mes_text"></div>
                        <div className="mes_media_wrapper"></div>
                        <div className="mes_file_wrapper"></div>
                        <div className="mes_bias"></div>
                    </div>
                </div>
            </div>
            <div id="bogus_folder_template" className="template_element">
                <div className="bogus_folder_select entity_block flex-container wide100p alignitemsflexstart">
                    <div className="avatar flex alignitemscenter textAlignCenter">
                        <i className="bogus_folder_icon fa-solid fa-xl"></i>
                    </div>
                    <div className="flex-container wide100pLess70px character_select_container">
                        <div className="wide100p character_name_block">
                            <span className="ch_name"></span>
                            <small className="ch_additional_info bogus_folder_counter"></small>
                        </div>
                        <small className="character_name_block_sub_line bogus_folder_hidden_counter"></small>
                        <div {...mergeSx('bogus_folder_avatars_block avatars_inline avatars_inline_small tags tags_inline', characterListStyles.inlineAvatarStrip, characterListStyles.inlineAvatarSmall, characterListStyles.bogusFolderAvatarBlock)}></div>
                    </div>
                </div>
            </div>
            <div id="bogus_folder_back_template" className="template_element">
                <div className="bogus_folder_select bogus_folder_select_back flex-container wide100p alignitemsflexstart" id="BogusFolderBack" {...{ tagid: 'back' }}>
                    <div className="avatar flex alignitemscenter textAlignCenter">
                        <i className="bogus_folder_icon fa-solid fa-xl fa-right-from-bracket fa-flip-horizontal"></i>
                    </div>
                    <div className={`bogus_folder_back_placeholder flex alignitemscenter textAlignCenter ${stylex.props(characterListStyles.backPlaceholder).className ?? ''}`}>
                        <i className="bogus_folder_icon fa-solid fa-xl fa-right-from-bracket fa-flip-horizontal"></i>
                    </div>
                    <div className="flex-container wide100pLess70px character_select_container height100p alignitemscenter">
                        <div className="wide100p character_name_block">
                            <span className="ch_name" data-i18n="Go back">Go back</span>
                        </div>
                    </div>
                </div>
            </div>
            <div id="inline_avatar_template" className="template_element">
                <div {...mergeSx('avatar inline_avatar flex alignitemscenter textAlignCenter', characterListStyles.inlineAvatar)}>
                    <img {...mergeSx('', characterListStyles.inlineAvatarImage)} alt="" src="/img/No-Image-Placeholder.svg" loading="lazy" decoding="async" />
                </div>
            </div>
            <div id="alternate_greetings_template" className="template_element">
                <div className="alternate_grettings flexFlowColumn flex-container">
                    <div className="title_restorable">
                        <h3><span data-i18n="Alternate Greetings" className="mdhotkey_location">Alternate Greetings</span></h3>
                        <div className="menu_button menu_button_icon add_alternate_greeting">
                            <i className="fa-solid fa-plus"></i>
                            <span data-i18n="Add">Add</span>
                        </div>
                    </div>
                    <small className="justifyLeft" data-i18n="Alternate_Greetings_desc">
                        Alternate first-message texts stored with the character card.
                    </small>
                    <hr />
                    <div className="alternate_greetings_list flexFlowColumn flex-container wide100p">
                        <strong className="alternate_grettings_hint margin-bot-10px">
                            <span data-i18n="alternate_greetings_hint_1">Click the</span> <i className="fa-solid fa-plus"></i> <span data-i18n="alternate_greetings_hint_2">button to get started!</span>
                        </strong>
                    </div>
                </div>
            </div>
            <div id="alternate_greeting_form_template" className="template_element">
                <div className="alternate_greeting">
                    <details open>
                        <summary>
                            <div className="title_restorable gap5px">
                                <div className="flex-container alignItemsCenter">
                                    <strong><span data-i18n="Alternate Greeting #">Alternate Greeting #</span><span className="greeting_index"></span></strong>
                                    <i className="editor_maximize fa-solid fa-expand right_menu_button" title="Expand the editor" data-i18n="[title]Expand the editor"></i>
                                </div>
                                <span className="expander"></span>
                                <div className="menu_button menu_button_icon move_up_alternate_greeting" title="Move up" data-i18n="[title]Move up">
                                    <i className="fa-solid fa-chevron-up"></i>
                                </div>
                                <div className="menu_button menu_button_icon move_down_alternate_greeting" title="Move down" data-i18n="[title]Move down">
                                    <i className="fa-solid fa-chevron-down"></i>
                                </div>
                                <div className="menu_button menu_button_icon delete_alternate_greeting">
                                    <i className="fa-solid fa-trash-alt"></i>
                                    <span data-i18n="Delete">Delete</span>
                                </div>
                            </div>
                        </summary>
                        <textarea data-macros="" name="alternate_greetings" data-i18n="[placeholder](This will be the first message from the character that starts every chat)" placeholder="(This will be the first message from the character that starts every chat)" className="text_pole textarea_compact alternate_greeting_text" defaultValue="" autoComplete="off" rows={12}></textarea>
                    </details>
                </div>
            </div>

            {/* Media Templates */}
            <div id="message_file_template" className="template_element">
                <div className={`mes_media_container mes_file_container ${stylex.props(fileFormStyles.fileContainer).className ?? ''}`}>
                    <div className="fa-lg fa-solid fa-file-alt mes_file_icon"></div>
                    <div className={`mes_file_name ${stylex.props(fileFormStyles.fileName).className ?? ''}`}></div>
                    <div className={`mes_file_size ${stylex.props(fileFormStyles.fileSize).className ?? ''}`}></div>
                    <div className="right_menu_button mes_file_open fa-solid fa-magnifying-glass" title="View contents" data-i18n="[title]View contents"></div>
                    <div className="right_menu_button mes_file_delete fa-solid fa-trash-can" title="Remove the file" data-i18n="[title]Remove the file"></div>
                </div>
            </div>

            <div id="message_image_template" className="template_element">
                <div {...mergeSx('mes_media_container mes_img_container', chatMediaPresentationClasses.imgContainer)}>
                    <div {...mergeSx('mes_img_controls', chatMediaPresentationClasses.imgControls)}>
                        <div title="Expand and zoom" {...mergeSx('right_menu_button fa-lg fa-solid fa-magnifying-glass mes_media_enlarge', chatMediaPresentationClasses.swipeButton)} data-i18n="[title]Expand and zoom"></div>
                        <div title="Caption" {...mergeSx('right_menu_button fa-lg fa-solid fa-envelope-open-text mes_img_caption', chatMediaPresentationClasses.caption)} data-i18n="[title]Caption"></div>
                        <div title="Delete" {...mergeSx('right_menu_button fa-lg fa-solid fa-trash-can mes_media_delete', chatMediaPresentationClasses.swipeButton)} data-i18n="[title]Delete"></div>
                    </div>
                    <img {...mergeSx('mes_img', chatMediaPresentationClasses.img())} alt="" src="/img/No-Image-Placeholder.svg" />
                </div>
            </div>

            <div id="message_video_template" className="template_element">
                <div {...mergeSx('mes_media_container mes_video_container', chatMediaPresentationClasses.videoContainer)}>
                    <div {...mergeSx('mes_video_controls', chatMediaPresentationClasses.videoControls)}>
                        <div title="Expand and zoom" {...mergeSx('right_menu_button fa-lg fa-solid fa-magnifying-glass mes_media_enlarge', chatMediaPresentationClasses.swipeButton)} data-i18n="[title]Expand and zoom"></div>
                        <div title="Caption" {...mergeSx('right_menu_button fa-lg fa-solid fa-envelope-open-text mes_img_caption', chatMediaPresentationClasses.caption)} data-i18n="[title]Caption"></div>
                        <div title="Delete" {...mergeSx('right_menu_button fa-lg fa-solid fa-trash-can mes_media_delete', chatMediaPresentationClasses.swipeButton)} data-i18n="[title]Delete"></div>
                    </div>
                    <video {...mergeSx('mes_video', chatMediaPresentationClasses.video)} controls preload="metadata"></video>
                </div>
            </div>

            <div id="message_gallery_controls" className="template_element">
                <div {...mergeSx('mes_img_swipes', chatMediaPresentationClasses.swipes)}>
                    <div title="Swipe left" {...mergeSx('right_menu_button fa-lg fa-solid fa-chevron-left mes_img_swipe_left', chatMediaPresentationClasses.swipeButton)} data-i18n="[title]Swipe left;[aria-label]Swipe left" role="button" aria-label="Swipe left" tabIndex={0}></div>
                    <div {...mergeSx('mes_img_swipe_counter', chatMediaPresentationClasses.swipeCounter)}>1/1</div>
                    <div title="Swipe right" {...mergeSx('right_menu_button fa-lg fa-solid fa-chevron-right mes_img_swipe_right', chatMediaPresentationClasses.swipeButton)} data-i18n="[title]Swipe right;[aria-label]Swipe right" role="button" aria-label="Swipe right" tabIndex={0}></div>
                </div>
            </div>

            <div id="message_audio_template" className="template_element">
                <div className={`mes_media_container mes_audio_container audio-player ${stylex.props(fileFormStyles.audioContainer).className ?? ''}`}>
                    <audio className="mes_audio" preload="auto" hidden></audio>
                    <div className="audio-player-header">
                        <div className="audio-player-title">Audio</div>
                        <div className="right_menu_button mes_media_delete fa-fw fa-solid fa-trash-can" title="Delete" data-i18n="[title]Delete"></div>
                    </div>
                    <div className="audio-player-controls">
                        <button className={`audio-player-play-pause right_menu_button fa-fw fa-solid fa-play ${stylex.props(fileFormStyles.audioControl).className ?? ''}`} title="Play" data-i18n="[title]Play"></button>
                        <div className="audio-player-time">
                            <span className="audio-player-current-time">0:00</span>
                            <span className="audio-player-time-separator">/</span>
                            <span className="audio-player-total-time">0:00</span>
                        </div>
                        <div className={`audio-player-progress ${stylex.props(fileFormStyles.audioProgress).className ?? ''}`}>
                            <div className={`audio-player-progress-bar ${stylex.props(fileFormStyles.audioProgressFill).className ?? ''}`}></div>
                        </div>
                        <div className="audio-player-volume-control">
                            <button className={`audio-player-volume right_menu_button fa-fw fa-solid fa-volume-high ${stylex.props(fileFormStyles.audioControl).className ?? ''}`} title="Mute" data-i18n="[title]Mute"></button>
                        </div>
                    </div>
                </div>
            </div>
            <div id="sheld" {...stylex.props(shellStyles.shell)}>
                <div id="chat" {...stylex.props(m3ChatStyles.chat, m3ChatStyles.mobileChatLayout, !ready && shellStyles.startupHidden)} inert={!ready}>
                    <WorkspaceMainChat />
                </div>
                <div id="chat_reply_actions" {...stylex.props(m3ChatStyles.replyActions, !ready && shellStyles.startupHidden)} inert={!ready} />
                <div id="form_sheld" inert={!ready} {...stylex.props(shellStyles.formShell, !ready && shellStyles.startupHidden, dragDropStyles.target)}>
                    {panels ? (
                        <DialogueDelMesControls {...panels.bulkDelete}>
                            {active => (
                                <div id="send_form" {...mergeSx('no-connection', composerStyles.mobileForm, composerStyles.shell)} hidden={active}>
                                    <div id="emberdesk-react-composer-host" className="wide100p"><ChatComposer {...panels.composer} /></div>
                                </div>
                            )}
                        </DialogueDelMesControls>
                    ) : <div id="send_form" {...mergeSx('no-connection', composerStyles.mobileForm, composerStyles.shell)} />}
                </div>
                {!ready && (
                    <div id="workspace-startup" {...stylex.props(startupStyles.root)}>
                        <div {...mergeSx('workspace-startup-chat', startupStyles.chat)}>
                            {startup === 'failed' ? (
                                <div {...mergeSx('workspace-startup-error', startupStyles.error)}>
                                    <p role="alert">{translate('Unable to start the workspace.')}</p>
                                    <button type="button" {...mergeSx('menu_button', startupStyles.reloadButton)} onClick={() => location.reload()}>
                                        {translate('Reload page')}
                                    </button>
                                </div>
                            ) : (
                                <>
                                    <div {...mergeSx('workspace-startup-lines', startupStyles.lines)} aria-hidden="true">
                                        <span {...stylex.props(startupStyles.skeletonBar)} />
                                        <span {...stylex.props(startupStyles.skeletonBar, startupStyles.skeletonBarShort)} />
                                    </div>
                                    <div {...mergeSx('workspace-startup-lines workspace-startup-lines-user', startupStyles.lines, startupStyles.linesUser)} aria-hidden="true">
                                        <span {...stylex.props(startupStyles.skeletonBar)} />
                                    </div>
                                    <output {...mergeSx('workspace-startup-status', startupStyles.status)}>{translate('Loading workspace…')}</output>
                                </>
                            )}
                        </div>
                        <div {...mergeSx('workspace-startup-composer', startupStyles.composer)} aria-hidden="true">
                            <span {...stylex.props(startupStyles.skeletonBar, startupStyles.composerLeft)} />
                            <span {...stylex.props(startupStyles.skeletonBar, startupStyles.composerRight)} />
                        </div>
                    </div>
                )}
            </div>
            {/* popups live outside sheld to avoid blur conflicts */}
            <div id="options" {...mergeSx('font-family-reset', optionsMenuStyles.shell)} style={{ display: "none" }}>
                {panels && <WorkspaceOptionsMenu {...panels.options} />}
            </div>
            <WorkspaceAuxiliaryPanels />
            <WorkspaceDeclarativePopupPanels />
            <WorkspaceWorkspacePopupPanels />
        </>
    );
}
