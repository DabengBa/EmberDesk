import { Heading, Stack } from '@astryxdesign/core';
import * as stylex from '@stylexjs/stylex';
import { settingsStyles } from '@/styles/settings-surface.styles';
import { translate } from '../../lib/i18n/index.ts';
import { settingsCoverage, settingsTabDefinitions } from '@/lib/settings-helpers.ts';

type PayloadSummary = { label: string; value: string | number }[];
const t = (key: string) => translate(key, null);

// Read-only diagnostics panel: payload metrics and field ownership lists.
export function SettingsDiagnosticsPanel({ payloadSummary }: { payloadSummary: PayloadSummary }) {
    return (
        <Stack as="aside" xstyle={settingsStyles.side} id="settings-diagnostics">
            <section {...stylex.props(settingsStyles.sidePanel)}>
                <Heading level={2} {...stylex.props(settingsStyles.sectionTitle)}>{t('Payload summary')}</Heading>
                <div {...stylex.props(settingsStyles.metrics)}>
                    {payloadSummary.map(item => (
                        <div key={item.label} {...stylex.props(settingsStyles.metric)}>
                            <div {...stylex.props(settingsStyles.metricLabel)}>{item.label}</div>
                            <div {...stylex.props(settingsStyles.metricValue)}>{item.value}</div>
                        </div>
                    ))}
                </div>
            </section>

            <section {...stylex.props(settingsStyles.sidePanel)}>
                <Heading level={2} {...stylex.props(settingsStyles.sectionTitle)}>{t('Field ownership')}</Heading>
                <div {...stylex.props(settingsStyles.diagnosticsBody)}>
                    <div>
                        {Object.entries(settingsCoverage.reactOwned as Record<string, string[]>).map(([tabId, paths]) => (
                            <div key={tabId} {...stylex.props(settingsStyles.diagnosticsGroup)}>
                                <Heading level={3} {...stylex.props(settingsStyles.diagnosticsTitle)}>{translate(settingsTabDefinitions.find(tab => tab.id === tabId)?.labelKey ?? '')}</Heading>
                                <Stack as="ul" xstyle={settingsStyles.diagnosticsList}>
                                    {paths.map((coveragePath: string) => (
                                        <Stack as="li" key={coveragePath}>{coveragePath}</Stack>
                                    ))}
                                </Stack>
                            </div>
                        ))}
                    </div>

                    <div {...stylex.props(settingsStyles.diagnosticsGroup)}>
                        <Heading level={3} {...stylex.props(settingsStyles.diagnosticsTitle)}>{t('Legacy fields')}</Heading>
                        <Stack as="ul" xstyle={settingsStyles.diagnosticsList}>
                                {settingsCoverage.legacyOwned.map(path => (
                                <Stack as="li" key={path}>{path}</Stack>
                            ))}
                        </Stack>
                    </div>
                </div>
            </section>
        </Stack>
    );
}
