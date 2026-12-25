import { Button, Heading, Stack, Text } from '@astryxdesign/core';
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
    return <Stack id="character-world-info-editor" className="character_world" xstyle={styles.root}>
        <Heading level={3} xstyle={styles.title}>{translate('World Info')} · <Text as="span" className="character_name">{props.characterName}</Text></Heading>
        <label {...stylex.props(styles.search)}>
            <Text as="span" xstyle={styles.sectionTitle}>{translate('Search World Info')}</Text>
            <FieldTextInput type="search" value={search} onChange={event => setSearch(event.target.value)} />
        </label>
        <label {...stylex.props(styles.primary)}>
            <Text as="span" xstyle={styles.sectionTitle}>{primaryLabel}</Text>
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
            <Stack xstyle={styles.additional}>
                {matching.length === 0 && <Text as="p" xstyle={styles.feedback}>{translate('No matching World Info.')}</Text>}
                {matching.map(name => <label key={name} {...stylex.props(styles.auxiliaryRow)}>
                    <FieldCheckbox sx={styles.checkbox} disabled={pending} checked={aux.includes(name)} onChange={event => {
                        const next = event.target.checked ? [...aux, name] : aux.filter(item => item !== name);
                        void save(() => props.onAuxChange(next), () => setAux(next));
                    }} />
                    <Text as="span" xstyle={styles.auxiliaryName}>{name}</Text>
                </label>)}
            </Stack>
            {aux.length > 0 && <Button type="button" variant="secondary" size="sm" label={translate('Clear all')} isDisabled={pending} xstyle={styles.clear} onClick={() => { void save(() => props.onAuxChange([]), () => setAux([])); }}>{translate('Clear all')}</Button>}
        </fieldset>
        {pending && <output {...stylex.props(styles.feedback)}>{translate('Saving…')}</output>}
        {error && <Text as="p" role="alert" xstyle={styles.feedback}>{error}</Text>}
    </Stack>;
}
