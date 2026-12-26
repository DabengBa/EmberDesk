import { Button, CheckboxInput, Heading, NumberInput, Selector, Stack, TextInput } from '@astryxdesign/core';
import * as stylex from '@stylexjs/stylex';
import { translate } from '../../lib/i18n/index.ts';
import { authoringStyles } from '../../styles/workspace-panels.styles.js';
import type { AuthoringCommands } from '../../lib/workspace/commands';
import { AppIcon } from '@/components/icons/AppIcon';
import { AuthoringFieldLabel, AuthoringTextarea } from './AuthoringWorkspacePanelParts';

export function AuthoringWorkspacePanelAdvanced({
    draft,
    depthPrompt,
    advancedOpen,
    advancedChips,
    externalMediaAllowed,
    externalMediaSaving,
    setExternalMediaAllowed,
    setExternalMediaSaving,
    isCreateMode,
    isFieldDirty,
    setAdvancedOpen,
    setExpandedField,
    updateDraft,
    jumpToAdvancedField,
    commands,
}: {
    draft: Record<string, unknown>;
    depthPrompt: { prompt?: string; depth?: number | null; role?: string | number | null };
    advancedOpen: boolean;
    advancedChips: { label: string; field: string }[];
    externalMediaAllowed: boolean;
    externalMediaSaving: boolean;
    setExternalMediaAllowed: (allowed: boolean) => void;
    setExternalMediaSaving: (saving: boolean) => void;
    isCreateMode: boolean;
    isFieldDirty: (key: string) => boolean;
    setAdvancedOpen: (open: boolean | ((current: boolean) => boolean)) => void;
    setExpandedField: (field: { key: string; label: string } | null) => void;
    updateDraft: (patch: Record<string, unknown>) => void;
    jumpToAdvancedField: (field: string) => void;
    commands?: AuthoringCommands;
}) {
    const stringDraft = (key: string) => (typeof draft[key] === 'string' ? draft[key] as string : '');
    return (
        <section {...stylex.props(authoringStyles.advancedSection)} data-react-authoring-section="advanced">
            <Stack direction="horizontal" xstyle={authoringStyles.advancedHead}>
                <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    xstyle={authoringStyles.advancedToggle}
                    aria-expanded={advancedOpen}
                    aria-controls="character-authoring-advanced-body"
                    icon={(
                        <AppIcon
                            name="chevron-down"
                            xstyle={[authoringStyles.advancedToggleIcon, advancedOpen ? authoringStyles.advancedToggleIconOpen : null]}
                        />
                    )}
                    label={translate("Advanced")}
                    onClick={() => setAdvancedOpen(open => !open)}
                />
                {advancedChips.length > 0 ? (
                    <Stack as="span" direction="horizontal" xstyle={authoringStyles.advancedChips}>
                        {advancedChips.slice(0, 3).map(chip => (
                            <Button
                                key={chip.field}
                                type="button"
                                size="sm"
                                variant="ghost"
                                data-react-authoring-chip=""
                                xstyle={authoringStyles.advancedChipButton}
                                tooltip={translate('Jump to ${0}').replace('${0}', chip.label)}
                                label={chip.label}
                                onClick={() => jumpToAdvancedField(chip.field)}
                            />
                        ))}
                        {advancedChips.length > 3 ? (
                            <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                data-react-authoring-chip=""
                                xstyle={authoringStyles.advancedChipButton}
                                tooltip={translate('Show ${0} more — jump to ${1}').replace('${0}', String(advancedChips.length - 3)).replace('${1}', advancedChips[3].label)}
                                label={`+${advancedChips.length - 3}`}
                                onClick={() => jumpToAdvancedField(advancedChips[3].field)}
                            />
                        ) : null}
                    </Stack>
                ) : null}
            </Stack>
            <Stack xstyle={[authoringStyles.advancedClip, advancedOpen ? authoringStyles.advancedClipOpen : null]}>
                <Stack id="character-authoring-advanced-body" inert={!advancedOpen} aria-hidden={!advancedOpen} xstyle={authoringStyles.advancedBody}>
                    {!isCreateMode && typeof draft.avatar === 'string' && draft.avatar ? (
                        <CheckboxInput
                            size="sm"
                            label={translate('Allow external CSS resources for this character')}
                            value={externalMediaAllowed}
                            isDisabled={externalMediaSaving}
                            onChange={allowed => {
                                const characterId = draft.avatar as string;
                                setExternalMediaAllowed(allowed);
                                setExternalMediaSaving(true);
                                void Promise.resolve(commands?.setExternalMediaAllowed?.({ characterId, allowed })).then(result => {
                                    if (result === false) setExternalMediaAllowed(!allowed);
                                }).catch(() => setExternalMediaAllowed(!allowed)).finally(() => setExternalMediaSaving(false));
                            }}
                        />
                    ) : null}
                    <Stack xstyle={authoringStyles.advancedSubgroup}>
                        <Heading level={4} {...stylex.props(authoringStyles.subsectionLabel)}>{translate("Prompt overrides")}</Heading>
                        <label {...stylex.props(authoringStyles.field)} htmlFor="authoring-system-prompt" data-react-authoring-field="systemPrompt">
                            <AuthoringFieldLabel text="System prompt" dirty={isFieldDirty('systemPrompt')} meta={stringDraft('systemPrompt').trim() ? translate('${0} characters').replace('${0}', String(stringDraft('systemPrompt').length)) : undefined} onExpand={() => setExpandedField({ key: 'systemPrompt', label: translate('System prompt') })} />
                            <AuthoringTextarea id="authoring-system-prompt" rows={2} value={stringDraft('systemPrompt')} placeholder={translate("Replaces the default main prompt. Use {{original}} to include it.")} onChange={(event) => updateDraft({ systemPrompt: event.target.value })} />
                        </label>
                        <label {...stylex.props(authoringStyles.field)} htmlFor="authoring-post-history-instructions" data-react-authoring-field="postHistoryInstructions">
                            <AuthoringFieldLabel text="Post-history instructions" dirty={isFieldDirty('postHistoryInstructions')} meta={stringDraft('postHistoryInstructions').trim() ? translate('${0} characters').replace('${0}', String(stringDraft('postHistoryInstructions').length)) : undefined} onExpand={() => setExpandedField({ key: 'postHistoryInstructions', label: 'Post-history instructions' })} />
                            <AuthoringTextarea id="authoring-post-history-instructions" rows={2} value={stringDraft('postHistoryInstructions')} placeholder={translate("Replaces the default post-history instructions. Use {{original}} to include it.")} onChange={(event) => updateDraft({ postHistoryInstructions: event.target.value })} />
                        </label>
                    </Stack>
                    <Stack xstyle={authoringStyles.advancedSubgroup}>
                        <Heading level={4} {...stylex.props(authoringStyles.subsectionLabel)}>{translate("Definition")}</Heading>
                        <label {...stylex.props(authoringStyles.field)} htmlFor="authoring-scenario" data-react-authoring-field="scenario">
                            <AuthoringFieldLabel text="Scenario" dirty={isFieldDirty('scenario')} meta={stringDraft('scenario').trim() ? translate('${0} characters').replace('${0}', String(stringDraft('scenario').length)) : undefined} onExpand={() => setExpandedField({ key: 'scenario', label: translate('Scenario') })} />
                            <AuthoringTextarea id="authoring-scenario" rows={2} value={stringDraft('scenario')} onChange={(event) => updateDraft({ scenario: event.target.value })} />
                        </label>
                    </Stack>
                    <Stack xstyle={authoringStyles.advancedSubgroup}>
                        <Heading level={4} {...stylex.props(authoringStyles.subsectionLabel)}>{translate("Character's note")}</Heading>
                        <label {...stylex.props(authoringStyles.field)} htmlFor="authoring-depth-prompt" data-react-authoring-field="depthPrompt.prompt">
                            <AuthoringFieldLabel text="Depth prompt" dirty={isFieldDirty('depthPrompt')} meta={depthPrompt.prompt?.trim() ? translate('${0} characters').replace('${0}', String(depthPrompt.prompt.length)) : undefined} onExpand={() => setExpandedField({ key: 'depthPrompt.prompt', label: 'Depth prompt' })} />
                            <AuthoringTextarea id="authoring-depth-prompt" rows={2} value={depthPrompt.prompt ?? ''} placeholder={translate("Inserted in-chat at the chosen depth and role.")} onChange={(event) => updateDraft({ depthPrompt: { ...depthPrompt, prompt: event.target.value } })} />
                        </label>
                        <Stack direction="horizontal" xstyle={authoringStyles.fieldRow}>
                            <Stack xstyle={authoringStyles.fieldRowItem}>
                                <Stack xstyle={authoringStyles.field} data-react-authoring-field="depthPrompt.depth">
                                    <AuthoringFieldLabel text="Depth" dirty={isFieldDirty('depthPrompt')} />
                                    <NumberInput size="sm" label={translate('Depth')} isLabelHidden controlClassName={`text_pole ${stylex.props(authoringStyles.control).className ?? ''}`} min={0} value={depthPrompt.depth ?? null} onChange={(value) => updateDraft({ depthPrompt: { ...depthPrompt, depth: value } })} />
                                </Stack>
                            </Stack>
                            <Stack xstyle={authoringStyles.fieldRowItem}>
                                <Stack xstyle={authoringStyles.field} data-react-authoring-field="depthPrompt.role">
                                    <AuthoringFieldLabel text="Depth role" dirty={isFieldDirty('depthPrompt')} />
                                    <Selector
                                        size="sm"
                                        label={translate('Depth role')}
                                        isLabelHidden
                                        controlClassName={`text_pole ${stylex.props(authoringStyles.control).className ?? ''}`}
                                        value={String(depthPrompt.role ?? 'system')}
                                        options={[
                                            { value: 'system', label: translate('System') },
                                            { value: 'user', label: translate('User') },
                                            { value: 'assistant', label: translate('Assistant') },
                                        ]}
                                        onChange={(value) => updateDraft({ depthPrompt: { ...depthPrompt, role: value } })}
                                    />
                                </Stack>
                            </Stack>
                        </Stack>
                    </Stack>
                    <Stack xstyle={authoringStyles.advancedSubgroup}>
                        <Heading level={4} {...stylex.props(authoringStyles.subsectionLabel)}>{translate("Creator metadata")}</Heading>
                        <Stack direction="horizontal" xstyle={authoringStyles.fieldRow}>
                            <Stack xstyle={authoringStyles.fieldRowItem}>
                                <Stack xstyle={authoringStyles.field} data-react-authoring-field="creator">
                                    <AuthoringFieldLabel text="Creator" dirty={isFieldDirty('creator')} />
                                    <TextInput size="sm" label={translate('Creator')} isLabelHidden controlClassName={`text_pole ${stylex.props(authoringStyles.control).className ?? ''}`} value={stringDraft('creator')} onChange={(value) => updateDraft({ creator: value })} />
                                </Stack>
                            </Stack>
                            <Stack xstyle={authoringStyles.fieldRowItem}>
                                <Stack xstyle={authoringStyles.field} data-react-authoring-field="characterVersion">
                                    <AuthoringFieldLabel text="Character version" dirty={isFieldDirty('characterVersion')} />
                                    <TextInput size="sm" label={translate('Character version')} isLabelHidden controlClassName={`text_pole ${stylex.props(authoringStyles.control).className ?? ''}`} value={stringDraft('characterVersion')} onChange={(value) => updateDraft({ characterVersion: value })} />
                                </Stack>
                            </Stack>
                        </Stack>
                        <label {...stylex.props(authoringStyles.field)} htmlFor="authoring-creator-notes" data-react-authoring-field="creatorNotes">
                            <AuthoringFieldLabel text="Creator notes" dirty={isFieldDirty('creatorNotes')} meta={stringDraft('creatorNotes').trim() ? translate('${0} characters').replace('${0}', String(stringDraft('creatorNotes').length)) : undefined} onExpand={() => setExpandedField({ key: 'creatorNotes', label: 'Creator notes' })} />
                            <AuthoringTextarea id="authoring-creator-notes" rows={2} value={stringDraft('creatorNotes')} placeholder={translate("Shown in the character list. Not sent to the model.")} onChange={(event) => updateDraft({ creatorNotes: event.target.value })} />
                        </label>
                    </Stack>
                </Stack>
            </Stack>
        </section>
    );
}
