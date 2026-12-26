import { Button, Divider, Heading, Stack, Text, TextArea } from '@astryxdesign/core';
import * as stylex from '@stylexjs/stylex';
import { characterListStyles } from '@/styles/character-contract.styles';
import { AppIcon } from '@/components/icons/AppIcon';

// Native-reuse entity/tag templates still cloned by legacy tag and avatar helpers.
function WorkspaceHostEntityTemplates() {
    const inlineAvatarStripClass = stylex.props(characterListStyles.inlineAvatarStrip, characterListStyles.inlineAvatarSmall, characterListStyles.bogusFolderAvatarBlock).className ?? '';
    const inlineAvatarClass = stylex.props(characterListStyles.inlineAvatar).className ?? '';
    const inlineAvatarImageClass = stylex.props(characterListStyles.inlineAvatarImage).className ?? '';
    return (
        <>
            <Stack id="tag_template" className="template_element">
                <Stack as="span" direction="horizontal" id="" className="tag">
                    <Stack as="span" direction="horizontal" className="tag_name" />
                    <AppIcon name="circle-xmark" size="sm" className="tag_remove" />
                </Stack>
            </Stack>
            <Stack id="bogus_folder_template" className="template_element">
                <Stack className="bogus_folder_select entity_block flex-container wide100p alignitemsflexstart">
                    <Stack className="avatar flex alignitemscenter textAlignCenter">
                        <AppIcon name="folder" size="lg" className="bogus_folder_icon" />
                    </Stack>
                    <Stack className="flex-container wide100pLess70px character_select_container">
                        <Stack className="wide100p character_name_block">
                            <Stack as="span" direction="horizontal" className="ch_name" />
                            <small className="ch_additional_info bogus_folder_counter"></small>
                        </Stack>
                        <small className="character_name_block_sub_line bogus_folder_hidden_counter"></small>
                        <Stack className={`bogus_folder_avatars_block avatars_inline avatars_inline_small tags tags_inline ${inlineAvatarStripClass}`.trim()} />
                    </Stack>
                </Stack>
            </Stack>
            <Stack id="inline_avatar_template" className="template_element">
                <Stack className={`avatar inline_avatar flex alignitemscenter textAlignCenter ${inlineAvatarClass}`.trim()}>
                    <img className={inlineAvatarImageClass} alt="" src="/img/No-Image-Placeholder.svg" loading="lazy" decoding="async" />
                </Stack>
            </Stack>
        </>
    );
}

// Native-reuse greeting templates still cloned by character authoring greeting dialogs.
function WorkspaceHostGreetingTemplates() {
    return (
        <>
            <Stack id="alternate_greetings_template" className="template_element">
                <Stack className="alternate_grettings flexFlowColumn flex-container">
                    <Stack className="title_restorable">
                        <Heading level={3}><Text as="span" data-i18n="Alternate Greetings">Alternate Greetings</Text></Heading>
                        <Stack className="menu_button menu_button_icon add_alternate_greeting">
                            <AppIcon name="plus" />
                            <Text as="span" data-i18n="Add">Add</Text>
                        </Stack>
                    </Stack>
                    <small data-i18n="Alternate_Greetings_desc">
                        Alternate first-message texts stored with the character card.
                    </small>
                    <Divider />
                    <Stack className="alternate_greetings_list flexFlowColumn flex-container wide100p">
                        <strong className="alternate_grettings_hint margin-bot-10px">
                            <Text as="span" data-i18n="alternate_greetings_hint_1">Click the</Text> <AppIcon name="plus" /> <Text as="span" data-i18n="alternate_greetings_hint_2">button to get started!</Text>
                        </strong>
                    </Stack>
                </Stack>
            </Stack>
            <Stack id="alternate_greeting_form_template" className="template_element">
                <Stack className="alternate_greeting">
                    <details open>
                        <summary aria-labelledby="alternate_greeting_title">
                            <Stack className="title_restorable gap5px">
                                <Stack direction="horizontal" align="center">
                                    <strong id="alternate_greeting_title"><Text as="span" data-i18n="Alternate Greeting #">Alternate Greeting #</Text><Stack as="span" direction="horizontal" className="greeting_index" /></strong>
                                    <Button variant="ghost" size="sm" isIconOnly icon={<AppIcon name="expand" />} className="editor_maximize right_menu_button" tooltip="Expand the editor" label="Expand the editor" data-i18n="[title]Expand the editor;[aria-label]Expand the editor" />
                                </Stack>
                                <Stack as="span" direction="horizontal" className="expander" />
                                <Stack direction="horizontal" className="menu_button menu_button_icon move_up_alternate_greeting" {...{ title: 'Move up' }} data-i18n="[title]Move up">
                                    <AppIcon name="chevron-up" />
                                </Stack>
                                <Stack direction="horizontal" className="menu_button menu_button_icon move_down_alternate_greeting" {...{ title: 'Move down' }} data-i18n="[title]Move down">
                                    <AppIcon name="chevron-down" />
                                </Stack>
                                <Stack className="menu_button menu_button_icon delete_alternate_greeting">
                                    <AppIcon name="trash-alt" />
                                    <Text as="span" data-i18n="Delete">Delete</Text>
                                </Stack>
                            </Stack>
                        </summary>
                        <TextArea label="Alternate greeting" isLabelHidden value={undefined as never} data-macros="" htmlName="alternate_greetings" data-i18n="[placeholder](This will be the first message from the character that starts every chat)" placeholder="(This will be the first message from the character that starts every chat)" controlClassName="text_pole textarea_compact alternate_greeting_text" autoComplete="off" rows={12} />
                    </details>
                </Stack>
            </Stack>
        </>
    );
}

export function WorkspaceHostTemplates() {
    return (
        <>
            <WorkspaceHostEntityTemplates />
            <WorkspaceHostGreetingTemplates />
        </>
    );
}
