import { IconButton, Selector, Stack } from '@astryxdesign/core';
import { useEffect, useState } from 'react';
import * as stylex from '@stylexjs/stylex';

import { translate } from '../../lib/i18n/index.ts';
import type { RegexPresetController } from './regex-types';
import { AppIcon } from '@/components/icons/AppIcon';
import { regexSettingsStyles as sx } from './regex-settings.styles';

const actions = [
    { key: 'create', label: 'Create a new regex preset', icon: 'file-circle-plus' },
    { key: 'update', label: 'Update existing regex preset', icon: 'save' },
    { key: 'apply', label: 'Re-apply current preset', icon: 'rotate' },
    { key: 'delete', label: 'Delete current preset', icon: 'trash' },
] as const;

export function RegexPresetControls({ controller, onError }: { controller?: RegexPresetController; onError: (message: string) => void }) {
    const [, update] = useState(0);
    const [pending, setPending] = useState(false);
    useEffect(() => controller?.subscribe?.(() => update(value => value + 1)), [controller]);
    const state = controller?.list() ?? { presets: [], selected: '' };
    async function command(action: () => unknown) {
        if (pending) return;
        setPending(true);
        try { await action(); update(value => value + 1); }
        catch (error) { onError(error instanceof Error ? error.message : String(error)); update(value => value + 1); }
        finally { setPending(false); }
    }
    return <Stack id="regex_presets_block" direction="horizontal" xstyle={sx.presetRow}>
        <label htmlFor="regex_presets" {...stylex.props(sx.presetLabel)}>{translate('Regex Presets')}</label>
        <Selector
            id="regex_presets"
            size="sm"
            label={translate('Regex Presets')}
            isLabelHidden
            controlClassName={stylex.props(sx.select).className}
            value={state.selected}
            isDisabled={!controller || pending}
            options={state.presets.length ? state.presets.map(preset => ({ value: preset.id, label: preset.name })) : [{ value: '', label: translate('No presets') }]}
            onChange={id => { void command(() => controller?.select(id)); }}
        />
        <Stack direction="horizontal" xstyle={sx.actions}>
            {actions.map(({ key, label, icon }) => <IconButton
                key={key}
                id={`regex_preset_${key}`}
                size="sm"
                variant="ghost"
                label={translate(label)}
                tooltip={translate(label)}
                icon={<AppIcon name={icon} />}
                xstyle={[sx.button, sx.presetAction, key === 'delete' && sx.danger]}
                isDisabled={!controller || pending || (key !== 'create' && !state.selected)}
                onClick={() => void command(() => controller?.[key]())}
            />)}
        </Stack>
    </Stack>;
}
