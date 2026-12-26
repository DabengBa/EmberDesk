import { Text, TextArea } from '@astryxdesign/core';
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
    const ref = useRef<HTMLElement>(null);
    useLayoutEffect(() => {
        const element = ref.current;
        if (!element) {
            return;
        }
        const last = element as HTMLElement & { __edHtml?: string };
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
    return <Text as="div" type="inherit" ref={ref} className={className}>{null}</Text>;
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
    const [draftValue, setDraftValue] = useState(initialText);
    return (
        <TextArea
            id={id}
            label={ariaLabel}
            isLabelHidden
            controlClassName={className}
            data-i18n={`[aria-label]${ariaLabel}`}
            aria-label={ariaLabel}
            value={draftValue}
            onChange={next => {
                setDraftValue(next);
                onEdit(next);
            }}
        />
    );
}

export function MacroHelp() {
    const [props, setProps] = useState<MacroBrowserProps | null>(null);
    useEffect(() => {
        let active = true;
        void Promise.all([
            import('../../lib/macros/engine/MacroRegistry.ts'),
            import('../../lib/macros/engine/MacroBrowser.ts'),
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
