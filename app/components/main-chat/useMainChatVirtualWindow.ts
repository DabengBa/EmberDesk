import { useLayoutEffect, useMemo, useRef, useState } from 'react';

export const MAIN_CHAT_VIRTUALIZE_THRESHOLD = 36;
export const DEFAULT_ESTIMATED_ROW_HEIGHT_PX = 180;
export const MAIN_CHAT_VIRTUAL_OVERSCAN_PX = 1200;
export const MAIN_CHAT_VIRTUAL_MIN_OVERSCAN_ROWS = 4;
export const MAIN_CHAT_VIRTUAL_TAIL_SAFETY_ROWS = 12;

export interface VirtualWindowSegment {
    start: number;
    end: number;
}

export interface MainChatVirtualWindow {
    virtualized: boolean;
    topSpacerHeight: number;
    middleSpacerHeight: number;
    firstVisibleIndex: number;
    segments: VirtualWindowSegment[];
}

export interface ComputeMainChatVirtualWindowOptions {
    keys: readonly string[];
    heights: ReadonlyMap<string, number>;
    scrollTop: number;
    viewportHeight: number;
    collapsedNoopIndices?: ReadonlySet<number>;
    pinnedIndices?: ReadonlySet<number>;
    threshold?: number;
    tailCount?: number;
    overscanPx?: number;
    minOverscanRows?: number;
    defaultHeight?: number;
}

/**
 * Computes direct-child virtual segments and top/middle spacer heights for `#chat`
 * while guaranteeing pinned active rows and the trailing safety zone stay mounted.
 */
export function computeMainChatVirtualWindow({
    keys,
    heights,
    scrollTop,
    viewportHeight,
    collapsedNoopIndices,
    pinnedIndices,
    threshold = MAIN_CHAT_VIRTUALIZE_THRESHOLD,
    tailCount = MAIN_CHAT_VIRTUAL_TAIL_SAFETY_ROWS,
    overscanPx = MAIN_CHAT_VIRTUAL_OVERSCAN_PX,
    minOverscanRows = MAIN_CHAT_VIRTUAL_MIN_OVERSCAN_ROWS,
    defaultHeight = DEFAULT_ESTIMATED_ROW_HEIGHT_PX,
}: ComputeMainChatVirtualWindowOptions): MainChatVirtualWindow {
    const count = keys.length;
    if (count === 0) {
        return {
            virtualized: false,
            topSpacerHeight: 0,
            middleSpacerHeight: 0,
            firstVisibleIndex: 0,
            segments: [],
        };
    }

    if (count <= threshold || viewportHeight <= 0) {
        return {
            virtualized: false,
            topSpacerHeight: 0,
            middleSpacerHeight: 0,
            firstVisibleIndex: 0,
            segments: [{ start: 0, end: count - 1 }],
        };
    }

    const offsets: number[] = [0];
    for (let i = 0; i < count; i += 1) {
        const rowHeight = collapsedNoopIndices?.has(i)
            ? 0
            : (heights.get(keys[i]) ?? defaultHeight);
        offsets.push(offsets[i] + rowHeight);
    }

    const clampedScrollTop = Math.max(0, scrollTop);
    const viewportBottom = clampedScrollTop + viewportHeight;

    let firstVisibleIndex = count - 1;
    for (let i = 0; i < count; i += 1) {
        if (offsets[i + 1] > clampedScrollTop) {
            firstVisibleIndex = i;
            break;
        }
    }

    let lastVisibleIndex = firstVisibleIndex;
    for (let i = firstVisibleIndex; i < count; i += 1) {
        if (offsets[i] < viewportBottom) {
            lastVisibleIndex = i;
        } else if (offsets[i] >= viewportBottom) {
            break;
        }
    }

    let rangeStart = firstVisibleIndex;
    while (
        rangeStart > 0
        && (firstVisibleIndex - rangeStart < minOverscanRows
            || offsets[firstVisibleIndex] - offsets[rangeStart] < overscanPx)
    ) {
        rangeStart -= 1;
    }

    let rangeEnd = lastVisibleIndex;
    while (
        rangeEnd < count - 1
        && (rangeEnd - lastVisibleIndex < minOverscanRows
            || offsets[rangeEnd + 1] - offsets[lastVisibleIndex + 1] < overscanPx)
    ) {
        rangeEnd += 1;
    }

    let tailStart = Math.max(0, count - tailCount);

    if (pinnedIndices && pinnedIndices.size > 0) {
        for (const index of pinnedIndices) {
            if (!Number.isInteger(index) || index < 0 || index >= count) {
                continue;
            }
            if (index < rangeStart) {
                rangeStart = index;
            } else if (index > rangeEnd && index < tailStart) {
                if (index - rangeEnd <= tailStart - index) {
                    rangeEnd = index;
                } else {
                    tailStart = index;
                }
            }
        }
    }

    const topSpacerHeight = Math.max(0, Math.round(offsets[rangeStart]));
    if (rangeEnd >= tailStart - 1) {
        return {
            virtualized: true,
            topSpacerHeight,
            middleSpacerHeight: 0,
            firstVisibleIndex,
            segments: [{ start: rangeStart, end: count - 1 }],
        };
    }

    const middleSpacerHeight = Math.max(0, Math.round(offsets[tailStart] - offsets[rangeEnd + 1]));
    return {
        virtualized: true,
        topSpacerHeight,
        middleSpacerHeight,
        firstVisibleIndex,
        segments: [
            { start: rangeStart, end: rangeEnd },
            { start: tailStart, end: count - 1 },
        ],
    };
}

function windowsEqual(a: MainChatVirtualWindow, b: MainChatVirtualWindow): boolean {
    if (
        a.virtualized !== b.virtualized
        || a.topSpacerHeight !== b.topSpacerHeight
        || a.middleSpacerHeight !== b.middleSpacerHeight
        || a.firstVisibleIndex !== b.firstVisibleIndex
        || a.segments.length !== b.segments.length
    ) {
        return false;
    }
    for (let i = 0; i < a.segments.length; i += 1) {
        if (a.segments[i].start !== b.segments[i].start || a.segments[i].end !== b.segments[i].end) {
            return false;
        }
    }
    return true;
}

export function useMainChatVirtualWindow({
    chatId,
    messages,
    collapsedNoopIndices,
    pinnedIndices,
}: {
    chatId: string | null | undefined;
    messages: readonly { id: string; uid?: string }[];
    collapsedNoopIndices: ReadonlySet<number>;
    pinnedIndices: ReadonlySet<number>;
}): MainChatVirtualWindow {
    const keys = useMemo(() => messages.map(message => message.uid || message.id), [messages]);
    const indexByMessageId = useMemo(() => {
        const map = new Map<string, number>();
        for (let i = 0; i < messages.length; i += 1) {
            map.set(messages[i].id, i);
        }
        return map;
    }, [messages]);

    const heightsRef = useRef<Map<string, number>>(new Map());
    const mountedHeights = useRef(new WeakMap<HTMLElement, number>());
    const lastChatIdRef = useRef<string | null | undefined>(chatId);
    if (lastChatIdRef.current !== chatId) {
        heightsRef.current.clear();
        lastChatIdRef.current = chatId;
    }

    const scrollMetricsRef = useRef({ scrollTop: 0, viewportHeight: 0 });
    const latestWindowRef = useRef<MainChatVirtualWindow | null>(null);
    const [, setScrollVersion] = useState(0);

    if (scrollMetricsRef.current.viewportHeight <= 0 && typeof document !== 'undefined') {
        const chatEl = document.getElementById('chat');
        if (chatEl && chatEl.clientHeight > 0) {
            scrollMetricsRef.current = {
                scrollTop: chatEl.scrollTop,
                viewportHeight: chatEl.clientHeight,
            };
        }
    }

    const virtualWindow = computeMainChatVirtualWindow({
        keys,
        heights: heightsRef.current,
        scrollTop: scrollMetricsRef.current.scrollTop,
        viewportHeight: scrollMetricsRef.current.viewportHeight,
        collapsedNoopIndices,
        pinnedIndices,
    });
    latestWindowRef.current = virtualWindow;
    const segmentKey = virtualWindow.segments.map(segment => `${segment.start}-${segment.end}`).join(',');

    useLayoutEffect(() => {
        const syncWindowIfChanged = () => {
            const next = computeMainChatVirtualWindow({
                keys,
                heights: heightsRef.current,
                scrollTop: scrollMetricsRef.current.scrollTop,
                viewportHeight: scrollMetricsRef.current.viewportHeight,
                collapsedNoopIndices,
                pinnedIndices,
            });
            if (!latestWindowRef.current || !windowsEqual(latestWindowRef.current, next)) {
                setScrollVersion(version => version + 1);
            }
        };

        const chat = document.getElementById('chat');
        if (!chat) {
            syncWindowIfChanged();
            return;
        }

        const rows = chat.querySelectorAll<HTMLElement>(':scope > .mes[mesid], :scope > [data-collapsed-message-id]');
        const measureMountedRows = () => {
            const viewportTop = chat.getBoundingClientRect().top + chat.clientTop;
            const viewportBottom = viewportTop + chat.clientHeight;
            let anchorDelta = 0;

            for (const row of rows) {
                const mesId = row.dataset.collapsedMessageId ?? row.getAttribute('mesid');
                if (!mesId) continue;
                const index = indexByMessageId.get(mesId);
                if (index === undefined) continue;
                const key = keys[index];
                if (!key) continue;
                const rect = row.getBoundingClientRect();
                const measured = rect.height;
                if (measured <= 0) continue;
                // New nodes have already been anchored during the React commit.
                const prev = mountedHeights.current.get(row);

                // The first frame can grow while the reader is in the second.
                const frames = row.querySelectorAll<HTMLIFrameElement>('iframe.ed-frontend-frame__iframe');
                const anchor = frames.length ? viewportBottom : viewportTop;
                const above = prev !== undefined && rect.top + prev <= anchor + anchorDelta;
                if (above) anchorDelta += measured - prev;
                for (const frame of frames) {
                    const bounds = frame.getBoundingClientRect();
                    const previousHeight = mountedHeights.current.get(frame);
                    if (!above && prev !== undefined && previousHeight !== undefined
                        && bounds.top + previousHeight <= viewportBottom + anchorDelta) {
                        anchorDelta += bounds.height - previousHeight;
                    }
                    mountedHeights.current.set(frame, bounds.height);
                }
                mountedHeights.current.set(row, measured);
                heightsRef.current.set(key, measured);
            }

            if (
                latestWindowRef.current?.virtualized
                && anchorDelta !== 0
                && chat.scrollTop > 0
                && !chat.hasAttribute('data-reply-viewport-following')
            ) {
                chat.scrollTop = Math.max(0, chat.scrollTop + anchorDelta);
            }
        };

        measureMountedRows();
        scrollMetricsRef.current = {
            scrollTop: chat.scrollTop,
            viewportHeight: chat.clientHeight,
        };

        syncWindowIfChanged();

        let rafId: number | null = null;
        const scheduleCommit = () => {
            if (rafId !== null) return;
            rafId = window.requestAnimationFrame(() => {
                rafId = null;
                scrollMetricsRef.current = {
                    scrollTop: chat.scrollTop,
                    viewportHeight: chat.clientHeight,
                };
                syncWindowIfChanged();
            });
        };

        const onScroll = () => {
            scrollMetricsRef.current = {
                scrollTop: chat.scrollTop,
                viewportHeight: chat.clientHeight,
            };
            scheduleCommit();
        };

        const resizeObserver = typeof ResizeObserver === 'function'
            ? new ResizeObserver(() => {
                measureMountedRows();
                scrollMetricsRef.current = {
                    scrollTop: chat.scrollTop,
                    viewportHeight: chat.clientHeight,
                };

                scheduleCommit();
            })
            : null;

        if (resizeObserver) {
            resizeObserver.observe(chat);
            for (const row of rows) {
                resizeObserver.observe(row);
            }
        }

        chat.addEventListener('scroll', onScroll, { passive: true });
        return () => {
            if (rafId !== null) window.cancelAnimationFrame(rafId);
            chat.removeEventListener('scroll', onScroll);
            resizeObserver?.disconnect();
        };
    }, [chatId, keys, indexByMessageId, collapsedNoopIndices, pinnedIndices, segmentKey]);

    return virtualWindow;
}
