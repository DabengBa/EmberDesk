import { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import type { MacroBrowserProps } from '../macros/MacroBrowser';

const MacroBrowserPanel = lazy(() => import('../macros/MacroBrowser').then(m => ({ default: m.MacroBrowserPanel })));

/**
 * Install sanitized rendered fragments without disturbing externally mounted frames.
 *
 * react-dom 19 diffs `dangerouslySetInnerHTML` by object reference, so a fresh
 * `{__html}` literal rewrites innerHTML on every commit — even for identical
 * strings — destroying externally-mounted children (frontend frames). This
 * component owns its subtree imperatively and updates it only when HTML changes.
 * The formatter already applies the message CSS/resource policy before producing
 * these strings. Preserve its scoped style elements; this second pass is a
 * defense against executable markup, not a replacement for that policy.
 */
export function StaticHtml({ html, className }: { html: string; className?: string }) {
    const ref = useRef<HTMLDivElement>(null);
    useLayoutEffect(() => {
        const element = ref.current;
        if (!element) {
            return;
        }
        const last = element as HTMLDivElement & { __edHtml?: string };
        if (last.__edHtml !== html) {
            const fragment = DOMPurify.sanitize(html, {
                RETURN_DOM_FRAGMENT: true,
                ADD_TAGS: ['style'],
                ADD_ATTR: ['target'],
            });
            if (!fragment) {
                element.replaceChildren();
                delete last.__edHtml;
                return;
            }
            for (const anchor of fragment.querySelectorAll<HTMLAnchorElement>('a[target]')) {
                if (anchor.getAttribute('target')?.toLowerCase() === '_blank') {
                    anchor.relList.add('noopener');
                }
            }
            element.replaceChildren(fragment);
            last.__edHtml = html;
        }
    }, [html]);
    return <div ref={ref} className={className} />;
}

/**
 * Uncontrolled draft editor for message/reasoning editing.
 *
 * A controlled `value` prop makes React synchronize `node.defaultValue = value`
 * on every commit; Blink resets the caret to the end of the text on each
 * defaultValue assignment, which steals the caret position mid-typing. The
 * initial text is frozen via useState so the prop never changes — React never
 * writes the DOM value again, while every keystroke still flows to the ui-state
 * map through onChange.
 */
export function DraftTextarea({
    id,
    className,
    ariaLabel,
    initialText,
    onEdit,
}: {
    id?: string;
    className: string;
    ariaLabel: string;
    initialText: string;
    onEdit: (text: string) => void;
}) {
    const [frozenInitial] = useState(initialText);
    return (
        <textarea
            id={id}
            className={className}
            data-i18n={`[aria-label]${ariaLabel}`}
            aria-label={ariaLabel}
            defaultValue={frozenInitial}
            onChange={event => {
                event.stopPropagation();
                onEdit(event.target.value);
            }}
        />
    );
}

export function MacroHelp() {
    const [props, setProps] = useState<MacroBrowserProps | null>(null);
    useEffect(() => {
        let active = true;
        const registryPath = '/scripts/macros/engine/MacroRegistry.js';
        const browserPath = '/scripts/macros/engine/MacroBrowser.js';
        void Promise.all([
            import(/* @vite-ignore */ registryPath) as Promise<typeof import('../../../public/scripts/macros/engine/MacroRegistry.js')>,
            import(/* @vite-ignore */ browserPath) as Promise<typeof import('../../../public/scripts/macros/engine/MacroBrowser.js')>,
        ]).then(([{ MacroRegistry }, { CATEGORY_CONFIG, formatMacroSignature }]) => {
            if (active) setProps({
                macros: MacroRegistry.getAllMacros({ excludeHiddenAliases: true }),
                searchCorpus: MacroRegistry.getAllMacros(),
                helpers: { formatMacroSignature },
                categoryConfig: CATEGORY_CONFIG,
            });
        });
        return () => { active = false; };
    }, []);
    return props ? (
        <Suspense fallback={null}>
            <MacroBrowserPanel {...props} />
        </Suspense>
    ) : null;
}
