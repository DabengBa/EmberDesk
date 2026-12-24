import { useMemo, useRef, useState, useEffect, useCallback, useId } from 'react';
import * as stylex from '@stylexjs/stylex';
import type { CompiledStyles } from '@stylexjs/stylex';
import Fuse from 'fuse.js';
import { t, translate, useTranslated } from '../../lib/i18n/index.ts';
import { macroBrowserStyles as styles } from './macro-browser.styles.js';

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
    const classes = ['macro-source', 'fa-solid'];
    const visualClasses: CompiledStyles[] = [styles.source];
    if (isExtension) {
        classes.push('isExtension', 'fa-cubes', isThirdParty ? 'isThirdParty' : 'isCore');
        visualClasses.push(isThirdParty ? styles.sourceExtensionThirdParty : styles.sourceExtensionCore);
    } else {
        classes.push('isCore', 'fa-star-of-life');
        visualClasses.push(styles.sourceCore);
    }
    const title = [
        translate(isExtension ? 'Extension' : 'Core'),
        isThirdParty ? translate('Third Party') : (isExtension ? translate('Built-in') : null),
        name,
    ].filter(Boolean).join('\n');
    return (
        <span
            className={`${classes.join(' ')} ${stylex.props(...visualClasses, details && styles.detailSource).className ?? ''}`}
            title={title}
        />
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
    const classes = ['macro-item'];
    if (macro.aliasOf) classes.push('isAlias');
    if (selected) classes.push('selected');
    if (filtered) classes.push('isFiltered');
    const visualClasses = stylex.props(
        styles.focusable,
        styles.item,
        selected && styles.itemSelected,
        filtered && styles.itemFiltered,
    ).className ?? '';
    return (
        <button type="button" className={`${classes.join(' ')} ${visualClasses}`} data-macro-name={macro.name} aria-pressed={selected} aria-controls={detailsId} onClick={onSelect}>
            <code className={`macro-signature ${stylex.props(styles.signature).className ?? ''}`}>{formatSignature(macro)}</code>
            <span className={`macro-desc-preview ${stylex.props(styles.description, selected && styles.descriptionSelected).className ?? ''}`}>{macro.description || translate('No description')}</span>
            {macro.aliasOf && (
                <span className="macro-alias-indicator fa-solid fa-arrow-turn-up" title={t`Alias of ${'{{' + macro.aliasOf + '}}'}`} aria-hidden="true" />
            )}
            <SourceIndicator macro={macro} />
        </button>
    );
}

function TypeBadge({ type }: { type: MacroBrowserMacro['returnType'] }) {
    return <span className={`macro-arg-type ${stylex.props(styles.detailType).className ?? ''}`} title={Array.isArray(type) ? `Accepts: ${type.join(', ')}` : undefined}>{Array.isArray(type) ? type.join(' | ') : type}</span>;
}

function MacroDetails({ macro, formatSignature, categoryConfig }: { macro: MacroBrowserMacro; formatSignature: MacroBrowserHelpers['formatMacroSignature']; categoryConfig: MacroBrowserProps['categoryConfig'] }) {
    const bounds = macro.list ? [macro.list.min > 0 ? `min: ${macro.list.min}` : '', macro.list.max !== null ? `max: ${macro.list.max}` : ''].filter(Boolean) : [];
    return <div className="macro-details">
        <div className={`macro-details-header ${stylex.props(styles.detailHeader).className ?? ''}`}><code className={`macro-details-name ${stylex.props(styles.detailName).className ?? ''}`}>{formatSignature(macro)}</code><SourceIndicator macro={macro} details /></div>
        <span className={`macro-category-badge ${stylex.props(styles.detailCategory).className ?? ''}`}>{translate(categoryConfigOf(categoryConfig, macro.category).label)}</span>
        {macro.aliasOf && <div className={`macro-alias-of ${stylex.props(styles.detailAliasOf).className ?? ''}`}><i className={`fa-solid fa-arrow-turn-up ${stylex.props(styles.detailAliasIcon).className ?? ''}`} aria-hidden="true" /> Alias of <code className={stylex.props(styles.detailAliasCode).className}>{`{{${macro.aliasOf}}}`}</code></div>}
        <div className={`macro-details-section ${stylex.props(styles.detailSection).className ?? ''}`}><div className={`macro-details-label ${stylex.props(styles.detailLabel).className ?? ''}`}>{translate('Description')}</div><div className={`macro-details-text ${stylex.props(styles.detailText).className ?? ''}`}>{macro.description || translate('No description')}</div></div>
        {(macro.unnamedArgDefs.length > 0 || macro.list) && <div className={`macro-details-section ${stylex.props(styles.detailSection).className ?? ''}`}><div className={`macro-details-label ${stylex.props(styles.detailLabel).className ?? ''}`}>{translate('Arguments')}</div><ul className={`macro-args-list ${stylex.props(styles.detailArgs).className ?? ''}`}>
            {macro.unnamedArgDefs.map((arg: any, i: any) => <li key={i} className={`macro-arg-item${arg.optional ? ' isOptional' : ''} ${stylex.props(styles.detailArg).className ?? ''}`}><code className={`macro-arg-name ${stylex.props(styles.detailArgName).className ?? ''}`}>{arg.name || `arg${i + 1}`}</code><TypeBadge type={arg.type ?? 'string'} /><span className={`${arg.optional ? 'macro-arg-optional' : 'macro-arg-required'} ${stylex.props(!arg.optional && styles.detailRequired).className ?? ''}`}>{arg.optional ? (arg.defaultValue !== undefined ? `(optional, default: ${arg.defaultValue === '' ? '<empty string>' : arg.defaultValue})` : '(optional)') : '(required)'}</span>{arg.description && <span className={`macro-arg-desc ${stylex.props(styles.detailArgDescription).className ?? ''}`}>{` — ${arg.description}`}</span>}{arg.sampleValue && <span className={`macro-arg-sample ${stylex.props(styles.detailSample).className ?? ''}`}>{` (e.g. ${arg.sampleValue})`}</span>}</li>)}
            {macro.list && <li className={`macro-arg-item macro-arg-list ${stylex.props(styles.detailArg).className ?? ''}`}><code className={`macro-arg-name ${stylex.props(styles.detailArgName).className ?? ''}`}>item1::item2::...</code><span className={`macro-arg-list-info ${stylex.props(styles.detailListInfo).className ?? ''}`}>{bounds.length ? ` (list, ${bounds.join(', ')})` : ' (variable-length list)'}</span></li>}
        </ul></div>}
        <div className={`macro-details-section ${stylex.props(styles.detailSection).className ?? ''}`}><div className={`macro-details-label ${stylex.props(styles.detailLabel).className ?? ''}`}>{translate('Returns')}</div><div className={`macro-returns-content ${stylex.props(styles.detailReturns).className ?? ''}`}><TypeBadge type={macro.returnType} />{macro.returns && <span className={`macro-details-text ${stylex.props(styles.detailText).className ?? ''}`}>{macro.returns}</span>}</div></div>
        {macro.exampleUsage?.length > 0 && <div className={`macro-details-section ${stylex.props(styles.detailSection).className ?? ''}`}><div className={`macro-details-label ${stylex.props(styles.detailLabel).className ?? ''}`}>{translate('Example Usage')}</div><ul className={`macro-example-list ${stylex.props(styles.detailExamples).className ?? ''}`}>{macro.exampleUsage.map((example: any, i: any) => <li key={i} className={stylex.props(styles.detailExample).className}><code className={stylex.props(styles.detailExampleCode).className}>{example}</code></li>)}</ul></div>}
        {macro.aliases?.length > 0 && <div className={`macro-details-section ${stylex.props(styles.detailSection).className ?? ''}`}><div className={`macro-details-label ${stylex.props(styles.detailLabel).className ?? ''}`}>{translate('Aliases')}</div><ul className={`macro-alias-list ${stylex.props(styles.detailAliases).className ?? ''}`}>{macro.aliases.map(({ alias, visible }: any) => <li key={alias} className={`macro-alias-item${visible ? '' : ' isHidden'} ${stylex.props(styles.detailAlias, !visible && styles.detailAliasHidden).className ?? ''}`}><code className={stylex.props(styles.detailAliasListCode, !visible && styles.detailAliasCodeHidden).className}>{`{{${alias}}}`}</code>{!visible && <span className={`macro-alias-hidden-badge ${stylex.props(styles.detailHiddenBadge).className ?? ''}`} title="This alias is deprecated and will not be shown in documentation or autocomplete">(deprecated)</span>}</li>)}</ul></div>}
    </div>;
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
        <div className={`macroBrowser ${stylex.props(styles.root).className ?? ''}`} data-empty={noResults || undefined}>
            <div className={`macro-toolbar ${stylex.props(styles.toolbar).className ?? ''}`}>
                <label className={`macro-search-label ${stylex.props(styles.searchLabel, styles.focusable).className ?? ''}`}>
                    {searchLabel}
                    <input
                        ref={searchRef}
                        type="search"
                        className={`macro-search-input text_pole ${stylex.props(styles.searchInput, styles.focusable).className ?? ''}`}
                        placeholder={translate('Search macros by name or description...')}
                        value={query}
                        onChange={e => handleSearch(e.target.value)}
                    />
                </label>
                <button
                    type="button"
                    className={`macro-sort-btn menu_button${sorted ? ' active' : ''} ${stylex.props(styles.sortButton, styles.focusable, sorted && styles.sortButtonActive).className ?? ''}`}
                    title={translate('Sort macros alphabetically within each category')}
                    aria-pressed={sorted}
                    onClick={() => setSorted(s => !s)}
                >
                    <i className="fa-solid fa-arrow-down-a-z" aria-hidden="true" /> {translate('Sort A-Z')}
                </button>
            </div>
            {noResults && (
                <div className={`macro-empty-state ${stylex.props(styles.emptyState).className ?? ''}`}>
                    <output>{translate(query.trim() ? 'No macros match your search.' : 'No macros available.')}</output>
                    {query.trim() && <button type="button" className={`menu_button ${stylex.props(styles.focusable).className ?? ''}`} onClick={() => { handleSearch(''); searchRef.current?.focus(); }}>{translate('Clear search')}</button>}
                </div>
            )}
            <div className={`macro-container ${stylex.props(styles.container, noResults && styles.containerHidden).className ?? ''}`} hidden={noResults}>
                <div className={`macro-list-panel ${stylex.props(styles.listPanel).className ?? ''}`}>
                    {grouped.map(([category, list]) => {
                        const visible = matchedNames
                            ? list.some(m => matchedNames.has(m.name))
                            : true;
                        return (
                            <div key={category} style={{ display: 'contents' }}>
                                <div
                                    className={`macro-category-header${visible ? '' : ' isFiltered'} ${stylex.props(styles.categoryHeader, !visible && styles.categoryHeaderFiltered).className ?? ''}`}
                                    data-category={category}
                                >
                                    {translate(categoryConfigOf(categoryConfig, category).label)}
                                </div>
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
                            </div>
                        );
                    })}
                </div>
                <section className={`macro-details-panel ${stylex.props(styles.detailsPanel).className ?? ''}`} id={detailsId} aria-label={translate('Macro details')} aria-live="polite">
                    {selectedMacro
                        ? <MacroDetails macro={selectedMacro} formatSignature={helpers.formatMacroSignature} categoryConfig={categoryConfig} />
                        : <div className={`macro-details-placeholder ${stylex.props(styles.detailsPlaceholder).className ?? ''}`}>{translate('Select a macro to view details')}</div>}
                </section>
            </div>
        </div>
    );
}
