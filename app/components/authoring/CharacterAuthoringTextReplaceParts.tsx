import type { ReactNode } from 'react';
import { CheckboxInput, Stack, Text, Tooltip } from '@astryxdesign/core';
import * as stylex from '@stylexjs/stylex';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
import { authoringStyles } from '../../styles/workspace-panels.styles.js';
import { textReplaceHumanLabel, type TextReplaceMatch } from './text-replace-model';

export function TextReplaceCheckRow({ checked, label, disabled, onChange }: {
    checked: boolean;
    label: ReactNode;
    disabled?: boolean;
    onChange: (checked: boolean) => void;
}) {
    return (
        <Stack direction="horizontal" xstyle={authoringStyles.replaceCheck}>
            <CheckboxInput size="sm" label={typeof label === 'string' ? label : translate('Toggle')} isLabelHidden={typeof label !== 'string'} value={checked} isDisabled={disabled} onChange={onChange} />
            {typeof label !== 'string' ? <Text as="span">{label}</Text> : null}
        </Stack>
    );
}

export function TextReplaceMatchRow({ match, excluded, onToggle, disabled }: {
    match: TextReplaceMatch;
    excluded: boolean;
    onToggle: (path: string, excluded: boolean) => void;
    disabled?: boolean;
}) {
    useTranslated('');
    const path = String(match.path ?? '');
    const human = textReplaceHumanLabel(match);
    const samples = Array.isArray(match.samples) ? match.samples.slice(0, 2) : [];

    return (
        <Stack xstyle={[authoringStyles.replaceMatchRow, excluded ? authoringStyles.replaceMatchRowExcluded : null]}>
            <Stack direction="horizontal" xstyle={authoringStyles.replaceCheck}>
                <CheckboxInput size="sm" label={human.label} isLabelHidden value={!excluded} isDisabled={disabled} onChange={checked => onToggle(path, !checked)} />
                <Tooltip content={human.title}>
                    <Stack as="span" direction="horizontal" tabIndex={0} xstyle={authoringStyles.replaceMatchPath}>
                        <Text as="span" xstyle={authoringStyles.replaceMatchLabelText}>{human.label}</Text>
                        <Text as="span" xstyle={authoringStyles.replaceMatchCount}>
                            {translate('${0} occurrences').replace('${0}', String(match.occurrences ?? 0))}
                        </Text>
                    </Stack>
                </Tooltip>
            </Stack>
            {samples.map((sample, sampleIndex) => {
                const diff = sample.diff;
                return (
                    <Stack key={sampleIndex} xstyle={authoringStyles.replaceMatchSample}>
                        {diff ? (
                            <>
                                {diff.prefix}
                                {diff.removed ? <del {...stylex.props(authoringStyles.replaceMatchDel)}>{diff.removed}</del> : null}
                                {diff.removed && diff.inserted ? ' → ' : null}
                                {diff.inserted ? <ins {...stylex.props(authoringStyles.replaceMatchIns)}>{diff.inserted}</ins> : null}
                                {diff.suffix}
                            </>
                        ) : (
                            <>
                                <Stack>{sample.before}</Stack>
                                <Stack>{sample.after}</Stack>
                            </>
                        )}
                    </Stack>
                );
            })}
        </Stack>
    );
}
