import { Heading } from '@astryxdesign/core';
import { useRef, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { FieldCheckbox } from '../fields/FieldCheckbox';
import { FieldSelect, FieldTextInput } from '../fields/FieldInputs';
import { characterWorldInfoStyles as styles } from './character-world-info.styles';
import { translate } from '../../lib/i18n/index.ts';

export type CharacterWorldInfoEditorProps = {
    characterName: string;
    primaryWorld: string;
    auxWorlds: string[];
    worldNames: string[];
    onPrimaryChange: (name: string) => Promise<void>;
    onAuxChange: (names: string[]) => Promise<void>;
};

export function CharacterWorldInfoEditor(props: CharacterWorldInfoEditorProps) {
    const [primary, setPrimary] = useState(props.primaryWorld);
    const [aux, setAux] = useState(props.auxWorlds);
    const [search, setSearch] = useState('');
    const [pending, setPending] = useState(false);
    const [error, setError] = useState('');
    const busy = useRef(false);
    const names = Array.from(new Set([...props.worldNames, ...aux, ...(primary ? [primary] : [])]));
    const matching = names.filter(name => name.toLocaleLowerCase().includes(search.toLocaleLowerCase()));
    async function save(action: () => Promise<void>, update: () => void) {
        if (busy.current) return;
        busy.current = true;
        setPending(true);
        setError('');
        try { await action(); update(); }
        catch (cause: unknown) { setError(cause instanceof Error ? cause.message : 'Could not save. Try again.'); }
        finally { busy.current = false; setPending(false); }
    }
    const primaryLabel = translate('Primary world book');
    return <div id="character-world-info-editor" className={`character_world ${stylex.props(styles.root).className}`}>
        <Heading level={3} {...stylex.props(styles.title)}>{translate('World Info')} · <span className="character_name">{props.characterName}</span></Heading>
        <label {...stylex.props(styles.search)}>
            <span {...stylex.props(styles.sectionTitle)}>{translate('Search World Info')}</span>
            <FieldTextInput type="search" value={search} onChange={event => setSearch(event.target.value)} />
        </label>
        <label {...stylex.props(styles.primary)}>
            <span {...stylex.props(styles.sectionTitle)}>{primaryLabel}</span>
            <FieldSelect className="character_world_info_selector" value={primary} disabled={pending} onChange={event => {
                const next = event.target.value;
                void save(() => props.onPrimaryChange(next), () => setPrimary(next));
            }}>
                <option value="">{translate('None')}</option>
                {names.filter(name => name === primary || matching.includes(name)).map(name => <option key={name} value={name}>{name}</option>)}
            </FieldSelect>
        </label>
        <fieldset {...stylex.props(styles.section)}>
            <legend id="character-world-info-aux-label" title={translate('Local only')} {...stylex.props(styles.sectionTitle)}>{translate('Auxiliary books')}</legend>
            <div {...stylex.props(styles.additional)}>
                {matching.length === 0 && <p {...stylex.props(styles.feedback)}>{translate('No matching World Info.')}</p>}
                {matching.map(name => <label key={name} {...stylex.props(styles.auxiliaryRow)}>
                    <FieldCheckbox sx={styles.checkbox} disabled={pending} checked={aux.includes(name)} onChange={event => {
                        const next = event.target.checked ? [...aux, name] : aux.filter(item => item !== name);
                        void save(() => props.onAuxChange(next), () => setAux(next));
                    }} />
                    <span {...stylex.props(styles.auxiliaryName)}>{name}</span>
                </label>)}
            </div>
            {aux.length > 0 && <button type="button" disabled={pending} {...stylex.props(styles.clear)} onClick={() => { void save(() => props.onAuxChange([]), () => setAux([])); }}>{translate('Clear all')}</button>}
        </fieldset>
        {pending && <output {...stylex.props(styles.feedback)}>{translate('Saving…')}</output>}
        {error && <p role="alert" {...stylex.props(styles.feedback)}>{error}</p>}
    </div>;
}
