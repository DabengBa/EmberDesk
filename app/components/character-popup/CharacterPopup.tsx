import { Divider, Heading, Link, Stack, Text } from '@astryxdesign/core';
import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import type { CSSProperties, MouseEvent } from 'react';
import { ContractButton } from '../contract/ContractButton';
import { ContractIconButton } from '../contract/ContractIconButton';

import { translate, useTranslated } from '../../lib/i18n/index.ts';
import { useInlineDrawer } from '../../lib/workspace-drawer-service';
import { characterPopupStyles as styles } from './character-popup.styles';
import { animation_duration, animation_easing } from '../../lib/workspace-motion';
import { transitionOpacity } from '../../lib/chat/ui-motion';

function mergeSx(
    legacyClass: string,
    ...styleList: ReadonlyArray<StyleXStyles | false | null | undefined>
): { className: string; style?: CSSProperties } {
    const sx = stylex.props(...styleList);
    return {
        className: sx.className ? `${legacyClass} ${sx.className}` : legacyClass,
        style: sx.style as CSSProperties | undefined,
    };
}

type PromptFieldProps = {
    id: string;
    name: string;
    label: string;
    placeholder: string;
    rows: number;
    onFieldInput?: (id: string, value: string) => void;
};

function PromptField({ id, name, label, placeholder, rows, onFieldInput }: PromptFieldProps) {
    return <Stack>
        <Heading level={4} className="flex-container alignItemsBaseline">
            <Text as="span">{translate(label)}</Text>
            <ContractIconButton className="editor_maximize right_menu_button" xstyle={styles.maximizeButton} data-for={id} label="Expand the editor" nativeTitle title="Expand the editor" icon={<i className="fa-solid fa-expand" aria-hidden="true" />} />
        </Heading>
        <textarea id={id} onInput={event => onFieldInput?.(event.currentTarget.id, event.currentTarget.value)} name={name} data-macros data-i18n={`[placeholder]${placeholder}`} placeholder={placeholder} form="form_create" className="text_pole" autoComplete="off" rows={rows}></textarea>
        <Stack direction="horizontal" className="extension_token_counter">
            <Text as="span">{translate('Tokens:')}</Text> <Text as="span" data-token-counter={id}>counting...</Text>
        </Stack>
    </Stack>;
}

/**
 * Advanced Definitions popup markup (React-owned inside #character_popup).
 * React owns the close and confirm events. Field IDs,
 * form="form_create" associations, and data-macros attributes are preserved.
 */
export function CharacterPopup({ onFieldInput }: { onFieldInput?: (id: string, value: string) => void }) {
    const prompts = useInlineDrawer();
    const metadata = useInlineDrawer();
    useTranslated('');
    function onClose(event: MouseEvent<HTMLButtonElement>) {
        const popup = event.currentTarget.closest<HTMLElement>('#character_popup');
        if (!popup) return;
        transitionOpacity(popup, {
            opacity: 0,
            duration: animation_duration,
            easing: animation_easing,
            complete() { popup.style.display = 'none'; },
        });
    }
    function onConfirm(event: MouseEvent<HTMLButtonElement>) {
        const popup = event.currentTarget.closest<HTMLElement>('#character_popup');
        if (popup) popup.style.display = 'none';
    }
    return (
        <>
            <Stack id="character_popup_text" direction="horizontal" xstyle={styles.headerRow}>
                {/* Legacy script fills this heading with the character name
                    before the popup is shown; the fallback text keeps the
                    heading non-empty for assistive tech. */}
                <Heading level={3} id="character_popup-button-h3" {...mergeSx('margin0', styles.title)}>Character</Heading> <Text as="span">{translate('- Advanced Definitions')}</Text>
            </Stack>
            <Divider />
            <ContractIconButton id="character_cross" label="Close" onClick={onClose} icon={<i className="fa-solid fa-circle-xmark" aria-hidden="true" />} />
            <Stack className="inline-drawer">
                <button type="button" className="inline-drawer-toggle inline-drawer-header" data-workspace-inline="react" aria-label={translate('Prompt Overrides')} aria-expanded={prompts.open} onClick={prompts.onClick}>
                    <Heading level={4}>
                        <Text as="span">{translate('Prompt Overrides')}</Text>
                        <small>{translate('(For Chat Completion and Instruct Mode)')}</small>
                    </Heading>
                    <Stack as="span" direction="horizontal" className={`inline-drawer-icon fa-solid ${prompts.open ? 'fa-circle-chevron-up up' : 'fa-circle-chevron-down down'}`} />
                </button>
                <Stack ref={prompts.content} hidden={!prompts.open} xstyle={!prompts.open ? styles.hidden : undefined} className={`inline-drawer-content${prompts.open ? ' openInlineDrawer' : ''}`}>
                    <small>{translate("Insert {{original}} into either box to include the respective default prompt from system settings.")}</small>
                    <PromptField id="system_prompt_textarea" name="system_prompt" label="Main Prompt" placeholder={"Any contents here will replace the default Main Prompt used for this character.\n(v2 spec: system_prompt)"} rows={3} onFieldInput={onFieldInput} />
                    <PromptField id="post_history_instructions_textarea" name="post_history_instructions" label="Post-History Instructions" placeholder={"Any contents here will replace the default Post-History Instructions used for this character.\n(v2 spec: post_history_instructions)"} rows={3} onFieldInput={onFieldInput} />
                </Stack>
            </Stack>
            <Divider />
            <Stack className="inline-drawer">
                <button type="button" className="inline-drawer-toggle inline-drawer-header" data-workspace-inline="react" aria-expanded={metadata.open} onClick={metadata.onClick}>
                    <Heading level={4}>{/* This data-i18n attribute on the left is kept for backward compatibility, use the ones below when translating */}
                        <Text as="span">{translate("Creator's Metadata")}</Text>
                        <small>{translate('(Not sent with the AI Prompt)')}</small>
                    </Heading>
                    <Stack as="span" direction="horizontal" className={`inline-drawer-icon fa-solid ${metadata.open ? 'fa-circle-chevron-up up' : 'fa-circle-chevron-down down'}`} />
                </button>
                <Stack ref={metadata.content} hidden={!metadata.open} xstyle={!metadata.open ? styles.hidden : undefined} className={`inline-drawer-content${metadata.open ? ' openInlineDrawer' : ''}`}>
                    <small>{translate('Everything here is optional')}</small>
                    <Stack direction="horizontal" className="flex-container flexnowrap">
                        <Stack className="flex1">
                            <Heading level={4}>{translate('Created by')}</Heading>
                            <textarea id="creator_textarea" onInput={event => onFieldInput?.(event.currentTarget.id, event.currentTarget.value)} name="creator" data-i18n="[placeholder](Botmaker's name / Contact Info)" placeholder="(Botmaker's name / Contact info)" form="form_create" className="text_pole" autoComplete="off" rows={2}></textarea>
                        </Stack>
                        <Stack className="flex1">
                            <Heading level={4}>{translate('Character Version')}</Heading>
                            <textarea id="character_version_textarea" onInput={event => onFieldInput?.(event.currentTarget.id, event.currentTarget.value)} name="character_version" data-i18n="[placeholder](If you want to track character versions)" placeholder="(If you want to track character versions)" form="form_create" className="text_pole" autoComplete="off" rows={2}></textarea>
                        </Stack>
                    </Stack>
                    <Stack direction="horizontal" className="flex-container flexnowrap">
                        <Stack className="flex1">
                            <Heading level={4} className="flex-container alignItemsBaseline">
                                <Text as="span">{translate("Creator's Notes")}</Text>
                                <ContractIconButton className="editor_maximize" xstyle={styles.maximizeButton} data-for="creator_notes_textarea" label="Expand the editor" nativeTitle title="Expand the editor" icon={<i className="fa-solid fa-expand" aria-hidden="true" />} />
                            </Heading>
                            <textarea id="creator_notes_textarea" onInput={event => onFieldInput?.(event.currentTarget.id, event.currentTarget.value)} name="creator_notes" data-i18n="[placeholder](Describe the bot, give use tips, or list the chat models it has been tested on. This will be displayed in the character list.)" placeholder="(Describe the bot, give use tips, or list the chat models it has been tested on. This will be displayed in the character list.)" form="form_create" className="text_pole" autoComplete="off" rows={4}></textarea>
                        </Stack>
                        <Stack className="flex1">
                            <Heading level={4} className="flex-container alignItemsBaseline">
                                <Text as="span">{translate('Tags to Embed')}</Text>
                                <ContractIconButton className="editor_maximize" xstyle={styles.maximizeButton} data-for="tags_textarea" label="Expand the editor" nativeTitle title="Expand the editor" icon={<i className="fa-solid fa-expand" aria-hidden="true" />} />
                            </Heading>
                            <textarea id="tags_textarea" onInput={event => onFieldInput?.(event.currentTarget.id, event.currentTarget.value)} name="tags" data-i18n="[placeholder](Write a comma-separated list of tags)" placeholder="(Write a comma-separated list of tags)" form="form_create" className="text_pole" autoComplete="off" rows={4}></textarea>
                        </Stack>
                    </Stack>
                </Stack>
            </Stack>
            <Divider />
            <Stack id="scenario_div">
                <Heading level={4} className="flex-container alignItemsBaseline">
                    <Text as="span">{translate('Scenario')}</Text>
                    <ContractIconButton className="editor_maximize right_menu_button" xstyle={styles.maximizeButton} data-for="scenario_pole" label="Expand the editor" nativeTitle title="Expand the editor" icon={<i className="fa-solid fa-expand" aria-hidden="true" />} />
                    <Link href="usage/core-concepts/characterdesign/#scenario" className="notes-link" target="_blank" rel="noreferrer" aria-label="Scenario documentation">
                        <Stack as="span" direction="horizontal" className="fa-solid fa-circle-question note-link-span" aria-hidden="true" />
                    </Link>
                </Heading>
                <textarea id="scenario_pole" onInput={event => onFieldInput?.(event.currentTarget.id, event.currentTarget.value)} name="scenario" data-macros data-i18n="[placeholder](Circumstances and context of the interaction)" placeholder="(Circumstances and context of the interaction)" {...mergeSx('text_pole', styles.scenarioTextarea)} defaultValue="" autoComplete="off" form="form_create" rows={4}></textarea>
                <Stack direction="horizontal" className="extension_token_counter">
                    <Text as="span">{translate('Tokens:')}</Text> <Text as="span" data-token-counter="scenario_pole" data-token-permanent="true">counting...</Text>
                </Stack>
            </Stack>
            <Stack id="depth_prompt_div" direction="horizontal" className="flex-container">
                <Stack className="flex1">
                    <Heading level={4} className="flex-container alignItemsBaseline">
                        <Text as="span">{translate("Character's Note")}</Text>
                        <ContractIconButton className="editor_maximize right_menu_button" xstyle={styles.maximizeButton} data-for="depth_prompt_prompt" label="Expand the editor" nativeTitle title="Expand the editor" icon={<i className="fa-solid fa-expand" aria-hidden="true" />} />
                    </Heading>
                    <textarea id="depth_prompt_prompt" onInput={event => onFieldInput?.(event.currentTarget.id, event.currentTarget.value)} name="depth_prompt_prompt" data-macros className="text_pole" rows={5} autoComplete="off" form="form_create" data-i18n="[placeholder](Text to be inserted in-chat @ designated depth and role)" placeholder="(Text to be inserted in-chat @ designated depth and role)"></textarea>
                </Stack>
                <Stack>
                    <Heading level={4}>
                        <Text as="span">{translate('@ Depth')}</Text>
                    </Heading>
                    <input id="depth_prompt_depth" onInput={event => onFieldInput?.(event.currentTarget.id, event.currentTarget.value)} name="depth_prompt_depth" className="text_pole textarea_compact m-t-0" type="number" min="0" max="9999" defaultValue="4" form="form_create" data-i18n="[aria-label]@ Depth" aria-label="@ Depth" />
                    <Heading level={4}>
                        <Text as="span">{translate('Role')}</Text>
                    </Heading>
                    <select id="depth_prompt_role" onInput={event => onFieldInput?.(event.currentTarget.id, event.currentTarget.value)} name="depth_prompt_role" form="form_create" className="text_pole textarea_compact m-t-0" data-i18n="[aria-label]Role" aria-label="Role">
                        <option value="system" >{translate('System')}</option>
                        <option value="user" >{translate('User')}</option>
                        <option value="assistant" >{translate('Assistant')}</option>
                    </select>
                    <Stack direction="horizontal" className="extension_token_counter">
                        <Text as="span">{translate('Tokens:')}</Text> <Text as="span" data-token-counter="depth_prompt_prompt" data-token-permanent="true">counting...</Text>
                    </Stack>
                </Stack>
            </Stack>
            <ContractButton id="character_popup_ok" className="menu_button" xstyle={styles.confirmButton} label="Save" onClick={onConfirm} />
        </>
    );
}
