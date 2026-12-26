import { Button, CheckboxInput, Divider, IconButton, Stack, Text, useCollapsible } from '@astryxdesign/core';
import { useHotkey } from '@tanstack/react-hotkeys';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import * as stylex from '@stylexjs/stylex';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
import type { RegexListAction, RegexListBridge, RegexListGroup, RegexRuleRef, RegexScriptType } from './regex-list-types';
import { AppIcon } from '@/components/icons/AppIcon';
import { regexListStyles } from './regex-list.styles';

const refKey = (ref: RegexRuleRef) => JSON.stringify([ref.groupKey, ref.id]);
const scopeName = (type: RegexScriptType) => type === 0 ? 'Global Scripts' : type === 2 ? 'Preset Scripts' : 'Character Scripts';
const targets: { type: RegexScriptType; label: string; icon: string }[] = [
    { type: 0, label: 'Move to global scripts', icon: 'globe' },
    { type: 2, label: 'Move to preset scripts', icon: 'sliders' },
    { type: 1, label: 'Move to character scripts', icon: 'address-card' },
];
const icon = (name: string) => <AppIcon name={name} />;
const listClass = stylex.props(
    regexListStyles.label,
    regexListStyles.row,
    regexListStyles.actions,
    regexListStyles.drag,
    regexListStyles.menu,
    regexListStyles.focus,
    regexListStyles.status,
).className ?? '';

export function useRegexList(bridge: RegexListBridge) {
    const snapshot = useSyncExternalStore(bridge.subscribe, bridge.getSnapshot, bridge.getSnapshot);
    const [selected, setSelected] = useState<RegexRuleRef[]>([]);
    const [bulk, setBulk] = useState(false);
    const [pending, setPending] = useState(false);
    const busy = useRef(false);
    // A failure is bound to one target and one write stage so a later success
    // can only clear what it actually completed — a save-only action must not
    // hide an unresolved authorization failure.
    const [failures, setFailures] = useState<Record<string, { label: string; stage: string }>>({});
    const [saved, setSaved] = useState('');
    const all = snapshot.groups.flatMap(group => group.rules.map(rule => ({ groupKey: group.key, id: rule.id })));
    const live = new Set(all.map(refKey));
    const selectedLive = selected.filter(ref => live.has(refKey(ref)));
    if (selectedLive.length !== selected.length) setSelected(selectedLive);
    const execute = async (action: RegexListAction) => {
        if (busy.current) return;
        busy.current = true;
        setPending(true);
        setSaved('');
        const keys = new Set(action.kind === 'reorder' ? [action.groupKey] : action.refs.map(ref => ref.groupKey));
        let destinationKey: string | undefined;
        if (action.kind === 'move') {
            destinationKey = snapshot.groups.find(group => group.type === action.toType && group.available)?.key;
            if (destinationKey) keys.add(destinationKey);
        }
        const labels = [...keys].map(key => {
            const group = snapshot.groups.find(item => item.key === key);
            return group ? `${translate(scopeName(group.type))} (${key})` : key;
        });
        try {
            const result = await bridge.execute(action);
            if (result === 'saved') {
                setFailures(previous => clearSavedFailures(previous, keys, action, destinationKey));
                setSaved(`${translate('Saved')}: ${labels.join(', ')}`);
            }
        } catch (error) {
            console.error('Regex list operation failed', error);
            setFailures(previous => recordFailure(previous, error, keys, labels, snapshot.groups));
        } finally {
            busy.current = false;
            setPending(false);
        }
    };
    const toggle = (ref: RegexRuleRef) => setSelected(previous => previous.some(item => refKey(item) === refKey(ref))
        ? previous.filter(item => refKey(item) !== refKey(ref)) : [...previous, ref]);
    const reorder = (group: RegexListGroup, from: number, to: number) => {
        if (pending || from === to || to < 0 || to >= group.rules.length) return;
        const ids = group.rules.map(rule => rule.id);
        const [id] = ids.splice(from, 1);
        ids.splice(to, 0, id);
        void execute({ kind: 'reorder', groupKey: group.key, ids });
    };
    return { snapshot, selected: selectedLive, bulk, setBulk, pending, failures, saved, all, toggle, setSelected, execute, reorder };
}

type List = ReturnType<typeof useRegexList>;

type FailureMap = Record<string, { label: string; stage: string }>;

const failureKey = (key: string, stage = 'save') => `${key}::${stage}`;

function clearSavedFailures(previous: FailureMap, keys: Set<string>, action: RegexListAction, destinationKey: string | undefined): FailureMap {
    const next = { ...previous };
    keys.forEach(key => { delete next[failureKey(key)]; delete next[failureKey(key, 'conflict')]; });
    // Only an action that actually attempted authorization may
    // clear an authorization failure for the bound target.
    if (action.kind === 'enable' && action.authorize === true) {
        keys.forEach(key => { delete next[failureKey(key, 'authorize')]; });
    }
    if (action.kind === 'move' && destinationKey) {
        delete next[failureKey(destinationKey, 'authorize')];
    }
    return next;
}

function recordFailure(previous: FailureMap, error: unknown, keys: Set<string>, labels: string[], groups: RegexListGroup[]): FailureMap {
    const next = { ...previous };
    const detail = error as { stage?: string; groupKey?: string };
    if (detail?.groupKey) {
        const stage = detail.stage ?? 'save';
        const group = groups.find(item => item.key === detail.groupKey);
        const label = group ? `${translate(scopeName(group.type))} (${group.key})` : detail.groupKey;
        next[failureKey(detail.groupKey, stage)] = { label, stage };
    } else {
        [...keys].forEach((key, index) => { next[failureKey(key)] = { label: labels[index], stage: 'save' }; });
    }
    return next;
}

export function RegexBulkControls({ list }: { list: List }) {
    useTranslated('');
    const { selected, pending, snapshot } = list;
    const disabled = pending || selected.length === 0;
    return <>
        {list.bulk && <><Divider /><Stack direction="horizontal" className={`regex-react-bulk ${listClass}`}>
            <IconButton id="bulk_select_all_toggle" variant="ghost" label={translate('Toggle Select All')} tooltip={translate('Toggle Select All')} isDisabled={pending || !list.all.length} icon={icon('check-double')} onClick={() => list.setSelected(selected.length === list.all.length ? [] : list.all)} />
            <Button id="bulk_enable_regex" label={translate('Enable')} icon={icon('toggle-on')} isDisabled={disabled} onClick={() => void list.execute({ kind: 'enable', refs: selected, enabled: true })} />
            <Button id="bulk_disable_regex" label={translate('Disable')} icon={icon('toggle-off')} isDisabled={disabled} onClick={() => void list.execute({ kind: 'enable', refs: selected, enabled: false })} />
            {targets.map(target => {
                const destination = snapshot.groups.find(group => group.type === target.type);
                const eligible = selected.some(ref => ref.groupKey !== destination?.key);
                return <Button key={target.type} id={`bulk_regex_move_to_${target.type === 0 ? 'global' : target.type === 2 ? 'preset' : 'scoped'}`} label={translate(target.label)} icon={icon(target.icon)} isDisabled={disabled || !destination?.available || !eligible} onClick={() => void list.execute({ kind: 'move', refs: selected.filter(ref => ref.groupKey !== destination?.key), toType: target.type })} />;
            })}
            <Button id="bulk_export_regex" label={translate('Export')} icon={icon('file-export')} isDisabled={disabled} onClick={() => void list.execute({ kind: 'export', refs: selected })} />
            <Button id="bulk_delete_regex" label={translate('Delete')} icon={icon('trash')} isDisabled={disabled} onClick={() => void list.execute({ kind: 'delete', refs: selected })} />
        </Stack></>}
        <Stack className={`regex-list-status ${listClass}`} aria-live="polite">
            {pending && <Stack>{translate('Saving…')}</Stack>}
            {Object.entries(list.failures).map(([key, failure]) => <Stack key={key} className="regex-list-status-failure">{failure.stage === 'authorize' ? translate('Authorization not saved') : translate('Not saved')}: {failure.label}</Stack>)}
            {!pending && list.saved && <Stack className="regex-list-status-saved">{list.saved}</Stack>}
        </Stack>
    </>;
}

export function RegexRuleGroup({ list, type }: { list: List; type: RegexScriptType }) {
    const group = list.snapshot.groups.find(item => item.type === type);
    if (!group) return null;
    return <>{group.rules.map((rule, index) => <RegexRuleRow key={refKey({ groupKey: group.key, id: rule.id })} list={list} group={group} rule={rule} index={index} />)}</>;
}

function RegexRuleRow({ list, group, rule, index }: { list: List; group: RegexListGroup; rule: RegexListGroup['rules'][number]; index: number }) {
    useTranslated('');
    const { isOpen, setIsOpen, triggerProps, regionProps } = useCollapsible({ isCollapsible: { defaultIsOpen: false } });
    const menu = useRef<HTMLDivElement>(null);
    const trigger = useRef<HTMLSpanElement>(null);

    const ref = { groupKey: group.key, id: rule.id };
    const label = rule.scriptName;
    useHotkey(
        'Escape',
        () => {
            setIsOpen(false);
            trigger.current?.querySelector('button')?.focus();
        },
        { enabled: isOpen, ignoreInputs: false },
    );
    useEffect(() => {
        if (!isOpen) return;
        const outside = (event: MouseEvent) => { if (event.target instanceof Node && !menu.current?.contains(event.target)) setIsOpen(false); };
        document.addEventListener('click', outside);
        return () => { document.removeEventListener('click', outside); };
    }, [isOpen, setIsOpen]);
    const command = (action: RegexListAction) => { setIsOpen(false); void list.execute(action); };
    return <Stack direction="horizontal" className={`regex-script-label regex-react-row${rule.disabled ? ' regex-react-disabled' : ''} ${listClass}`} onDragOver={event => { if (!list.pending) event.preventDefault(); }} onDrop={event => {
        event.preventDefault();
        const payload = event.dataTransfer.getData('application/x-ember-regex');
        try {
            const source: unknown = JSON.parse(payload);
            if (Array.isArray(source) && source[0] === group.key && typeof source[1] === 'number') list.reorder(group, source[1], index);
        } catch { /* Ignore unrelated drag data. */ }
    }}>
        {list.bulk && <CheckboxInput size="sm" className="regex-react-select" label={`${translate('Select')} ${label}`} isLabelHidden value={list.selected.some(item => refKey(item) === refKey(ref))} isDisabled={list.pending} onChange={() => list.toggle(ref)} />}
        <Stack as="span" className="regex-react-drag" draggable={!list.pending} aria-label={translate('Drag to reorder')} onDragStart={event => { event.dataTransfer.setData('application/x-ember-regex', JSON.stringify([group.key, index])); event.dataTransfer.effectAllowed = 'move'; }}>{icon('grip-lines')}</Stack>
        <Text className="regex_script_name" aria-label={label}>{label}</Text>
        <Stack direction="horizontal" className="regex-react-actions">
            <IconButton variant="ghost" label={`${translate('Move')} ${label} ${translate('up')}`} tooltip={translate('Move up')} icon={icon('arrow-up')} isDisabled={list.pending || index === 0} onClick={() => list.reorder(group, index, index - 1)} />
            <IconButton variant="ghost" label={`${translate('Move')} ${label} ${translate('down')}`} tooltip={translate('Move down')} icon={icon('arrow-down')} isDisabled={list.pending || index === group.rules.length - 1} onClick={() => list.reorder(group, index, index + 1)} />
            <IconButton variant="ghost" label={`${translate(rule.disabled ? 'Enable' : 'Disable')} ${label}`} tooltip={translate(rule.disabled ? 'Enable script' : 'Disable script')} icon={icon(rule.disabled ? 'toggle-off' : 'toggle-on')} isDisabled={list.pending} onClick={() => command({ kind: 'enable', refs: [ref], enabled: rule.disabled, authorize: true })} />
            <Stack className="regex-react-menu" ref={menu}>
                <Stack as="span" ref={trigger}><IconButton variant="ghost" label={`${translate('More options for')} ${label}`} tooltip={translate('Show more options')} icon={icon('ellipsis')} isDisabled={list.pending} {...triggerProps} /></Stack>
                <Stack {...regionProps} className="regex-react-menu-items" hidden={!isOpen}>
                    {isOpen && <>
                        {targets.filter(target => target.type !== group.type).map(target => <Button key={target.type} variant="ghost" label={translate(target.label)} icon={icon(target.icon)} isDisabled={list.pending || !list.snapshot.groups.find(item => item.type === target.type)?.available} onClick={() => command({ kind: 'move', refs: [ref], toType: target.type })} />)}
                        <Button variant="ghost" label={translate('Export')} icon={icon('file-export')} isDisabled={list.pending} onClick={() => command({ kind: 'export', refs: [ref] })} />
                    </>}
                </Stack>
            </Stack>
            <IconButton variant="ghost" label={`${translate('Edit')} ${label}`} tooltip={translate('Edit script')} icon={icon('pencil')} isDisabled={list.pending} onClick={() => command({ kind: 'edit', refs: [ref] })} />
            <IconButton variant="ghost" label={`${translate('Delete')} ${label}`} tooltip={translate('Delete script')} icon={icon('trash')} isDisabled={list.pending} onClick={() => command({ kind: 'delete', refs: [ref] })} />
        </Stack>
    </Stack>;
}
