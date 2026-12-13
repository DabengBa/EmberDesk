import * as stylex from '@stylexjs/stylex';
import type { CSSProperties } from 'react';
import type { CompiledStyles, StyleXStyles } from '@stylexjs/stylex';
import { characterListStyles, fileFormStyles } from '@/styles/character-contract.styles';
import { m3ChatStyles } from '../../styles/m3-chat.styles';
import { chatMediaPresentationClasses } from '../../compat/workspace-chat-media-presentation';

type MergeStyleArg = StyleXStyles | CompiledStyles | string | false | null | undefined;
type MergeSx = (legacyClass: string, ...styleList: MergeStyleArg[]) => { className: string; style?: CSSProperties };

type TemplatesProps = { mergeSx: MergeSx };

// Native-reuse entity/tag templates for the legacy workspace scripts.
function WorkspaceHostEntityTemplates({ mergeSx }: TemplatesProps) {
    return (
        <>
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
                                <button type="button" title="Message Actions" className="mes_button extraMesButtonsHint fa-solid fa-ellipsis" data-i18n="[title]Message Actions;[aria-label]Message Actions" aria-label="Message Actions"></button>
                                <div className="extraMesButtons">
                                    <button type="button" title="Translate message" {...mergeSx('mes_button mes_translate fa-solid fa-language', m3ChatStyles.translateAction)} data-i18n="[title]Translate message;[aria-label]Translate message" aria-label="Translate message"></button>
                                    <button type="button" title="Generate Image" {...mergeSx('mes_button sd_message_gen fa-solid fa-paintbrush', m3ChatStyles.generateImageAction)} data-i18n="[title]Generate Image;[aria-label]Generate Image" aria-label="Generate Image"></button>
                                    <button type="button" title="Narrate" {...mergeSx('mes_button mes_narrate fa-solid fa-bullhorn', m3ChatStyles.narrateAction)} data-i18n="[title]Narrate;[aria-label]Narrate" aria-label="Narrate"></button>

                                    <button type="button" title="Create branch" className="mes_button mes_create_branch fa-regular fa-code-branch" data-i18n="[title]Create Branch;[aria-label]Create branch" aria-label="Create branch"></button>
                                    <button type="button" title="Copy" className="mes_button mes_copy fa-solid fa-copy " data-i18n="[title]Copy;[aria-label]Copy" aria-label="Copy"></button>
                                </div>
                                <button type="button" title="Edit" className="mes_button mes_edit fa-solid fa-pencil " data-i18n="[title]Edit;[aria-label]Edit" aria-label="Edit"></button>
                            </div>
                            <div className="mes_edit_buttons">
                                <button type="button" className="mes_edit_done menu_button  fa-solid fa-check" title="Confirm" data-i18n="[title]Confirm;[aria-label]Confirm" aria-label="Confirm"></button>
                                <button type="button" className="mes_edit_copy menu_button  fa-solid fa-copy" title="Copy this message" data-i18n="[title]Copy this message;[aria-label]Copy this message" aria-label="Copy this message"></button>
                                <button type="button" className="mes_edit_add_reasoning menu_button fa-solid fa-lightbulb" title="Add a reasoning block" data-i18n="[title]Add a reasoning block;[aria-label]Add a reasoning block" aria-label="Add a reasoning block"></button>
                                <button type="button" className="mes_edit_delete menu_button  fa-solid fa-trash-can" title="Delete this message" data-i18n="[title]Delete this message;[aria-label]Delete this message" aria-label="Delete this message"></button>
                                <button type="button" className="mes_edit_up menu_button  fa-solid fa-chevron-up " title="Move message up" data-i18n="[title]Move message up;[aria-label]Move message up" aria-label="Move message up"></button>
                                <button type="button" className="mes_edit_down menu_button  fa-solid fa-chevron-down" title="Move message down" data-i18n="[title]Move message down;[aria-label]Move message down" aria-label="Move message down"></button>
                                <button type="button" className="mes_edit_cancel menu_button  fa-solid fa-xmark" title="Cancel" data-i18n="[title]Cancel;[aria-label]Cancel" aria-label="Cancel" data-action="cancel-edit"></button>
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
                                    <button type="button" className="mes_reasoning_edit_done menu_button edit_button fa-solid fa-check" title="Confirm" data-i18n="[title]Confirm Edit;[aria-label]Confirm Edit" aria-label="Confirm Edit"></button>
                                    <button type="button" className="mes_reasoning_delete menu_button edit_button fa-solid fa-trash-can" title="Remove reasoning" data-i18n="[title]Remove reasoning;[aria-label]Remove reasoning" aria-label="Remove reasoning"></button>
                                    <button type="button" className="mes_reasoning_edit_cancel menu_button edit_button fa-solid fa-xmark" title="Cancel edit" data-i18n="[title]Cancel edit;[aria-label]Cancel edit" aria-label="Cancel edit"></button>
                                    <button type="button" className="mes_reasoning_close_all mes_button fa-solid fa-minimize" title="Collapse all reasoning blocks" data-i18n="[title]Collapse all reasoning blocks;[aria-label]Collapse all reasoning blocks" aria-label="Collapse all reasoning blocks"></button>
                                    <button type="button" className="mes_reasoning_copy mes_button fa-solid fa-copy" title="Copy reasoning" data-i18n="[title]Copy reasoning;[aria-label]Copy reasoning" aria-label="Copy reasoning"></button>
                                    <button type="button" className="mes_reasoning_edit mes_button fa-solid fa-pencil" title="Edit reasoning" data-i18n="[title]Edit reasoning;[aria-label]Edit reasoning" aria-label="Edit reasoning"></button>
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
        </>
    );
}

// Native-reuse greeting and media templates for the legacy workspace scripts.
function WorkspaceHostMediaTemplates({ mergeSx }: TemplatesProps) {
    return (
        <>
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
                        <summary aria-labelledby="alternate_greeting_title">
                            <div className="title_restorable gap5px">
                                <div className="flex-container alignItemsCenter">
                                    <strong id="alternate_greeting_title"><span data-i18n="Alternate Greeting #">Alternate Greeting #</span><span className="greeting_index"></span></strong>
                                    <button type="button" className="editor_maximize fa-solid fa-expand right_menu_button" title="Expand the editor" aria-label="Expand the editor" data-i18n="[title]Expand the editor;[aria-label]Expand the editor"></button>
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


            <div id="message_gallery_controls" className="template_element">
                <div {...mergeSx('mes_img_swipes', chatMediaPresentationClasses.swipes)}>
                    <button type="button" title="Swipe left" {...mergeSx('right_menu_button fa-lg fa-solid fa-chevron-left mes_img_swipe_left', chatMediaPresentationClasses.swipeButton)} data-i18n="[title]Swipe left;[aria-label]Swipe left" aria-label="Swipe left"></button>
                    <div {...mergeSx('mes_img_swipe_counter', chatMediaPresentationClasses.swipeCounter)}>1/1</div>
                    <button type="button" title="Swipe right" {...mergeSx('right_menu_button fa-lg fa-solid fa-chevron-right mes_img_swipe_right', chatMediaPresentationClasses.swipeButton)} data-i18n="[title]Swipe right;[aria-label]Swipe right" aria-label="Swipe right"></button>
                </div>
            </div>
        </>
    );
}

export function WorkspaceHostTemplates(props: TemplatesProps) {
    return (
        <>
            <WorkspaceHostEntityTemplates mergeSx={props.mergeSx} />
            <WorkspaceHostMediaTemplates mergeSx={props.mergeSx} />
        </>
    );
}
