import { Divider, Heading } from '@astryxdesign/core';
import type { CSSProperties } from 'react';
import type { CompiledStyles, StyleXStyles } from '@stylexjs/stylex';
import { characterListStyles } from '@/styles/character-contract.styles';

type MergeStyleArg = StyleXStyles | CompiledStyles | string | false | null | undefined;
type MergeSx = (legacyClass: string, ...styleList: MergeStyleArg[]) => { className: string; style?: CSSProperties };

type TemplatesProps = { mergeSx: MergeSx };

// Native-reuse entity/tag templates still cloned by legacy tag and avatar helpers.
function WorkspaceHostEntityTemplates({ mergeSx }: TemplatesProps) {
    return (
        <>
            <div id="tag_template" className="template_element">
                <span id="" className="tag">
                    <span className="tag_name"></span>
                    <i className="fa-solid fa-circle-xmark tag_remove"></i>
                </span>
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
            <div id="inline_avatar_template" className="template_element">
                <div {...mergeSx('avatar inline_avatar flex alignitemscenter textAlignCenter', characterListStyles.inlineAvatar)}>
                    <img {...mergeSx('', characterListStyles.inlineAvatarImage)} alt="" src="/img/No-Image-Placeholder.svg" loading="lazy" decoding="async" />
                </div>
            </div>
        </>
    );
}

// Native-reuse greeting templates still cloned by character authoring greeting dialogs.
function WorkspaceHostGreetingTemplates() {
    return (
        <>
            <div id="alternate_greetings_template" className="template_element">
                <div className="alternate_grettings flexFlowColumn flex-container">
                    <div className="title_restorable">
                        <Heading level={3}><span data-i18n="Alternate Greetings" className="mdhotkey_location">Alternate Greetings</span></Heading>
                        <div className="menu_button menu_button_icon add_alternate_greeting">
                            <i className="fa-solid fa-plus"></i>
                            <span data-i18n="Add">Add</span>
                        </div>
                    </div>
                    <small className="justifyLeft" data-i18n="Alternate_Greetings_desc">
                        Alternate first-message texts stored with the character card.
                    </small>
                    <Divider />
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
        </>
    );
}

export function WorkspaceHostTemplates(props: TemplatesProps) {
    return (
        <>
            <WorkspaceHostEntityTemplates mergeSx={props.mergeSx} />
            <WorkspaceHostGreetingTemplates />
        </>
    );
}
