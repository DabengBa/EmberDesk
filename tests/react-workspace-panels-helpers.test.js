import { describe, expect, jest, test } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {

    getDefaultWorkspaceReactFeatures,
    isReactWorkspacePanelEnabled,
} from '../public/scripts/workspace-panels-react-bridge.js';
import * as workspacePanelsBridge from '../public/scripts/workspace-panels-react-bridge.js';
import * as workspacePanelHostController from '../public/scripts/workspace-panel-host-controller.js';
import {
    WORKSPACE_PANEL_MOUNT_FALLBACK_REASONS,
    WORKSPACE_PANEL_MOUNT_STATUSES,
    createWorkspacePanelFallbackResult,
    createWorkspacePanelMountedResult,
} from '../public/scripts/workspace-panel-mount-contract.js';
import {
    createWorkspacePanelCommandPort,
    createWorkspacePanelStateChangeHandler,
} from '../public/scripts/workspace-panel-host-controller.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

function read(relativePath) {
    return fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
}

describe('React workspace panels bridge helpers', () => {
    test('uses a default sole-owner feature payload for retired workspace panel islands', () => {
        expect(getDefaultWorkspaceReactFeatures()).toEqual({
            reactPanels: {
                mainChatMessageList: true,
                worldInfo: true,
                characterAuthoring: true,
            },
            reactPages: {
                settings: true,
            },
        });

        expect(isReactWorkspacePanelEnabled('worldInfo')).toBe(true);
        expect(isReactWorkspacePanelEnabled('mainChatMessageList')).toBe(true);
    });

    test('does not advertise the retired Background Library in React contracts', () => {
        const workspacePanelSource = read('app/workspace-panels.tsx');
        const workspacePanelStoreSource = read('app/stores/workspace-panel-store.js');
        const compatibilityBridgeSource = read('app/compat/global-compatibility-bridge.js');
        const workspaceCommandsSource = read('app/compat/workspace-commands.ts');
        const bridgeSource = read('public/scripts/workspace-panels-react-bridge.js');

        expect(getDefaultWorkspaceReactFeatures().reactPanels).not.toHaveProperty('backgroundLibrary');
        expect(workspacePanelSource).not.toContain('backgroundLibrary');
        expect(workspacePanelStoreSource).not.toContain('backgroundLibrary');
        expect(compatibilityBridgeSource).not.toContain('backgroundLibrary');
        expect(workspaceCommandsSource).not.toContain('backgroundLibrary');
        expect(bridgeSource).not.toContain('backgroundLibrary');
    });

    test('reads individual panel enablement without enabling unrelated panels', () => {
        const features = {
            reactPanels: {
                mainChatMessageList: true,
                worldInfo: true,
            },
        };

        expect(isReactWorkspacePanelEnabled('worldInfo', features)).toBe(true);
        expect(isReactWorkspacePanelEnabled('mainChatMessageList', features)).toBe(true);
        expect(isReactWorkspacePanelEnabled('extensionsHost', features)).toBe(false);
    });

    test('keeps internal workspace panel mount result constants and helpers aligned', () => {
        expect(WORKSPACE_PANEL_MOUNT_STATUSES).toEqual({
            FALLBACK: 'fallback',
            MOUNTED: 'mounted',
        });
        expect(WORKSPACE_PANEL_MOUNT_FALLBACK_REASONS).toEqual({
            BUNDLE_LOAD_FAILED: 'bundle-load-failed',
            FEATURE_DISABLED: 'feature-disabled',
            MISSING_CONTAINER: 'missing-container',
            MOUNT_FAILED: 'mount-failed',
        });
        expect(createWorkspacePanelMountedResult('worldInfo')).toEqual({
            kind: 'worldInfo',
            mounted: true,
            status: 'mounted',
        });
        expect(createWorkspacePanelFallbackResult('worldInfo', WORKSPACE_PANEL_MOUNT_FALLBACK_REASONS.MISSING_CONTAINER)).toEqual({
            kind: 'worldInfo',
            mounted: false,
            reason: 'missing-container',
            status: 'fallback',
        });
    });

    test('mounts the required same-entry React shell without a fallback contract', () => {
        const scriptSource = read('app/components/workspace/workspace-entry.ts');
        const bridgeSource = read('public/scripts/workspace-panels-react-bridge.js');

        expect(scriptSource).not.toContain('async function mountReactWorkspaceShellChromeHost');
        expect(scriptSource).not.toContain('ensureWorkspaceShellChromeHost');
        expect(scriptSource).not.toContain('sheld.parentElement.insertBefore(host, sheld);');
        expect(scriptSource).not.toContain('measureStartupStage(\'mountReactWorkspaceShellChrome\'');
        expect(scriptSource).not.toContain('void mountReactWorkspaceShellChromeHost();');
        expect(scriptSource).not.toContain('hideLegacyWorkspaceChromeForReact');
        expect(scriptSource).not.toContain('workspace-shell-takeover-contract');
        expect(scriptSource).not.toContain('publishWorkspaceShellTakeoverDiagnostic');
        expect(bridgeSource).not.toContain('workspace-shell-takeover-contract');
        expect(bridgeSource).not.toContain('Falling back to legacy chrome');
        expect(scriptSource).not.toContain('document.body.innerHTML =');
    });

    test('WorkspaceHost owns the same-entry React workspace chrome declaratively', () => {
        const scriptSource = read('app/components/workspace/workspace-entry.ts');
        const bridgeSource = read('public/scripts/workspace-panels-react-bridge.js');
        const workspacePanelSource = read('app/workspace-panels.tsx');
        const settingsSurfaceSource = read('app/components/settings/SettingsSurface.tsx');
        const entrySource = read('app/components/workspace/workspace-entry.ts');
        const hostSource = read('app/components/workspace/WorkspaceHost.tsx');

        expect(hostSource).toContain('id="emberdesk-react-workspace-shell-chrome-host"');
        expect(hostSource).toContain('data-react-workspace-shell-chrome-status={chromeStatus}');
        expect(hostSource).toContain('<ReactWorkspaceShellChrome');
        expect(hostSource).toContain('{...chrome}');
        expect(hostSource).toContain('{...chrome}');
        expect(entrySource).toContain('chrome: ReactWorkspaceShellChromeProps');
        expect(entrySource).toContain('import type { ReactWorkspaceShellChromeProps');
        expect(entrySource).toContain('syncChrome: syncWorkspaceShellChromeState,');
        expect(entrySource).toContain('const syncWorkspaceShellChromeState = createWorkspaceShellChromeSync(');

        expect(entrySource).toContain('chrome: { state: getWorkspaceShellChromeStateSnapshot(), commands: chromeCommands }');
        expect(scriptSource).not.toContain('data-legacy-workspace-chrome-hidden-by-react');
        expect(read('app/lib/workspace-shell-chrome.ts')).toContain('? \'EmberDesk\'');
        expect(scriptSource).not.toContain('workspace-next');
        expect(scriptSource).not.toContain('/workspace-next');
        expect(scriptSource).not.toContain('contextSubtitle:');
        expect(scriptSource).not.toContain('chatTitle,');
        expect(scriptSource).not.toContain('temporaryChat:');

        expect(bridgeSource).not.toContain('mountReactWorkspaceShellChrome');
        expect(workspacePanelSource).not.toContain('export function mountWorkspaceShellChrome');
        expect(workspacePanelSource).toContain('ReactWorkspaceShellChrome');
        expect(workspacePanelSource).toContain('label: \'Character library\'');
        expect(workspacePanelSource).not.toContain('{ action: \'openCharacterAuthoring\'');
        expect(workspacePanelSource).not.toContain('Workspace ready');
        expect(workspacePanelSource).not.toContain('react-workspace-shell-status-dot');
        expect(workspacePanelSource).not.toContain('react-workspace-shell-kicker');
        expect(workspacePanelSource).not.toContain('react-workspace-shell-meta');
        expect(workspacePanelSource).not.toContain('react-workspace-shell-status');
        expect(workspacePanelSource).not.toContain('react-workspace-panel-dock-status');
        expect(workspacePanelSource).not.toContain('No chat selected');
        expect(workspacePanelSource).toContain('label: \'World book\'');
        expect(workspacePanelSource).not.toContain('Backgrounds');
        expect(workspacePanelSource).not.toContain('openExtensions');
        expect(workspacePanelSource).toContain('label: \'Settings\'');
        expect(entrySource).toContain('settings: openWorkspaceSettingsDrawer');
        expect(entrySource).toContain('openSettings: openBySlot.settings');
        expect(scriptSource).not.toContain('window.location.assign(\'/settings');
        expect(scriptSource).not.toContain('await openWorkspaceShellDrawer(\'user-settings-block\');');
        // Settings mounts into the #SettingsPanel drawer host as a drawer
        // variant of the shared surface; the data attribute lives on the
        // surface markup itself.
        const settingsDrawerSource = read('app/components/workspace/WorkspaceSettingsPanel.tsx');
        expect(settingsDrawerSource).toContain('variant="drawer"');
        expect(settingsSurfaceSource).toContain('data-settings-surface');
        expect(settingsDrawerSource).toContain('<SettingsSurface');
        expect(bridgeSource).not.toContain('mountReactSettingsPanel');
    });

    test('coordinates React shell panel entries through slot lifecycle state', () => {
        const scriptSource = [read('app/components/main-chat/main-chat-runtime.js'), read('app/lib/characters/character-lifecycle-service.js')].join('\n');
        const workspacePanelStoreSource = read('app/stores/workspace-panel-store.js');
        const workspacePanelSource = read('app/workspace-panels.tsx');

        // AI Config / Formatting were retired; the single 设置 nav entry is
        // the only settings surface.
        expect(workspacePanelStoreSource).toContain('\'settings\',');
        expect(workspacePanelStoreSource).not.toContain('\'aiConfig\'');
        expect(workspacePanelStoreSource).not.toContain('\'advancedFormatting\'');
        expect(workspacePanelSource).toContain('{ command: \'openSettings\'');
        expect(workspacePanelSource).toContain('label: \'Settings\'');
        expect(workspacePanelSource).toContain('panelKind: \'settings\'');

        expect(workspacePanelSource).toContain('recordWorkspacePanelDockIntent,');
        expect(workspacePanelSource).toContain('recordWorkspacePanelDockClose,');
        expect(workspacePanelSource).toContain('recordWorkspacePanelDockResult,');
        expect(workspacePanelSource).toContain('getWorkspacePanelDockSnapshot,');
        expect(workspacePanelSource).toContain('subscribeWorkspacePanelDock,');
        expect(workspacePanelSource).toContain('panelKind?: WorkspaceDockPanelKind;');
        expect(workspacePanelSource).toContain('function useWorkspacePanelDockSnapshot()');
        expect(workspacePanelSource).toContain('function normalizeWorkspacePanelDockStatus(');
        expect(read('app/components/panels/WorkspacePanelShell.tsx')).toContain('function getWorkspacePanelVisibleStatusLabel(');
        expect(workspacePanelSource).toContain('const dockSnapshot = useWorkspacePanelDockSnapshot();');
        expect(workspacePanelSource).toContain('const panelDispatchSequenceRef = useRef(0);');
        expect(workspacePanelSource).toContain('const dispatchSequence = panelDispatchSequenceRef.current + 1;');
        expect(workspacePanelSource).toContain('if (panelDispatchSequenceRef.current !== dispatchSequence) {');
        expect(workspacePanelSource).toContain('recordWorkspacePanelDockIntent(entry.panelKind);');
        expect(workspacePanelSource).toContain('recordWorkspacePanelDockResult(entry.panelKind, {');
        expect(workspacePanelSource).toContain('fallbackReason: getWorkspacePanelDockFallbackReason(result),');
        expect(workspacePanelSource).not.toContain('locked: Boolean(asWorkspacePanelDockDispatchResult(result).locked),');
        expect(workspacePanelSource).not.toContain('pinned: Boolean(asWorkspacePanelDockDispatchResult(result).pinned),');
        expect(workspacePanelSource).toContain('status: normalizeWorkspacePanelDockStatus(result),');
        expect(workspacePanelSource).toContain('data-workspace-shell-panel-entry={entry.panelKind}');
        expect(workspacePanelSource).toContain('data-workspace-shell-panel-active={isPanelEntryActive ? \'true\' : \'false\'}');
        // No top-bar pin control: pinning lives on the drawer's own lock toggle
        // (.pinnedOpen on the drawer host), which the shell reads for its guard.
        expect(workspacePanelSource).not.toContain('data-workspace-shell-panel-pin');
        expect(workspacePanelSource).not.toContain('workspaceShellStyles.pinButton');
        expect(workspacePanelSource).toContain('const isPinned = Boolean(drawer?.pinned)');
        expect(workspacePanelSource).toContain('? `${isPanelEntryActive && dockSnapshot.activePanelStatus !== \'error\' && !isPinned ? \'Close\' : \'Open\'} ${entry.label}`');
        expect(workspacePanelSource).toContain('aria-label={panelActionLabel}');
        expect(workspacePanelSource).toContain('title={panelActionLabel}');
        expect(workspacePanelSource).toContain('aria-pressed={entry.panelKind ? isPanelEntryActive : undefined}');
        expect(workspacePanelSource).toContain('event.stopPropagation();');
        // A click during the deferred-close window must reopen (supersede), not
        // queue a second close behind the pending one.
        expect(workspacePanelSource).toContain('pendingCloseIntentRef.current !== entry.panelKind');
        expect(workspacePanelSource).toContain('void closePanel(entry).finally(() => {');
        expect(workspacePanelSource).toContain('void dispatchCommand(entry);');
        expect(workspacePanelSource).toContain('void dispatchCommand(entry);');
        const entry = read('app/components/workspace/workspace-entry.ts');
        expect(entry).toContain('function createWorkspaceChromeCommands(openBySlot: Record<WorkspaceShellSlotKey, () => unknown>): WorkspaceShellCommands');
        expect(entry).toContain('const chromeCommands = createWorkspaceChromeCommands(openBySlot);');
        expect(entry).toContain('openCharacterLibrary: openBySlot.characterLibrary,');
        expect(workspacePanelSource).toContain('panelKind: \'characterLibrary\'');
        expect(read('public/scripts/world-info.js')).toContain('export async function openWorkspaceShellWorldInfo({ preserveOpenDrawers = false } = {})');

        expect(read('public/scripts/world-info.js')).toMatch(/const worldInfoMount = await publishReactWorldInfoPanelSnapshot\(\);[\s\S]*?return createWorkspaceShellPanelResult\('worldInfo', worldInfoMount\);/);
        expect(scriptSource).not.toContain('function openWorkspaceChildSlotHostImmediate(');
        const drawerDomainSource = read('app/lib/workspace-drawer-domain.ts');
        const drawerStyles = [
            read('app/styles/workspace-panels.styles.ts'),
            read('app/styles/workspace-shell.styles.ts'),
        ].join('\n');
        expect(drawerStyles).toMatch(/':is\(\.openDrawer\)':\s*\{\s*display:\s*'[^']+'[\s\S]*?opacity:\s*1/);
        expect(read('app/components/main-chat/main-chat-runtime-view-commands.js')).toContain('function closeWorkspaceChildSlotHost(hostId, { force = false } = {})');
        expect(drawerDomainSource).toContain('closeWorkspaceChildSlot(slotKey: WorkspaceChildSlotKey');
        expect(drawerDomainSource).toContain('export function getWorkspaceChildSlotHostId(slotKey: WorkspaceChildSlotKey): string');
        expect(scriptSource).not.toContain('openWorkspaceShellGroupChats');
        expect(scriptSource).not.toContain('group-chat-feature-removed');
        const navigationOwner = [read('app/lib/characters/character-lifecycle-navigation.js'), read('app/lib/characters/character-lifecycle-workspace.js')].join('\n');
        expect(navigationOwner).toContain('function showWorkspaceChildSlotContent(selectedMenuId,');
        expect(navigationOwner).toContain('export async function openWorkspaceShellCharacterLibrary()');
        // Drawer opens go through the single typed owner's serialized queue.
        expect(scriptSource.match(/openWorkspaceChildSlotHostImmediate\('/g)?.length ?? 0).toBe(0);
        const openLibrary = navigationOwner.match(/openWorkspaceShellCharacterLibrary\(\) \{[\s\S]*?\n\}/)?.[0] ?? '';
        expect(openLibrary).toContain('await openCharacterDrawer();');
        expect(openLibrary).toContain('if (state.menu_type !== \'characters\') {\n        state.selected_button = \'characters\';\n        setMenuType(\'characters\');\n        showWorkspaceChildSlotContent(\'rm_characters_block\');');
        expect(openLibrary).not.toContain('$(\'#rm_button_characters\').trigger(\'click\');');
        expect(openLibrary).not.toContain('openWorkspaceChildSlotHostImmediate(\'right-nav-panel\')');
        expect(openLibrary).not.toContain('printCharacters(');
        expect(entry).toContain('...getChatPreparationTasks(openWorkspaceShellCharacterLibrary),');
        expect(read('app/components/main-chat/main-chat-runtime-bridge-commands.js')).toContain('openCharacterLibrary: async () => {');
        expect(workspacePanelSource).toContain('panelKind: \'worldInfo\'');
        // The AI Response Configuration drawer is retired with its slot.
        expect(scriptSource).not.toContain('openWorkspaceShellAiConfigDrawer');
        expect(scriptSource).not.toContain('openAIConfigDrawer');
        expect(workspacePanelSource).not.toContain('panelKind: \'aiConfigDrawer\'');
        expect(workspacePanelSource).not.toContain('slotKey: \'aiConfigDrawer\'');
        expect(navigationOwner).toContain('return createWorkspaceShellPanelResult(');
        expect(scriptSource).not.toContain('getWorkspaceShellPanelDockState');
        expect(scriptSource).not.toContain('locked: dockState.locked,');
        expect(scriptSource).not.toContain('pinned: dockState.pinned,');
        expect(navigationOwner).toContain('return createWorkspaceShellPanelResult(\'characterLibrary\', true);');
        expect(read('public/scripts/world-info.js')).toContain('return createWorkspaceShellPanelResult(\'worldInfo\', worldInfoMount);');
        expect(entry).toContain('settings: openWorkspaceSettingsDrawer');
        expect(entry).toContain('openSettings: openBySlot.settings');
        expect(scriptSource).not.toContain('window.location.assign(\'/settings\');');
        expect(scriptSource).not.toContain('openWorkspaceShellDrawer(\'user-settings-block\')');
        expect(scriptSource).not.toContain('reactPages?.settings');
        expect(scriptSource).not.toContain('openGroupChats:');
        expect(scriptSource).not.toContain('openGroupChats: openWorkspaceShellGroupChats,');
        expect(scriptSource).not.toContain('function openWorkspaceShellGroupChats()');

        const styleSource = [
            read('app/styles/workspace-panels.styles.ts'),
            read('app/styles/workspace-shell.styles.ts'),
        ].join('\n');
        const panelSource = read('app/workspace-panels.tsx');
        expect(styleSource).toContain('navButtonActive');
        expect(panelSource).toContain('isNavActive ? workspaceShellStyles.navButtonActive : null');
        expect(styleSource).not.toMatch(/nav:\s*\{[^}]*overflow-x:\s*auto/);
        expect(panelSource).not.toContain('react-workspace-shell-status');
        expect(panelSource).not.toContain('react-workspace-panel-dock-status');
    });

    test('publishes explicit React shell child-slot contracts before dispatching feature-local capabilities', () => {
        const workspacePanelSource = read('app/workspace-panels.tsx');
        const workspacePanelStoreSource = read('app/stores/workspace-panel-store.js');
        const entry = read('app/components/workspace/workspace-entry.ts');

        expect(workspacePanelStoreSource).toContain('export const WORKSPACE_SHELL_CHILD_SLOTS');
        expect(workspacePanelStoreSource).toContain('export function getWorkspaceShellChildSlot(slotKey)');
        expect(workspacePanelSource).toContain('WorkspaceShellSlotKey');
        expect(workspacePanelSource).toContain('slotKey?: WorkspaceShellSlotKey;');
        expect(workspacePanelSource).toContain('data-workspace-shell-child-slot={entry.slotKey}');
        expect(workspacePanelSource).toContain('getWorkspaceShellChildSlot(entry.slotKey)');
        expect(workspacePanelSource).toContain('commands?.activateWorkspaceShellSlot(entry.slotKey)');
        expect(workspacePanelSource).toContain('commands?.deactivateWorkspaceShellSlot(entry.slotKey)');
        expect(workspacePanelSource).not.toContain('pinned: Boolean(asWorkspacePanelDockDispatchResult(result).pinned)');
        expect(entry).toContain('async activateWorkspaceShellSlot(slotKey)');
        const drawerOwner = read('app/lib/workspace-drawer-domain.ts');
        expect(drawerOwner).toContain('export function deactivateWorkspaceShellSlot(slotKey: string)');
        expect(drawerOwner).toContain('export function setWorkspaceShellSlotPinned(slotKey: string, pinned: unknown)');
        expect(entry).toMatch(/deactivateWorkspaceShellSlot,\s+setWorkspaceShellSlotPinned,/);
    });

    test('keeps a failed child slot recoverable without replacing the shell or chat layout', () => {
        const workspacePanelSource = read('app/workspace-panels.tsx');

        expect(workspacePanelSource).not.toContain('data-workspace-shell-slot-recovery=');
        expect(workspacePanelSource).not.toContain('data-workspace-shell-slot-recovery-action="retry"');
    });

    test('ships a main-chat message-list panel contract through the shared workspace entry', () => {
        const configSource = read('default/config.jsonc');
        const entrySource = read('app/compat/workspace-panels-entry.ts');
        const seedScriptSource = read('scripts/seed-dev-environment.mjs');
        const bridgeSource = read('public/scripts/workspace-panels-react-bridge.js');
        const workspacePanelSource = read('app/workspace-panels.tsx');
        const scriptSource = read('app/components/main-chat/main-chat-runtime.js');

        expect(configSource).not.toMatch(/"mainChatMessageList"\s*:/);
        expect(configSource).not.toMatch(/"characterAuthoring"\s*:/);
        expect(configSource).not.toMatch(/"groupAuthoring"\s*:/);
        expect(entrySource).toContain('from \'../workspace-panels\'');
        expect(seedScriptSource).not.toContain('EMBERDESK_FEATURES_REACT_PANELS_MAINCHATMESSAGELIST');
        expect(seedScriptSource).not.toContain('features:');
        expect(bridgeSource).toContain('mainChatMessageList: true');
        expect(bridgeSource).toContain('characterAuthoring: true');
        expect(bridgeSource).not.toContain('groupAuthoring');
        expect(workspacePanelSource).not.toContain('export type WorkspacePanelKind');
        expect(read('app/components/main-chat/main-chat-runtime-view-commands.js')).toContain('mainChatMessageList: true');
        expect(read('app/components/main-chat/main-chat-runtime-view-commands.js')).toContain('characterAuthoring: true');
        expect(scriptSource).not.toContain('groupAuthoring: true');
    });

    test('retires the legacy group drawer, shell entry, bookmark conversion, and group-only settings fields', () => {
        const indexHtmlSource = read('app/components/workspace/WorkspaceHost.tsx');
        const scriptSource = read('app/components/workspace/workspace-entry.ts');
        const tagsSource = read('public/scripts/tags.js');
        const bookmarksSource = read('public/scripts/chat-branch.js');
        const settingsSurfaceSource = read('app/components/settings/SettingsSurface.tsx');

        expect(indexHtmlSource).not.toContain('id="rm_group_chats_block"');
        expect(indexHtmlSource).not.toContain('id="rm_button_group_chats"');
        expect(indexHtmlSource).not.toContain('id="option_convert_to_group"');

        expect(scriptSource).not.toContain('rm_group_chats_block');
        expect(scriptSource).not.toContain('rm_button_group_chats');
        expect(tagsSource).not.toContain('rm_button_group_chats');
        expect(tagsSource).not.toContain('onGroupCreateClick');
        expect(bookmarksSource).not.toContain('convertSoloToGroupChat');
        expect(bookmarksSource).not.toContain('option_convert_to_group');

        expect(settingsSurfaceSource).not.toContain('label="New Group Chat Prompt"');
        expect(settingsSurfaceSource).not.toContain('label="Group Nudge Prompt"');
        expect(settingsSurfaceSource).not.toContain('label="Disable Group Trimming"');
        expect(settingsSurfaceSource).not.toContain('label="Show Group Chat Queue"');
    });

    test('ships React authoring form fields and legacy write-through action bridge', () => {
        const workspacePanelSource = [
            read('app/components/authoring/AuthoringWorkspacePanel.tsx'),
            read('app/components/authoring/AuthoringWorkspacePanelBasics.tsx'),
            read('app/components/authoring/AuthoringWorkspacePanelAdvanced.tsx'),
            read('app/components/authoring/AuthoringWorkspacePanelParts.tsx'),
        ].join('\n');
        const scriptSource = read('app/lib/characters/authoring-runtime.js');
        const workspaceCommandsSource = read('app/compat/workspace-commands.ts');

        expect(workspacePanelSource).not.toContain('groupAuthoring');
        expect(workspacePanelSource).not.toContain('createGroupAuthoring');
        expect(scriptSource).not.toContain('mountReactGroupAuthoringPanel');
        expect(scriptSource).not.toContain('GROUP_AUTHORING_REACT_HOST_ID');
        expect(workspaceCommandsSource).not.toContain('groupAuthoring');
        expect(workspaceCommandsSource).not.toContain('openGroupChats');
        expect(fs.existsSync(path.join(repoRoot, 'public/scripts/group-authoring.js'))).toBe(false);

        expect(workspacePanelSource).toContain('createCharacterAuthoringSession');
        expect(workspacePanelSource).toContain('../../../public/scripts/character-authoring.js');
        expect(workspacePanelSource).not.toContain('group_chat_feature_removed');
        expect(workspacePanelSource).not.toContain('../public/scripts/group-authoring.js');
        expect(workspacePanelSource).toContain('react-authoring-field');
        expect(workspacePanelSource).toContain('data-react-authoring-field="name"');
        expect(workspacePanelSource).toContain('data-react-authoring-field="description"');
        expect(workspacePanelSource).toContain('data-react-authoring-field="firstMessage"');
        expect(workspacePanelSource).toContain('data-react-authoring-field="scenario"');
        expect(workspacePanelSource).toContain('data-react-authoring-field="creatorNotes"');
        expect(workspacePanelSource).toContain('data-react-authoring-field="systemPrompt"');
        expect(workspacePanelSource).toContain('data-react-authoring-field="postHistoryInstructions"');
        expect(workspacePanelSource).toContain('data-react-authoring-field="creator"');
        expect(workspacePanelSource).toContain('data-react-authoring-field="characterVersion"');
        expect(workspacePanelSource).toContain('data-react-authoring-field="characterWorld"');
        expect(workspacePanelSource).toContain('data-react-authoring-field="tags"');
        expect(workspacePanelSource).toContain('data-react-authoring-field="favorite"');
        expect(workspacePanelSource).not.toContain('data-react-authoring-field="talkativeness"');
        expect(workspacePanelSource).toContain('data-react-authoring-field="alternateGreetings"');
        expect(workspacePanelSource).toContain('data-react-authoring-field="depthPrompt.prompt"');
        expect(workspacePanelSource).toContain('data-react-authoring-field="depthPrompt.depth"');
        expect(workspacePanelSource).toContain('data-react-authoring-field="depthPrompt.role"');
        expect(workspacePanelSource).toContain('data-react-authoring-field="avatar"');
        expect(workspacePanelSource).not.toContain('Additional extension fields still use the legacy editor:');
        expect(workspacePanelSource).not.toContain('data-react-authoring-field="activationStrategy"');
        expect(workspacePanelSource).not.toContain('data-react-authoring-field="generationMode"');
        expect(workspacePanelSource).not.toContain('data-react-authoring-field="autoModeDelay"');
        expect(workspacePanelSource).not.toContain('data-react-authoring-field="allowSelfResponses"');
        expect(workspacePanelSource).not.toContain('data-react-authoring-field="hideMutedSprites"');
        expect(workspacePanelSource).not.toContain('data-react-authoring-field="joinPrefix"');
        expect(workspacePanelSource).not.toContain('data-react-authoring-field="joinSuffix"');
        expect(workspacePanelSource).not.toContain('data-react-authoring-field="groupFavorite"');
        expect(workspacePanelSource).not.toContain('data-react-authoring-field="groupTags"');
        expect(workspacePanelSource).not.toContain('data-react-authoring-members');
        expect(workspacePanelSource).not.toContain('data-react-authoring-candidates');
        expect(workspacePanelSource).not.toContain('data-react-authoring-action="add-member"');
        expect(workspacePanelSource).not.toContain('data-react-authoring-action="remove-member"');
        expect(workspacePanelSource).not.toContain('data-react-authoring-action="move-up"');
        expect(workspacePanelSource).not.toContain('data-react-authoring-action="move-down"');
        expect(workspacePanelSource).toContain('authoringCommandMutation.mutateAsync({');
        expect(workspacePanelSource).toContain('...(submitResult.payload ?? {}) as Record<string, unknown>');
        expect(workspacePanelSource).toContain('shouldApplyCharacterAuthoringSaveResult');
        expect(workspacePanelSource).toContain('createCharacterAuthoringSession(');
        expect(workspacePanelSource).toContain('saveGenerationRef');
        expect(workspacePanelSource).toContain('status={authoringCommandMutation.isError ? \'error\' : \'success\'}');
        expect(workspacePanelSource).toContain('const authoringMode = bridgeState.mode ?? \'create\';');
        expect(workspacePanelSource).toContain('const isCreateMode = authoringMode === \'create\';');
        expect(workspacePanelSource).toContain('const isActionPending = authoringCommandMutation.isPending;');
        expect(workspacePanelSource).toContain('submitDraftRef.current()');
        expect(workspacePanelSource).toContain('bridgeState.mode !== \'edit\'');
        expect(workspacePanelSource).toContain('? { ...submittedDraft, canonicalCardVersion: result.canonicalCardVersion }');
        expect(workspacePanelSource).toContain('return currentSession.rebase(savedDraft)');
        expect(workspacePanelSource).not.toContain('id: \'retry-authoring-save\'');
        expect(workspacePanelSource).not.toContain('actions={shellActions}');
        expect(workspacePanelSource).not.toContain('recoveryActions={[]}');
        expect(workspacePanelSource).toContain('authoringStyles.footerStatus');
        expect(workspacePanelSource).toContain('authoringStyles.toolAction');
        expect(workspacePanelSource).toContain('authoringStyles.actionMenuItemDanger');
        expect(workspacePanelSource).not.toContain('<output {...stylex.props(authoringStyles.panelWarning)}>');
        expect(workspacePanelSource).toContain('disabled={isActionPending}');
        expect(workspacePanelSource).toContain('{!isCreateMode ? (');
        expect(scriptSource).toContain('function getCharacterAuthoringReactCommands()');
        expect(scriptSource).not.toContain('function getGroupAuthoringReactCommands()');
        expect(read('app/lib/characters/authoring-react-commands.js')).toContain('saveCharacterAuthoring: payload => saveCharacterAuthoringFromPayload(payload)');
        // Edit-mode autosave must not remount (resets session/draft baseline);
        // create-mode saves still remount to flip the panel into edit mode.
        expect(read('app/lib/characters/authoring-react-commands.js')).toContain('commandName === \'saveCharacterAuthoring\'');
        expect(read('app/lib/characters/authoring-react-commands.js')).toContain('commandResult?.mode !== \'edit\'');
        expect(scriptSource).not.toContain('saveGroupAuthoring: payload => applyGroupAuthoringSaveModel(payload)');
        expect(scriptSource).toContain('function applyCharacterAuthoringSaveModel');
        const characterLifecycleSource = read('app/lib/characters/character-lifecycle-authoring.js');
        expect(characterLifecycleSource).toContain('async function saveCharacterAuthoringFromPayload');
        expect(characterLifecycleSource).toContain('buildCharacterAuthoringFormData');
        expect(characterLifecycleSource).toContain('getCharacterAuthoringWriteUrl');
        expect(scriptSource).not.toContain('function waitForCharacterAuthoringSaveCompletion');
        expect(scriptSource).not.toContain('Timed out waiting for legacy character authoring save to complete');
        const characterSaveSource = characterLifecycleSource.match(/async function saveCharacterAuthoringFromPayload\(saveModel = \{\}\) \{[\s\S]*?\n\}/)?.[0] ?? '';
        expect(characterSaveSource).not.toBe('');
        expect(characterSaveSource).toContain('await submitAuthoringModel(saveModel');
        const submitSource = characterLifecycleSource.match(/async function submitAuthoringModel[\s\S]*?\n\}/)?.[0] ?? '';
        expect(submitSource).toContain('buildCharacterAuthoringFormData');
        expect(submitSource).toContain('getCharacterAuthoringWriteUrl');
        expect(characterLifecycleSource).not.toContain('$(\'#create_button\').trigger(\'click\')');
        expect(characterLifecycleSource).not.toContain('waitForCharacterAuthoringSaveCompletion');
        expect(scriptSource).not.toContain('openWorkspaceShellGroupChats');
        expect(scriptSource).not.toContain('group-chat-feature-removed');
        expect(scriptSource).toContain('function queueReactCharacterAuthoringRemount()');
        expect(read('app/lib/characters/character-lifecycle-workspace.js')).toContain('queueReactCharacterAuthoringRemount();');
        expect(scriptSource).toContain('hideLegacyCharacterAuthoringEditor(true);');
        // Legacy popups must never reveal #form_create while React owns the panel.
        expect(scriptSource).not.toContain('hideLegacyCharacterAuthoringEditor(false)');
        // Popup/management actions mutate canonical stores: sync popup edits back
        // into the draft, and persist before actions that read the saved card.
        expect(read('app/lib/characters/authoring-react-commands.js')).toContain('syncAuthoringDraftFromPopups(payload?.draft)');
        expect(scriptSource).toContain('persistAuthoringDraftBeforeLegacyAction');
        // The legacy advanced-definition popup is no longer projected from
        // the character action menu while React owns the authoring panel.
        expect(scriptSource).not.toContain('option.id !== \'character_action_advanced\'');
        expect(scriptSource).toContain('data-react-authoring-build-error');
        expect(scriptSource).not.toContain('hideLegacyCharacterAuthoringEditor(Boolean(result?.mounted));');
        expect(read('app/lib/characters/character-lifecycle-workspace.js').match(/openWorkspaceShellCharacterAuthoring\(\) \{[\s\S]*?\n\}/)?.[0] ?? '').toContain('select_selected_character(state.this_chid, { switchMenu: false });');
        expect(read('app/lib/characters/authoring-react-commands.js')).toContain('deleteAuthoring: () => {');
        expect(scriptSource).not.toContain('import { unmountReactWorkspacePanel } from \'./scripts/workspace-panels-react-bridge.js\';');
        expect(scriptSource).not.toContain('MAIN_CHAT_MESSAGE_LIST_REACT_HOST_ID');
        expect(workspacePanelSource).not.toContain('action: \'openGroupChats\'');
        expect(workspacePanelSource).toContain('submitDraftRef.current()');
    });

    test('keeps authoring action hierarchy visible through the StyleX module', () => {
        const styleSource = [
            read('app/styles/workspace-panels.styles.ts'),
            read('app/styles/workspace-panels.authoring-styles.styles-part1.ts'),
        ].join('\n');
        const panelSource = read('app/components/authoring/AuthoringWorkspacePanel.tsx');
        const panelPartsSource = read('app/components/authoring/AuthoringWorkspacePanelParts.tsx');
        const panelBasicsSource = read('app/components/authoring/AuthoringWorkspacePanelBasics.tsx');

        expect(styleSource).toContain('saveButton');
        expect(styleSource).toContain('footerStatus');
        expect(styleSource).toContain('toolAction');
        expect(styleSource).toContain('filter: \'grayscale(0.35)\'');
        expect(styleSource).toContain('position: \'sticky\'');
        expect(panelSource).toContain('authoringStyles.saveButton');
        expect(panelBasicsSource).toContain('authoringStyles.footerStatus');
        expect(panelSource).toContain('authoringStyles.toolAction');
        expect(panelPartsSource).toContain('authoringStyles.actionMenuItemDanger');
        expect(styleSource).not.toContain('memberRow');
        expect(styleSource).not.toContain('candidates');
    });

    test('scopes edit-mode save fanout to display-facing fields and silences mirror-write autosaves', () => {
        const lifecycleSource = read('app/lib/characters/character-lifecycle-authoring.js');
        const scriptSource = read('app/lib/characters/authoring-runtime.js');
        const domHandlersSource = read('app/components/workspace/workspace-entry.ts');
        const workspacePanelSource = read('app/components/authoring/AuthoringWorkspacePanel.tsx');

        // React submits the session's dirty draft keys so the service can tell
        // content edits from display-affecting edits.
        expect(workspacePanelSource).toContain('changedFields: [...authoringSession.dirtyFields]');
        // The fanout gate refreshes the in-memory card for every edit but only
        // rebuilds the fav strip / emits CHARACTER_EDITED for display fields.
        expect(lifecycleSource).toContain('AUTHORING_FANOUT_FIELDS');
        expect(lifecycleSource).toMatch(/if \(shouldRefreshCharacterAfterEdit\(state.characters, editedAvatar\)\) \{\s+await refreshEditedCharacter\(editedAvatar, saveModel\)/);
        const editTail = lifecycleSource.match(/async function refreshEditedCharacter[\s\S]*?\n\}/)?.[0] ?? '';
        expect(editTail).toContain('await getOneCharacter(editedAvatar)');
        expect(editTail).toContain('AUTHORING_FANOUT_FIELDS.has(key)');
        expect(editTail.indexOf('await getOneCharacter')).toBeLessThan(editTail.indexOf('favsToHotswap()'));
        // Mirror writes into the hidden legacy form still emit `input` (needed
        // for create_save sync) but must not arm the debounced legacy edit-save
        // on top of the direct API save already in flight.
        expect(scriptSource).toContain('const { setInputValue: setAuthoringInputValue } = getCharacterAuthoringMirror();');
        expect(read('app/components/workspace/workspace-entry.ts')).toContain('const { handleInput } = getCharacterAuthoringMirror();');
        expect(domHandlersSource).not.toContain('isAuthoringMirrorWrite');
    });

    test('routes quiet/background requests through the generation service without owner markers', () => {
        const scriptSource = [read('app/components/main-chat/main-chat-runtime.js'), read('app/lib/generation/runtime.js')].join('\n');
        const transportSource = read('app/lib/generation/transport-projection.js');
        const bridgeStateSource = read('app/components/main-chat/main-chat-runtime-bridge-state.js');
        const callerSource = read('app/lib/generation/caller.ts');
        const generationOwner = read('app/lib/generation/shared-state.ts');
        const workspacePanelSource = read('app/workspace-panels.tsx');

        expect(scriptSource).toContain('createCommand: (...args) => createGenerationCommand(...args)');
        expect(scriptSource).toContain('createQuietContract: (...args) => createQuietGenerationLifecycleContract(...args)');
        expect(transportSource).toContain('function getMainChatQuietTransportStore(ports)');
        expect(transportSource).toContain('function getMainChatQuietTransportBridgeState(ports)');
        expect(bridgeStateSource).toContain('quietTransport: deps.getQuietTransportBridgeState(),');
        expect(scriptSource).toContain('} from \'/react/login/workspace/generation-compat.js\';');
        expect(scriptSource).toContain('rememberQuiet: (...args) => rememberMainChatQuietTransportSnapshot(...args)');
        expect(callerSource).toContain('return runQuietGeneration(');
        expect(callerSource).toContain('remember: ports.rememberQuiet');
        expect(generationOwner).toContain('phase: \'running\'');
        expect(generationOwner).toContain('phase: \'completed\'');
        expect(generationOwner).toContain('phase: ports.isStopped(error) ? \'stopped\' : \'error\'');
        expect(read('app/components/main-chat/main-chat-runtime-bridge-state.js')).toContain('quietTransport: deps.getQuietTransportBridgeState(),');

        expect(workspacePanelSource).not.toContain('data-main-chat-quiet-transport-');
        expect(workspacePanelSource).not.toContain('MainChatQuietTransportState');
        expect(workspacePanelSource).not.toContain('mainChatQuietTransportSchema');
    });

    test('loads only the workspace panel exports installed by the SPA', async () => {
        const panels = { mountChatComposer: jest.fn() };
        expect(workspacePanelsBridge.installWorkspacePanelsModule).toEqual(expect.any(Function));
        await expect(workspacePanelsBridge.loadWorkspacePanelsModule()).rejects.toThrow('Workspace panels have not been prepared');
        workspacePanelsBridge.installWorkspacePanelsModule(panels);
        await expect(workspacePanelsBridge.loadWorkspacePanelsModule()).resolves.toBe(panels);
        await expect(workspacePanelsBridge.loadWorkspacePanelsModule()).resolves.toBe(panels);
    });

    test('exposes only the productive workspace panel bridge helpers', () => {
        expect(workspacePanelsBridge.installWorkspacePanelsModule).toEqual(expect.any(Function));
        expect(workspacePanelsBridge.loadWorkspacePanelsModule).toEqual(expect.any(Function));
        expect(workspacePanelsBridge.getDefaultWorkspaceReactFeatures).toEqual(expect.any(Function));
        expect(workspacePanelsBridge.isReactWorkspacePanelEnabled).toEqual(expect.any(Function));
        expect(workspacePanelsBridge).not.toHaveProperty('mountReactWorkspacePanel');
        expect(workspacePanelsBridge).not.toHaveProperty('unmountReactWorkspacePanel');
        expect(workspacePanelsBridge).not.toHaveProperty('mountWorkspacePanel');
        expect(workspacePanelsBridge).not.toHaveProperty('unmountWorkspacePanel');
        expect(workspacePanelsBridge).not.toHaveProperty('updateWorkspacePanel');

        const bridgeSource = read('public/scripts/workspace-panels-react-bridge.js');
        expect(bridgeSource).not.toContain('mountReactWorkspacePanel');
        expect(bridgeSource).not.toContain('unmountReactWorkspacePanel');
        expect(bridgeSource).not.toContain('panelModule.mountWorkspacePanel');
        expect(bridgeSource).not.toContain('panelModule.unmountWorkspacePanel');
    });

    test('reports a main-chat React mount failure in the existing chat host without restoring legacy ownership', () => {
        const scriptSource = read('app/components/main-chat/main-chat-runtime.js');
        const mountSource = scriptSource.match(/async function mountReactMainChatMessageListPanel\(\) \{[\s\S]*?\n\}/)?.[0] ?? '';

        expect(mountSource).toContain('showMainChatFailure');
        expect(mountSource).toContain('Could not load chat data. Try reloading the page.');

        expect(mountSource).not.toContain('host.innerHTML');
        expect(mountSource).toMatch(/catch \(error\) \{[\s\S]*?showMainChatFailure\(host,[\s\S]*?WORKSPACE_PANEL_MOUNT_FALLBACK_REASONS.MOUNT_FAILED/);
        expect(mountSource).not.toContain('result?.reason === WORKSPACE_PANEL_MOUNT_FALLBACK_REASONS.FEATURE_DISABLED');
        expect(mountSource).not.toContain('result?.reason === WORKSPACE_PANEL_MOUNT_FALLBACK_REASONS.MISSING_CONTAINER');
        expect(mountSource).not.toContain('showLegacyChat');
        expect(mountSource).not.toContain('renderChat');
    });

    test('remounts named workspace commands after command settle based on command result', async () => {
        const remount = jest.fn();
        const first = jest.fn()
            .mockResolvedValueOnce(true)
            .mockResolvedValueOnce(false);
        const second = first;
        const commands = createWorkspacePanelCommandPort({
            commands: { first, second },
            remount,
            shouldRemount(commandResult) {
                return commandResult !== false;
            },
        });

        await expect(commands.first()).resolves.toBe(true);
        await expect(commands.second()).resolves.toBe(false);

        expect(first).toHaveBeenNthCalledWith(1);
        expect(first).toHaveBeenNthCalledWith(2);
        expect(remount).toHaveBeenCalledTimes(1);
    });

    test('normalizes workspace panel state-change events into remount overrides', () => {
        const remount = jest.fn();
        const handleStateChange = createWorkspacePanelStateChangeHandler(remount);

        handleStateChange(new CustomEvent('emberdesk:test', { detail: { refreshQueued: true } }));
        handleStateChange(new Event('emberdesk:test'));

        expect(remount).toHaveBeenNthCalledWith(1, { refreshQueued: true });
        expect(remount).toHaveBeenNthCalledWith(2, {});
    });

    test('routes workspace panel host lifecycle through a shared host controller seam', () => {
        const scriptSource = [read('app/components/main-chat/main-chat-runtime.js'), read('app/lib/characters/authoring-runtime.js')].join('\n');
        const hostControllerSource = read('public/scripts/workspace-panel-host-controller.js');
        const hostController = workspacePanelHostController;

        expect(scriptSource).toContain('from \'/scripts/workspace-panel-host-controller.js\'');
        expect(scriptSource).not.toContain('mountWorkspacePanelHost({');
        expect(scriptSource).toContain('publishWorkspaceMainChat(');
        expect(read('app/lib/characters/authoring-react-commands.js')).toContain('createWorkspacePanelCommandPort({');
        expect(read('public/scripts/world-info.js')).toContain('kind: \'worldInfo\'');
        expect(scriptSource).not.toContain('kind: \'extensionsHost\'');
        expect(scriptSource).toContain('const kind = \'mainChatMessageList\'');
        expect(scriptSource).toContain('kind: \'characterAuthoring\'');
        expect(scriptSource).not.toContain('openWorkspaceShellGroupChats');
        expect(scriptSource).not.toContain('group-chat-feature-removed');

        expect(hostControllerSource).not.toContain('export async function mountWorkspacePanelHost({');
        expect(hostControllerSource).not.toContain('mountReactWorkspacePanel');
        expect(hostControllerSource).toContain('export function createWorkspacePanelCommandPort({');
        expect(hostControllerSource).toContain('export function createWorkspacePanelStateChangeHandler(remount)');
        expect(hostControllerSource).toContain('export function initWorkspacePanelDrawerBridge({');
        expect(hostControllerSource).toContain('return Object.fromEntries(Object.entries(commands).map(([commandName, command]) => [');
        expect(hostControllerSource).toContain('if (shouldRemount(commandResult, commandName, args)) {');
        expect(hostController).not.toHaveProperty('mountWorkspacePanelHost');
        expect(hostController).not.toHaveProperty('decideWorkspacePanelHostLifecycle');
    });

    test('renders the command port projection in the shared workspace panel shell with safe legacy slot markers', () => {
        const workspacePanelSource = read('app/workspace-panels.tsx');
        const shellSource = read('app/components/panels/WorkspacePanelShell.tsx');


        expect(workspacePanelSource).not.toContain('panelModule.mountWorkspacePanel');
        expect(workspacePanelSource).not.toContain('export function mountWorkspacePanel(');
        expect(workspacePanelSource).not.toContain('export function updateWorkspacePanel(');
        expect(workspacePanelSource).not.toContain('export function unmountWorkspacePanel(');
        expect(workspacePanelSource).not.toContain('new QueryClient');

        expect(shellSource).toContain('function WorkspacePanelShell');
        expect(shellSource).toContain('data-react-workspace-panel-shell={kind}');
        expect(shellSource).toContain('data-workspace-panel-status={status}');
        expect(shellSource).toContain('getWorkspacePanelVisibleStatusLabel(status)');
        expect(shellSource).toContain('data-workspace-panel-recovery-state={status}');
        expect(shellSource).toContain('data-workspace-panel-recovery-action={action.id}');
        expect(shellSource).toContain('data-workspace-panel-diagnostics={kind}');
        expect(shellSource).toContain('panelShellStyles.diagnostics');
        expect(shellSource).toContain('Diagnostics</summary>');
        expect(shellSource).toContain('data-workspace-legacy-slot={slot.id}');
        expect(workspacePanelSource).not.toContain('extensions-settings');
        expect(workspacePanelSource).not.toContain('React workspace panel host');
        expect(workspacePanelSource).not.toContain('is ready for its legacy bridge');
        expect(workspacePanelSource).not.toContain('id="extensions_settings"');
        expect(workspacePanelSource).not.toContain('id="regex_container"');
    });

    test('wires World Info deferred replay to an independent React host with legacy editor/import state', () => {
        const scriptSource = read('public/scripts/world-info.js');
        const workspacePanelSource = read('app/workspace-panels.tsx');

        expect(scriptSource).not.toContain('mountWorkspacePanelHost');
        expect(scriptSource).not.toContain('function ensureWorldInfoReactHost()');
        expect(scriptSource).toContain('createWorldInfoOwner({ document, HTMLElement, hostId:');
        expect(scriptSource).toContain('hideLegacyWorkbench(true)');
        expect(scriptSource).toContain('// Sole-owner: React host owns the workbench; legacy editor stays hidden/inert.');
        expect(scriptSource).toContain('createWorldInfoMountScheduler(async () =>');
        expect(scriptSource).toContain('const state = await getWorldInfoReactPanelState();');
        expect(scriptSource).toContain('publishWorldInfoPanelProps({');
        expect(scriptSource).toContain('void publishReactWorldInfoPanelSnapshot();');
        const startupSource = read('app/compat/workspace-startup-native.ts');
        const worldInfoReplayHook = startupSource.match(/registerPanelHook\('world-info-body', \(\) => \{[\s\S]*?\n\s*\}\);/)?.[0] ?? '';
        expect(worldInfoReplayHook).toContain('initWorldInfo();');
        expect(worldInfoReplayHook).toContain('rehydrateWorldInfoPanel({ resetEmptyEditor: false });');
        expect(worldInfoReplayHook).not.toContain('publishReactWorldInfoPanelSnapshot();');
        expect(scriptSource).not.toContain('mountReactWorkspacePanel({\n        kind: \'worldInfo\',\n        container: document.getElementById(\'world_popup\')');

        const declarativeOwner = read('app/components/workspace/WorkspaceWorldInfoPanel.tsx');
        expect(declarativeOwner).toContain('WorldInfoWorkbenchPanel');
        expect(declarativeOwner).toContain('kind="worldInfo"');
        expect(read('app/world-info-workbench-types.ts')).toContain('export interface WorldInfoWorkspacePanelState');
        expect(declarativeOwner).toContain('{ id: \'global-selector\', label: \'Global selector\', ready: bridgeState.globalSelectorPresent }');
        expect(declarativeOwner).toContain('{ id: \'editor-selector\', label: \'Editor selector\', ready: Boolean(bridgeState.editorSelectorPresent && bridgeState.selectorsSeparated) }');
        expect(declarativeOwner).toContain('{ id: \'import-controls\', label: \'Import controls\', ready: bridgeState.importMenuPresent }');
        expect(declarativeOwner).toContain('{ id: \'legacy-editor\', label: \'Legacy editor\', ready: bridgeState.dropTargetPresent }');
        expect(declarativeOwner).not.toContain('data-world-info-bridge-state={stateId}');
        expect(declarativeOwner).toContain('legacyBoundary="activation-import-regex-prompt-delete"');
    });

    test('renders a World Info editor/import/export workflow through React-owned controls and explicit world-info helpers', () => {
        const scriptSource = read('public/scripts/world-info.js');
        const bridgeSource = read('public/scripts/workspace-panels-react-bridge.js');
        const workspacePanelSource = read('app/workspace-panels.tsx');
        const worldInfoSource = read('public/scripts/world-info.js');

        expect(scriptSource).toContain('function getWorldInfoReactCommands()');
        expect(scriptSource).toContain('getWorldInfoReactPanelState');
        expect(scriptSource).not.toContain('getWorldInfoReactWorldNames(editorSelector)');
        expect(scriptSource).toContain('applyWorldInfoSearchQuery');
        expect(scriptSource).toContain('applyWorldInfoSortOption');
        expect(scriptSource).toContain('selectWorldInfoEditorIndex');
        expect(scriptSource).toContain('requestWorldInfoImportSelection');
        expect(scriptSource).toContain('exportCurrentWorldInfo');
        expect(scriptSource).toContain('refreshCurrentWorldInfoEditor');
        expect(scriptSource).toContain('renameCurrentWorldInfo');
        expect(scriptSource).toContain('duplicateCurrentWorldInfo');
        expect(scriptSource).toContain('deleteCurrentWorldInfo');
        expect(scriptSource).toContain('applySearchQuery: searchQuery => applyWorldInfoSearchQuery(searchQuery)');
        expect(scriptSource).toContain('importWorld: () => requestWorldInfoImportSelection()');
        expect(scriptSource).toContain('exportWorld: () => exportCurrentWorldInfo()');
        expect(scriptSource).toContain('void publishReactWorldInfoPanelSnapshot();');
        expect(scriptSource).toContain('commands: getWorldInfoReactCommands()');
        expect([read('public/scripts/world-info.js'), read('app/lib/characters/authoring-runtime.js')].join('\n')).toContain('eventSource.on(event_types.WORLDINFO_SETTINGS_UPDATED');
        expect(scriptSource).not.toContain('$(\'#world_info_search\').val(String(payload?.searchQuery ?? \'\')).trigger(\'input\');');
        expect(scriptSource).not.toContain('$(\'#world_info_sort_order\').val(String(payload?.sortValue ?? \'\')).trigger(\'change\');');
        expect(scriptSource).not.toContain('$(\'#world_editor_select\').val(String(payload?.worldIndex ?? \'\')).trigger(\'change\');');
        expect(scriptSource).not.toContain('document.getElementById(\'world_import_menu_item\')?.click();');
        expect(scriptSource).not.toContain('document.getElementById(\'world_export_menu_item\')?.click();');
        expect(scriptSource).not.toContain('document.getElementById(\'world_refresh\')?.click();');
        expect(scriptSource).not.toContain('entry?.querySelector(\'.wi-card-expand-button\')?.click();');
        expect(scriptSource).not.toContain('document.getElementById(\'world_rename_menu_item\')?.click();');
        expect(scriptSource).not.toContain('document.getElementById(\'world_duplicate_menu_item\')?.click();');
        expect(scriptSource).not.toContain('document.getElementById(\'world_delete_menu_item\')?.click();');

        expect(bridgeSource).not.toContain('panelModule.mountWorkspacePanel');

        expect(worldInfoSource).toContain('export async function selectWorldInfoEditorIndex(worldIndex)');
        expect(worldInfoSource).toContain('export function applyWorldInfoSearchQuery(searchQuery)');
        expect(worldInfoSource).toContain('export function applyWorldInfoSortOption(sortValue)');
        expect(read('public/scripts/world-info-editor-ui.js')).toContain('async function createWorldInfoEntryFromEditor()');
        expect(worldInfoSource).toContain('export { createWorldInfoEntryFromEditor,');
        expect(worldInfoSource).toContain('export { promptToCreateWorldInfo, exportCurrentWorldInfo, renameCurrentWorldInfo, duplicateCurrentWorldInfo, deleteCurrentWorldInfo };');
        const bookUiSource = read('public/scripts/world-info-book-ui.js');
        expect(bookUiSource).toContain('async function promptToCreateWorldInfo()');
        expect(worldInfoSource).toContain('export function requestWorldInfoImportSelection()');
        expect(bookUiSource).toContain('async function exportCurrentWorldInfo()');
        expect(worldInfoSource).toContain('export function refreshCurrentWorldInfoEditor()');
        expect(worldInfoSource).toContain('export async function openWorldInfoEntryByUid(uid)');
        expect(bookUiSource).toContain('async function renameCurrentWorldInfo()');
        expect(bookUiSource).toContain('async function duplicateCurrentWorldInfo()');
        expect(bookUiSource).toContain('async function deleteCurrentWorldInfo()');

        expect(read('app/world-info-workbench-panel.tsx')).toContain('import { useForm } from \'@tanstack/react-form\';');
        expect(read('app/world-info-workbench-fields.ts')).toContain('import { z } from \'zod\';');
        expect(read('app/world-info-workbench-fields.ts')).toContain('const worldInfoPanelFormSchema = z.object(');
        const worldInfoWorkbenchHelpersSource = read('app/lib/world-info-workbench-helpers.ts');
        expect(worldInfoWorkbenchHelpersSource).toContain('export function buildWorldInfoPanelFormDefaults');
        expect(worldInfoWorkbenchHelpersSource).toContain('export function getWorldInfoPanelStatus');
        expect(read('app/world-info-workbench-panel.tsx')).toContain('const worldInfoCommandMutation = useMutation({');
        expect(read('app/world-info-workbench-panel.tsx')).toContain('data-world-info-react-control="world-select"');
        expect(read('app/world-info-workbench-panel.tsx')).toContain('data-world-info-react-control="search"');
        expect(read('app/world-info-workbench-panel.tsx')).toContain('data-world-info-react-control="sort"');
        expect(read('app/world-info-workbench-panel.tsx')).toContain('data-world-info-react-action="import"');
        expect(read('app/world-info-workbench-panel.tsx')).toContain('data-world-info-react-action="export"');
        expect(read('app/world-info-workbench-panel.tsx')).toContain('data-world-info-react-entry={entry.uid}');
        expect(read('app/world-info-workbench-panel.tsx')).toContain('commands.importWorld()');
        expect(read('app/world-info-workbench-panel.tsx')).toContain('commands.exportWorld()');
        expect(read('app/world-info-workbench-panel.tsx')).toContain('data-world-info-react-workflow="workbench"');
        expect(read('app/styles/world-info-workbench.styles.ts')).toContain('worldInfoWorkbenchStyles');

        const panelStyleSource = read('app/styles/workspace-panels.styles.ts');
        expect(panelStyleSource).toContain('workspacePanelStyles');
        expect(panelStyleSource).toContain('workspaceShellStyles');
        expect(panelStyleSource).toContain('authoringStyles');
    });

    test('exposes World Info workbench gap-fill commands through the session, facades, and React surface', () => {
        const worldInfoSource = read('public/scripts/world-info.js');
        const serviceSource = [
            read('public/scripts/world-info-workbench-service.js'),
            read('public/scripts/world-info-workbench-session-mutations.js'),
        ].join('\n');
        const commandsSource = read('app/compat/workspace-commands.ts');
        const workbenchSource = [
            read('app/world-info-workbench.tsx'),
            read('app/world-info-workbench-panel.tsx'),
            read('app/world-info-workbench-parts.tsx'),
            read('app/world-info-workbench-fields.ts'),
            read('app/world-info-workbench-entry-editor.tsx'),
        ].join('\n');

        expect(worldInfoSource).toContain('backfillMemos: () => backfillWorldInfoMemosFromWorkbench()');
        expect(worldInfoSource).toContain('applyCurrentSorting: () => promptApplyWorldInfoCurrentSorting()');
        expect(worldInfoSource).toContain('bulkDeleteEntries: uids => bulkDeleteWorldInfoEntries(uids)');
        expect(worldInfoSource).toContain('bulkSetEntriesEnabled: (uids, enabled) => bulkSetWorldInfoEntriesEnabled(uids, enabled)');
        expect(worldInfoSource).toContain('moveOrCopyEntry: uid => promptMoveOrCopyWorldInfoEntry(uid)');

        const editorUiSource = read('public/scripts/world-info-editor-ui.js');
        expect(editorUiSource).toContain('async function backfillWorldInfoMemosFromWorkbench()');
        expect(editorUiSource).toContain('async function promptApplyWorldInfoCurrentSorting()');
        expect(editorUiSource).toContain('async function bulkDeleteWorldInfoEntries(uids)');
        expect(editorUiSource).toContain('async function bulkSetWorldInfoEntriesEnabled(uids, enabled)');
        expect(editorUiSource).toContain('async function promptMoveOrCopyWorldInfoEntry(uid, sourceWorld = \'\')');
        expect(worldInfoSource).toContain('export { createWorldInfoEntryFromEditor, backfillWorldInfoMemosFromWorkbench,');
        expect(worldInfoSource).toContain('deleteOriginalDataValue: deleteWIOriginalDataValue');
        expect(worldInfoSource).not.toContain('await promptMoveOrCopyWorldInfoEntry($(this).attr(\'data-uid\'), $(this).attr(\'data-current-world\'))');

        expect(serviceSource).toContain('async function backfillMemos(deps, state)');
        expect(serviceSource).toContain('async function applySortingAsOrder(');
        expect(serviceSource).toContain('async function deleteEntries(deps, state, ctx, uids)');
        expect(serviceSource).toContain('async function setEntriesEnabled(deps, state, uids, enabled)');

        for (const signature of [
            'backfillMemos()',
            'applyCurrentSorting()',
            'bulkDeleteEntries(uids: string[])',
            'bulkSetEntriesEnabled(uids: string[], enabled: boolean)',
            'moveOrCopyEntry(uid: string)',
        ]) {
            expect(commandsSource).toContain(signature);
        }

        expect(workbenchSource).toContain('data-world-info-react-action="toggle-multi-select"');
        expect(workbenchSource).toContain('data-world-info-react-multiselect-bar');
        expect(workbenchSource).toContain('data-world-info-react-action="multi-delete"');
        expect(workbenchSource).toContain('data-world-info-react-action="backfill-memos"');
        expect(workbenchSource).toContain('data-world-info-react-action="apply-sorting"');
        expect(workbenchSource).toContain('data-world-info-react-action="move-copy-entry"');
        expect(workbenchSource).toContain('data-world-info-react-regex-hint');
    });

    test('retires the Extensions Host panel, drawer, and third-party extension surface', () => {
        const indexHtmlSource = read('app/components/workspace/WorkspaceHost.tsx');
        const scriptSource = read('app/components/workspace/workspace-entry.ts');
        const extensionsSource = read('public/scripts/feature-settings.js');
        const workspacePanelSource = read('app/workspace-panels.tsx');
        const workspacePanelStoreSource = read('app/stores/workspace-panel-store.js');
        const workspaceCommandsSource = read('app/compat/workspace-commands.ts');
        const compatibilityBridgeSource = read('app/compat/global-compatibility-bridge.js');
        const bridgeSource = read('public/scripts/workspace-panels-react-bridge.js');

        expect(indexHtmlSource).not.toContain('id="rm_extensions_block"');
        expect(indexHtmlSource).not.toContain('id="extensions-settings-button"');
        expect(indexHtmlSource).not.toContain('id="extensions_settings"');
        expect(indexHtmlSource).not.toContain('id="extensions_settings2"');
        expect(indexHtmlSource).not.toContain('extensions-panel.css');

        expect(scriptSource).not.toContain('extension-host-service');
        expect(scriptSource).not.toContain('extension-host-domain');
        expect(scriptSource).not.toContain('extension-compatibility-slots');
        expect(scriptSource).not.toContain('extensionsHost');
        expect(scriptSource).not.toContain('openExtensions');

        expect(extensionsSource).not.toContain('dispatchExtensionsHostStateChange');
        expect(extensionsSource).not.toContain('emberdesk:extensions-host-state-change');
        expect(extensionsSource).not.toContain('manifest.json');
        expect(extensionsSource).not.toContain('/api/extensions/');
        expect(extensionsSource).not.toContain('runGenerationInterceptors');

        expect(workspacePanelSource).not.toContain('extensionsHost');
        expect(workspacePanelSource).not.toContain('ExtensionsHost');
        expect(workspacePanelSource).not.toContain('extensions-settings');
        expect(workspacePanelSource).not.toContain('openExtensions');
        expect(workspacePanelStoreSource).not.toContain('extensionsHost');
        expect(workspaceCommandsSource).not.toContain('extensionsHost');
        expect(compatibilityBridgeSource).not.toContain('extensionsHost');
        expect(bridgeSource).not.toContain('extensionsHost');
    });

    test('mounts the React main-chat owner directly into #chat', () => {
        const scriptSource = [
            read('app/components/main-chat/main-chat-runtime.js'),
            read('app/components/main-chat/main-chat-runtime-bridge-state.js'),
        ].join('\n');
        const workspacePanelSource = read('app/workspace-panels.tsx');
        const mainChatSource = read('app/components/main-chat/MainChatMessageListWorkspacePanel.tsx');

        expect(scriptSource).toContain('function ensureMainChatMessageListReactHost()');
        expect(scriptSource).toContain('const chatContainer = document.getElementById(\'chat\');');
        expect(scriptSource).toContain('return chatContainer;');
        expect(scriptSource).toContain('const host = ensureMainChatMessageListReactHost();');
        const mainChatHostSource = scriptSource.match(
            /function ensureMainChatMessageListReactHost\(\) \{[\s\S]*?\n\}/,
        )?.[0] ?? '';
        expect(mainChatHostSource).not.toContain('host.hidden = true;');
        expect(mainChatHostSource).not.toContain('document.createElement(\'div\')');

        expect(read('app/components/workspace/WorkspaceMainChat.tsx')).toContain('<MainChatMessageListWorkspacePanel commands={revision.commands} />');
        expect(mainChatSource).toContain('function MainChatMessageListWorkspacePanel');
        expect(mainChatSource).toContain('import { useMainChatHotkeys } from \'./useMainChatHotkeys\';');
        expect(mainChatSource).toContain('useMainChatHotkeys({ snapshot, commands });');
        expect(mainChatSource.indexOf('useMainChatHotkeys({ snapshot, commands });')).toBeLessThan(mainChatSource.indexOf('\n    return ('));
        expect(workspacePanelSource).not.toContain('LegacyMainChatMessageListWorkspacePanel');
        expect(workspacePanelSource).not.toContain('MainChatMessageListRestoreController');
        const mainChatPanelSource = mainChatSource.match(
            /function MainChatMessageListWorkspacePanel[\s\S]*?\n\}/,
        )?.[0] ?? '';
        expect(mainChatPanelSource).not.toContain('createPortal');
        expect(mainChatSource).toContain('<MainChatMessageRow');
    });

    test('passes only a typed main-chat snapshot into the React store', () => {
        const workspacePanelSource = read('app/compat/workspace-main-chat.ts');
        const scriptSource = [
            read('app/components/main-chat/main-chat-runtime.js'),
            read('app/components/main-chat/main-chat-runtime-bridge-state.js'),
        ].join('\n');
        const bridgeStateBlock = read('app/components/main-chat/main-chat-runtime-bridge-state.js');

        expect(workspacePanelSource).toContain('state: { mainChatSnapshot: MainChatSnapshot }');
        expect(workspacePanelSource).toContain('replaceSnapshot(state.mainChatSnapshot)');
        expect(bridgeStateBlock).toContain('const mainChatSnapshot = buildMainChatSnapshot(deps, proj);');
        expect(bridgeStateBlock).toContain('return buildMainChatSnapshotFromLegacyChat({');
        expect(bridgeStateBlock).toContain('messageCount: mainChatSnapshot.orderedMessageIds.length,');
        expect(bridgeStateBlock).toContain('mainChatSnapshot,');
        expect(bridgeStateBlock).toContain('formatMessage: messageFormatting,');
        expect(bridgeStateBlock).not.toContain('messageNodes');
        expect(bridgeStateBlock).not.toContain('richBodySnapshots');
        expect(bridgeStateBlock).not.toContain('messageActionSnapshots');
    });

    test('renders compatible message rows from store records without DOM reparenting', () => {
        const workspacePanelSource = read('app/components/main-chat/MainChatMessageListWorkspacePanel.tsx');
        const rowSource = read('app/components/main-chat/MainChatMessageRow.tsx');
        const panelBlock = workspacePanelSource;

        expect(panelBlock).toContain('mainChatStoreSnapshot.messagesById');
        // Rows key on the stable message uid so array splices cannot remount
        // unchanged rows; the positional id stays as fallback for records
        // produced outside the projection.
        expect(panelBlock).toContain('key={message.uid || message.id}');
        expect(panelBlock).toContain('isLast={message.id === messageIds.at(-1)}');
        expect(panelBlock).not.toMatch(/\bmessageNodes\b|innerHTML/);
        expect(panelBlock).not.toContain('data-virtual-spacer');
        expect(rowSource).toContain('className="mes');
        expect(rowSource).toContain('mesid: message.id');
        expect(rowSource).toContain('\'mes_text inline_media\' : \'mes_text\'');
        expect(rowSource).toContain('data-main-chat-message-row-owner="react"');
        // Rich HTML bodies render through StaticHtml: it writes innerHTML only
        // when the html string actually changes, keeping DOM-mounted frontend
        // frames alive across unrelated row rerenders.
        expect(read('app/components/main-chat/MainChatMessageRowFragments.tsx')).toContain('function StaticHtml(');
        expect(rowSource).toContain('<StaticHtml className=');
        expect(rowSource).not.toMatch(/dangerouslySetInnerHTML=\{/);
    });

    test('mounts frontend frames only for finalized rows via the compat bridge', () => {
        const rowSource = read('app/components/main-chat/MainChatMessageRow.tsx');
        const compatSource = read('app/compat/frontend-frames.ts');
        const frameModuleSource = [
            read('public/scripts/frontend-frame.js'),
            read('public/scripts/frontend-frame-mount.js'),
        ].join('\n');

        expect(rowSource).toContain('useFrontendFrames(rowRef, message)');
        expect(rowSource).toContain('ref={rowRef}');
        // Non-finalized rows (editing, error) must never mount frames inline
        expect(compatSource).toContain('message.state === \'finalized\'');
        // Streaming rows mount nothing: the row stays source-only until the
        // transport finalizes it, so no preview can outlive a token rewrite.
        expect(compatSource).toContain('isStreamingRow');
        expect(compatSource).not.toContain('mountStreamingFrames');
        // Depth eligibility is computed before any iframe exists
        expect(compatSource).toContain('computeDepthEligible');
        // Host lifecycle notifications use the existing workspace event source.
        expect(compatSource).not.toContain('SillyTavern');
        expect(compatSource).toContain('runtime?.emit(eventName, frameId)');
        const workspaceEntry = read('app/components/workspace/workspace-entry.ts');
        expect(workspaceEntry).toContain('await installFrontendFrameRuntime()');
        expect(compatSource).toContain('getSettings: () => power_user.frontend_frames');
        expect(compatSource).toContain('emit: (eventName, frameId) => eventSource.emit(eventName, frameId)');
        expect(read('app/components/workspace/workspace-entry.ts')).not.toContain('workspaceFrontendFrames');
        // Finalized frame scripts run in an isolated document; the retired child bridge does not return.
        expect(frameModuleSource).toContain('FRONTEND_FRAME_MARKERS');
        expect(frameModuleSource).toContain('iframe.srcdoc');
        expect(frameModuleSource).toContain('iframe.setAttribute(\'sandbox\', \'allow-scripts\')');
        expect(frameModuleSource).toContain('emit?.(FRONTEND_FRAME_EVENTS.started, frameId)');
        expect(frameModuleSource).toContain('emit?.(FRONTEND_FRAME_EVENTS.ended, frameId)');
        expect(frameModuleSource).not.toContain('createFrameBridge');
        expect(compatSource).toContain('unmountFrontendFrames(mesTextEl)');
        expect(frameModuleSource).not.toContain('mountStreamingFrames');
        expect(frameModuleSource).not.toContain('findClosedFrontendDocuments');
    });

    test('expands only the React window when loading earlier messages', () => {
        const scriptSource = read('app/components/main-chat/main-chat-runtime.js');
        const chatOpsSource = read('app/lib/chat/chat-ops-history.js');
        const loadEarlierBlock = chatOpsSource.match(
            /export async function loadEarlierChatMessages\([\s\S]*?\n\}/,
        )?.[0] ?? '';

        const windowSource = read('app/lib/chat/main-chat-scroll-window.js');
        expect(scriptSource).toContain('const mainChatScrollWindow = createMainChatScrollWindow({');
        expect(windowSource).toContain('const getMainChatReactVisibleWindow =');
        expect(windowSource).toContain('const mainChatVisibleStartIndices = new Map();');
        expect(loadEarlierBlock).toContain('state.mainChatVisibleStartIndices.set(getCurrentChatId(), Math.max(');
        expect(loadEarlierBlock).toContain('await publishChatEvent(\'MORE_MESSAGES_LOADED\');');
        expect(loadEarlierBlock).not.toContain('updateMessageElement(');
        expect(loadEarlierBlock).not.toContain('messageNodes');
        expect(loadEarlierBlock).not.toContain('chatElement.prepend');
        expect(loadEarlierBlock).not.toContain('firstDisplayedMessage');
    });

    test('world info workbench facade owns snapshot and entry field updates without DOM action bypass', () => {
        const scriptSource = read('public/scripts/world-info.js');
        const worldInfoSource = read('public/scripts/world-info.js');
        const worldInfoWorkbenchTypesSource = read('app/world-info-workbench-types.ts');
        const worldInfoServiceSource = [
            read('public/scripts/world-info-workbench-service.js'),
            read('public/scripts/world-info-workbench-session-mutations.js'),
            read('public/scripts/world-info-converters.js'),
            read('public/scripts/world-info-domain.js'),
        ].join('\n');
        const workbenchSource = [
            read('app/world-info-workbench.tsx'),
            read('app/world-info-workbench-panel.tsx'),
            read('app/world-info-workbench-entry-editor.tsx'),
        ].join('\n');
        const hostControllerSource = read('public/scripts/workspace-panel-host-controller.js');

        expect(worldInfoSource).toContain('export async function getWorldInfoWorkbenchFacadeSnapshot');
        expect(worldInfoSource).toContain('getWorldInfoFilter().applyFilters(entries)');
        expect(worldInfoServiceSource).toContain('sortWorldInfoEntries(');
        // The entry-row switch remounts on disable-only payloads; other field
        // edits keep draft focus, and the scan depth input commits on blur.
        expect(read('public/scripts/world-info-react-commands.js')).toContain('keys.every(key => key === \'disable\')');
        expect(read('public/scripts/world-info-react-commands.js')).toContain('return commandName !== \'setScanDepth\';');

        expect(worldInfoSource).toContain('export async function updateWorldInfoWorkbenchEntryFields');
        expect(worldInfoSource).toContain('export async function selectWorldInfoWorkbenchEntry');
        expect(worldInfoWorkbenchTypesSource).toContain('vectorized');
        expect(worldInfoServiceSource).toContain('WORLD_INFO_WORKBENCH_EDITABLE_FIELDS');
        expect(scriptSource).toContain('getWorldInfoReactPanelState');
        expect(scriptSource).toContain('updateEntryFields: (uid, fields, worldName) => updateWorldInfoWorkbenchEntryFields(uid, fields, worldName)');
        expect(scriptSource).toContain('clearSelectedEntry: () => selectWorldInfoWorkbenchEntry(\'\')');
        expect(scriptSource).toContain('setScanDepth: depth => updateWorldInfoScanDepth(depth)');
        expect(worldInfoSource).toContain('export function updateWorldInfoScanDepth');
        expect(scriptSource).not.toContain('setWorldInfoActivationRulesVisible');
        expect(scriptSource).not.toContain('toggleActivationRules');
        expect(scriptSource).toContain('selectWorldInfoWorkbenchEntry');
        expect(scriptSource).toContain('updateWorldInfoWorkbenchEntryFields');
        expect(scriptSource).not.toContain('document.getElementById(\'world_import_menu_item\')?.click();');
        expect(hostControllerSource).not.toContain('resolvedState = await Promise.resolve(getState(stateOverrides));');
        expect(workbenchSource).toContain('data-world-info-react-workflow="workbench"');
        expect(workbenchSource).toContain('data-world-info-react-layout="split"');
        expect(workbenchSource).toContain('data-world-info-react-mobile-view');
        expect(workbenchSource).toContain('translate(\'Back to entry list\')');
        expect(workbenchSource).toContain('translate(\'Scan depth\')');
        expect(workbenchSource).toContain('data-world-info-react-field="scan-depth"');
        expect(workbenchSource).not.toContain('扫描规则');
        expect(workbenchSource).not.toContain('toggleActivationRules');
        expect(workbenchSource).not.toContain('可向量化');
        expect(workbenchSource).not.toContain('Vectorized');
    });

    test('world info keeps internal panel diagnostics out of the user-visible drawer', () => {
        const declarativeOwner = read('app/components/workspace/WorkspaceWorldInfoPanel.tsx');
        const shellSource = read('app/components/panels/WorkspacePanelShell.tsx');

        expect(shellSource).toContain('hideDiagnostics = false');
        expect(shellSource).toContain('{!hideDiagnostics && (slots.length > 0 || status !== \'idle\') ? (');
        expect(declarativeOwner).toContain('hideDiagnostics={true}');
    });

});
