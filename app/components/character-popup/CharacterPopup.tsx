import { Button, Divider, Heading, IconButton, Link, NumberInput, Stack, Text, TextArea } from '@astryxdesign/core';
import * as stylex from '@stylexjs/stylex';
import type { MouseEvent } from 'react';

import { translate, useTranslated } from '../../lib/i18n/index.ts';
import { useInlineDrawer } from '../../lib/workspace-drawer-service';
import { characterPopupStyles as styles } from './character-popup.styles';
import { animation_duration, animation_easing } from '../../lib/workspace-motion';
import { transitionOpacity } from '../../lib/chat/ui-motion';
import { AppIcon } from '@/components/icons/AppIcon';

type PromptFieldProps = {
    id: string;
    name: string;
    label: string;
    placeholder: string;
    rows: number;
    onFieldInput?: (id: string, value: string) => void;
};

const UNCONTROLLED_TEXT: string = undefined as never;
const UNCONTROLLED_NUMBER: number = undefined as never;

function readFieldValue(target: EventTarget & HTMLElement): string {
    return (target as HTMLInputElement | HTMLTextAreaElement).value ?? '';
}

function PromptField({ id, name, label, placeholder, rows, onFieldInput }: PromptFieldProps) {
    return <Stack>
        <Heading level={4} xstyle={styles.fieldHeading}>
            <Text as="span">{translate(label)}</Text>
            <IconButton variant="ghost" className="editor_maximize right_menu_button" xstyle={styles.maximizeButton} data-for={id} label={translate('Expand the editor')} tooltip={translate('Expand the editor')} icon={<AppIcon name="expand" />} />
        </Heading>
        <TextArea id={id} size="sm" label={translate(label)} isLabelHidden htmlName={name} value={UNCONTROLLED_TEXT} onInput={event => onFieldInput?.(event.currentTarget.id, readFieldValue(event.currentTarget))} data-macros data-i18n={`[placeholder]${placeholder}`} placeholder={placeholder} {...({ form: 'form_create' } as Record<string, unknown>)} controlClassName="text_pole" autoComplete="off" rows={rows} />
        <Stack direction="horizontal">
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
                <Heading level={3} id="character_popup-button-h3" xstyle={styles.title}>Character</Heading> <Text as="span">{translate('- Advanced Definitions')}</Text>
            </Stack>
            <Divider />
            <IconButton id="character_cross" variant="ghost" label={translate('Close')} onClick={onClose} icon={<AppIcon name="circle-xmark" />} />
            <Stack className="inline-drawer">
                <Button type="button" variant="ghost" className="inline-drawer-toggle inline-drawer-header" data-workspace-inline="react" label={translate('Prompt Overrides')} aria-label={translate('Prompt Overrides')} aria-expanded={prompts.open} onClick={prompts.onClick}>
                    <Heading level={4}>
                        <Text as="span">{translate('Prompt Overrides')}</Text>
                        <small>{translate('(For Chat Completion and Instruct Mode)')}</small>
                    </Heading>
                    <Stack as="span" direction="horizontal" className={`inline-drawer-icon ${prompts.open ? 'up' : 'down'}`}><AppIcon name={prompts.open ? 'circle-chevron-up' : 'circle-chevron-down'} /></Stack>
                </Button>
                <Stack ref={prompts.content} hidden={!prompts.open} xstyle={!prompts.open ? styles.hidden : undefined} className={`inline-drawer-content${prompts.open ? ' openInlineDrawer' : ''}`}>
                    <small>{translate("Insert {{original}} into either box to include the respective default prompt from system settings.")}</small>
                    <PromptField id="system_prompt_textarea" name="system_prompt" label="Main Prompt" placeholder={"Any contents here will replace the default Main Prompt used for this character.\n(v2 spec: system_prompt)"} rows={3} onFieldInput={onFieldInput} />
                    <PromptField id="post_history_instructions_textarea" name="post_history_instructions" label="Post-History Instructions" placeholder={"Any contents here will replace the default Post-History Instructions used for this character.\n(v2 spec: post_history_instructions)"} rows={3} onFieldInput={onFieldInput} />
                </Stack>
            </Stack>
            <Divider />
            <Stack className="inline-drawer">
                <Button type="button" variant="ghost" className="inline-drawer-toggle inline-drawer-header" data-workspace-inline="react" label={translate("Creator's Metadata")} aria-expanded={metadata.open} onClick={metadata.onClick}>
                    <Heading level={4}>{/* This data-i18n attribute on the left is kept for backward compatibility, use the ones below when translating */}
                        <Text as="span">{translate("Creator's Metadata")}</Text>
                        <small>{translate('(Not sent with the AI Prompt)')}</small>
                    </Heading>
                    <Stack as="span" direction="horizontal" className={`inline-drawer-icon ${metadata.open ? 'up' : 'down'}`}><AppIcon name={metadata.open ? 'circle-chevron-up' : 'circle-chevron-down'} /></Stack>
                </Button>
                <Stack ref={metadata.content} hidden={!metadata.open} xstyle={!metadata.open ? styles.hidden : undefined} className={`inline-drawer-content${metadata.open ? ' openInlineDrawer' : ''}`}>
                    <small>{translate('Everything here is optional')}</small>
                    <Stack direction="horizontal" wrap="nowrap">
                        <Stack>
                            <Heading level={4}>{translate('Created by')}</Heading>
                            <TextArea id="creator_textarea" size="sm" label={translate('Created by')} isLabelHidden htmlName="creator" value={UNCONTROLLED_TEXT} onInput={event => onFieldInput?.(event.currentTarget.id, readFieldValue(event.currentTarget))} data-i18n="[placeholder](Botmaker's name / Contact Info)" placeholder="(Botmaker's name / Contact info)" {...({ form: 'form_create' } as Record<string, unknown>)} controlClassName="text_pole" autoComplete="off" rows={2} />
                        </Stack>
                        <Stack>
                            <Heading level={4}>{translate('Character Version')}</Heading>
                            <TextArea id="character_version_textarea" size="sm" label={translate('Character Version')} isLabelHidden htmlName="character_version" value={UNCONTROLLED_TEXT} onInput={event => onFieldInput?.(event.currentTarget.id, readFieldValue(event.currentTarget))} data-i18n="[placeholder](If you want to track character versions)" placeholder="(If you want to track character versions)" {...({ form: 'form_create' } as Record<string, unknown>)} controlClassName="text_pole" autoComplete="off" rows={2} />
                        </Stack>
                    </Stack>
                    <Stack direction="horizontal" wrap="nowrap">
                        <Stack>
                            <Heading level={4} xstyle={styles.fieldHeading}>
                                <Text as="span">{translate("Creator's Notes")}</Text>
                                <IconButton variant="ghost" className="editor_maximize" xstyle={styles.maximizeButton} data-for="creator_notes_textarea" label={translate('Expand the editor')} tooltip={translate('Expand the editor')} icon={<AppIcon name="expand" />} />
                            </Heading>
                            <TextArea id="creator_notes_textarea" size="sm" label={translate("Creator's Notes")} isLabelHidden htmlName="creator_notes" value={UNCONTROLLED_TEXT} onInput={event => onFieldInput?.(event.currentTarget.id, readFieldValue(event.currentTarget))} data-i18n="[placeholder](Describe the bot, give use tips, or list the chat models it has been tested on. This will be displayed in the character list.)" placeholder="(Describe the bot, give use tips, or list the chat models it has been tested on. This will be displayed in the character list.)" {...({ form: 'form_create' } as Record<string, unknown>)} controlClassName="text_pole" autoComplete="off" rows={4} />
                        </Stack>
                        <Stack>
                            <Heading level={4} xstyle={styles.fieldHeading}>
                                <Text as="span">{translate('Tags to Embed')}</Text>
                                <IconButton variant="ghost" className="editor_maximize" xstyle={styles.maximizeButton} data-for="tags_textarea" label={translate('Expand the editor')} tooltip={translate('Expand the editor')} icon={<AppIcon name="expand" />} />
                            </Heading>
                            <TextArea id="tags_textarea" size="sm" label={translate('Tags to Embed')} isLabelHidden htmlName="tags" value={UNCONTROLLED_TEXT} onInput={event => onFieldInput?.(event.currentTarget.id, readFieldValue(event.currentTarget))} data-i18n="[placeholder](Write a comma-separated list of tags)" placeholder="(Write a comma-separated list of tags)" {...({ form: 'form_create' } as Record<string, unknown>)} controlClassName="text_pole" autoComplete="off" rows={4} />
                        </Stack>
                    </Stack>
                </Stack>
            </Stack>
            <Divider />
            <Stack id="scenario_div">
                <Heading level={4} xstyle={styles.fieldHeading}>
                    <Text as="span">{translate('Scenario')}</Text>
                    <IconButton variant="ghost" className="editor_maximize right_menu_button" xstyle={styles.maximizeButton} data-for="scenario_pole" label={translate('Expand the editor')} tooltip={translate('Expand the editor')} icon={<AppIcon name="expand" />} />
                    <Link href="usage/core-concepts/characterdesign/#scenario" target="_blank" rel="noreferrer" aria-label="Scenario documentation">
                        <Stack as="span" direction="horizontal" aria-hidden="true"><AppIcon name="circle-question" /></Stack>
                    </Link>
                </Heading>
                <TextArea id="scenario_pole" size="sm" label={translate('Scenario')} isLabelHidden htmlName="scenario" value={UNCONTROLLED_TEXT} onInput={event => onFieldInput?.(event.currentTarget.id, readFieldValue(event.currentTarget))} data-macros data-i18n="[placeholder](Circumstances and context of the interaction)" placeholder="(Circumstances and context of the interaction)" controlClassName={`text_pole ${stylex.props(styles.scenarioTextarea).className ?? ''}`} autoComplete="off" {...({ form: 'form_create' } as Record<string, unknown>)} rows={4} />
                <Stack direction="horizontal">
                    <Text as="span">{translate('Tokens:')}</Text> <Text as="span" data-token-counter="scenario_pole" data-token-permanent="true">counting...</Text>
                </Stack>
            </Stack>
            <Stack id="depth_prompt_div" direction="horizontal">
                <Stack>
                    <Heading level={4} xstyle={styles.fieldHeading}>
                        <Text as="span">{translate("Character's Note")}</Text>
                        <IconButton variant="ghost" className="editor_maximize right_menu_button" xstyle={styles.maximizeButton} data-for="depth_prompt_prompt" label={translate('Expand the editor')} tooltip={translate('Expand the editor')} icon={<AppIcon name="expand" />} />
                    </Heading>
                    <TextArea id="depth_prompt_prompt" size="sm" label={translate("Character's Note")} isLabelHidden htmlName="depth_prompt_prompt" value={UNCONTROLLED_TEXT} onInput={event => onFieldInput?.(event.currentTarget.id, readFieldValue(event.currentTarget))} data-macros controlClassName="text_pole" rows={5} autoComplete="off" {...({ form: 'form_create' } as Record<string, unknown>)} data-i18n="[placeholder](Text to be inserted in-chat @ designated depth and role)" placeholder="(Text to be inserted in-chat @ designated depth and role)" />
                </Stack>
                <Stack>
                    <Heading level={4}>
                        <Text as="span">{translate('@ Depth')}</Text>
                    </Heading>
                    <NumberInput id="depth_prompt_depth" size="sm" label="@ Depth" isLabelHidden htmlName="depth_prompt_depth" value={UNCONTROLLED_NUMBER} onChange={() => {}} onInput={event => onFieldInput?.(event.currentTarget.id, readFieldValue(event.currentTarget))} controlClassName="text_pole textarea_compact m-t-0" min={0} max={9999} {...({ form: 'form_create' } as Record<string, unknown>)} />
                    <Heading level={4}>
                        <Text as="span">{translate('Role')}</Text>
                    </Heading>
                    <select id="depth_prompt_role" onInput={event => onFieldInput?.(event.currentTarget.id, readFieldValue(event.currentTarget))} name="depth_prompt_role" form="form_create" className="text_pole textarea_compact m-t-0" data-i18n="[aria-label]Role" aria-label="Role">
                        <option value="system" >{translate('System')}</option>
                        <option value="user" >{translate('User')}</option>
                        <option value="assistant" >{translate('Assistant')}</option>
                    </select>
                    <Stack direction="horizontal">
                        <Text as="span">{translate('Tokens:')}</Text> <Text as="span" data-token-counter="depth_prompt_prompt" data-token-permanent="true">counting...</Text>
                    </Stack>
                </Stack>
            </Stack>
            <Button id="character_popup_ok" className="menu_button" xstyle={styles.confirmButton} label={translate('Save')} onClick={onConfirm} />
        </>
    );
}
