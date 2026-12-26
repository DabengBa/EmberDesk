import { Heading, RadioList, RadioListItem, Stack } from '@astryxdesign/core';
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
    return <Stack><Heading level={3}>{translate('Import To:')}</Heading><Stack className={`regex-import-targets ${sx}`}><RadioList label={translate('Import To:')} isLabelHidden htmlName="regex_import_target" value={value} onChange={next => { const typed = next as RegexImportTargetValue; setValue(typed); onChange?.(typed); }}>{targets.map(target => <RadioListItem key={target.value} id={`regex_import_target_${target.value}`} value={target.value} isDisabled={target.disabled} label={`${translate(target.label)} — ${target.disabled || target.value === 'global' ? translate(target.description) : target.description}`} />)}</RadioList></Stack></Stack>;
}
