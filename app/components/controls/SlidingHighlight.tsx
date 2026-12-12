import { useCallback, useLayoutEffect, useRef } from 'react';
import * as stylex from '@stylexjs/stylex';

const styles = stylex.create({
    indicator: {
        position: 'absolute', left: 0, top: 0,
        width: 'var(--highlight-width, 0px)', height: 'var(--highlight-height, 0px)',
        transform: 'translate(var(--highlight-x, 0px), var(--highlight-y, 0px))',
        opacity: 'var(--highlight-visible, 0)',
        pointerEvents: 'none', zIndex: -1,
        borderWidth: '1px', borderStyle: 'solid', borderColor: 'rgb(255 244 230 / 7%)',
        borderRadius: '5px', boxSizing: 'border-box',
        backgroundColor: 'rgb(200 138 59 / 14%)',
        boxShadow: 'inset 0 1px 0 rgb(255 245 232 / 9%), 0 2px 6px rgb(0 0 0 / 28%)',
        transition: {
            '@media (prefers-reduced-motion: no-preference)': 'all 150ms cubic-bezier(.2, 0, 0, 1)',
        },
    },
});

export function SlidingHighlight({ selected, preferred }: { selected: string; preferred?: string }) {
    const indicator = useRef<HTMLSpanElement>(null);
    const measure = useCallback(() => {
        const node = indicator.current;
        const track = node?.parentElement;
        if (!node || !track) return;
        const target = (preferred && track.querySelector<HTMLElement>(preferred)) || track.querySelector<HTMLElement>(selected);
        const rect = target?.getBoundingClientRect();
        if (!rect?.width) {
            node.style.setProperty('--highlight-visible', '0');
            return;
        }
        const bounds = track.getBoundingClientRect();
        node.style.setProperty('--highlight-x', `${rect.left - bounds.left - track.clientLeft}px`);
        node.style.setProperty('--highlight-y', `${rect.top - bounds.top - track.clientTop}px`);
        node.style.setProperty('--highlight-width', `${rect.width}px`);
        node.style.setProperty('--highlight-height', `${rect.height}px`);
        node.style.setProperty('--highlight-visible', '1');
    }, [selected, preferred]);
    // Selection lives with the existing owner; remeasure after its commit.
    useLayoutEffect(() => { measure(); });
    useLayoutEffect(() => {
        const node = indicator.current;
        const track = node?.parentElement;
        if (!track) return;
        const observer = new ResizeObserver(measure);
        observer.observe(track);
        for (const child of track.children) if (child !== node) observer.observe(child);
        return () => observer.disconnect();
    }, [measure]);
    return <span ref={indicator} aria-hidden="true" data-sliding-highlight="" {...stylex.props(styles.indicator)} />;
}
