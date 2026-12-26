import { Button, Stack, Text } from '@astryxdesign/core';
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
        <Stack xstyle={settingsStyles.tabs}>
            {tabs.length > 1 ? (
            <Stack direction="horizontal" xstyle={settingsStyles.tabsList} aria-label={translate('Settings sections')}>
                {tabs.map(tab => {
                    const isActive = tab.id === activeTab;
                    return (
                        <Button
                            key={tab.id}
                            size="sm"
                            variant="ghost"
                            className="settings-tab"
                            label={translate(tab.labelKey)}
                            xstyle={[settingsStyles.tab, isActive && settingsStyles.tabActive]}
                            aria-pressed={isActive}
                            data-active={isActive}
                            onClick={() => onChange(tab.id)}
                        />
                    );
                })}
            </Stack>
            ) : null}

            {currentTab?.description ? (
            <Text as="p" xstyle={[settingsStyles.tabsDescription, !showDescription && settingsStyles.visuallyHidden]}>
                {currentTab.description}
            </Text>
            ) : null}
        </Stack>
    );
}
