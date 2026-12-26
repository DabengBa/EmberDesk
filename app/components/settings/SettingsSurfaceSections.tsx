import * as stylex from '@stylexjs/stylex';
import { Button, Heading, Link, Selector, Stack, Text } from '@astryxdesign/core';
import { translate } from '../../lib/i18n/index.ts';
import { SettingField } from '@/components/settings/SettingField';
import { SettingsSection } from '@/components/settings/SettingsSection';
import { settingsStyles } from '@/styles/settings-surface.styles';
import { setUiLocale, uiLocaleOptions } from '../../lib/i18n/ui-locale.ts';
import { buildWorkspaceRoutePath, getWorkspaceSessionStore, parseWorkspaceRoutePath } from '../../stores/workspace-session-store';
import { settingsSections } from './SettingsSurfaceHelpers';
import type { RefObject } from 'react';

function resolveWorkspaceReturnHref(): string {
    if (typeof window !== 'undefined') {
        const returnTo = new URLSearchParams(window.location.search).get('returnTo');
        if (returnTo) {
            const target = parseWorkspaceRoutePath(returnTo);
            if (target.characterAvatar) return buildWorkspaceRoutePath(target);
        }
    }
    const { characterAvatar, chatId } = getWorkspaceSessionStore().getState();
    return buildWorkspaceRoutePath({ characterAvatar, chatId });
}

/** Translates a UI string; the key doubles as the English source text. */
const t = (key: string) => translate(key, null);

type FieldBindings = { form: any; disabled: boolean; onValueChange: () => void };

export function SettingsPageHeader({ showDiagnostics, onToggleDiagnostics }: {
    showDiagnostics: boolean;
    onToggleDiagnostics: () => void;
}) {
    return (
        <Stack as="header" xstyle={settingsStyles.pageHeader}>
            <Stack direction="horizontal" xstyle={settingsStyles.pageHeaderRow}>
                <Stack>
                    <Heading level={1} {...stylex.props(settingsStyles.pageTitle)}>{t('Settings')}</Heading>
                </Stack>
                <Stack direction="horizontal" xstyle={settingsStyles.headerActions}>
                    <Button
                        size="sm"
                        variant="secondary"
                        label={t('Diagnostics')}
                        xstyle={[settingsStyles.button, settingsStyles.buttonSecondary]}
                        aria-expanded={showDiagnostics}
                        aria-controls="settings-diagnostics"
                        onClick={onToggleDiagnostics}
                    />
                    <Button
                        variant="secondary"
                        className="settings-workspace-link"
                        href={resolveWorkspaceReturnHref()}
                        data-doc-id="page.chat_workspace"
                        label={t('Back to workspace')}
                        xstyle={settingsStyles.workspaceLink}
                    />
                </Stack>
            </Stack>
        </Stack>
    );
}

export function SettingsSectionNav({ scrollPaneRef }: { scrollPaneRef: RefObject<HTMLDivElement | null> }) {
    return (
        <Stack as="nav" direction="horizontal" aria-label={t('Settings sections')} xstyle={settingsStyles.sectionNav}>
            {settingsSections.map(([id, label]) => (
                <Link key={id} href={`#settings-section-${id}`} {...stylex.props(settingsStyles.sectionLink)} onClick={event => {
                    const pane = scrollPaneRef.current;
                    const target = pane?.querySelector<HTMLElement>(`#settings-section-${id}`);
                    if (!pane || !target) return;
                    event.preventDefault();
                    target.querySelector('h2')?.focus({ preventScroll: true });
                    const top = target.getBoundingClientRect().top - pane.getBoundingClientRect().top + pane.scrollTop;
                    pane.scrollTo({ top, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
                }}>{t(label)}</Link>
            ))}
        </Stack>
    );
}

export function SettingsRenderingSection({ fieldBindings }: { fieldBindings: FieldBindings }) {
    return (
        <SettingsSection id="settings-section-rendering" title={t('Message rendering')}>
            <SettingField
                {...fieldBindings}
                name="rendering.frontendFramesEnabled"
                label={t('Enable Frontend Frames')}
                description={t('Runs scripts embedded in cards.')}
                variant="toggle"
            />
            <SettingField
                {...fieldBindings}
                name="rendering.frontendFramesAutoTurns"
                label={t('Auto-render HTML (recent turns)')}
                layout="inline-number"
                variant="number"
                min={1}
                step={1}
            />
            <SettingField
                {...fieldBindings}
                name="rendering.frontendFramesDepth"
                label={t('Render depth')}
                description={t('0 = all')}
                layout="inline-number"
                variant="number"
                min={0}
                step={1}
            />
            <SettingField
                {...fieldBindings}
                name="rendering.frontendFramesDepthIgnoreHidden"
                label={t('Depth counting ignores hidden messages')}
                variant="toggle"
            />
            <SettingField
                {...fieldBindings}
                name="rendering.frontendFramesCollapseCodeBlock"
                label={t('Collapse ordinary code blocks')}
                variant="select"
                options={[
                    { value: 'all', label: t('Ordinary code blocks') },
                    { value: 'none', label: t('Never') },
                ]}
            />
            <SettingField
                {...fieldBindings}
                name="rendering.frontendFramesSkipHighlight"
                label={t('Skip syntax highlighting for frame blocks')}
                variant="toggle"
            />
        </SettingsSection>
    );
}

export function SettingsLanguageSection({ uiLocale }: { uiLocale: string }) {
    return (
        <section id="settings-section-interface" {...stylex.props(settingsStyles.section, settingsStyles.interfaceRow)}>
            <Stack>
                <Heading level={2} id="settings-ui-language-label" tabIndex={-1} {...stylex.props(settingsStyles.sectionTitle)}>{t('Language')}</Heading>
                <Text as="span" id="settings-ui-language-note" xstyle={settingsStyles.fieldDescription}>{t('Reloads on change')}</Text>
            </Stack>
            <Selector
                id="settings-ui-language"
                label={t('Language')}
                isLabelHidden
                aria-labelledby="settings-ui-language-label"
                aria-describedby="settings-ui-language-note"
                controlXstyle={[settingsStyles.input, settingsStyles.select, settingsStyles.languageSelect]}
                value={uiLocale}
                options={uiLocaleOptions.map(option => ({ value: option.id, label: option.label }))}
                onChange={value => setUiLocale(value)}
            />
        </section>
    );
}
