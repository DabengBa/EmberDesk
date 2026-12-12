import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import type { CSSProperties, MouseEvent } from 'react';
import { ContractButton } from '../contract/ContractButton';
import { ContractIconButton } from '../contract/ContractIconButton';

import { translate, useTranslated } from '@/compat/i18n.js';
import { useInlineDrawer } from '../../lib/workspace-drawer-service';
import { characterPopupStyles as styles } from './character-popup.styles';
import { animation_duration, animation_easing } from '../../lib/workspace-motion';
import { transitionOpacity } from '../../../public/scripts/chat-ui-motion.js';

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
            <div id="character_popup_text" {...stylex.props(styles.headerRow)}>
                {/* Legacy script fills this heading with the character name
                    before the popup is shown; the fallback text keeps the
                    heading non-empty for assistive tech. */}
                <h3 id="character_popup-button-h3" {...mergeSx('margin0', styles.title)}>Character</h3> <span >{translate('- Advanced Definitions')}</span>
            </div>
            <hr className="margin-bot-10px" />
            <ContractIconButton id="character_cross" label="Close" onClick={onClose} icon={<i className="fa-solid fa-circle-xmark" aria-hidden="true" />} />
            <div className="inline-drawer">
                <div className="inline-drawer-toggle inline-drawer-header" data-workspace-inline="react" role="button" tabIndex={0} aria-expanded={prompts.open} onClick={prompts.onClick} onKeyDown={prompts.onKeyDown}>
                    <h4>
                        <span >{translate('Prompt Overrides')}</span>
                        <small >{translate('(For Chat Completion and Instruct Mode)')}</small>
                    </h4>
                    <div className={`inline-drawer-icon fa-solid ${prompts.open ? 'fa-circle-chevron-up up' : 'fa-circle-chevron-down down'}`}></div>
                </div>
                <div ref={prompts.content} hidden={!prompts.open} className={`inline-drawer-content${prompts.open ? ' openInlineDrawer' : ''}`}>
                    <small >{translate("Insert {{original}} into either box to include the respective default prompt from system settings.")}</small>
                    <div>
                        <h4 className="flex-container alignItemsBaseline">
                            <span >{translate('Main Prompt')}</span>
                            <ContractIconButton className="editor_maximize right_menu_button" xstyle={styles.maximizeButton} data-for="system_prompt_textarea" label="Expand the editor" nativeTitle title="Expand the editor" icon={<i className="fa-solid fa-expand" aria-hidden="true" />} />
                        </h4>
                        <textarea id="system_prompt_textarea" onInput={event => onFieldInput?.(event.currentTarget.id, event.currentTarget.value)} name="system_prompt" data-macros data-i18n="[placeholder]Any contents here will replace the default Main Prompt used for this character. (v2 spec: system_prompt)" placeholder={"Any contents here will replace the default Main Prompt used for this character.\n(v2 spec: system_prompt)"} form="form_create" className="text_pole" autoComplete="off" rows={3}></textarea>
                        <div className="extension_token_counter">
                            <span >{translate('Tokens:')}</span> <span data-token-counter="system_prompt_textarea">counting...</span>
                        </div>
                    </div>
                    <div>
                        <h4 className="flex-container alignItemsBaseline">
                            <span >{translate('Post-History Instructions')}</span>
                            <ContractIconButton className="editor_maximize right_menu_button" xstyle={styles.maximizeButton} data-for="post_history_instructions_textarea" label="Expand the editor" nativeTitle title="Expand the editor" icon={<i className="fa-solid fa-expand" aria-hidden="true" />} />
                        </h4>
                        <textarea id="post_history_instructions_textarea" onInput={event => onFieldInput?.(event.currentTarget.id, event.currentTarget.value)} name="post_history_instructions" data-macros data-i18n="[placeholder]Any contents here will replace the default Post-History Instructions used for this character. (v2 spec: post_history_instructions)" placeholder={"Any contents here will replace the default Post-History Instructions used for this character.\n(v2 spec: post_history_instructions)"} form="form_create" className="text_pole" autoComplete="off" rows={3}></textarea>
                        <div className="extension_token_counter">
                            <span >{translate('Tokens:')}</span> <span data-token-counter="post_history_instructions_textarea">counting...</span>
                        </div>
                    </div>
                </div>
            </div>
            <hr />
            <div className="inline-drawer">
                <div className="inline-drawer-toggle inline-drawer-header" data-workspace-inline="react" role="button" tabIndex={0} aria-expanded={metadata.open} onClick={metadata.onClick} onKeyDown={metadata.onKeyDown}>
                    <h4>{/* This data-i18n attribute on the left is kept for backward compatibility, use the ones below when translating */}
                        <span >{translate("Creator's Metadata")}</span>
                        <small >{translate('(Not sent with the AI Prompt)')}</small>
                    </h4>
                    <div className={`inline-drawer-icon fa-solid ${metadata.open ? 'fa-circle-chevron-up up' : 'fa-circle-chevron-down down'}`}></div>
                </div>
                <div ref={metadata.content} hidden={!metadata.open} className={`inline-drawer-content${metadata.open ? ' openInlineDrawer' : ''}`}>
                    <small >{translate('Everything here is optional')}</small>
                    <div className="flex-container flexnowrap">
                        <div className="flex1">
                            <h4 >{translate('Created by')}</h4>
                            <textarea id="creator_textarea" onInput={event => onFieldInput?.(event.currentTarget.id, event.currentTarget.value)} name="creator" data-i18n="[placeholder](Botmaker's name / Contact Info)" placeholder="(Botmaker's name / Contact info)" form="form_create" className="text_pole" autoComplete="off" rows={2}></textarea>
                        </div>
                        <div className="flex1">
                            <h4 >{translate('Character Version')}</h4>
                            <textarea id="character_version_textarea" onInput={event => onFieldInput?.(event.currentTarget.id, event.currentTarget.value)} name="character_version" data-i18n="[placeholder](If you want to track character versions)" placeholder="(If you want to track character versions)" form="form_create" className="text_pole" autoComplete="off" rows={2}></textarea>
                        </div>
                    </div>
                    <div className="flex-container flexnowrap">
                        <div className="flex1">
                            <h4 className="flex-container alignItemsBaseline">
                                <span >{translate("Creator's Notes")}</span>
                                <ContractIconButton className="editor_maximize" xstyle={styles.maximizeButton} data-for="creator_notes_textarea" label="Expand the editor" nativeTitle title="Expand the editor" icon={<i className="fa-solid fa-expand" aria-hidden="true" />} />
                            </h4>
                            <textarea id="creator_notes_textarea" onInput={event => onFieldInput?.(event.currentTarget.id, event.currentTarget.value)} name="creator_notes" data-i18n="[placeholder](Describe the bot, give use tips, or list the chat models it has been tested on. This will be displayed in the character list.)" placeholder="(Describe the bot, give use tips, or list the chat models it has been tested on. This will be displayed in the character list.)" form="form_create" className="text_pole" autoComplete="off" rows={4}></textarea>
                        </div>
                        <div className="flex1">
                            <h4 className="flex-container alignItemsBaseline">
                                <span >{translate('Tags to Embed')}</span>
                                <ContractIconButton className="editor_maximize" xstyle={styles.maximizeButton} data-for="tags_textarea" label="Expand the editor" nativeTitle title="Expand the editor" icon={<i className="fa-solid fa-expand" aria-hidden="true" />} />
                            </h4>
                            <textarea id="tags_textarea" onInput={event => onFieldInput?.(event.currentTarget.id, event.currentTarget.value)} name="tags" data-i18n="[placeholder](Write a comma-separated list of tags)" placeholder="(Write a comma-separated list of tags)" form="form_create" className="text_pole" autoComplete="off" rows={4}></textarea>
                        </div>
                    </div>
                </div>
            </div>
            <hr />
            <div id="scenario_div">
                <h4 className="flex-container alignItemsBaseline">
                    <span >{translate('Scenario')}</span>
                    <ContractIconButton className="editor_maximize right_menu_button" xstyle={styles.maximizeButton} data-for="scenario_pole" label="Expand the editor" nativeTitle title="Expand the editor" icon={<i className="fa-solid fa-expand" aria-hidden="true" />} />
                    <a href="usage/core-concepts/characterdesign/#scenario" className="notes-link" target="_blank" rel="noreferrer" aria-label="Scenario documentation">
                        <span className="fa-solid fa-circle-question note-link-span" aria-hidden="true"></span>
                    </a>
                </h4>
                <textarea id="scenario_pole" onInput={event => onFieldInput?.(event.currentTarget.id, event.currentTarget.value)} name="scenario" data-macros data-i18n="[placeholder](Circumstances and context of the interaction)" placeholder="(Circumstances and context of the interaction)" {...mergeSx('text_pole', styles.scenarioTextarea)} defaultValue="" autoComplete="off" form="form_create" rows={4}></textarea>
                <div className="extension_token_counter">
                    <span >{translate('Tokens:')}</span> <span data-token-counter="scenario_pole" data-token-permanent="true">counting...</span>
                </div>
            </div>
            <div id="depth_prompt_div" className="flex-container">
                <div className="flex1">
                    <h4 className="flex-container alignItemsBaseline">
                        <span >{translate("Character's Note")}</span>
                        <ContractIconButton className="editor_maximize right_menu_button" xstyle={styles.maximizeButton} data-for="depth_prompt_prompt" label="Expand the editor" nativeTitle title="Expand the editor" icon={<i className="fa-solid fa-expand" aria-hidden="true" />} />
                    </h4>
                    <textarea id="depth_prompt_prompt" onInput={event => onFieldInput?.(event.currentTarget.id, event.currentTarget.value)} name="depth_prompt_prompt" data-macros className="text_pole" rows={5} autoComplete="off" form="form_create" data-i18n="[placeholder](Text to be inserted in-chat @ designated depth and role)" placeholder="(Text to be inserted in-chat @ designated depth and role)"></textarea>
                </div>
                <div>
                    <h4>
                        <span >{translate('@ Depth')}</span>
                    </h4>
                    <input id="depth_prompt_depth" onInput={event => onFieldInput?.(event.currentTarget.id, event.currentTarget.value)} name="depth_prompt_depth" className="text_pole textarea_compact m-t-0" type="number" min="0" max="9999" defaultValue="4" form="form_create" data-i18n="[aria-label]@ Depth" aria-label="@ Depth" />
                    <h4>
                        <span >{translate('Role')}</span>
                    </h4>
                    <select id="depth_prompt_role" onInput={event => onFieldInput?.(event.currentTarget.id, event.currentTarget.value)} name="depth_prompt_role" form="form_create" className="text_pole textarea_compact m-t-0" data-i18n="[aria-label]Role" aria-label="Role">
                        <option value="system" >{translate('System')}</option>
                        <option value="user" >{translate('User')}</option>
                        <option value="assistant" >{translate('Assistant')}</option>
                    </select>
                    <div className="extension_token_counter">
                        <span >{translate('Tokens:')}</span> <span data-token-counter="depth_prompt_prompt" data-token-permanent="true">counting...</span>
                    </div>
                </div>
            </div>
            <ContractButton id="character_popup_ok" className="menu_button" xstyle={styles.confirmButton} label="Save" onClick={onConfirm} />
        </>
    );
}
