import { describe, expect, test } from '@jest/globals';
import { loadTsModule } from './helpers/load-ts-module.mjs';

import {
    expectButtonAffordance,
    expectContainsMarkers,
    expectDocumentOrder,
    getTagByClass,
    readRepoFile,
} from './helpers/frontend-structure-contract.js';

describe('chat workspace structure', () => {
    test('uses a single shared message-card surface and keeps frontend frames borderless', () => {
        const styleSource = readRepoFile('app/styles/workspace-effects.css');
        const workspaceEffects = readRepoFile('app/styles/workspace-effects.css');
        const frameStyles = (readRepoFile('app/styles/m3-chat.styles.ts') + readRepoFile('app/styles/m3-chat.m3-chat-styles.styles-part1.ts') + readRepoFile('app/styles/m3-chat.m3-chat-styles.styles-part2.ts') + readRepoFile('app/styles/m3-chat.m3-chat-styles.styles-part3.ts') + readRepoFile('app/styles/m3-chat.m3-frame-styles.styles.ts')).match(/\nexport const m3FrameStyles = stylex\.create\(\{[\s\S]*?\n\}\);/)?.[0] ?? '';
        const frameAdapterSource = readRepoFile('app/compat/frontend-frames.ts');
        const frameDomSource = readRepoFile('public/scripts/frontend-frame-mount.js');
        const cardStyles = (readRepoFile('app/styles/m3-chat.styles.ts') + readRepoFile('app/styles/m3-chat.m3-chat-styles.styles-part1.ts') + readRepoFile('app/styles/m3-chat.m3-chat-styles.styles-part2.ts') + readRepoFile('app/styles/m3-chat.m3-chat-styles.styles-part3.ts') + readRepoFile('app/styles/m3-chat.m3-frame-styles.styles.ts')).match(/\n {4}block: \{[\s\S]*?\n {4}\},/)?.[0] ?? '';

        expect(cardStyles).toContain('borderWidth: 0');
        expect(cardStyles).toContain('borderRadius: \'10px\'');
        expect(styleSource).not.toMatch(/\.mes\[is_user="true"\] \.mes_block,[\s\S]*?\.mes\[is_system="true"\] \.mes_block \{/);
        expect(workspaceEffects).not.toMatch(/\.ed-frontend-frame|\.ed-frontend-frame__iframe|\.ed-code-collapse-toggle/);
        expect(frameStyles).toContain('frameSlot: {');
        expect(frameStyles).toContain('borderWidth: 0');
        expect(frameStyles).toContain('maxWidth: \'100%\'');
        expect(frameStyles).toContain('frameIframe: {');
        expect(frameStyles).toContain('height: \'clamp(12rem, 50vh, 32rem)\'');
        expect(frameStyles).toContain('codeCollapseToggle: {');
        expect(frameStyles).toContain('\':hover\': {');
        expect(frameAdapterSource).toContain('presentationClasses: framePresentationClasses');
        expect(frameDomSource).toContain('appendPresentationClass(slot, presentationClasses?.slot)');
        expect(frameDomSource).toContain('appendPresentationClass(iframe, presentationClasses?.iframe)');
        expect(frameDomSource).toContain('appendPresentationClass(toggle, presentationClasses?.codeToggle)');
    });


    test('retires same-version shell takeover flags and fallback diagnostics', () => {
        const bridgeSource = readRepoFile('public/scripts/workspace-panels-react-bridge.js');

        expect(bridgeSource).not.toContain('workspace-shell-takeover-contract');
        expect(bridgeSource).not.toContain('Falling back to legacy chrome');
    });

    test('owns React workspace chrome in WorkspaceHost without legacy drawer adapters', () => {
        const styleSource = readRepoFile('app/styles/workspace-effects.css');
        const hostSource = (readRepoFile('app/components/workspace/WorkspaceHost.tsx') + readRepoFile('app/components/workspace/WorkspaceHostTemplates.tsx') + readRepoFile('app/components/workspace/WorkspaceHostSelectChatPopup.tsx'));

        expectContainsMarkers(hostSource, [
            'id="emberdesk-react-workspace-shell-chrome-host"',
            'data-react-workspace-shell-chrome-status={chromeStatus}',
            '<ReactWorkspaceShellChrome',
        ], { contractName: 'declarative React workspace chrome host' });
        expectContainsMarkers(readRepoFile('app/components/workspace/workspace-entry.ts'), [
            'const chromeCommands = createWorkspaceChromeCommands(openBySlot)',
            '): WorkspaceShellCommands {',
            'settings: openWorkspaceSettingsDrawer',
        ], { contractName: 'workspace chrome commands' });
        expect(styleSource).toContain('#emberdesk-react-workspace-shell-chrome-host');
        const panelStyleSource = (readRepoFile('app/styles/workspace-panels.styles.ts') + readRepoFile('app/styles/workspace-shell.styles.ts') + readRepoFile('app/styles/workspace-panels.drawer-chrome-styles.styles.ts') + readRepoFile('app/styles/workspace-panels.workspace-panel-styles.styles.ts'));
        expect(panelStyleSource).toContain('chrome:');
        expect(panelStyleSource).toContain('navButtonActive');
        expect(styleSource).not.toContain('.react-workspace-panel-dock-status');
        // Retired-chrome hiding rules are gone with the retired markup.
        expect(styleSource).not.toContain('data-react-workspace-shell-chrome="mounted"');
        expect(styleSource).not.toContain('.drawer-icon');
    });

    test('restores both side panels through workspace slot hosts, not the retired drawer icons', () => {
        const rossAscendsSource = readRepoFile('public/scripts/RossAscends-mods.js');
        const openNavPanels = rossAscendsSource.match(/function OpenNavPanels\(drawerService, \{[^}]*\}\) \{[\s\S]*?\n\}/)?.[0] ?? '';

        // The left drawer is the prompt preset panel; it opens via the
        // workspace child-slot host, never via the retired leftNavDrawerIcon.
        // Restore is gated on last-open state alone (pinning stays opt-in) and
        // must preserve open drawers so the deferred restores cannot clobber
        // a user-initiated drawer open.
        expect(openNavPanels).toContain('drawerService.getRestorable({ mobile: isMobile(), width: window.innerWidth })');
        expect(openNavPanels).toContain('restorable.has(\'left-nav-panel\')');
        expect(openNavPanels).toContain('openWorkspaceShellPromptManager({ preserveOpenDrawers: true })');
        expect(openNavPanels).not.toContain('$(\'#leftNavDrawerIcon\').trigger(\'click\')');
        expect(openNavPanels).toContain('restorable.has(\'right-nav-panel\')');
        expect(openNavPanels).toContain('restorable.has(\'WorldInfo\')');
        expect(openNavPanels).toContain('drawerService.open(\'right-nav-panel\', { preserveOpenDrawers: true })');
        expect(openNavPanels).toContain('openWorkspaceShellWorldInfo({ preserveOpenDrawers: true })');
    });

    test('restore selection reads each persisted open flag independently on wide desktop', async () => {
        const { createWorkspaceDrawerService } = await loadTsModule('app/lib/workspace-drawer-service.ts');
        const records = new Map([['LNavOpened', 'true'], ['NavOpened', 'false'], ['WINavOpened', 'true']]);
        const service = createWorkspaceDrawerService({
            get: () => null, list: () => [], read: key => records.get(key) ?? null,
            write: (key, value) => records.set(key, value), notify: () => {},
        });
        expect(service.getRestorable({ mobile: false, width: 1200 })).toEqual(['left-nav-panel', 'WorldInfo']);
        expect(service.getRestorable({ mobile: false, width: 1000 })).toEqual([]);
        expect(service.getRestorable({ mobile: true, width: 1200 })).toEqual([]);
    });

    test('lets React own main-chat outer layout without wrapping protected rows', () => {
        const panelBlock = readRepoFile('app/components/main-chat/MainChatMessageListWorkspacePanel.tsx');
        const rowSource = (readRepoFile('app/components/main-chat/MainChatMessageRow.tsx') + readRepoFile('app/components/main-chat/MainChatMessageRowFragments.tsx') + readRepoFile('app/components/main-chat/message-row-presentation.ts'));

        expect(panelBlock).toContain('<MainChatMessageRow');
        expect(panelBlock).not.toContain('createPortal');
        expect(panelBlock).not.toMatch(/\bmessageNodes\b/);
        expect(panelBlock).not.toContain('data-virtual-spacer');
        expect(rowSource).toContain('className="mes');
        expect(rowSource).toContain('mesid: message.id');
        expect(rowSource).toContain('\'mes_text inline_media\' : \'mes_text\'');
        expect(rowSource).toContain('data-main-chat-message-row-owner="react"');
        expect(rowSource).toContain('mes_media_wrapper');
    });

    test('keeps send-form controls discoverable by role and accessible name', () => {
        const host = (readRepoFile('app/components/workspace/WorkspaceHost.tsx') + readRepoFile('app/components/workspace/WorkspaceHostTemplates.tsx') + readRepoFile('app/components/workspace/WorkspaceHostSelectChatPopup.tsx'));
        const composerSource = (readRepoFile('app/components/composer/ChatComposer.tsx') + readRepoFile('app/components/composer/ChatComposerFields.tsx'));
        const composerStyles = readRepoFile('app/styles/composer.styles.ts');
        const settingsStore = readRepoFile('app/stores/workspace-settings-store.ts');
        const keyboardSource = readRepoFile('public/scripts/keyboard.js');

        // ContractIconButton renders a real <button> (implicit button role)
        // whose `label` prop becomes aria-label — semantics preserved.
        [
            ['options_button', 'Chat options'],
            ['send_but', 'Send message'],
            ['mes_stop', 'Abort request'],
        ].forEach(([id, label]) => {
            expect(composerSource).toMatch(new RegExp(`<ContractIconButton[\\s\\S]*?id="${id}"`));
            expect(composerSource).toMatch(new RegExp(`id="${id}"[\\s\\S]*?label="${label}"`));
            expect(composerSource).toMatch(new RegExp(`id="${id}"[\\s\\S]*?tabIndex=\\{0\\}`));
        });
        // ContractIconButton renders real <button> elements and forwards label to aria-label.
        const adapter = readRepoFile('app/components/contract/ContractIconButton.tsx');
        expect(adapter).toContain('<IconButton');
        expect(adapter).toContain('label={resolvedLabel}');

        expect(composerSource).toMatch(/id="send_textarea"[^>]*\baria-label="Chat message"/);
        expect(composerSource).toMatch(/id="send_textarea"[^>]*\baria-describedby="send_textarea_hint"/);
        expect(composerSource).toContain('id="send_textarea_hint"');
        expect(composerSource).toContain('translate(\'Connect an API to send messages\')');
        expect(composerSource).toContain('getWorkspaceSettingsStore()');
        expect(composerSource).toContain('useSyncExternalStore(settingsStore.subscribe, getOnlineStatus)');
        expect(composerSource).toContain('onlineStatus === \'no_connection\'');
        expect(composerStyles).toContain('connectionHintHidden:');
        expect(settingsStore).toContain('onlineStatus:');
        expect(host).toContain('id="send_form"');
        expect(keyboardSource).toContain('\'.mes_stop\', // Stop button in the chat bar');
        expect(keyboardSource).toContain('event.key === \'Enter\' || event.key === \' \'');
        expect(keyboardSource).toContain('event.key === \' \'');
        expect(keyboardSource).toContain('event.preventDefault();');
        expect(keyboardSource).toContain('target.click();');
    });

    test('keeps chat options menu items keyboard reachable as buttons', () => {
        const indexHtml = readRepoFile('app/components/options-menu/OptionsMenu.tsx');

        [
            'option_start_new_chat',
            'option_select_chat',
            'option_delete_mes',
        ].forEach((id) => {
            // ContractButton renders a real <button> — implicitly
            // keyboard-reachable; tabIndex is forwarded for parity.
            expect(indexHtml).toMatch(new RegExp(`<ContractButton[\\s\\S]*?id="${id}"`));
            expect(indexHtml).toMatch(new RegExp(`id="${id}"[\\s\\S]*?tabIndex=\\{0\\}`));
        });
    });

    test('keeps message template DOM identity stable', () => {
        const host = (readRepoFile('app/components/workspace/WorkspaceHost.tsx') + readRepoFile('app/components/workspace/WorkspaceHostTemplates.tsx') + readRepoFile('app/components/workspace/WorkspaceHostSelectChatPopup.tsx'));

        const messageRootTag = getTagByClass(host, 'mes');
        [
            'mesid: \'\'',
            'ch_name: \'\'',
            'is_user: \'\'',
            'is_system: \'\'',
        ].forEach(attribute => expect(messageRootTag).toContain(attribute));

        ['mes', 'mes_block', 'mes_buttons'].forEach(className => {
            expect(getTagByClass(host, className)).toContain(className);
        });

        [
            'id="message_template"',
            'className="mes_edit_buttons"',
            'className="mes_reasoning_details"',
            'className="mes_reasoning"',
            'className="mes_text"',
            'className="mes_media_wrapper"',
            'className="mes_file_wrapper"',
            'className="mes_bias"',
        ].forEach(marker => expect(host).toContain(marker));

        expectDocumentOrder(host, ['className="mes_reasoning_details"', 'className="mes_text"', 'className="mes_media_wrapper"', 'className="mes_file_wrapper"']);
        expect(getTagByClass(host, 'mes_img_swipe_left')).toContain('mes_img_swipe_left');
        expect(getTagByClass(host, 'mes_img_swipe_right')).toContain('mes_img_swipe_right');
    });

    test('routes message body formatting through the framework-neutral render service without DOM insertion', () => {
        const serviceSource = readRepoFile('public/scripts/chat-message-render-service.js');

        expectContainsMarkers(serviceSource, [
            'export const RENDER_SERVICE_OWNER = \'render-service\';',
            'export function buildChatMessageRichBodyRender(',
            'insertsDom: false',
            'messageHtml',
            'reasoningHtml',
            'mediaHtml',
            'fileHtml',
            'biasHtml',
        ], { contractName: 'chat message render service surface' });
        expect(serviceSource).not.toContain('document.createElement');
        expect(serviceSource).not.toContain('innerHTML');
        expect(serviceSource).not.toMatch(/\$\(/);
        expect(serviceSource).not.toMatch(/\bjQuery\s*\(/);

        const messageServiceSource = readRepoFile('public/scripts/message-service.js');
        expectContainsMarkers(messageServiceSource, [
            'buildChatMessageRichBodyRender',
            'function buildChatMessageRichBody(message, { messageId = state.chat.indexOf(message) } = {}) {',
            'return buildChatMessageRichBody(message, { messageId }).messageHtml;',

        ], { contractName: 'message service render delegation' });

        expectContainsMarkers(readRepoFile('app/lib/settings/runtime.js'), [
            'background: getBackgroundSettings',
        ], { contractName: 'settings runtime delegation' });
    });

    test('normalizes media and refreshes React main-chat snapshots', () => {
        const scriptSource = readRepoFile('public/scripts/message-service-media.js');

        expectContainsMarkers(scriptSource, [
            'ensureMessageMediaIsArray(mes);',
            'scheduleMainChatMessageListPanelRefresh();',
        ]);
        const appendIndex = scriptSource.indexOf('ensureMessageMediaIsArray(mes);');
        const refreshIndex = scriptSource.indexOf('scheduleMainChatMessageListPanelRefresh();', appendIndex);
        expect(refreshIndex).toBeGreaterThan(appendIndex);
    });

    test('keeps reasoning header toggle explicit for React-owned message rows', () => {
        const rowSource = (readRepoFile('app/components/main-chat/MainChatMessageRow.tsx') + readRepoFile('app/components/main-chat/MainChatMessageRowFragments.tsx') + readRepoFile('app/components/main-chat/message-row-presentation.ts'));
        // The legacy delegation and React-owner guard are exercised by
        // u001-reasoning-native.test.js rather than tied to source syntax here.
        const summaryBlock = rowSource.match(/<summary\s+[\s\S]*?mes_reasoning_summary[\s\S]*?mes_reasoning_header_block/)?.[0] ?? '';
        expectContainsMarkers(rowSource, ['open={message.reasoningOpen}', 'commands?.setMessageReasoningOpen(messageUid, open)']);
        expectContainsMarkers(summaryBlock, ['event.preventDefault();', 'event.stopPropagation();', 'setReasoningOpen(!message.reasoningOpen);']);
    });

    test('keeps message row actions discoverable by role and accessible name', () => {
        const host = (readRepoFile('app/components/workspace/WorkspaceHost.tsx') + readRepoFile('app/components/workspace/WorkspaceHostTemplates.tsx') + readRepoFile('app/components/workspace/WorkspaceHostSelectChatPopup.tsx'));

        [
            ['extraMesButtonsHint', 'Message Actions'],
            ['mes_translate', 'Translate message'],
            ['sd_message_gen', 'Generate Image'],
            ['mes_narrate', 'Narrate'],

            ['mes_create_branch', 'Create branch'],
            ['mes_copy', 'Copy'],
            ['mes_edit', 'Edit'],
            ['mes_edit_done', 'Confirm'],
            ['mes_edit_copy', 'Copy this message'],
            ['mes_edit_add_reasoning', 'Add a reasoning block'],
            ['mes_edit_delete', 'Delete this message'],
            ['mes_edit_up', 'Move message up'],
            ['mes_edit_down', 'Move message down'],
            ['mes_edit_cancel', 'Cancel'],
            ['mes_reasoning_edit_done', 'Confirm Edit'],
            ['mes_reasoning_delete', 'Remove reasoning'],
            ['mes_reasoning_edit_cancel', 'Cancel edit'],
            ['mes_reasoning_close_all', 'Collapse all reasoning blocks'],
            ['mes_reasoning_copy', 'Copy reasoning'],
            ['mes_reasoning_edit', 'Edit reasoning'],
            ['mes_img_swipe_left', 'Swipe left'],
            ['mes_img_swipe_right', 'Swipe right'],
        ].forEach(([className, label]) => {
            expectButtonAffordance(getTagByClass(host, className), label);
        });

        expect(getTagByClass(host, 'mes_edit_cancel')).toContain('data-action="cancel-edit"');
    });

    test('keeps workspace message projections stable for memoized summary work', () => {
        const source = readRepoFile('app/components/main-chat/MainChatMessageListWorkspacePanel.tsx');
        expect(source).toContain('const EMPTY_TURN_SUMMARIES: NonNullable<MainChatSnapshot[\'turnSummaries\']> = [];');
        expect(source).toMatch(/const messages = useMemo\(\(\) =>[\s\S]*?\[messageIds, mainChatStoreSnapshot\]\);/);
        expect(source).toContain('const turnSummaries = mainChatStoreSnapshot.turnSummaries ?? EMPTY_TURN_SUMMARIES;');
    });

    test('keeps React message rows compatible with last-message and reasoning/edit selectors', () => {
        const rowSource = (readRepoFile('app/components/main-chat/MainChatMessageRow.tsx') + readRepoFile('app/components/main-chat/MainChatMessageRowFragments.tsx') + readRepoFile('app/components/main-chat/message-row-presentation.ts'));
        const panelSource = readRepoFile('app/components/main-chat/MainChatMessageListWorkspacePanel.tsx');

        expect(rowSource).toContain('isLast?: boolean;');
        expect(rowSource).toContain('...(isLast ? [\'last_mes\'] : [])');
        expect(panelSource).toContain('isLast={message.id === messageIds.at(-1)}');

        [
            'mes_edit_add_reasoning',
            'mes_edit_up',
            'mes_edit_down',
            'mes_reasoning_actions',
            'mes_reasoning_edit_done',
            'mes_reasoning_delete',
            'mes_reasoning_edit_cancel',
            'mes_reasoning_close_all',
            'mes_reasoning_copy',
            'mes_reasoning_edit',
        ].forEach(className => {
            expect(rowSource).toContain(className);
        });
    });

    test('keeps the single-URL fallback model field on the React Providers tab', () => {
        const settingsSurface = (readRepoFile('app/components/settings/SettingsSurface.tsx') + readRepoFile('app/components/settings/SettingsProviderSections.tsx'));
        const helpersSource = readRepoFile('app/lib/settings-helpers.js');
        const scriptSource = readRepoFile('public/scripts/openai-request.js');

        // The fallback model reuses the primary URL and key; it is a plain
        // settings field on the React-owned Providers tab. The user-facing
        // label is 后台模型 — it also serves background tasks (chat memory).
        expectContainsMarkers(settingsSurface, [
            'name="providers.fallbackProviderModel"',
            'label={t(\'Background model\')}',
            'placeholder="gpt-4.1-mini"',
        ], { contractName: 'fallback provider model field' });
        expect(helpersSource).toContain('formPath: \'providers.fallbackProviderModel\'');
        expect(helpersSource).toContain('settingsPath: \'oai_settings.fallback_provider_model\'');

        // Retired four-field cleanup: separate fallback URL/key, enable toggle, and
        // the cost warning are gone from the React surface; fallback reuses the
        // primary URL and key. (settings-helpers.js still names the retired keys
        // inside the load/save-time migration blocks that fold or strip them.)
        for (const marker of [
            'fallback_provider_enabled',
            'fallback_provider_base_url',
            'fallback_provider_api_key',
            'fallback_provider_cost_warning',
        ]) {
            expect(settingsSurface).not.toContain(marker);
        }
        // No binding may resurrect a retired provider field.
        for (const binding of helpersSource.matchAll(/settingsPath: '([^']+)'/g)) {
            expect(binding[1]).not.toMatch(/reverse_proxy|proxy_password|bind_preset|custom_include|custom_exclude|fallback_provider_(?:enabled|base_url|api_key)/);
        }
        expect(scriptSource).not.toContain('OPENAI_FALLBACK');
        expect(scriptSource).not.toContain('openai_secret_marker');
        expect(scriptSource).not.toContain('oai_settings.reverse_proxy');
        expect(scriptSource).not.toContain('oai_settings.proxy_password');
        expect(scriptSource).toContain('getFallbackOpenAIModel');
    });

    test('keeps automatic recovery status scoped outside message text', () => {
        const recoverySource = readRepoFile('app/components/main-chat/main-chat-runtime.js');
        const styleSource = readRepoFile('app/styles/workspace-effects.css');
        const messageRowSource = readRepoFile('app/components/main-chat/MainChatMessageRow.tsx');
        const chatStylesSource = (readRepoFile('app/styles/m3-chat.styles.ts') + readRepoFile('app/styles/m3-chat.m3-chat-styles.styles-part1.ts') + readRepoFile('app/styles/m3-chat.m3-chat-styles.styles-part2.ts') + readRepoFile('app/styles/m3-chat.m3-chat-styles.styles-part3.ts') + readRepoFile('app/styles/m3-chat.m3-frame-styles.styles.ts'));

        expect(recoverySource).toContain('function showGenerationAutoRecoveryStatus(messageId, status, recoveryStage = \'primary\')');
        expect(recoverySource).toContain('function clearGenerationAutoRecoveryStatus(messageId)');
        // DOM placement and status removal are exercised against the production
        // recovery functions in u001-script-recovery-native.test.js.

        expect(styleSource).not.toContain('.generation_auto_recovery_status');
        expect(messageRowSource).toContain('appendSx(\'generation_auto_recovery_status\', m3ChatStyles.generationStatus)');
        expect(chatStylesSource).toContain('generationStatus: {');
    });

    test('routes visible main chat generation through bounded auto recovery attempts', () => {
        const dispatchSource = readRepoFile('app/lib/generation/service-dispatch.ts');
        const commandServiceSource = readRepoFile('public/scripts/chat-generation-command-service.js');
        const lifecycleSource = readRepoFile('public/scripts/chat-generation-lifecycle.js');
        const policySource = readRepoFile('app/lib/generation/shared-state.ts');
        const typedGenerationSource = (readRepoFile('app/lib/generation/attempt-executor.ts') + readRepoFile('app/lib/generation/attempt-executor-recovery.ts'));

        // Compatibility modules forward to the synchronous typed policy owner.
        expect(commandServiceSource).toContain('from \'/react/login/workspace/generation-compat.js\'');
        expect(lifecycleSource).toContain('from \'/react/login/workspace/generation-compat.js\'');
        expect(policySource).toContain('createGenerationLifecyclePlan({');
        expect(policySource).toContain('getGenerationFailureDecision({');
        // The shell wraps the typed policy to suppress recovery after a user stop.
        expect(dispatchSource).toMatch(/decideFailure: \(?input(?::[^)]*?)?\)? => getGenerationFailureDecision\(\{ \.\.\.input, shouldAutoRecover: input\.shouldAutoRecover && !isUserStoppedGeneration\(input\.failure\) \}\)/);
        expect(typedGenerationSource).toContain('decision.shouldRestoreAttemptMessage');
        expect(dispatchSource).toContain('hasFallbackProviderForGeneration({');
        // The installed lifecycle now owns the current recovery row ID.
        expect(dispatchSource).toContain('getGenerationLifecycleService().runGenerationDispatch({');
        expect(typedGenerationSource).toContain('const recovery = createRecoveryState({');
        expect(dispatchSource).toContain('clearMessage: clearGenerationAttemptMessage');
        expect(typedGenerationSource).toContain('ports.clearMessage(recovery.messageId);');

        expect(policySource).toContain('label: \'primary\'');
        expect(policySource).toContain('label: \'primary_retry\'');
        expect(policySource).toContain('label: \'fallback\'');
        expect(policySource).toContain('hasFallbackProviderSettings(settings)');
        expect(policySource).toContain('isMainChatVisibleGeneration({ type, mainApi, dryRun, depth })');
        expect(policySource).toContain('isRecoverableGenerationFailure(failure)');
    });
});
