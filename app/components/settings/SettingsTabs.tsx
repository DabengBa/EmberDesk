import * as stylex from '@stylexjs/stylex';
import { settingsStyles } from '@/styles/settings-surface.styles';
import { translate, useTranslated } from '../../lib/i18n/index.ts';

type SettingsTab = {
    id: string;
    labelKey: string;
    description?: string;
};

type SettingsTabsProps = {
    tabs: SettingsTab[];
    activeTab: string;
    onChange: (tabId: string) => void;
    showDescription?: boolean;
};

export function SettingsTabs({ tabs, activeTab, onChange, showDescription = true }: SettingsTabsProps) {
    useTranslated('');
    const currentTab = tabs.find(tab => tab.id === activeTab) ?? tabs[0];

    return (
        <div {...stylex.props(settingsStyles.tabs)}>
            {tabs.length > 1 ? (
            <div {...stylex.props(settingsStyles.tabsList)} aria-label={translate('Settings sections')}>
                {tabs.map(tab => {
                    const isActive = tab.id === activeTab;
                    return (
                        <button
                            key={tab.id}
                            type="button"
                            className={`settings-tab ${stylex.props(settingsStyles.tab, isActive && settingsStyles.tabActive).className ?? ''}`}
                            aria-pressed={isActive}
                            data-active={isActive}
                            onClick={() => onChange(tab.id)}
                        >
                            {translate(tab.labelKey)}
                        </button>
                    );
                })}
            </div>
            ) : null}

            {currentTab?.description ? (
            <p {...stylex.props(settingsStyles.tabsDescription, !showDescription && settingsStyles.visuallyHidden)}>
                {currentTab.description}
            </p>
            ) : null}
        </div>
    );
}
