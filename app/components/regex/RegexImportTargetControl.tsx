import { Heading, Stack, Text } from '@astryxdesign/core';
import { useImperativeHandle, useState, type Ref } from 'react';
import * as stylex from '@stylexjs/stylex';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
import { regexImportTargetStyles } from './regex-import-target.styles';

export type RegexImportTargetValue = 'global' | 'preset' | 'scoped';
export type RegexImportTargetHandle = { getTarget(): RegexImportTargetValue };
export function RegexImportTargetControl({ characterName, presetName, onChange, ref }: { characterName?: string; presetName?: string; onChange?: (value: RegexImportTargetValue) => void; ref?: Ref<RegexImportTargetHandle> }) {
    useTranslated('');
    const [value, setValue] = useState<RegexImportTargetValue>('global');
    useImperativeHandle(ref, () => ({ getTarget: () => value }), [value]);
    const targets: { value: RegexImportTargetValue; label: string; description: string; disabled?: boolean }[] = [
        { value: 'global', label: 'Global Scripts', description: 'Applies to all characters.' },
        { value: 'preset', label: 'Preset Scripts', description: presetName || 'No preset selected.', disabled: !presetName },
        { value: 'scoped', label: 'Character Scripts', description: characterName || 'No character selected for import.', disabled: !characterName },
    ];
    const sx = stylex.props(regexImportTargetStyles.labels).className ?? '';
    return <Stack><Heading level={3}>{translate('Import To:')}</Heading><Stack className={`regex-import-targets ${sx}`}>{targets.map(target => <label key={target.value} htmlFor={`regex_import_target_${target.value}`}><input type="radio" name="regex_import_target" id={`regex_import_target_${target.value}`} value={target.value} checked={value === target.value} disabled={target.disabled} onChange={() => { setValue(target.value); onChange?.(target.value); }} /><Text>{translate(target.label)}</Text><small>{target.disabled || target.value === 'global' ? translate(target.description) : target.description}</small></label>)}</Stack></Stack>;
}
