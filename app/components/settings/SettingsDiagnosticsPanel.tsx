import * as stylex from '@stylexjs/stylex';
import { settingsStyles } from '@/styles/settings-surface.styles';
import { translate } from '../../lib/i18n/index.ts';
import { settingsCoverage, settingsTabDefinitions } from '@/lib/settings-helpers.js';

type PayloadSummary = { label: string; value: string | number }[];
const t = (key: string) => translate(key, null);

// Read-only diagnostics panel: payload metrics and field ownership lists.
export function SettingsDiagnosticsPanel({ payloadSummary }: { payloadSummary: PayloadSummary }) {
    return (
        <aside {...stylex.props(settingsStyles.side)} id="settings-diagnostics">
            <section {...stylex.props(settingsStyles.sidePanel)}>
                <h2 {...stylex.props(settingsStyles.sectionTitle)}>{t('Payload summary')}</h2>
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
                <h2 {...stylex.props(settingsStyles.sectionTitle)}>{t('Field ownership')}</h2>
                <div {...stylex.props(settingsStyles.diagnosticsBody)}>
                    <div>
                        {Object.entries(settingsCoverage.reactOwned as Record<string, string[]>).map(([tabId, paths]) => (
                            <div key={tabId} {...stylex.props(settingsStyles.diagnosticsGroup)}>
                                <h3 {...stylex.props(settingsStyles.diagnosticsTitle)}>{translate(settingsTabDefinitions.find(tab => tab.id === tabId)?.labelKey ?? '')}</h3>
                                <ul {...stylex.props(settingsStyles.diagnosticsList)}>
                                    {paths.map((coveragePath: string) => (
                                        <li key={coveragePath}>{coveragePath}</li>
                                    ))}
                                </ul>
                            </div>
                        ))}
                    </div>

                    <div {...stylex.props(settingsStyles.diagnosticsGroup)}>
                        <h3 {...stylex.props(settingsStyles.diagnosticsTitle)}>{t('Legacy fields')}</h3>
                        <ul {...stylex.props(settingsStyles.diagnosticsList)}>
                                {settingsCoverage.legacyOwned.map(path => (
                                <li key={path}>{path}</li>
                            ))}
                        </ul>
                    </div>
                </div>
            </section>
        </aside>
    );
}
