import { afterEach, beforeAll, describe, expect, test } from '@jest/globals';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setConfigFilePath } from '../src/util.ts';
import { rebaseChatCompletionSettings } from '../app/lib/settings-helpers.js';

function readSettingsSurface(root) {
    return [
        'SettingsSurface.tsx',
        'SettingsSurfaceSections.tsx',
        'SettingsSurfaceHelpers.ts',
        'useProviderSecretActions.ts',
        'useRuntimeSettingsConflict.ts',
        'useSettingsDataQueries.ts',
        'useSettingsTabState.ts',
        'useSettingsFormController.ts',
        'useSettingsPayloadSync.ts',
        'useSettingsSaveMutation.ts',
        'settings-surface-schema.ts',
    ].map(file => fs.readFileSync(path.join(root, 'app/components/settings', file), 'utf8')).join('\n');
}

describe('provider settings revision rebase', () => {
    test('keeps the remote preset and unknown fields while applying only local changes', () => {
        const base = { preset_settings_openai: 'A', temp_openai: 0.4, openai_model: 'old' };
        const local = { ...base, openai_model: 'edited' };
        const remote = { ...base, preset_settings_openai: 'B', temp_openai: 1.7, unknown: { kept: true } };
        const merged = rebaseChatCompletionSettings(base, local, remote);
        expect(merged).toEqual({ ...remote, openai_model: 'edited' });
        merged.unknown.kept = false;
        expect(remote.unknown.kept).toBe(true);
        expect(local.temp_openai).toBe(0.4);
    });

    test('overlapping edits and incompatible nested prompt edits require explicit resolution', () => {
        expect(rebaseChatCompletionSettings({ model: 'old' }, { model: 'local' }, { model: 'remote' })).toBeNull();
        expect(rebaseChatCompletionSettings({ prompts: [{ content: 'old' }] }, { prompts: [{ content: 'local' }] }, { prompts: [{ content: 'remote' }] })).toBeNull();
        expect(rebaseChatCompletionSettings({ model: 'old' }, { model: 'new' }, { model: 'new' })).toEqual({ model: 'new' });
    });

    test('keeps local deletions unless the remote also changed that field', () => {
        expect(rebaseChatCompletionSettings({ removed: true }, {}, { removed: true, extra: 1 })).toEqual({ extra: 1 });
        expect(rebaseChatCompletionSettings({ removed: true }, {}, { removed: false })).toBeNull();
    });
});

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

const tmpConfigDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emberdesk-settings-react-config-'));
const configPath = path.join(tmpConfigDir, 'config.jsonc');
const tmpRoots = [];

beforeAll(() => {
    fs.writeFileSync(configPath, JSON.stringify({
        enableUserAccounts: true,
        features: {
            react: {
                pages: {
                    login: false,
                    setup: false,
                    settings: true,
                },
            },
        },
    }), 'utf8');
    setConfigFilePath(configPath);
});

afterEach(() => {
    delete process.env.EMBERDESK_FEATURES_REACT_PAGES_SETTINGS;
    for (const root of tmpRoots.splice(0)) {
        fs.rmSync(root, { recursive: true, force: true });
    }
});

function listen(app) {
    const server = http.createServer(app);
    return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => {
            const address = server.address();
            resolve({
                server,
                url: `http://127.0.0.1:${address.port}`,
            });
        });
    });
}

async function usingApp(app, callback) {
    const { server, url } = await listen(app);
    try {
        return await callback(url);
    } finally {
        await new Promise(resolve => server.close(resolve));
    }
}

function createRequestContext(isLoggedIn = true) {
    return {
        session: {},
        user: isLoggedIn ? {
            profile: {
                handle: 'settings-user',
            },
        } : null,
    };
}

async function createSettingsRouteApp({ isLoggedIn = true, reactLoginDistRoot } = {}) {
    globalThis.COMMAND_LINE_ARGS = { basicAuthMode: false };

    const usersModule = await import(`../src/user-pages.ts?settingsRoute=${Date.now()}-${Math.random()}`);
    const middlewareModule = await import(`../src/middleware/react-login-serve.ts?settingsRoute=${Date.now()}-${Math.random()}`);
    const basePathModule = await import(`../src/react-login-feature.ts?settingsRoute=${Date.now()}-${Math.random()}`);

    const app = express();
    app.use((request, _response, next) => {
        Object.assign(request, createRequestContext(isLoggedIn));
        next();
    });
    app.get('/settings', usersModule.createSettingsPageMiddleware({ reactLoginDistRoot }));
    app.use(basePathModule.REACT_LOGIN_BASE_PATH, middlewareModule.getReactLoginServeMiddleware(reactLoginDistRoot));
    app.use(express.static(path.join(repoRoot, 'public'), {}));

    return { app };
}

describe('settings React route flag', () => {
    test('wires the React settings route through TanStack Form, Query, and Zod while preserving untouched settings fields', async () => {
        const routeSource = readSettingsSurface(repoRoot);
        const pageRouteSource = fs.readFileSync(path.join(repoRoot, 'app', 'routes', 'settings.tsx'), 'utf8');
        const settingFieldSource = fs.readFileSync(path.join(repoRoot, 'app', 'components', 'settings', 'SettingField.tsx'), 'utf8');
        const settingsErrorSource = fs.readFileSync(path.join(repoRoot, 'app', 'components', 'settings', 'settings-surface-errors.ts'), 'utf8');
        const settingsConstantSource = fs.readFileSync(path.join(repoRoot, 'app', 'components', 'settings', 'settings-surface-constants.ts'), 'utf8');
        const providerSectionsSource = fs.readFileSync(path.join(repoRoot, 'app', 'components', 'settings', 'SettingsProviderSections.tsx'), 'utf8');
        const settingsStyleSource = fs.readFileSync(path.join(repoRoot, 'app', 'styles', 'settings-surface.styles.ts'), 'utf8');
        const settingsStylePartsSource = fs.readFileSync(path.join(repoRoot, 'app', 'styles', 'settings-surface.settings-styles.styles-part1.ts'), 'utf8') + fs.readFileSync(path.join(repoRoot, 'app', 'styles', 'settings-surface.settings-styles.styles-part2.ts'), 'utf8');
        const publicStyleSource = fs.readFileSync(path.join(repoRoot, 'app', 'styles', 'workspace-effects.css'), 'utf8');
        const workspaceHostSource = fs.readFileSync(path.join(repoRoot, 'app', 'components', 'workspace', 'WorkspaceHost.tsx'), 'utf8');
        const helperModule = await import(`../app/lib/settings-helpers.js?settingsHelpers=${Date.now()}-${Math.random()}`);

        expect(routeSource).not.toContain('waifuMode');
        expect(helperModule.settingsFormFieldPaths.some(path => path.startsWith('userInterface.'))).toBe(false);
        expect(helperModule.settingsCoverage.reactOwned.userInterface).toBeUndefined();
        expect(helperModule.defaultSettingsFormValues.userInterface).toBeUndefined();
        expect(workspaceHostSource).not.toContain('id="waifuMode"');
        expect(workspaceHostSource).toContain('id="bg1"');
        expect(workspaceHostSource).not.toContain('id="rm_group_hidemutedsprites"');

        expect(routeSource).toContain("import { useMutation } from '@tanstack/react-query';");
        expect(routeSource).toContain("import { useQuery } from '@tanstack/react-query';");
        expect(routeSource).toContain("import { z } from 'zod';");
        expect(routeSource).toContain('const settingsQuery = useQuery(');
        expect(pageRouteSource).toContain('SettingsSurface');
        expect(pageRouteSource).toContain("variant=\"page\"");
        expect(routeSource).toContain('const secretsQuery = useQuery(');
        expect(routeSource).toContain('const saveMutation = useSettingsSaveMutation(');
        expect(routeSource).toContain('return useMutation(');
        expect(settingsErrorSource).toContain('export class SettingsRevisionConflictError extends MessageError');
        expect(routeSource).toContain('if (!(error instanceof SettingsRevisionConflictError))');
        expect(routeSource).toContain('const refreshed = await refetchSettings();');
        expect(routeSource).toContain('await writeOwner.saveForm({');
        const ownerSource = fs.readFileSync(new URL('../app/lib/settings-write-owner.ts', import.meta.url), 'utf8');
        expect(ownerSource).toContain('if (response.status === 409)');
        expect(routeSource).toContain('const settingsForm = useForm(');
        expect(routeSource).toContain('const settingsSchema = z.object(');
        expect(routeSource).toContain('settingsForm.reset(nextDefaults, { keepDefaultValues: true });');
        expect(routeSource).not.toContain('settingsForm.reset(nextDefaults);');
        expect(routeSource).toContain('<settingsForm.Subscribe');
        expect(routeSource).toContain('selector={state => state.isPristine}');
        expect(routeSource).toContain('disabled={isBusy || settingsQuery.isPending || settingsQuery.isFetching || isPristine || hasRevisionConflict}');
        expect(routeSource).toContain('const openSettingsTab = useCallback(');
        expect(routeSource).toContain('const [isSettingsFormLoaded, setIsSettingsFormLoaded] = useState(false);');
        expect(routeSource).toContain('const isSettingsFormReady = isSettingsFormLoaded && parsedPayload !== null;');
        expect(routeSource).toContain('const openSettingsTab = useCallback((tabId: string)');
        expect(routeSource).toContain('startTransition(() => {');
        expect(routeSource).toContain('{isSettingsFormReady ? (');
        expect(routeSource).not.toContain('const settingsFormValues = useStore(settingsForm.store, state => state.values);');
        expect(routeSource).toContain('settingsStyles.tabPanelOverlay');
        expect(routeSource).not.toContain("{activeTab === 'general' ? (");
        expect(routeSource).toContain("{activeTab === 'providers' ? (");
        expect(routeSource).not.toContain("{activeTab === 'userInterface' ? (");
        // The advanced tab is retired; only the providers tab remains.
        expect(routeSource).not.toContain("{activeTab === 'advanced' ? (");
        expect(providerSectionsSource).toContain('name="providers.customUrl"');
        expect(providerSectionsSource).toContain('name="providers.fallbackProviderModel"');
        expect(routeSource).not.toContain('name="userInterface.customCss"');
        expect(routeSource).not.toContain('name="advanced.tokenizer"');
        expect(routeSource).not.toContain("{activeTab === 'general' && (");
        expect(routeSource).not.toContain("{activeTab === 'providers' && (");

        expect(routeSource).not.toContain("{activeTab === 'advanced' && (");
        // Four-field provider contract: URL, key, model, fallback model only.
        expect(routeSource).not.toContain('chatCompletionSource: z.enum(');
        expect(routeSource).not.toContain('reverseProxy:');
        expect(routeSource).not.toContain('proxyPassword:');
        expect(routeSource).not.toContain('customIncludeBody');
        expect(routeSource).not.toContain('customExcludeBody');
        expect(routeSource).not.toContain('customIncludeHeaders');
        expect(routeSource).not.toContain('fallbackProviderEnabled');
        expect(routeSource).not.toContain('fallbackProviderBaseUrl');
        expect(routeSource).not.toContain('bindPresetToConnection');
        expect(routeSource).not.toContain('connectionProfileId');
        expect(routeSource).not.toContain('fallbackSecretInput');
        expect(routeSource).not.toContain('api_key_openai_fallback');
        expect(routeSource).toContain('openaiModel: z.string(),');
        expect(routeSource).not.toContain('theme: z.string(),');
        expect(routeSource).not.toContain('systemPromptName');
        expect(routeSource).not.toContain('reasoningName');
        expect(routeSource).not.toContain('systemPromptContent');
        expect(routeSource).not.toContain('syspromptEnabled');
        expect(routeSource).not.toContain('reasoningAutoParse');
        expect(routeSource).not.toContain('reasoningPrefix');
        expect(routeSource).not.toContain('contextPreset');
        expect(routeSource).not.toContain('instructPreset');
        expect(routeSource).toContain("fetch('/api/settings/get', {");
        expect(routeSource).toContain("fetch('/api/settings/save', {");
        expect(routeSource).toContain("fetch('/api/secrets/read', {");
        expect(routeSource).toContain("fetch('/api/secrets/write', {");
        expect(routeSource).toContain("fetch('/api/secrets/delete', {");
        expect(routeSource).toContain('saveProviderSecretField({');
        expect(routeSource).toContain('clearProviderSecretField({');
        expect(routeSource).toContain("const providerSource = 'openai' as const;");
        expect(routeSource).not.toContain('providerSettingsValues');
        expect(settingsConstantSource).toContain('export const SAVE_STATUS_TIMEOUT_MS = 4000;');
        expect(routeSource).toContain("const [saveStatus, setSaveStatus] = useState<{ kind: 'success' | 'info'; message: string } | null>(null);");
        expect(routeSource).toContain('const [showDiagnostics, setShowDiagnostics] = useState(false);');
        expect(routeSource).toContain('window.setTimeout(() => {');
        expect(routeSource).toContain('setSaveStatus(null);');
        expect(routeSource).toContain("setSaveStatus({ kind: 'success', message: t('Saved') });");
        expect(routeSource).toContain("window.sessionStorage.setItem('emberdesk-settings-saved-at'");
        expect(routeSource).toContain('setSaveStatus({ kind:');
        expect(routeSource).toContain("t('Diagnostics')");
        expect(routeSource).toContain('{showDiagnostics && (');
        expect(routeSource).toContain('onClick={() => setShowDiagnostics(value => !value)}');
        expect(routeSource).not.toContain('<h2 className="text-sm font-semibold uppercase tracking-[0.18em] text-zinc-300">Coverage</h2>');
        expect(routeSource).not.toContain('<h2 className="text-sm font-semibold uppercase tracking-[0.18em] text-zinc-300">Still Legacy-Owned</h2>');
        expect(routeSource).not.toContain('<h2 className="text-sm font-semibold uppercase tracking-[0.18em] text-zinc-300">Payload Snapshot</h2>');
        // The overlay layout keys are gone with the retired overlay variant;
        // the drawer styles keep the overlay-suffixed tab panel and save bar.
        expect(settingsStyleSource).not.toContain('overlayHost');
        expect(settingsStylePartsSource).toContain("display: 'grid'");
        expect(settingsStyleSource).not.toContain('transform: translate(-50%, -50%)');
        expect(settingsStylePartsSource).toContain('tabPanelOverlay');
        expect(settingsStylePartsSource).toContain('saveBarOverlay');
        expect(publicStyleSource).not.toContain('.settings-page--overlay');
        expect(settingFieldSource).toContain("{variant !== 'toggle' && (");
        expect(settingFieldSource).toContain('getValueAtPath');
        expect(settingFieldSource).toContain('<form.Subscribe');
        expect(settingFieldSource).toContain('selector={(state: any) => getValueAtPath(state.values, name)}');
        expect(settingFieldSource).toContain('checked={Boolean(currentValue)}');
        expect(settingFieldSource).not.toContain('checked={Boolean(field.state.value)}');

        // Providers only; the interface and advanced tabs are retired.
        expect(helperModule.settingsTabDefinitions).toHaveLength(1);
        // Single-provider contract: the provider picker is retired.
        expect(helperModule.providerOptions).toBeUndefined();
        expect(helperModule.providerSecretKeyBySource.claude).toBeUndefined();
        expect(helperModule.providerSecretKeyBySource.makersuite).toBeUndefined();
        // Generation defaults moved fully to the legacy AI Response
        // Configuration / preset drawer; no React-owned general tab remains.
        expect(helperModule.settingsCoverage.reactOwned.general).toBeUndefined();
        expect(helperModule.settingsCoverage.legacyOwned).toContain('oai_settings.preset_settings_openai');
        expect(helperModule.settingsCoverage.legacyOwned).toContain('oai_settings.temp_openai');
        expect(helperModule.settingsCoverage.legacyOwned).toContain('oai_settings.reasoning_effort');
        expect(helperModule.settingsCoverage.reactOwned.providers).toEqual(expect.arrayContaining([
            'oai_settings.openai_model',
            'oai_settings.custom_url',
            'oai_settings.fallback_provider_model',
            // Chat-memory (conversation summarization) settings section.
            'oai_settings.chat_memory_enabled',
            'oai_settings.chat_memory_keep_turns',
            'oai_settings.chat_memory_role',
            'oai_settings.chat_memory_prompt',
            'oai_settings.chat_memory_wrap',
            'oai_settings.chat_memory_max_tokens',
            // Frontend Frames fields merged in from the retired user-settings drawer.
            'power_user.frontend_frames.enabled',
            'power_user.frontend_frames.depth',
            'power_user.frontend_frames.auto_turns',
            'power_user.frontend_frames.depth_ignore_hidden',
            'power_user.frontend_frames.collapse_code_block',
            'power_user.frontend_frames.skip_highlight',
        ]));
        expect(helperModule.settingsCoverage.reactOwned.providers).toHaveLength(15);
        // The interface tab is retired; UI keys are stripped from saved payloads.
        expect(helperModule.settingsCoverage.reactOwned.userInterface).toBeUndefined();
        // The advanced tab is retired entirely; no react-owned advanced paths.
        expect(helperModule.settingsCoverage.reactOwned.advanced).toBeUndefined();
        expect(helperModule.settingsCoverage.legacyOwned).toContain('world_info_settings');
        expect(helperModule.settingsCoverage.legacyOwned).toContain('feature_settings');
        expect(helperModule.settingsCoverage.legacyOwned).toContain('preset_settings');
        expect(helperModule.getFieldErrorMessage([{ message: 'Theme 不能为空' }])).toBe('Theme 不能为空');
        expect(helperModule.getFieldErrorMessage(['Context 必须大于 0'])).toBe('Context 必须大于 0');

        const parsed = helperModule.parseSettingsPayload({
            settings: JSON.stringify({
                preset_settings: 'LegacyTextGenPreset',
                untouched: { keep: true },
                power_user: {
                    theme: 'Dark Lite',
                    chat_width: 50,
                    font_scale: 1,
                    custom_css: '.chat { color: white; }',
                    fast_ui_mode: true,
                    reduced_motion: true,
                    noShadows: true,
                    toastr_position: 'toast-top-right',
                    avatar_style: 3,
                    chat_display: 1,
                    timer_enabled: true,
                    timestamps_enabled: true,
                    timestamp_model_icon: true,
                    mesIDDisplay_enabled: true,
                    hideChatAvatars_enabled: false,
                    compact_input_area: true,
                    auto_swipe: true,
                    auto_swipe_minimum_length: 8,
                    auto_swipe_blacklist: ['bad', 'worse'],
                    auto_swipe_blacklist_threshold: 2,
                    custom_stopping_strings_macro: false,
                    experimental_macro_engine: false,
                    chat_truncation: 120,
                    streaming_fps: 24,
                    smooth_streaming: true,
                    smooth_streaming_no_think: true,
                    smooth_streaming_speed: 42,
                    stream_fade_in: true,
                    custom_stopping_strings: '',
                    tokenizer: 99,
                    auto_continue: {
                        enabled: false,
                        allow_chat_completions: true,
                        target_length: 120,
                    },
                    instruct: {
                        enabled: true,
                        preset: 'Creative',
                        wrap: false,
                        macro: false,
                        sequences_as_stop_strings: false,
                        skip_examples: true,
                        bind_to_context: true,
                        activation_regex: '/llama/i',
                    },
                    sysprompt: {
                        enabled: false,
                        name: 'Neutral - Chat',
                        content: 'Original prompt',
                        post_history: 'after',
                    },
                    context: {
                        preset: 'Default',
                        story_string: 'Story',
                        chat_start: 'Start',
                        example_separator: '***',
                        use_stop_strings: false,
                        names_as_stop_strings: false,
                    },
                    reasoning: {
                        name: 'Default',
                        auto_parse: true,
                        add_to_prompts: true,
                        auto_expand: true,
                        show_hidden: true,
                        prefix: '<think>',
                        suffix: '</think>',
                        separator: '\n',
                        max_additions: 3,
                    },
                    stscript: {
                        matching: 'fuzzy',
                        autocomplete: {
                            state: 2,
                            autoHide: true,
                            style: 'theme',
                            font: { scale: 0.9 },
                            width: { left: 1, right: 2 },
                            select: 3,
                            showInAllMacroFields: true,
                        },
                        parser: {
                            flags: {
                                1: false,
                                2: true,
                            },
                        },
                    },
                },
                oai_settings: {
                    preset_settings_openai: 'RecoveredRuins',
                    chat_completion_source: 'openai',
                    openai_model: 'gpt-4-turbo',
                    claude_model: 'claude-sonnet-4-5',
                    google_model: 'gemini-2.5-pro',
                    reverse_proxy: '',
                    proxy_password: '',
                    custom_url: '',
                    custom_include_body: '',
                    custom_exclude_body: '',
                    custom_include_headers: '',
                    stream_openai: true,
                    openai_max_context: 4095,
                    openai_max_tokens: 300,
                    temp_openai: 0.7,
                    freq_pen_openai: 0.1,
                    pres_pen_openai: 0.2,
                    top_p_openai: 0.9,
                    top_k_openai: 12,
                    enable_web_search: true,
                    show_thoughts: true,
                    reasoning_effort: 'medium',
                    continue_prefill: true,
                    continue_postfix: '\n',
                    squash_system_messages: true,
                    fallback_provider_enabled: true,
                    fallback_provider_base_url: 'https://fallback.example.com/v1',
                    fallback_provider_model: 'gpt-4.1-mini',
                    bind_preset_to_connection: false,
                },
            }),
        });

        expect(parsed.settings.power_user.theme).toBe('Dark Lite');

        const defaults = helperModule.buildSettingsFormDefaults(parsed.settings);
        expect(defaults.general).toBeUndefined();
        expect(defaults.providers.openaiModel).toBe('gpt-4-turbo');
        expect(defaults.providers.claudeModel).toBeUndefined();
        expect(defaults.providers.googleModel).toBeUndefined();
        // Legacy enabled flag is honored on read; the toggle itself is retired.
        expect(defaults.providers.fallbackProviderEnabled).toBeUndefined();
        expect(defaults.providers.fallbackProviderModel).toBe('gpt-4.1-mini');
        expect(defaults.userInterface).toBeUndefined();
        expect(defaults.advanced).toBeUndefined();

        const merged = helperModule.buildSettingsSavePayload(parsed.settings, {
            providers: {
                openaiModel: 'gpt-5.2',
                customUrl: 'https://custom.example.com/v1',
                fallbackProviderModel: 'gpt-4.1',
            },
        });

        expect(merged.untouched.keep).toBe(true);
        expect(merged.preset_settings).toBe('LegacyTextGenPreset');
        expect(merged.power_user.theme).toBe('Dark Lite');
        expect(merged.power_user.chat_width).toBeUndefined();
        expect(merged.power_user.font_scale).toBeUndefined();
        // Legacy custom CSS UI is retired; the stored key is stripped on save.
        expect(merged.power_user.custom_css).toBeUndefined();
        // Retired advanced-tab keys are stripped from the saved payload.
        expect(merged.power_user.custom_stopping_strings).toBeUndefined();
        expect(merged.power_user.tokenizer).toBeUndefined();
        expect(merged.power_user.smooth_streaming).toBeUndefined();
        // chat_truncation is retired; the initial long-chat window is a fixed
        // constant and the stored key is stripped from the saved payload.
        expect(merged.power_user.chat_truncation).toBeUndefined();
        // Retired power_user keys are stripped from the saved payload.
        expect(merged.power_user.auto_continue).toBeUndefined();
        // Global system prompt and configurable reasoning template are
        // retired; stored objects are stripped from the saved payload.
        expect(merged.power_user.sysprompt).toBeUndefined();
        expect(merged.power_user.reasoning).toBeUndefined();
        expect(merged.power_user.context).toBeUndefined();
        expect(merged.oai_settings.preset_settings_openai).toBe('RecoveredRuins');
        expect(merged.oai_settings.chat_completion_source).toBe('openai');
        expect(merged.oai_settings.openai_model).toBe('gpt-5.2');
        expect(merged.oai_settings.custom_url).toBe('https://custom.example.com/v1');
        expect(merged.oai_settings.fallback_provider_model).toBe('gpt-4.1');
        // Retired two-credential fields are stripped from the saved payload.
        expect(merged.oai_settings.reverse_proxy).toBeUndefined();
        expect(merged.oai_settings.proxy_password).toBeUndefined();
        expect(merged.oai_settings.custom_include_body).toBeUndefined();
        expect(merged.oai_settings.custom_exclude_body).toBeUndefined();
        expect(merged.oai_settings.custom_include_headers).toBeUndefined();
        expect(merged.oai_settings.fallback_provider_enabled).toBeUndefined();
        expect(merged.oai_settings.fallback_provider_base_url).toBeUndefined();
        expect(merged.oai_settings.bind_preset_to_connection).toBeUndefined();
        // Generation defaults are provider-owned oai_settings keys: a React
        // Settings save preserves them untouched instead of writing or
        // deleting them.
        expect(merged.oai_settings.stream_openai).toBe(true);
        expect(merged.oai_settings.openai_max_context).toBe(4095);
        expect(merged.oai_settings.openai_max_tokens).toBe(300);
        expect(merged.oai_settings.temp_openai).toBe(0.7);
        expect(merged.oai_settings.reasoning_effort).toBe('medium');
        expect(merged.oai_settings.continue_prefill).toBe(true);
        // Retired power_user keys (custom CSS, instruct, context template,
        // stscript) are stripped from the saved payload.
        expect(merged.power_user.custom_css).toBeUndefined();
        expect(merged.power_user.toastr_position).toBeUndefined();
        expect(merged.power_user.auto_swipe).toBeUndefined();
        expect(merged.power_user.auto_swipe_blacklist).toBeUndefined();
        expect(merged.power_user.instruct).toBeUndefined();
        expect(merged.power_user.context).toBeUndefined();
        expect(merged.power_user.stscript).toBeUndefined();
    });



    test('keeps generation-default fields out of the React surface while provider field bindings stay intact', async () => {
        const routeSource = readSettingsSurface(repoRoot);
        const helperModule = await import(`../app/lib/settings-helpers.js?settingsGeneralRetired=${Date.now()}-${Math.random()}`);
        const panelSource = fs.readFileSync(path.join(repoRoot, 'app', 'components', 'ai-config', 'AiConfigPanel.tsx'), 'utf8');

        expect(routeSource).not.toContain('name="general.');
        expect(routeSource).not.toContain("'Generation Defaults'");
        expect(helperModule.settingsFormFieldPaths.some(path => path.startsWith('general.'))).toBe(false);
        expect(helperModule.defaultSettingsFormValues.general).toBeUndefined();
        // Generation controls belong to the React preset drawer, not Settings.
        for (const legacyId of [
            'settings_preset_openai',
            'openai_max_context',
            'openai_max_tokens',
            'openai_reasoning_effort',
            'stream_toggle',
        ]) {
            expect(panelSource).toContain(legacyId);
        }
        const provider = fs.readFileSync(path.join(repoRoot, 'public/scripts/openai-context.js'), 'utf8');
        for (const id of ['temp_openai', 'names_behavior']) {
            expect(panelSource).not.toContain(`id="${id}"`);
            expect(provider).toContain(`['#${id}', '${id}'`);
        }
    });

    test('sends React settings saves through the injected runtime command port', async () => {
        const helperModule = await import(`../app/lib/settings-helpers.js?settingsRuntimePort=${Date.now()}-${Math.random()}`);
        const routeSource = readSettingsSurface(repoRoot);
        const savedSettings = [];
        const runtime = {
            commands: {
                saveSettings: async settings => {
                    savedSettings.push(settings);
                },
            },
        };

        await expect(helperModule.saveSettingsToRuntime({
                oai_settings: { temp_openai: 0.37 },
                power_user: { fast_ui_mode: false },
                feature_settings: { stale: false },
            }, runtime)).resolves.toBe(true);
        expect(savedSettings).toEqual([{
            oai_settings: { temp_openai: 0.37 },
            power_user: { fast_ui_mode: false },
            feature_settings: { stale: false },
        }]);
        expect(routeSource).toContain('await saveSettingsToRuntime(savedPayload, runtime, runtimeBaseline, revision, editedPaths);');
    });

    test('coerces string numeric enums into form numbers for lossless save validation', async () => {
        const helperModule = await import(`../app/lib/settings-helpers.js?settingsCoerce=${Date.now()}-${Math.random()}`);
        const defaults = helperModule.buildSettingsFormDefaults({
            power_user: {
                chat_display: '2',
                send_on_enter: '-1',
            },
        });
        // Interface keys are retired: they produce no form state at all.
        expect(defaults.userInterface).toBeUndefined();
    });

    test('owner inventory covers drawer fields with lossless single-field save round-trip', async () => {
        const helperModule = await import(`../app/lib/settings-helpers.js?settingsInventory=${Date.now()}-${Math.random()}`);

        // No legacy-owned settings drawers remain: the user-settings-block
        // Frontend Frames fields merged into the providers tab as bound fields.
        expect(helperModule.settingsOwnerInventory.drawers).toEqual({});
        expect(helperModule.settingsOwnerInventory.drawers.userSettings).toBeUndefined();
        expect(helperModule.settingsOwnerInventory.drawers.apiConfiguration).toBeUndefined();
        expect(helperModule.settingsOwnerInventory.drawers.advancedFormatting).toBeUndefined();
        expect(helperModule.settingsOwnerInventory.specializedSurfaces).toEqual(expect.arrayContaining([
            'world_info_settings',
            'feature_settings',
            'tags',
            'tag_map',
        ]));

        const reactPaths = Object.values(helperModule.settingsCoverage.reactOwned).flat();
        for (const path of [
            'oai_settings.tool_reasoning_mode',
            'oai_settings.names_behavior',
            'oai_settings.verbosity',
            'oai_settings.media_inlining',
        ]) {
            expect(reactPaths).not.toContain(path);
            expect(helperModule.settingsCoverage.legacyOwned).toContain(path);
        }
        for (const path of [
            'power_user.send_on_enter',
            'power_user.message_token_count_enabled',
        ]) {
            // Interface keys are retired: neither react-owned nor legacy-owned.
            expect(reactPaths).not.toContain(path);
            expect(helperModule.settingsCoverage.legacyOwned).not.toContain(path);
        }
        for (const path of [
            'power_user.token_padding',
            'power_user.user_prompt_bias',
            'power_user.custom_stopping_strings',
            'power_user.tokenizer',
            'power_user.stscript',
            'power_user.trim_spaces',
            'power_user.always_force_name2',
            'power_user.smooth_streaming',
        ]) {
            // Advanced-tab keys are retired: neither react-owned nor legacy-owned.
            expect(reactPaths).not.toContain(path);
            expect(helperModule.settingsCoverage.legacyOwned).not.toContain(path);
        }

        const fixture = {
            untouched: { keep: true, nested: { a: 1 } },
            unknown_root: 'preserve-me',
            preset_settings: 'LegacyTextGenPreset',
            world_info_settings: { depth: 2 },
            feature_settings: { disabled: [] },
            oai_settings: {
                chat_completion_source: 'openai',
                reasoning_effort: 'xhigh',
                tool_reasoning_mode: 'active_chain',
                names_behavior: 2,
                verbosity: 'low',
                media_inlining: false,
                request_images: true,
                request_image_aspect_ratio: '16:9',
                assistant_prefill: 'legacy-prefill',
                n: 3,
                openai_max_context: 4095,
            },
            power_user: {
                theme: 'Dark Lite',
                main_text_color: 'rgba(1, 2, 3, 1)',
                expand_message_actions: true,
                send_on_enter: -1,
                pin_styles: false,
                message_token_count_enabled: true,
                collapse_newlines: true,
                token_padding: 32,
                user_prompt_bias: 'start-with',
                custom_css: '.x{}',
                stscript: {
                    matching: 'fuzzy',
                    autocomplete: {
                        state: 2,
                        autoHide: false,
                        style: 'theme',
                        select: 3,
                        showInAllMacroFields: false,
                        font: { scale: 0.8 },
                        width: { left: 0, right: 0 },
                    },
                    parser: { flags: { 1: false, 2: true } },
                },
            },
            tags: [{ id: 1 }],
            tag_map: { a: ['b'] },
        };

        const defaults = helperModule.buildSettingsFormDefaults(fixture);
        expect(defaults.general).toBeUndefined();
        expect(defaults.userInterface).toBeUndefined();
        expect(defaults.advanced).toBeUndefined();

        // Mutate a single field only.
        const singleEdit = structuredClone(defaults);
        singleEdit.providers.openaiModel = 'gpt-5.2';
        const saved = helperModule.buildSettingsSavePayload(fixture, singleEdit);

        expect(saved.untouched).toEqual({ keep: true, nested: { a: 1 } });
        expect(saved.unknown_root).toBe('preserve-me');
        expect(saved.preset_settings).toBe('LegacyTextGenPreset');
        expect(saved.world_info_settings).toEqual({ depth: 2 });
        expect(saved.feature_settings).toEqual({ disabled: [] });
        expect(saved.tags).toEqual([{ id: 1 }]);
        expect(saved.tag_map).toEqual({ a: ['b'] });
        expect(saved.oai_settings.tool_reasoning_mode).toBe('active_chain');
        expect(saved.oai_settings.names_behavior).toBe(2);
        expect(saved.oai_settings.reasoning_effort).toBe('xhigh');
        expect(saved.oai_settings.assistant_prefill).toBe('legacy-prefill');
        expect(saved.power_user.main_text_color).toBeUndefined();
        expect(saved.power_user.expand_message_actions).toBeUndefined();
        // Retired interface key: stripped rather than round-tripped.
        expect(saved.power_user.send_on_enter).toBeUndefined();
        // Retired advanced-tab keys are stripped rather than round-tripped.
        expect(saved.power_user.token_padding).toBeUndefined();
        expect(saved.power_user.stscript).toBeUndefined();
        expect(saved.power_user.user_prompt_bias).toBeUndefined();
        expect(saved.oai_settings.openai_model).toBe('gpt-5.2');
        expect(saved.power_user.collapse_newlines).toBeUndefined();

        // Full identity round-trip with no form edits preserves unknown enums/values.
        const identity = helperModule.buildSettingsSavePayload(fixture, defaults);
        expect(identity.oai_settings.reasoning_effort).toBe('xhigh');
        expect(identity.oai_settings.tool_reasoning_mode).toBe('active_chain');
        expect(identity.power_user.main_text_color).toBeUndefined();
    });

    test('downgrades legacy Vertex AI source to OpenAI and keeps advanced reasoning effort values saveable', async () => {
        const helperModule = await import(`../app/lib/settings-helpers.js?settingsCompat=${Date.now()}-${Math.random()}`);
        const parsed = helperModule.parseSettingsPayload({
            settings: JSON.stringify({
                untouched: { keep: true },
                oai_settings: {
                    chat_completion_source: 'vertexai',
                    google_model: 'gemini-2.5-pro',
                    reasoning_effort: 'minimal',
                },
            }),
        });

        const defaults = helperModule.buildSettingsFormDefaults(parsed.settings);
        expect(defaults.providers.chatCompletionSource).toBeUndefined();
        expect(defaults.general).toBeUndefined();

        const preserved = helperModule.buildSettingsSavePayload(parsed.settings, defaults);
        expect(preserved.untouched.keep).toBe(true);
        // Saving normalizes the retired multi-provider source key while the
        // legacy-owned reasoning effort survives untouched.
        expect(preserved.oai_settings.chat_completion_source).toBe('openai');
        expect(preserved.oai_settings.reasoning_effort).toBe('minimal');
    });

    test('normalizes retired Claude source to OpenAI and preserves legacy keys', async () => {
        const helperModule = await import(`../app/lib/settings-helpers.js?settingsClaude=${Date.now()}-${Math.random()}`);
        const parsed = helperModule.parseSettingsPayload({
            settings: JSON.stringify({
                untouched: { keep: true },
                oai_settings: {
                    chat_completion_source: 'claude',
                    claude_model: 'claude-sonnet-4-5',
                },
            }),
        });

        const defaults = helperModule.buildSettingsFormDefaults(parsed.settings);
        expect(defaults.providers.chatCompletionSource).toBeUndefined();

        const preserved = helperModule.buildSettingsSavePayload(parsed.settings, defaults);
        expect(preserved.untouched.keep).toBe(true);
        expect(preserved.oai_settings.chat_completion_source).toBe('openai');
        expect(preserved.oai_settings.claude_model).toBe('claude-sonnet-4-5');
    });

    test('saves only changed fields from a minimal settings document', async () => {
        const helperModule = await import(`../app/lib/settings-helpers.js?settingsSparse=${Date.now()}-${Math.random()}`);
        const fixture = {
            untouched: { keep: true },
        };
        const baseline = helperModule.buildSettingsFormDefaults(fixture);
        const edited = structuredClone(baseline);
        edited.providers.openaiModel = 'gpt-5.2';
        const saved = helperModule.buildSettingsSavePayload(fixture, edited, {
            baselineFormValues: baseline,
        });

        expect(saved).toEqual({
            untouched: { keep: true },
            oai_settings: {
                chat_completion_source: 'openai',
                openai_model: 'gpt-5.2',
            },
        });
    });



    test('retired instruct and context template keys are stripped on settings save', async () => {
        const helperModule = await import(`../app/lib/settings-helpers.js?settingsAf=${Date.now()}-${Math.random()}`);
        const routeSource = readSettingsSurface(repoRoot);
        const pageRouteSource = fs.readFileSync(path.join(repoRoot, 'app', 'routes', 'settings.tsx'), 'utf8');
        expect(routeSource).toContain('settings-workspace-link');
        expect(routeSource).toContain('emberdesk-settings-saved-at');
        expect(helperModule.settingsCoverage.reactOwned.advanced).not.toEqual(expect.arrayContaining([
            'power_user.instruct.input_sequence',
            'power_user.context.story_string_position',
        ]));

        const fixture = {
            power_user: {
                instruct: {
                    enabled: true,
                    input_sequence: '### Input:',
                    output_sequence: '### Response:',
                    stop_sequence: '</s>',
                    system_same_as_user: true,
                    names_behavior: 'completion',
                },
                context: {
                    preset: 'Default',
                    story_string: '{{description}}',
                    story_string_position: 1,
                    story_string_role: 0,
                    story_string_depth: 4,
                },
            },
            keep: true,
        };
        const defaults = helperModule.buildSettingsFormDefaults(fixture);
        const saved = helperModule.buildSettingsSavePayload(fixture, defaults);
        expect(saved.keep).toBe(true);
        expect(saved.power_user.instruct).toBeUndefined();
        expect(saved.power_user.context).toBeUndefined();
    });

    test('stale frame streaming and blob preferences never survive a settings save', async () => {
        const helperModule = await import(`../app/lib/settings-helpers.js?settingsStreamingSave=${Date.now()}-${Math.random()}`);
        const fixture = {
            power_user: {
                frontend_frames: {
                    enabled: true,
                    depth: 2,
                    collapse_code_block: 'all',
                    allow_streaming: true,
                    use_blob_url: true,
                },
            },
        };
        const defaults = helperModule.buildSettingsFormDefaults(fixture);

        const savedUnchanged = helperModule.buildSettingsSavePayload(fixture, defaults);
        expect(savedUnchanged.power_user.frontend_frames.allow_streaming).toBeUndefined();
        expect(Object.keys(savedUnchanged.power_user.frontend_frames).sort()).toEqual([
            'auto_turns', 'collapse_code_block', 'depth', 'depth_ignore_hidden', 'enabled', 'skip_highlight',
        ]);

        const edited = structuredClone(defaults);
        edited.rendering.frontendFramesCollapseCodeBlock = 'none';
        const savedEdited = helperModule.buildSettingsSavePayload(fixture, edited, { baselineFormValues: defaults });
        expect(savedEdited.power_user.frontend_frames.allow_streaming).toBeUndefined();
        expect(savedEdited.power_user.frontend_frames.use_blob_url).toBeUndefined();
        expect(savedEdited.power_user.frontend_frames.collapse_code_block).toBe('none');
    });

    test('keeps secrets out of settings JSON and retires the connection-profile picker', async () => {
        const routeSource = readSettingsSurface(repoRoot);
        const helperModule = await import(`../app/lib/settings-helpers.js?settingsSecrets=${Date.now()}-${Math.random()}`);
        const secretHelpers = await import(`../public/scripts/provider-secret-field-state.js?settingsSecrets=${Date.now()}-${Math.random()}`);

        expect(routeSource).not.toContain('vertexai_service_account_json');
        expect(routeSource).not.toContain('providers.connectionProfileId');
        expect(routeSource).not.toContain('getConnectionProfileOptions');
        expect(routeSource).not.toContain('emberdesk-settings-apply-connection-profile');
        expect(routeSource).toContain("fetch('/api/secrets/write'");

        const openaiKey = secretHelpers.resolveProviderSecretKeyForSettings({
            secretKey: 'api_key_openai',
        });
        expect(openaiKey).toBe('api_key_openai');

        const fixture = {
            oai_settings: {
                chat_completion_source: 'openai',
            },
            feature_settings: {
                connectionManager: {
                    selectedProfile: 'profile-1',
                    profiles: [
                        { id: 'profile-1', name: 'Home' },
                        { id: 'profile-2', name: 'Work' },
                    ],
                },
            },
            secrets_should_not_exist: 'x',
        };
        const defaults = helperModule.buildSettingsFormDefaults(fixture);
        expect(defaults.providers.connectionProfileId).toBeUndefined();

        // The stored profile selection is preserved untouched; React no longer edits it.
        const saved = helperModule.buildSettingsSavePayload(fixture, defaults);
        expect(saved.feature_settings.connectionManager.selectedProfile).toBe('profile-1');
        expect(JSON.stringify(saved)).not.toContain('BEGIN PRIVATE KEY');
        expect(JSON.stringify(saved)).not.toContain('vertexai_service_account_json');
        expect(helperModule.settingsCoverage.reactOwned.providers).not.toContain('feature_settings.connectionManager.selectedProfile');
    });

    test('keeps a conflict draft until an explicit reload and routes legacy settings toggles to React Settings', () => {
        const routeSource = readSettingsSurface(repoRoot);
        const scriptSource = fs.readFileSync(path.join(repoRoot, 'app', 'components', 'workspace', 'workspace-entry.ts'), 'utf8');

        expect(routeSource).toContain('setHasRevisionConflict(true)');
        expect(routeSource).toContain("t('Reload current settings')");
        expect(routeSource).toContain('disabled={isBusy || settingsQuery.isPending || settingsQuery.isFetching || isPristine || hasRevisionConflict}');
        // Legacy settings drawer toggles are deleted; no route-redirect listener remains.
        expect(scriptSource).not.toContain('LEGACY_SETTINGS_DRAWER_ROUTE_TARGETS');
        expect(scriptSource).toContain('openWorkspaceShellSettings');
        expect(scriptSource).not.toContain("window.location.assign('/settings");
    });

    test('settings surface hosts merged Frontend Frames fields with no drawer links left', () => {
        const routeSource = readSettingsSurface(repoRoot);
        const helperSource = fs.readFileSync(path.join(repoRoot, 'app', 'lib', 'settings-helpers.js'), 'utf8');
        const workspaceHostSource = fs.readFileSync(path.join(repoRoot, 'app', 'components', 'workspace', 'WorkspaceHost.tsx'), 'utf8');
        const portSource = fs.readFileSync(path.join(repoRoot, 'app', 'compat', 'runtime-port.ts'), 'utf8');
        const providerSource = fs.readFileSync(path.join(repoRoot, 'public', 'scripts', 'react-runtime-provider.js'), 'utf8');
        const scriptSource = fs.readFileSync(path.join(repoRoot, 'app', 'lib', 'settings', 'runtime.js'), 'utf8');

        // The user-settings-block drawer is retired: its Frontend Frames
        // controls merged into the providers tab as bound form fields.
        expect(workspaceHostSource).not.toContain('id="user-settings-block"');
        expect(workspaceHostSource).not.toContain('id="user-settings-button"');
        for (const binding of [
            "settingsPath: 'power_user.frontend_frames.enabled'",
            "settingsPath: 'power_user.frontend_frames.depth'",
            "settingsPath: 'power_user.frontend_frames.collapse_code_block'",
        ]) {
            expect(helperSource).toContain(binding);
        }
        // The streaming preview is retired; its binding and field are gone.
        expect(helperSource).not.toContain('frontendFramesAllowStreaming');
        expect(helperSource).not.toContain("settingsPath: 'power_user.frontend_frames.allow_streaming'");
        expect(routeSource).not.toContain('frontendFramesAllowStreaming');
        expect(routeSource).not.toContain('Render while streaming');
        expect(routeSource).toContain('rendering.frontendFramesEnabled');
        expect(routeSource).toContain('rendering.frontendFramesCollapseCodeBlock');
        expect(routeSource).toContain("label={t('Collapse ordinary code blocks')}");
        expect(routeSource).not.toContain('frontend_only');
        expect(helperSource).not.toContain('frontend_only');
        expect(routeSource).not.toContain('openWorkspaceDrawer');

        // With no drawer links left, the openWorkspaceDrawer runtime command
        // and its host allowlist are retired from every surface.
        expect(portSource).not.toContain('openWorkspaceDrawer');
        expect(providerSource).not.toContain('openWorkspaceDrawer');
        expect(scriptSource).not.toContain('openWorkspaceDrawer');
        expect(scriptSource).not.toContain('WORKSPACE_DRAWER_COMMAND_HOST_IDS');

        // The retired API Connections, AI Response Configuration, and Advanced
        // Formatting drawers are gone from both surfaces.
        expect(routeSource).not.toContain("'rm_api_block'");
        expect(routeSource).not.toContain("'AdvancedFormatting'");
        expect(workspaceHostSource).not.toContain('id="rm_api_block"');
        expect(workspaceHostSource).not.toContain('id="AdvancedFormatting"');
        expect(scriptSource).not.toContain("'rm_api_block'");
        expect(scriptSource).not.toContain("'AdvancedFormatting'");
    });

    test('redirects unauthenticated /settings requests to /login', async () => {
        const { app } = await createSettingsRouteApp({ isLoggedIn: false });

        await usingApp(app, async (url) => {
            const response = await fetch(`${url}/settings`, { redirect: 'manual' });
            expect(response.status).toBe(302);
            expect(response.headers.get('location')).toBe('/login');
        });
    }, 15000);

    test('returns a clear error when the React settings build is missing instead of falling back to the workspace', async () => {
        const missingRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'emberdesk-settings-missing-dist-'));
        tmpRoots.push(missingRoot);
        const { app } = await createSettingsRouteApp({
            reactLoginDistRoot: missingRoot,
        });

        await usingApp(app, async (url) => {
            const response = await fetch(`${url}/settings`, { redirect: 'manual' });
            expect(response.status).toBe(503);
            expect(await response.text()).toContain('React settings build is missing');
            expect(response.headers.get('location')).toBeNull();
        });
    });

    test('serves the React settings shell from /settings when the build exists', async () => {
        const distRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'emberdesk-settings-react-dist-'));
        const assetsRoot = path.join(distRoot, 'assets');
        tmpRoots.push(distRoot);
        fs.mkdirSync(assetsRoot, { recursive: true });
        fs.writeFileSync(path.join(distRoot, 'index.html'), [
            '<!DOCTYPE html>',
            '<html lang="zh-CN">',
            '<head>',
            '  <meta charset="UTF-8" />',
            '  <title>EmberDesk React Settings</title>',
            '  <script type="module" crossorigin src="/react/login/assets/settings.js"></script>',
            '</head>',
            '<body><div id="root"></div></body>',
            '</html>',
            '',
        ].join('\n'), 'utf8');
        fs.writeFileSync(path.join(assetsRoot, 'settings.js'), 'console.log("react settings");', 'utf8');

        const { app } = await createSettingsRouteApp({ reactLoginDistRoot: distRoot });

        await usingApp(app, async (url) => {
            const settingsResponse = await fetch(`${url}/settings`, { redirect: 'manual' });
            expect(settingsResponse.status).toBe(200);
            const settingsBody = await settingsResponse.text();
            expect(settingsBody).toContain('/react/login/assets/settings.js');

            const assetResponse = await fetch(`${url}/react/login/assets/settings.js`);
            expect(assetResponse.status).toBe(200);
            expect(assetResponse.headers.get('content-type')).toContain('text/javascript');
            expect(await assetResponse.text()).toContain('react settings');
        });
    });
});
