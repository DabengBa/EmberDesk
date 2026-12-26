import { Stack } from '@astryxdesign/core';
import { useCallback, useLayoutEffect, useRef } from 'react';
import * as stylex from '@stylexjs/stylex';

import { controlStyles } from '@/styles/controls.styles';

export function SlidingHighlight({ selected, preferred }: { selected: string; preferred?: string }) {
    const indicator = useRef<HTMLElement>(null);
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
    return <Stack as="span" ref={indicator} aria-hidden="true" data-sliding-highlight="" {...stylex.props(controlStyles.slidingHighlightIndicator)} />;
}
