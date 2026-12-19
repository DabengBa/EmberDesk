import type { ReactNode } from 'react';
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
        <label {...stylex.props(authoringStyles.replaceCheck)}>
            <input type="checkbox" checked={checked} disabled={disabled} onChange={event => onChange(event.target.checked)} />
            <span>{label}</span>
        </label>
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
        <div {...stylex.props(authoringStyles.replaceMatchRow, excluded ? authoringStyles.replaceMatchRowExcluded : null)}>
            <label {...stylex.props(authoringStyles.replaceCheck)}>
                <input type="checkbox" checked={!excluded} disabled={disabled} onChange={event => onToggle(path, !event.target.checked)} />
                <span {...stylex.props(authoringStyles.replaceMatchPath)} title={human.title}>
                    <span {...stylex.props(authoringStyles.replaceMatchLabelText)}>{human.label}</span>
                    <span {...stylex.props(authoringStyles.replaceMatchCount)}>
                        {translate('${0} occurrences').replace('${0}', String(match.occurrences ?? 0))}
                    </span>
                </span>
            </label>
            {samples.map((sample, sampleIndex) => {
                const diff = sample.diff;
                return (
                    <div key={sampleIndex} {...stylex.props(authoringStyles.replaceMatchSample)}>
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
                                <div>{sample.before}</div>
                                <div>{sample.after}</div>
                            </>
                        )}
                    </div>
                );
            })}
        </div>
    );
}
