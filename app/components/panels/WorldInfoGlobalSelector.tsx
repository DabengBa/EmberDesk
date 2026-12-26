import { Button, CheckboxInput, Collapsible, Stack, Text, TextInput } from '@astryxdesign/core';
import * as stylex from '@stylexjs/stylex';
import { useState, useSyncExternalStore } from 'react';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
import { globalSelectorStyles } from '@/styles/world-info-workbench.styles';
import type { WorldInfoSelectorRuntime } from './world-info-selector-types';
import { AppIcon } from '@/components/icons/AppIcon';

export function WorldInfoGlobalSelector({ runtime }: {
    runtime: WorldInfoSelectorRuntime;
}) {
    useTranslated('');
    const snapshot = useSyncExternalStore(runtime.subscribe, runtime.getSnapshot, runtime.getSnapshot);
    const [search, setSearch] = useState('');
    const [error, setError] = useState('');
    const [pickerOpen, setPickerOpen] = useState(false);
    const matching = snapshot.worldNames.filter(name => name.toLocaleLowerCase().includes(search.toLocaleLowerCase()));

    function changeActivation(update: (active: readonly string[]) => string[]) {
        setError('');
        try {
            runtime.setGlobalActiveNames(update(runtime.getSnapshot().globalActiveNames));
        } catch {
            setError(translate('World Info action failed. Please try again.'));
        }
    }

    async function openWorld(name: string) {
        setError('');
        if (runtime.getSnapshot().editorWorldName === name) return;
        try {
            await runtime.selectEditorName(name);
        } catch {
            setError(translate('World Info action failed. Please try again.'));
        }
    }

    const count = snapshot.globalActiveNames.length;
    const countText = translate('${0} books').replace('${0}', String(count));
    const pickerClass = stylex.props(globalSelectorStyles.picker).className ?? '';
    const summaryClass = stylex.props(globalSelectorStyles.pickerSummary).className ?? '';
    const selectedClass = stylex.props(globalSelectorStyles.fieldset, globalSelectorStyles.selected).className ?? '';
    const optionsClass = stylex.props(globalSelectorStyles.fieldset, globalSelectorStyles.options).className ?? '';
    const optionClass = stylex.props(globalSelectorStyles.option).className ?? '';
    return <Stack id="world_info" className="wi-global-selector" xstyle={globalSelectorStyles.root}>
        <Collapsible
            className={`wi-global-picker ${pickerClass}`.trim()}
            isOpen={pickerOpen}
            onOpenChange={setPickerOpen}
            trigger={
                <Stack direction="horizontal" className={`wi-global-picker-summary ${summaryClass}`.trim()} {...{ title: translate('Select global World Info') }}>
                    <AppIcon name="globe" />
                    <Text as="span" xstyle={globalSelectorStyles.trigger}>{translate('Globally enabled')} · </Text>
                    <Text as="span" id="wiGlobalCount" className="wi-global-count" xstyle={globalSelectorStyles.count} aria-live="polite">{countText}</Text>
                </Stack>
            }
        >
            <Stack className="wi-global-picker-content" xstyle={globalSelectorStyles.pickerContent}>
                <fieldset className={`wi-global-selected ${selectedClass}`.trim()} aria-label={translate('Globally enabled world books')}>
                    {snapshot.globalActiveNames.map(name => <Stack as="span" direction="horizontal" key={name} className="wi-global-chip" xstyle={globalSelectorStyles.chip}>
                        <Button variant="ghost" size="sm" className="wi-global-chip-open" xstyle={[globalSelectorStyles.chipButton, globalSelectorStyles.chipOpen]} tooltip={translate('Open ${0} in editor').replace('${0}', name)} aria-label={translate('Open ${0} in editor').replace('${0}', name)} onClick={() => { void openWorld(name); }} label={name} />
                        <Button variant="ghost" size="sm" className="wi-global-chip-remove" xstyle={[globalSelectorStyles.chipButton, globalSelectorStyles.chipRemove]} aria-label={translate('Remove ${0} from global World Info').replace('${0}', name)} onClick={() => changeActivation(active => active.filter(item => item !== name))} label="×" />
                    </Stack>)}
                    <Button variant="ghost" size="sm" className="wi-global-clear" xstyle={[globalSelectorStyles.chipButton, globalSelectorStyles.clear]} onClick={() => changeActivation(() => [])} label={translate('Clear all')} />
                </fieldset>
                <TextInput type="search" size="sm" width="100%" label={translate('Search global World Info')} isLabelHidden placeholder={translate('Search World Info')} value={search} onChange={setSearch} />
                <fieldset className={`wi-global-options ${optionsClass}`.trim()} aria-label={translate('Global World Info')}>
                    {matching.map(name => <Stack key={name} direction="horizontal" className={`wi-global-option ${optionClass}`.trim()}>
                        <CheckboxInput
                            size="sm"
                            label={name}
                            value={snapshot.globalActiveNames.includes(name)}
                            onChange={checked => {
                                changeActivation(active => checked ? [...active.filter(item => item !== name), name] : active.filter(item => item !== name));
                            }}
                        />
                    </Stack>)}
                    {matching.length === 0 && <Stack className="wi-global-empty" xstyle={[globalSelectorStyles.status, globalSelectorStyles.empty]}>{snapshot.worldNames.length === 0 ? translate('No World Info found.') : translate('No matching World Info.')}</Stack>}
                </fieldset>
                {error && <Stack className="wi-global-error" xstyle={[globalSelectorStyles.status, globalSelectorStyles.error]} role="alert">{error}</Stack>}
            </Stack>
        </Collapsible>
    </Stack>;
}
