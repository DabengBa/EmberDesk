import { IconButton, Stack } from '@astryxdesign/core';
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
    return <Stack id="regex_presets_block" xstyle={sx.presetRow}>
        <label htmlFor="regex_presets" {...stylex.props(sx.presetLabel)}>{translate('Regex Presets')}</label>
        <select id="regex_presets" {...stylex.props(sx.select)} value={state.selected} disabled={!controller || pending} onChange={event => { const id = event.target.value; void command(() => controller?.select(id)); }}>
            {!state.presets.length && <option value="">{translate('No presets')}</option>}
            {state.presets.map(preset => <option key={preset.id} value={preset.id}>{preset.name}</option>)}
        </select>
        <Stack xstyle={sx.actions}>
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
