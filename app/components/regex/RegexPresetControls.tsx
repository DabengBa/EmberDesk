import { useEffect, useState } from 'react';
import * as stylex from '@stylexjs/stylex';

import { translate } from '../../lib/i18n/index.ts';
import type { RegexPresetController } from './regex-types';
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
    return <div id="regex_presets_block" {...stylex.props(sx.presetRow)}>
        <label htmlFor="regex_presets" {...stylex.props(sx.presetLabel)}>{translate('Regex Presets')}</label>
        <select id="regex_presets" {...stylex.props(sx.select)} value={state.selected} disabled={!controller || pending} onChange={event => { const id = event.target.value; void command(() => controller?.select(id)); }}>
            {!state.presets.length && <option value="">{translate('No presets')}</option>}
            {state.presets.map(preset => <option key={preset.id} value={preset.id}>{preset.name}</option>)}
        </select>
        <div {...stylex.props(sx.actions)}>
            {actions.map(({ key, label, icon }) => <button key={key} type="button" id={`regex_preset_${key}`} title={translate(label)} aria-label={translate(label)}
                {...stylex.props(sx.button, sx.presetAction, key === 'delete' && sx.danger)} disabled={!controller || pending || (key !== 'create' && !state.selected)}
                onClick={() => void command(() => controller?.[key]())}>
                <i className={`fa-solid fa-${icon}`} aria-hidden="true" />
            </button>)}
        </div>
    </div>;
}
