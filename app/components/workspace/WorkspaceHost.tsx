import { Stack } from '@astryxdesign/core';
import { useEffect, useState, type CSSProperties } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { useLocation, useNavigate } from '@tanstack/react-router';
import * as stylex from '@stylexjs/stylex';
import { WorkspaceHostTemplates } from './WorkspaceHostTemplates';
import { WorkspaceHostTagViewTemplates } from './WorkspaceHostTagViewTemplates';
import { WorkspaceHostStartupOverlay } from './WorkspaceHostStartupOverlay';
import { WorkspaceHostSelectChatPopup } from './WorkspaceHostSelectChatPopup';
import { WorkspaceHostDialoguePopup } from './WorkspaceHostDialoguePopup';
import { composerStyles } from '../../styles/composer.styles';
import { characterShellStyles } from '../../styles/character-contract.styles';
import type { CompiledStyles, StyleXStyles } from '@stylexjs/stylex';
import {
    applyWorkspaceRouteTarget,
    getWorkspaceSessionStore,
    installWorkspaceRouteNavigator,
    parseWorkspaceRoutePath,
} from '../../stores/workspace-session-store';
import {
    teardownWorkspacePopupPanels as teardownDeclarativePopupPanels,
    activateDeclarativePopupPanels,
} from '../../lib/workspace/declarative-popup-panels';
import {
    teardownWorkspacePopupPanels as teardownWorkspacePopupPanelsStore,
    activateWorkspacePopupPanels,
} from '../../lib/workspace/popup-panels';
import { startWorkspace, useWorkspacePresentation, type WorkspacePanelProps } from './workspace-entry';
import { useWorkspaceDrawerState } from '../../lib/workspace-drawer-state';
import { ChatComposer } from '../composer/ChatComposer';
import { CharacterPopup } from '../character-popup/CharacterPopup';
import { RightNavPanel } from '../right-nav/RightNavPanel';
import { CharacterContextMenu } from '../context-menu/CharacterContextMenu';
import { ExportFormatPopup } from '../export-format/ExportFormatPopup';
import { WorkspacePromptPanel } from './WorkspacePromptPanel';
import { ReactWorkspaceShellChrome, WorkspaceOptionsMenu } from '../../workspace-panels';
import { WorldInfoPanel } from '../panels/WorldInfoPanel';
import { WorkspaceRegexPanel } from './WorkspaceRegexPanel';
import { regexSettingsStyles } from '../regex/regex-settings.styles';
import { WorkspaceSettingsPanel } from './WorkspaceSettingsPanel';
import { WorkspaceMainChat } from './WorkspaceMainChat';
import { WorkspaceAuxiliaryPanels } from './WorkspaceAuxiliaryPanels';
import { WorkspaceDeclarativePopupPanels } from './WorkspaceDeclarativePopupPanels';
import { WorkspaceWorkspacePopupPanels } from './WorkspaceWorkspacePopupPanels';
import { DialogueDelMesControls } from '../dialogue-popups/DialoguePopups';
import { workspaceBackgroundStyles } from './workspace-background.styles';
import { characterOverlayStyles } from '@/styles/character-contract.styles';
import { m3ChatStyles } from '../../styles/m3-chat.styles';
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
                        <WorldInfoPanel />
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
                    <Stack as="nav" id="left-nav-panel" {...withLegacyClass(drawerLegacyClass('left-nav-panel', 'drawer-content fillLeft', drawerState), stylex.props(shellStyles.drawerContent, shellStyles.leftNavGeometry, drawerAnimationStyles.open))}>
                        {panels && <div id="emberdesk-react-prompt-panel-host" {...stylex.props(mobileShellStyles.promptHost)}><WorkspacePromptPanel {...panels.prompt} /></div>}
                    </Stack>
                </div>
                <div id="rightNavHolder" className={`drawer ${stylex.props(shellStyles.drawer).className ?? ''}`}>
                    <Stack as="nav" id="right-nav-panel" {...withLegacyClass(drawerLegacyClass('right-nav-panel', 'drawer-content fillRight', drawerState), stylex.props(shellStyles.drawerContent, drawerAnimationStyles.open, shellStyles.rightNavPanel, characterShellStyles.authoringPanelDrawer))}>
                        {panels && <div id="emberdesk-react-right-nav-host" {...stylex.props(characterShellStyles.rightNavHost)}><RightNavPanel {...panels.library} /></div>}
                    </Stack>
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

                <WorkspaceHostDialoguePopup panels={panels} />
                <div id="character_popup" className={mergeSx('flex-container flexFlowColumn flexNoGap', characterShellStyles.popupShell).className}>
                    {panels && <CharacterPopup {...panels.character} />}
                </div>

                <WorkspaceHostSelectChatPopup panels={panels} />
                <WorkspaceHostTagViewTemplates />
            </div>
            <WorkspaceHostTemplates mergeSx={mergeSx} />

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
            {!ready && <WorkspaceHostStartupOverlay mergeSx={mergeSx} startup={startup} />}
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
