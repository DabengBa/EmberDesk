import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button, IconButton, Stack, Text } from '@astryxdesign/core';
import { HotkeysProvider, useHotkeys } from '@tanstack/react-hotkeys';
import { useMutation } from '@tanstack/react-query';
import { appHotkeys } from '../../lib/hotkeys/app-hotkeys';
import * as stylex from '@stylexjs/stylex';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
import type { AuthoringCommands } from '../../lib/workspace/commands';
import { createCharacterAuthoringSession, shouldApplyCharacterAuthoringSaveResult } from '../../lib/characters/authoring-model.ts';
import { CharacterTagManagerDialog } from '../fields/CharacterTagManagerDialog';
import { authoringStyles } from '../../styles/workspace-panels.styles.js';
import { WorkspacePanelShell } from '../panels/WorkspacePanelShell';
import { CharacterAuthoringTextReplaceDialog } from './CharacterAuthoringTextReplaceDialog';
import { resolveBoundWorldInfoBookName } from '../../lib/world-info/world-info-bound-book.ts';
import { type AuthoringManagementAction, type AuthoringWorkspacePanelState, AuthoringActionsMenu, AuthoringFieldLabel, AuthoringTextarea } from './AuthoringWorkspacePanelParts';
import { AuthoringWorkspacePanelBasics } from './AuthoringWorkspacePanelBasics';
import { AuthoringWorkspacePanelAdvanced } from './AuthoringWorkspacePanelAdvanced';
import { RubySwitch } from '../ruby/RubyCharacterInfo';

const EMPTY_AUTHORING_STATE: AuthoringWorkspacePanelState = {};
const localStyles = stylex.create({
    fieldsetReset: { borderWidth: 0, margin: 0, minWidth: 0, padding: 0 },
});

export function AuthoringWorkspacePanel(props: {
    kind: 'characterAuthoring';
    state?: unknown;
    commands?: AuthoringCommands;
    detailActionsHost?: HTMLElement | null;
}) {
    return (
        <HotkeysProvider scope="authoring">
            <AuthoringWorkspacePanelBody {...props} />
        </HotkeysProvider>
    );
}

function AuthoringWorkspacePanelBody({
    kind,
    state,
    commands,
    detailActionsHost,
}: {
    kind: 'characterAuthoring';
    state?: unknown;
    commands?: AuthoringCommands;
    detailActionsHost?: HTMLElement | null;
}) {
    useTranslated('');
    const bridgeState = state && typeof state === 'object' ? state as AuthoringWorkspacePanelState : EMPTY_AUTHORING_STATE;
    const title = bridgeState.title ?? 'Character Authoring';

    const worldNames = Array.isArray(bridgeState.worldNames)
        ? bridgeState.worldNames.filter((name): name is string => typeof name === 'string' && name.trim().length > 0)
        : [];
    const auxWorldNames = Array.isArray(bridgeState.auxWorldNames)
        ? bridgeState.auxWorldNames.filter((name): name is string => typeof name === 'string' && name.trim().length > 0)
        : [];
    const authoringDraft = bridgeState.draft;
    const authoringMode = bridgeState.mode ?? 'create';
    const managementActionDefs = bridgeState.managementActions;
    const initialSession = useMemo(() => createCharacterAuthoringSession(authoringDraft ?? {}, { mode: authoringMode }), [authoringDraft, authoringMode]);
    const [authoringSession, setAuthoringSession] = useState(initialSession);
    const [auxBooks, setAuxBooks] = useState<string[]>(auxWorldNames);
    const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
    const [advancedOpen, setAdvancedOpen] = useState(false);
    const [expandedField, setExpandedField] = useState<{ key: string; label: string } | null>(null);
    const [textReplaceOpen, setTextReplaceOpen] = useState(false);
    const [tagManagerOpen, setTagManagerOpen] = useState(false);
    const [avatarPreviewOverride, setAvatarPreviewOverride] = useState<string | null>(null);
    const [externalMediaAllowed, setExternalMediaAllowed] = useState(bridgeState.externalMediaAllowed === true);
    const [externalMediaSaving, setExternalMediaSaving] = useState(false);
    const [liveManagementActions, setLiveManagementActions] = useState<AuthoringManagementAction[] | null>(null);
    const saveGenerationRef = useRef(0);
    const saveInFlightRef = useRef<Promise<boolean> | null>(null);
    const canonicalVersionRef = useRef(initialSession.draft.canonicalCardVersion);

    const authoringCommandMutation = useMutation({
        mutationFn: async (payload: Record<string, unknown>) => await commands?.saveCharacterAuthoring?.(payload),
        retry: false,
    });

    // Reset the session state when the incoming draft is replaced — the
    // adjust-state-during-render pattern replaces the old reset effect; the
    // save-generation guard stays in an effect because refs are not written
    // during render.
    const [previousInitialSession, setPreviousInitialSession] = useState(initialSession);
    if (previousInitialSession !== initialSession) {
        setPreviousInitialSession(initialSession);
        setAuthoringSession(initialSession);
        setAuxBooks(auxWorldNames);
        setFieldErrors({});
        setAdvancedOpen(false);
        setExpandedField(null);
        setTextReplaceOpen(false);
        setTagManagerOpen(false);
        setAvatarPreviewOverride(null);
        setExternalMediaAllowed(bridgeState.externalMediaAllowed === true);
    }

    useEffect(() => {
        saveGenerationRef.current += 1;
        canonicalVersionRef.current = initialSession.draft.canonicalCardVersion;
    }, [initialSession]);

    const [previousManagementActionDefs, setPreviousManagementActionDefs] = useState(managementActionDefs);
    if (previousManagementActionDefs !== managementActionDefs) {
        setPreviousManagementActionDefs(managementActionDefs);
        setLiveManagementActions(null);
    }

    const updateDraft = (patch: Record<string, unknown>) => {
        setAuthoringSession((currentSession: typeof initialSession) => currentSession.update(patch));
        setFieldErrors({});
    };

    const rebaseSavedDraft = useCallback((submittedDraft: typeof initialSession.draft, result: unknown, generation: number) => {
        if (!shouldApplyCharacterAuthoringSaveResult({ generation, activeGeneration: saveGenerationRef.current, ok: true })) return;
        if (result && typeof result === 'object' && 'canonicalCardVersion' in result && typeof result.canonicalCardVersion === 'string') {
            canonicalVersionRef.current = result.canonicalCardVersion;
        }
        setAuthoringSession((currentSession: typeof initialSession) => {
            const savedDraft = result && typeof result === 'object' && 'canonicalCardVersion' in result
                && typeof result.canonicalCardVersion === 'string'
                ? { ...submittedDraft, canonicalCardVersion: result.canonicalCardVersion }
                : submittedDraft;
            if (currentSession.draft === submittedDraft) {
                return createCharacterAuthoringSession(savedDraft, { mode: authoringMode });
            }
            return currentSession.rebase(savedDraft);
        });
    }, [authoringMode, setAuthoringSession]);

    const submitDraft = useCallback(async (): Promise<boolean> => {
        if (textReplaceOpen) {
            return false;
        }
        if (saveInFlightRef.current) return await saveInFlightRef.current;
        if (authoringCommandMutation.isPending) return false;
        const submitResult = authoringSession.submit();
        if (!submitResult.ok) {
            setFieldErrors((submitResult.fieldErrors ?? {}) as Record<string, string>);
            return false;
        }

        setFieldErrors({});
        const saveGeneration = saveGenerationRef.current;
        const submittedDraft = authoringSession.draft;
        const savePromise = authoringCommandMutation.mutateAsync({
            ...(submitResult.payload ?? {}) as Record<string, unknown>,
            changedFields: [...authoringSession.dirtyFields],
        })
            .then((result) => {
                const ok = !(result && typeof result === 'object' && 'ok' in (result as Record<string, unknown>)
                    && (result as { ok?: boolean }).ok === false);
                if (!shouldApplyCharacterAuthoringSaveResult({
                    generation: saveGeneration,
                    activeGeneration: saveGenerationRef.current,
                    ok,
                })) {
                    return ok;
                }
                rebaseSavedDraft(submittedDraft, result, saveGeneration);
                return ok;
            })
            .catch(() => {
                // Mutation state carries the failed status; keep the dirty draft intact for retry.
                return false;
            });
        saveInFlightRef.current = savePromise;
        const ok = await savePromise;
        if (saveInFlightRef.current === savePromise) {
            saveInFlightRef.current = null;
        }
        return ok;
    }, [authoringCommandMutation, authoringSession, rebaseSavedDraft, textReplaceOpen]);
    const submitDraftRef = useRef(submitDraft);
    useEffect(() => {
        submitDraftRef.current = submitDraft;
    }, [submitDraft]);

    // Autosave: edit mode only — create-mode submits would mint a new card per pass.
    useEffect(() => {
        if (bridgeState.mode !== 'edit' || textReplaceOpen || !authoringSession.dirty) {
            return;
        }
        const timer = window.setTimeout(() => submitDraftRef.current(), 900);
        return () => window.clearTimeout(timer);
    }, [authoringSession, bridgeState.mode, textReplaceOpen]);

    const draft = authoringSession.draft as Record<string, unknown>;
    const stringDraft = (key: string) => (typeof draft[key] === 'string' ? draft[key] as string : '');
    const nameValue = stringDraft('name');
    const descriptionValue = stringDraft('description');
    const firstMessageValue = stringDraft('firstMessage');
    const tagsList = Array.isArray(draft.tags)
        ? draft.tags.filter((tag): tag is string => typeof tag === 'string')
        : [];

    const depthPrompt = draft.depthPrompt && typeof draft.depthPrompt === 'object'
        ? draft.depthPrompt as { prompt?: string; depth?: number | null; role?: string | number | null }
        : { prompt: '', depth: null, role: 'system' };
    const characterToolPayload = authoringSession.submit();
    const characterActionPayload = characterToolPayload.ok ? characterToolPayload.payload : undefined;
    const characterToolActionPayload = characterActionPayload ? { ...characterActionPayload, draft } : undefined;
    const withCurrentVersion = (request: Record<string, unknown>) => ({
        ...request,
        expectedCardJson: canonicalVersionRef.current,
        ...(request.draft && typeof request.draft === 'object'
            ? { draft: { ...request.draft, canonicalCardVersion: canonicalVersionRef.current } }
            : {}),
    });
    const isCreateMode = authoringMode === 'create';
    const isActionPending = authoringCommandMutation.isPending;
    const boundWorldInfoBookName = resolveBoundWorldInfoBookName(stringDraft('characterWorld'), worldNames);
    const applyAuxBooks = (next: string[]) => {
        setAuxBooks(next);
        void commands?.setAuxWorldBooks?.({ ...characterToolActionPayload, books: next });
    };
    const dirtyFieldSet = new Set(authoringSession.dirtyFields);
    const isFieldDirty = (key: string) => dirtyFieldSet.has(key);
    const advancedChips = [
        stringDraft('systemPrompt').trim() ? { label: translate('System prompt'), field: 'systemPrompt' } : null,
        stringDraft('postHistoryInstructions').trim() ? { label: translate('Post-history'), field: 'postHistoryInstructions' } : null,
        stringDraft('scenario').trim() ? { label: translate('Scenario'), field: 'scenario' } : null,
        (depthPrompt.prompt?.trim() || depthPrompt.depth != null) ? { label: `${translate('Depth prompt')} @${depthPrompt.depth ?? 4}`, field: 'depthPrompt.prompt' } : null,
        stringDraft('creator').trim() ? { label: translate('Creator'), field: 'creator' } : null,
        stringDraft('characterVersion').trim() ? { label: `${translate('Version')} ${stringDraft('characterVersion').trim()}`, field: 'characterVersion' } : null,
        stringDraft('creatorNotes').trim() ? { label: translate('Notes'), field: 'creatorNotes' } : null,
    ].filter((chip): chip is { label: string; field: string } => chip !== null);
    const greetings = Array.isArray(draft.alternateGreetings)
        ? draft.alternateGreetings.filter((greeting): greeting is string => typeof greeting === 'string')
        : [];
    const jumpToAdvancedField = (fieldKey: string) => {
        setAdvancedOpen(true);
        window.requestAnimationFrame(() => {
            const target = document.querySelector(`[data-react-authoring-field="${CSS.escape(fieldKey)}"]`);
            target?.scrollIntoView({ block: 'center', behavior: 'smooth' });
            (target?.querySelector('textarea, input, select') as HTMLElement | null)?.focus({ preventScroll: true });
        });
    };
    useEffect(() => {
        return () => {
            if (avatarPreviewOverride) {
                URL.revokeObjectURL(avatarPreviewOverride);
            }
        };
    }, [avatarPreviewOverride]);
    const avatarPreviewSrc = avatarPreviewOverride || bridgeState.avatarUrl || 'img/ai4.png';
    const [liveTokenSummary, setLiveTokenSummary] = useState<AuthoringWorkspacePanelState['tokenSummary']>();
    useEffect(() => {
        const total = document.getElementById('result_info_total_tokens');
        const permanent = document.getElementById('result_info_permanent_tokens');
        if (!total || !permanent) return;
        // The legacy counter finishes asynchronously after the authoring snapshot is published.
        const update = () => setLiveTokenSummary({ total: total.textContent?.trim(), permanent: permanent.textContent?.trim() });
        const observer = new MutationObserver(update);
        for (const node of [total, permanent]) observer.observe(node, { childList: true, subtree: true, characterData: true });
        update();
        return () => observer.disconnect();
    }, []);
    const tokenSummary = liveTokenSummary ?? bridgeState.tokenSummary;
    const tokenTotal = String(tokenSummary?.total ?? '').trim();
    const tokenPermanent = String(tokenSummary?.permanent ?? '').trim();
    const tokenPending = !/^\d+$/.test(tokenTotal);
    const managementActions = useMemo(
        () => (Array.isArray(managementActionDefs) ? managementActionDefs.filter(action => action && action.id) : [])
            .filter(action => !(isCreateMode && action.editAction)),
        [managementActionDefs, isCreateMode],
    );
    const getExpandedFieldValue = (key: string) =>
        key === 'depthPrompt.prompt' ? (depthPrompt.prompt ?? '') : stringDraft(key);
    const setExpandedFieldValue = (key: string, value: string) => {
        if (key === 'depthPrompt.prompt') {
            updateDraft({ depthPrompt: { ...depthPrompt, prompt: value } });
            return;
        }
        updateDraft({ [key]: value });
    };
    const refreshManagementActions = useCallback(() => {
        // The hidden select is the compatibility host; read live options so
        // extension-injected actions appear even if they were added post-mount.
        const dropdown = document.getElementById('char-management-dropdown');
        if (!(dropdown instanceof HTMLSelectElement)) {
            return;
        }
        setLiveManagementActions(
            Array.from(dropdown.options)
                .filter(option => option instanceof HTMLOptionElement && option.id)
                .map(option => ({
                    id: option.id,
                    label: option.textContent?.trim() || option.id,
                    danger: option.classList.contains('red_button'),
                    editAction: option.classList.contains('character-detail-edit-action'),
                }))
                .filter(action => !(isCreateMode && action.editAction)),
        );
    }, [isCreateMode]);

    const menuActions = liveManagementActions ?? managementActions;
    const tools = (
                <fieldset {...stylex.props(localStyles.fieldsetReset, isCreateMode ? authoringStyles.toolbar : null)} aria-label={translate('Character actions')}>
                    {isCreateMode && <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="menu_button"
                        xstyle={[authoringStyles.toolAction, authoringStyles.toolbarButton]}
                        isDisabled={isActionPending}
                        label={translate('World Info')}
                        onClick={() => void commands?.openWorldInfo?.(characterToolActionPayload)}
                    />}
                    {!isCreateMode ? (
                        <IconButton
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="menu_button"
                            xstyle={[authoringStyles.toolAction, authoringStyles.toolbarButton]}
                            isDisabled={isActionPending}
                            data-character-export-trigger=""
                            label={translate('Export')}
                            tooltip={translate('Export')}
                            icon={<i className="fa-solid fa-file-export" aria-hidden="true" />}
                            onClick={() => void (async () => {
                                if (!characterToolActionPayload) return;
                                const generation = saveGenerationRef.current;
                                if (saveInFlightRef.current && !await saveInFlightRef.current) return;
                                if (generation !== saveGenerationRef.current) return;
                                const exportSave = (async () => {
                                    try {
                                        const result = await commands?.exportAuthoring?.(withCurrentVersion(characterToolActionPayload));
                                        if (!result || typeof result !== 'object' || !('ok' in result) || result.ok !== true) return false;
                                        rebaseSavedDraft(authoringSession.draft, result, generation);
                                        return true;
                                    } catch { return false; }
                                })();
                                saveInFlightRef.current = exportSave;
                                await exportSave;
                                if (saveInFlightRef.current === exportSave) saveInFlightRef.current = null;
                            })()}
                        />
                    ) : null}
                    {!isCreateMode ? (
                        <IconButton
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="menu_button"
                            xstyle={[authoringStyles.toolAction, authoringStyles.toolbarButton]}
                            isDisabled={isActionPending}
                            label={translate('Find and replace')}
                            tooltip={translate('Find and replace text in the character card, bound world book, and current chat')}
                            icon={<i className="fa-solid fa-magnifying-glass" aria-hidden="true" />}
                            onClick={() => setTextReplaceOpen(true)}
                        />
                    ) : null}
                    <AuthoringActionsMenu
                        actions={isCreateMode ? menuActions : [...menuActions.filter(action => action.id !== 'delete_from_dropdown'), { id: 'manage-world-books', label: translate('Manage lorebooks') }, { id: 'delete_from_dropdown', label: translate('Delete'), danger: true }]}
                        disabled={isActionPending}
                        onOpen={refreshManagementActions}
                        onRun={async actionId => {
                            if (actionId === 'manage-world-books') {
                                await commands?.openWorldInfo?.(characterToolActionPayload);
                                return;
                            }
                            if (actionId === 'delete_from_dropdown') {
                                await commands?.deleteAuthoring?.(kind);
                                return;
                            }
                            if (actionId === 'replace_update') {
                                const generation = saveGenerationRef.current;
                                if (authoringSession.dirty && !await submitDraft()) return;
                                if (generation !== saveGenerationRef.current) return;
                            }
                            await commands?.runManagementAction?.({ ...characterToolActionPayload, actionId });
                        }}
                    />
                </fieldset>
    );

    const panelRef = useRef<HTMLElement>(null);
    const expandedOverlayRef = useRef<HTMLDivElement>(null);
    const expandedPreviousFocusRef = useRef<HTMLElement | null>(null);

    useEffect(() => {
        if (!expandedField) return;
        expandedPreviousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        const background = Array.from(document.body.children).filter((element): element is HTMLElement =>
            element instanceof HTMLElement && element !== expandedOverlayRef.current && !element.inert,
        );
        background.forEach(element => { element.inert = true; });
        return () => {
            background.forEach(element => { element.inert = false; });
            const previous = expandedPreviousFocusRef.current;
            expandedPreviousFocusRef.current = null;
            if (previous?.isConnected) {
                previous.focus({ preventScroll: true });
            }
        };
    }, [expandedField]);

    useHotkeys([
        {
            hotkey: appHotkeys['authoring.save'],
            callback: () => {
                void submitDraft();
            },
            options: { target: panelRef, ignoreInputs: false },
        },
        {
            hotkey: appHotkeys['authoring.save'],
            callback: () => {
                void submitDraft();
            },
            options: { enabled: Boolean(expandedField), ignoreInputs: false },
        },
        {
            hotkey: 'Escape',
            callback: () => {
                setExpandedField(null);
            },
            options: { enabled: Boolean(expandedField), ignoreInputs: false },
        },
    ]);

    return (
        <WorkspacePanelShell kind={kind} title={title} hideTitle={!isCreateMode} status={authoringCommandMutation.isError ? 'error' : 'success'} hideDiagnostics={true}>
            <section
                ref={panelRef}
                {...stylex.props(authoringStyles.panel)}
                role="presentation"
                data-doc-id="feature.character_library_panel term.character_card page.chat_workspace"
                data-react-authoring-owner={kind}
                data-react-authoring-mode={bridgeState.mode ?? 'create'}
                data-react-authoring-dirty={authoringSession.dirty ? 'true' : 'false'}
            >
                {!isCreateMode && detailActionsHost ? createPortal(tools, detailActionsHost) : tools}
                {!isCreateMode && typeof draft.avatar === 'string' && <RubySwitch key={draft.avatar} avatar={draft.avatar} />}
                <fieldset
                    {...stylex.props(authoringStyles.fields, localStyles.fieldsetReset)}
                >
                    <AuthoringWorkspacePanelBasics
                    draft={draft}
                    worldNames={worldNames}
                    auxBooks={auxBooks}
                    nameValue={nameValue}
                    dirty={authoringSession.dirty}
                    savePending={authoringCommandMutation.isPending}
                    saveError={authoringCommandMutation.isError}
                    isCreateMode={isCreateMode}
                    isActionPending={isActionPending}
                    tokenTotal={tokenTotal}
                    tokenPermanent={tokenPermanent}
                    tokenPending={tokenPending}
                    dirtyFieldSet={dirtyFieldSet}
                    fieldErrors={fieldErrors}
                    avatarPreviewSrc={avatarPreviewSrc}
                    boundWorldInfoBookName={boundWorldInfoBookName}
                    commands={commands}
                    characterToolActionPayload={characterToolActionPayload}
                    updateDraft={updateDraft}
                    applyAuxBooks={applyAuxBooks}
                    setAvatarPreviewOverride={setAvatarPreviewOverride}
                    setTagManagerOpen={setTagManagerOpen}
                    isFieldDirty={isFieldDirty}
                />
                    <Stack xstyle={[authoringStyles.section, authoringStyles.sectionFit]} data-react-authoring-section="content">
                        <label {...stylex.props(authoringStyles.field, authoringStyles.fieldFit)} htmlFor="authoring-description" data-react-authoring-field="description">
                            <AuthoringFieldLabel
                                text="Description"
                                dirty={isFieldDirty('description')}
                                meta={descriptionValue.trim() ? translate('${0} characters').replace('${0}', String(descriptionValue.length)) : undefined}
                                onExpand={() => setExpandedField({ key: 'description', label: 'Description' })}
                            />
                            <AuthoringTextarea
                                id="authoring-description"
                                fill
                                rows={4}
                                value={descriptionValue}
                                xstyle={[authoringStyles.textareaPreview, authoringStyles.authoringTextarea]}
                                placeholder={translate("Describe the character. Supports {{char}} and {{user}} macros.")}
                                onChange={(event) => updateDraft({ description: event.target.value })}
                            />
                        </label>
                        <label {...stylex.props(authoringStyles.field, authoringStyles.fieldFit)} htmlFor="authoring-first-message" data-react-authoring-field="firstMessage">
                            <AuthoringFieldLabel
                                text="First message"
                                dirty={isFieldDirty('firstMessage')}
                                meta={firstMessageValue.trim() ? translate('${0} characters').replace('${0}', String(firstMessageValue.length)) : undefined}
                                onExpand={() => setExpandedField({ key: 'firstMessage', label: 'First message' })}
                            />
                            <AuthoringTextarea
                                id="authoring-first-message"
                                fill
                                rows={3}
                                value={firstMessageValue}
                                xstyle={[authoringStyles.textareaPreview, authoringStyles.authoringTextarea]}
                                placeholder={translate("The opening message. Supports {{char}} and {{user}} macros.")}
                                onChange={(event) => updateDraft({ firstMessage: event.target.value })}
                            />
                        </label>
                        <Stack xstyle={authoringStyles.field} data-react-authoring-field="alternateGreetings">
                            <AuthoringFieldLabel
                                text="Alternate greetings"
                                dirty={isFieldDirty('alternateGreetings')}
                                meta={translate('${0} greetings').replace('${0}', String(greetings.length))}
                            />
                            <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                xstyle={authoringStyles.greetingAdd}
                                icon={<i className="fa-solid fa-pen-to-square" aria-hidden="true" />}
                                label={translate(greetings.length > 0 ? 'Manage greetings' : 'Add alternate greetings')}
                                onClick={() => void commands?.openAlternateGreetings?.(characterToolActionPayload)}
                            />

                        </Stack>
                    </Stack>
                    <AuthoringWorkspacePanelAdvanced
                    draft={draft}
                    depthPrompt={depthPrompt}
                    advancedOpen={advancedOpen}
                    advancedChips={advancedChips}
                    externalMediaAllowed={externalMediaAllowed}
                    externalMediaSaving={externalMediaSaving}
                    setExternalMediaAllowed={setExternalMediaAllowed}
                    setExternalMediaSaving={setExternalMediaSaving}
                    isCreateMode={isCreateMode}
                    isFieldDirty={isFieldDirty}
                    setAdvancedOpen={setAdvancedOpen}
                    setExpandedField={setExpandedField}
                    updateDraft={updateDraft}
                    jumpToAdvancedField={jumpToAdvancedField}
                    commands={commands}
                />
                </fieldset>
                {isCreateMode ? (
                    <Stack direction="horizontal" xstyle={authoringStyles.panelActions}>
                        <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="menu_button"
                            xstyle={authoringStyles.saveButton}
                            isDisabled={isActionPending}
                            tooltip={translate("Create character (Ctrl+S)")}
                            label={translate('Create')}
                            onClick={submitDraft}
                        />
                    </Stack>
                ) : null}
                {textReplaceOpen ? (
                    <CharacterAuthoringTextReplaceDialog
                        commands={{
                            ...commands,
                            previewTextReplace: async request => {
                                const generation = saveGenerationRef.current;
                                if (saveInFlightRef.current && !await saveInFlightRef.current) return { ok: false, reason: 'character_save_failed' };
                                if (generation !== saveGenerationRef.current) return { ok: false, reason: 'character_save_failed' };
                                const result = await commands?.previewTextReplace?.(withCurrentVersion({ ...request, skipAuthoringSave: !authoringSession.dirty }));
                                if (result && typeof result === 'object' && 'authoringSave' in result && request?.draft) {
                                    rebaseSavedDraft(request.draft, result.authoringSave, generation);
                                }
                                return result;
                            },
                            applyTextReplace: async request => {
                                const generation = saveGenerationRef.current;
                                if (saveInFlightRef.current && !await saveInFlightRef.current) return { ok: false, reason: 'character_save_failed' };
                                if (generation !== saveGenerationRef.current) return { ok: false, reason: 'character_save_failed' };
                                const result = await commands?.applyTextReplace?.(withCurrentVersion({ ...request, skipAuthoringSave: !authoringSession.dirty }));
                                if (result && typeof result === 'object' && 'authoringSave' in result && request?.draft) {
                                    rebaseSavedDraft(request.draft, result.authoringSave, generation);
                                }
                                return result;
                            },
                        }}
                        payload={characterToolActionPayload}
                        onClose={async (applied, keepOpen, worldName) => {
                            if (!applied) {
                                setTextReplaceOpen(false);
                                return { ok: true };
                            }

                            // Preview/apply already persisted the latest draft before mutating
                            // canonical storage. Saving again here would restore stale text.
                            if (saveInFlightRef.current && !await saveInFlightRef.current) {
                                return { ok: false, reason: 'character_save_failed' };
                            }

                            // Without a host command there is nothing to refresh from;
                            // closing is the only way out, so do not trap the dialog.
                            if (typeof commands?.closeTextReplace !== 'function') {
                                setTextReplaceOpen(false);
                                return { ok: true };
                            }

                            const result = await commands.closeTextReplace({ applied, worldName });
                            if (!result || typeof result !== 'object' || !('ok' in result) || result.ok !== true) {
                                return result && typeof result === 'object' && 'reason' in result ? result : { ok: false, reason: 'character_refresh_failed' };
                            }

                            const draft = (result as { draft?: unknown }).draft;
                            if (applied.card && (!draft || typeof draft !== 'object')) {
                                return { ok: false, reason: 'character_refresh_failed' };
                            }
                            if (draft && typeof draft === 'object') {
                                saveGenerationRef.current += 1;
                                const refreshed = createCharacterAuthoringSession(draft, { mode: authoringMode });
                                canonicalVersionRef.current = refreshed.draft.canonicalCardVersion;
                                setAuthoringSession(refreshed);
                            }
                            if (!keepOpen) setTextReplaceOpen(false);
                            return { ok: true };
                        }}
                    />
                ) : null}
                {tagManagerOpen ? (
                    <CharacterTagManagerDialog
                        values={tagsList}
                        onChange={next => updateDraft({ tags: next })}
                        onClose={() => setTagManagerOpen(false)}
                    />
                ) : null}
                {expandedField ? createPortal(
                    <Stack
                        ref={expandedOverlayRef}
                        xstyle={authoringStyles.modalOverlay}
                        role="presentation"
                        onMouseDown={(event) => {
                            event.stopPropagation();
                            if (event.target === event.currentTarget) {
                                setExpandedField(null);
                            }
                        }}
                        onMouseUp={event => event.stopPropagation()}
                        onClick={event => event.stopPropagation()}
                    >
                        <dialog open aria-modal="true" aria-label={translate(expandedField.label)} {...stylex.props(authoringStyles.modalCard)}>
                            <Stack direction="horizontal" xstyle={authoringStyles.modalHead}>
                                <Text as="span" xstyle={authoringStyles.modalTitle}>{translate(expandedField.label)}</Text>
                                <Text as="span" xstyle={authoringStyles.fieldMeta}>
                                    {translate('${0} characters').replace('${0}', String(getExpandedFieldValue(expandedField.key).length))}
                                </Text>
                                <IconButton
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    xstyle={authoringStyles.iconAction}
                                    label={translate("Close editor")}
                                    tooltip={translate("Close editor")}
                                    icon={<i className="fa-solid fa-xmark" aria-hidden="true" />}
                                    onClick={() => setExpandedField(null)}
                                />
                            </Stack>
                            <AuthoringTextarea
                                autoFocus
                                value={getExpandedFieldValue(expandedField.key)}
                                xstyle={authoringStyles.modalTextarea}
                                onChange={(event) => setExpandedFieldValue(expandedField.key, event.target.value)}
                            />
                            <Text as="p" xstyle={authoringStyles.modalHint}>
                                {translate('Esc to close. Ctrl+S saves now.')} {bridgeState.mode === 'edit' ? translate('Changes autosave.') : ''}
                            </Text>
                        </dialog>
                    </Stack>,
                    document.body,
                ) : null}
            </section>
        </WorkspacePanelShell>
    );
}
