import { Button, Code, Stack, Text, TextInput } from '@astryxdesign/core';
import { useMemo, useRef, useState, useEffect, useCallback, useId } from 'react';
import type { CompiledStyles } from '@stylexjs/stylex';
import Fuse from 'fuse.js';
import { t, translate, useTranslated } from '../../lib/i18n/index.ts';
import { macroBrowserStyles as styles } from './macro-browser.styles.js';
import { AppIcon } from '@/components/icons/AppIcon';

export type MacroBrowserMacro = import('../../lib/macros/engine/MacroRegistry.ts').MacroDefinition;

type MacroBrowserHelpers = {
    formatMacroSignature: (macro: MacroBrowserMacro) => string;

};

export type MacroBrowserProps = {
    // List entries (hidden aliases excluded by the adapter).
    macros: MacroBrowserMacro[];
    // Search corpus (hidden aliases included).
    searchCorpus: MacroBrowserMacro[];
    helpers: MacroBrowserHelpers;
    categoryConfig: Record<string, { label: string; order: number }>;
};

function categoryConfigOf(config: MacroBrowserProps['categoryConfig'], category: string | undefined) {
    return config[category ?? ''] ?? { label: category ?? 'misc', order: 100 };
}

function SourceIndicator({ macro, details = false }: { macro: MacroBrowserMacro; details?: boolean }) {
    useTranslated('');
    const { isExtension, isThirdParty, name } = macro.source ?? {};
    const iconName = isExtension ? 'cubes' : 'star-of-life';
    const visualClasses: CompiledStyles[] = [styles.source];
    if (isExtension) {
        visualClasses.push(isThirdParty ? styles.sourceExtensionThirdParty : styles.sourceExtensionCore);
    } else {
        visualClasses.push(styles.sourceCore);
    }
    const title = [
        translate(isExtension ? 'Extension' : 'Core'),
        isThirdParty ? translate('Third Party') : (isExtension ? translate('Built-in') : null),
        name,
    ].filter(Boolean).join('\n');
    return (
        <Text
            as="span"
            xstyle={[...visualClasses, details && styles.detailSource]}
            {...{ title }}
        >
            <AppIcon name={iconName} size="sm" />
        </Text>
    );
}

function MacroItem({ macro, selected, filtered, onSelect, formatSignature, detailsId }: {
    macro: MacroBrowserMacro;
    selected: boolean;
    filtered: boolean;
    onSelect: () => void;
    formatSignature: (macro: MacroBrowserMacro) => string;
    detailsId: string;
}) {
    useTranslated('');
    return (
        <Button
            label={formatSignature(macro)}
            variant="ghost"
            xstyle={[
                styles.item,
                selected && styles.itemSelected,
                filtered && styles.itemFiltered,
            ]}
            data-macro-name={macro.name}
            aria-pressed={selected}
            aria-controls={detailsId}
            onClick={onSelect}
        >
            <Code xstyle={styles.signature}>{formatSignature(macro)}</Code>
            <Text xstyle={[styles.description, selected && styles.descriptionSelected]}>{macro.description || translate('No description')}</Text>
            {macro.aliasOf && (
                <Text as="span" {...{ title: t`Alias of ${'{{' + macro.aliasOf + '}}'}` }}><AppIcon name="arrow-turn-up" /></Text>
            )}
            <SourceIndicator macro={macro} />
        </Button>
    );
}

function TypeBadge({ type }: { type: MacroBrowserMacro['returnType'] }) {
    return <Text xstyle={styles.detailType} aria-label={Array.isArray(type) ? `Accepts: ${type.join(', ')}` : undefined}>{Array.isArray(type) ? type.join(' | ') : type}</Text>;
}

function MacroDetails({ macro, formatSignature, categoryConfig }: { macro: MacroBrowserMacro; formatSignature: MacroBrowserHelpers['formatMacroSignature']; categoryConfig: MacroBrowserProps['categoryConfig'] }) {
    const bounds = macro.list ? [macro.list.min > 0 ? `min: ${macro.list.min}` : '', macro.list.max !== null ? `max: ${macro.list.max}` : ''].filter(Boolean) : [];
    return (
        <Stack>
            <Stack xstyle={styles.detailHeader}>
                <Code xstyle={styles.detailName}>{formatSignature(macro)}</Code>
                <SourceIndicator macro={macro} details />
            </Stack>
            <Text xstyle={styles.detailCategory}>{translate(categoryConfigOf(categoryConfig, macro.category).label)}</Text>
            {macro.aliasOf && (
                <Stack xstyle={styles.detailAliasOf}>
                    <AppIcon name="arrow-turn-up" xstyle={styles.detailAliasIcon} />
                    {' Alias of '}
                    <Code xstyle={styles.detailAliasCode}>{`{{${macro.aliasOf}}}`}</Code>
                </Stack>
            )}
            <Stack xstyle={styles.detailSection}>
                <Stack xstyle={styles.detailLabel}>{translate('Description')}</Stack>
                <Stack xstyle={styles.detailText}>{macro.description || translate('No description')}</Stack>
            </Stack>
            {(macro.unnamedArgDefs.length > 0 || macro.list) && (
                <Stack xstyle={styles.detailSection}>
                    <Stack xstyle={styles.detailLabel}>{translate('Arguments')}</Stack>
                    <Stack as="ul" xstyle={styles.detailArgs}>
                        {macro.unnamedArgDefs.map((arg: any, i: any) => (
                            <Stack as="li" key={arg.name || `${arg.type ?? 'string'}:${arg.description ?? ''}:${arg.sampleValue ?? ''}`} xstyle={styles.detailArg}>
                                <Code xstyle={styles.detailArgName}>{arg.name || `arg${i + 1}`}</Code>
                                <TypeBadge type={arg.type ?? 'string'} />
                                <Text xstyle={!arg.optional && styles.detailRequired}>
                                    {arg.optional ? (arg.defaultValue !== undefined ? `(optional, default: ${arg.defaultValue === '' ? '<empty string>' : arg.defaultValue})` : '(optional)') : '(required)'}
                                </Text>
                                {arg.description && <Text xstyle={styles.detailArgDescription}>{` — ${arg.description}`}</Text>}
                                {arg.sampleValue && <Text xstyle={styles.detailSample}>{` (e.g. ${arg.sampleValue})`}</Text>}
                            </Stack>
                        ))}
                        {macro.list && (
                            <Stack as="li" xstyle={styles.detailArg}>
                                <Code xstyle={styles.detailArgName}>item1::item2::...</Code>
                                <Text xstyle={styles.detailListInfo}>{bounds.length ? ` (list, ${bounds.join(', ')})` : ' (variable-length list)'}</Text>
                            </Stack>
                        )}
                    </Stack>
                </Stack>
            )}
            <Stack xstyle={styles.detailSection}>
                <Stack xstyle={styles.detailLabel}>{translate('Returns')}</Stack>
                <Stack xstyle={styles.detailReturns}>
                    <TypeBadge type={macro.returnType} />
                    {macro.returns && <Text xstyle={styles.detailText}>{macro.returns}</Text>}
                </Stack>
            </Stack>
            {macro.exampleUsage?.length > 0 && (
                <Stack xstyle={styles.detailSection}>
                    <Stack xstyle={styles.detailLabel}>{translate('Example Usage')}</Stack>
                    <Stack as="ul" xstyle={styles.detailExamples}>
                        {macro.exampleUsage.map((example: any) => (
                            <Stack as="li" key={String(example)} xstyle={styles.detailExample}>
                                <Code xstyle={styles.detailExampleCode}>{example}</Code>
                            </Stack>
                        ))}
                    </Stack>
                </Stack>
            )}
            {macro.aliases?.length > 0 && (
                <Stack xstyle={styles.detailSection}>
                    <Stack xstyle={styles.detailLabel}>{translate('Aliases')}</Stack>
                    <Stack as="ul" xstyle={styles.detailAliases}>
                        {macro.aliases.map(({ alias, visible }: any) => (
                            <Stack as="li" key={alias} xstyle={[styles.detailAlias, !visible && styles.detailAliasHidden]}>
                                <Code xstyle={[styles.detailAliasListCode, !visible && styles.detailAliasCodeHidden]}>{`{{${alias}}}`}</Code>
                                {!visible && (
                                    <Text xstyle={styles.detailHiddenBadge} aria-label="This alias is deprecated and will not be shown in documentation or autocomplete">
                                        (deprecated)
                                    </Text>
                                )}
                            </Stack>
                        ))}
                    </Stack>
                </Stack>
            )}
        </Stack>
    );
}

export function MacroBrowserPanel({ macros, searchCorpus, helpers, categoryConfig }: MacroBrowserProps) {
    useTranslated('');
    const [query, setQuery] = useState('');
    const [sorted, setSorted] = useState(false);
    const [selectedName, setSelectedName] = useState<string | null>(null);
    const searchRef = useRef<HTMLInputElement>(null);
    const detailsId = useId();
    const searchLabel = useTranslated('Search macros');
    useEffect(() => { searchRef.current?.focus(); }, []);

    // Group list macros by category, honoring sort toggle.
    const grouped = useMemo(() => {
        const map = new Map<string, MacroBrowserMacro[]>();
        for (const macro of macros) {
            const category = macro.category || 'misc';
            if (!map.has(category)) map.set(category, []);
            map.get(category)!.push(macro);
        }
        if (sorted) {
            for (const list of map.values()) {
                list.sort((a: any, b: any) => a.name.localeCompare(b.name));
            }
        }
        return [...map.entries()]
            .sort((a: any, b: any) => categoryConfigOf(categoryConfig, a[0]).order - categoryConfigOf(categoryConfig, b[0]).order);
    }, [macros, sorted, categoryConfig]);

    // Fuzzy search over the full corpus, matching legacy weighting.
    const searchIndex = useMemo(() => {
        const searchData = searchCorpus.map(macro => ({
            name: macro.name,
            aliasOf: macro.aliasOf,
            aliases: macro.aliases?.map((a: any) => a.alias).join(' '),
            description: macro.description || '',
            category: categoryConfigOf(categoryConfig, macro.category).label,
            argNames: (macro.unnamedArgDefs ?? []).map((d: any) => d.name).join(' '),
            argDescriptions: (macro.unnamedArgDefs ?? []).map((d: any) => d.description || '').join(' '),
        }));
        return new Fuse(searchData, {
            keys: [
                { name: 'name', weight: 10 },
                { name: 'aliases', weight: 1 },
                { name: 'description', weight: 5 },
                { name: 'category', weight: 3 },
                { name: 'argNames', weight: 2 },
                { name: 'argDescriptions', weight: 1 },
            ],
            includeScore: true,
            ignoreLocation: true,
            useExtendedSearch: true,
            threshold: 0.2,
        });
    }, [searchCorpus, categoryConfig]);
    const matchedNames = useMemo(() => {
        const trimmed = query.trim().replace(/[{}]/g, '');
        return trimmed ? new Set(searchIndex.search(trimmed).map(r => r.item.aliasOf || r.item.name)) : null;
    }, [query, searchIndex]);
    const noResults = !macros.some(macro => !matchedNames || matchedNames.has(macro.name));

    const handleSearch = useCallback((value: string) => {
        setQuery(value);
        setSelectedName(null); // legacy clears details on search
    }, []);

    const selectedMacro = useMemo(
        () => (selectedName ? macros.find(m => m.name === selectedName) ?? null : null),
        [selectedName, macros],
    );


    return (
        <Stack xstyle={styles.root} data-empty={noResults || undefined}>
            <Stack xstyle={styles.toolbar}>
                <TextInput
                    ref={searchRef}
                    type="search"
                    size="sm"
                    label={searchLabel}
                    placeholder={translate('Search macros by name or description...')}
                    value={query}
                    onChange={handleSearch}
                    containerXstyle={styles.searchLabel}
                    controlXstyle={styles.searchInput}
                />
                <Button
                    label={translate('Sort A-Z')}
                    size="sm"
                    icon={<AppIcon name="arrow-down-a-z" />}
                    xstyle={[styles.sortButton, sorted && styles.sortButtonActive]}
                    tooltip={translate('Sort macros alphabetically within each category')}
                    aria-pressed={sorted}
                    onClick={() => setSorted(s => !s)}
                />
            </Stack>
            {noResults && (
                <Stack xstyle={styles.emptyState}>
                    <output>{translate(query.trim() ? 'No macros match your search.' : 'No macros available.')}</output>
                    {query.trim() && (
                        <Button
                            label={translate('Clear search')}
                            size="sm"
                            onClick={() => { handleSearch(''); searchRef.current?.focus(); }}
                        />
                    )}
                </Stack>
            )}
            <Stack xstyle={[styles.container, noResults && styles.containerHidden]} hidden={noResults}>
                <Stack xstyle={styles.listPanel}>
                    {grouped.map(([category, list]) => {
                        const visible = matchedNames
                            ? list.some(m => matchedNames.has(m.name))
                            : true;
                        return (
                            <Stack key={category} xstyle={styles.contents}>
                                <Stack
                                    xstyle={[styles.categoryHeader, !visible && styles.categoryHeaderFiltered]}
                                    data-category={category}
                                >
                                    {translate(categoryConfigOf(categoryConfig, category).label)}
                                </Stack>
                                {list.map(macro => (
                                    <MacroItem
                                        key={macro.name}
                                        macro={macro}
                                        selected={selectedName === macro.name}
                                        filtered={matchedNames ? !matchedNames.has(macro.name) : false}
                                        onSelect={() => setSelectedName(macro.name)}
                                        formatSignature={helpers.formatMacroSignature}
                                        detailsId={detailsId}
                                    />
                                ))}
                            </Stack>
                        );
                    })}
                </Stack>
                <Stack as="section" xstyle={styles.detailsPanel} id={detailsId} aria-label={translate('Macro details')} aria-live="polite">
                    {selectedMacro
                        ? <MacroDetails macro={selectedMacro} formatSignature={helpers.formatMacroSignature} categoryConfig={categoryConfig} />
                        : <Stack xstyle={styles.detailsPlaceholder}>{translate('Select a macro to view details')}</Stack>}
                </Stack>
            </Stack>
        </Stack>
    );
}
