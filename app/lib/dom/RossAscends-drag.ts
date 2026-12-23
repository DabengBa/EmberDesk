export type BoxAxis = 'width' | 'height';
type BoxEdge = 'Left' | 'Right' | 'Top' | 'Bottom';

export interface DragState {
    actionType: 'drag' | 'resize' | null;
    isMouseDown: boolean;
    resizeChanged: boolean;
    pos1: number;
    pos2: number;
    pos3: number;
    pos4: number;
    height: number | undefined;
    width: number | undefined;
    top: number | undefined;
    left: number | undefined;
    maxX: number | undefined;
    maxY: number | undefined;
    winHeight: number | undefined;
    winWidth: number | undefined;
}

export interface DragControllerDeps {
    element: HTMLElement;
    elmntName: string;
    header: HTMLElement | null;
    size: (target: Element | null, axis: BoxAxis) => number;
    setSize: (target: HTMLElement, axis: BoxAxis, value: number | null | undefined) => void;
    events: { emit: (event: string, ...args: any[]) => unknown };
    window: Window;
    isVisible: (element: HTMLElement | null) => boolean;
    isMobile: () => boolean;
    getComputedStyle: typeof window.getComputedStyle;
    document: Document;
    dragCleanups?: WeakMap<HTMLElement, () => void>;
    MutationObserver?: typeof MutationObserver;
}

// jQuery width/height use content-box dimensions, regardless of box-sizing.
function getBoxEdges(axis: BoxAxis): [BoxEdge, BoxEdge] {
    return axis === 'width' ? ['Left', 'Right'] : ['Top', 'Bottom'];
}

function readEdgePx(style: CSSStyleDeclaration, prefix: 'padding' | 'border', edge: BoxEdge): number {
    const prop = prefix === 'padding' ? `padding${edge}` : `border${edge}Width`;
    return parseFloat(style[prop as keyof CSSStyleDeclaration] as string) || 0;
}

function measureContent(target: Element, axis: BoxAxis, adjust: (value: number, extra: number) => number): number {
    const style = getComputedStyle(target);
    let value = parseFloat(style[axis]) || 0;
    if (style.boxSizing === 'border-box') {
        for (const edge of getBoxEdges(axis)) {
            value = adjust(value, readEdgePx(style, 'padding', edge) + readEdgePx(style, 'border', edge));
        }
    }
    return value;
}

export function getContentSize(target: Element | null, axis: BoxAxis): number {
    if (!target) return 0;
    return measureContent(target, axis, (value, extra) => value - extra);
}

export function setContentSize(target: HTMLElement, axis: BoxAxis, value: number | null | undefined): void {
    if (value == null || !Number.isFinite(value)) return;
    const style = getComputedStyle(target);
    const current = parseFloat(style[axis]) || 0;
    let adjusted = current;
    if (style.boxSizing === 'border-box') {
        for (const edge of getBoxEdges(axis)) {
            adjusted += readEdgePx(style, 'padding', edge) + readEdgePx(style, 'border', edge);
        }
    }
    target.style[axis] = `${Math.max(0, adjusted + value - current)}px`;
}

function refreshDragMetrics(element: HTMLElement, state: DragState, deps: DragControllerDeps): void {
    const { getComputedStyle: readStyle, window: win } = deps;
    const style = readStyle(element);
    state.height = parseInt(style.height);
    state.width = parseInt(style.width);
    state.top = parseInt(style.top);
    state.left = parseInt(style.left);
    state.maxX = state.width + state.left;
    state.maxY = state.height + state.top;
    state.winWidth = win.innerWidth;
    state.winHeight = win.innerHeight;
}

function clampToViewport(element: HTMLElement, state: DragState): void {
    const top = state.top ?? 0;
    const left = state.left ?? 0;
    const maxX = state.maxX ?? 0;
    const maxY = state.maxY ?? 0;
    const winHeight = state.winHeight ?? 0;
    const winWidth = state.winWidth ?? 0;
    if (top <= 0) element.style.top = '0px';
    else if (maxY >= winHeight) element.style.top = winHeight - maxY + top - 1 + 'px';
    if (left <= 0) element.style.left = '0px';
    else if (maxX >= winWidth) element.style.left = winWidth - maxX + left - 1 + 'px';
}

function resizeZoomedAvatar(element: HTMLElement, state: DragState, deps: DragControllerDeps): void {
    const height = state.height ?? 0;
    const width = state.width ?? 0;
    const top = state.top ?? 0;
    const left = state.left ?? 0;
    const winHeight = state.winHeight ?? 0;
    const winWidth = state.winWidth ?? 0;
    const { size, setSize } = deps;
    const zoomedAvatarImage = element.querySelector('.zoomed_avatar_img');
    const imgHeight = size(zoomedAvatarImage, 'height');
    const imgWidth = size(zoomedAvatarImage, 'width');
    const imageAspectRatio = imgHeight / imgWidth;
    const containerAspectRatio = height / width;
    if (containerAspectRatio !== imageAspectRatio) {
        setSize(element, 'width', size(element, 'width'));
        setSize(element, 'height', size(element, 'width') * imageAspectRatio);
    }
    if (top + size(element, 'height') >= winHeight) {
        setSize(element, 'height', winHeight - top - 1);
        setSize(element, 'width', (winHeight - top - 1) / imageAspectRatio);
    }
    if (left + size(element, 'width') >= winWidth) {
        setSize(element, 'width', winWidth - left - 1);
        setSize(element, 'height', (winWidth - left - 1) * imageAspectRatio);
    }
}

function resizePlainElement(element: HTMLElement, state: DragState, deps: DragControllerDeps): void {
    const top = state.top ?? 0;
    const left = state.left ?? 0;
    const winHeight = state.winHeight ?? 0;
    const winWidth = state.winWidth ?? 0;
    const { size, setSize } = deps;
    if (top + size(element, 'height') >= winHeight) {
        setSize(element, 'height', winHeight - top - 1);
    }
    if (left + size(element, 'width') >= winWidth) {
        setSize(element, 'width', winWidth - left - 1);
    }
}

function resizeDraggedElement(element: HTMLElement, state: DragState, deps: DragControllerDeps): void {
    const { elmntName } = deps;
    if (state.actionType === 'resize') {
        state.resizeChanged = true;
        if (elmntName.startsWith('zoomFor_')) {
            resizeZoomedAvatar(element, state, deps);
        } else {
            resizePlainElement(element, state, deps);
        }
        element.style.left = `${state.left}px`;
        element.style.top = `${state.top}px`;
    }
}

function clampDraggedElement(element: HTMLElement, state: DragState, deps: DragControllerDeps): void {
    const { setSize } = deps;
    if (state.actionType === 'drag') {
        clampToViewport(element, state);
        setSize(element, 'height', state.height);
        setSize(element, 'width', state.width);
    }
}

function createStyleObserver(element: HTMLElement, state: DragState, deps: DragControllerDeps): MutationObserver {
    const { isVisible, isMobile, size } = deps;
    const ObserverCtor = deps.MutationObserver ?? MutationObserver;
    const observer = new ObserverCtor((mutations) => {
        const target = mutations[0].target as HTMLElement;
        if (!isVisible(target) ||
            target.classList.contains('resizing') ||
            size(target, 'height') < 50 ||
            size(target, 'width') < 50 ||
            isMobile() ||
            !state.isMouseDown) {
            observer.disconnect();
            return;
        }
        refreshDragMetrics(element, state, deps);
        resizeDraggedElement(element, state, deps);
        clampDraggedElement(element, state, deps);
    });
    return observer;
}

function startDrag(state: DragState, e: MouseEvent): void {
    if (!e) return;
    state.actionType = 'drag';
    state.isMouseDown = true;
    e.preventDefault();
    state.pos3 = e.clientX;
    state.pos4 = e.clientY;
}

function moveDraggedElement(element: HTMLElement, state: DragState, deps: DragControllerDeps): void {
    const { window: win, setSize } = deps;
    element.setAttribute('data-dragged', 'true');
    const rect = element.getBoundingClientRect();
    element.style.left = (rect.left + win.scrollX - state.pos1) + 'px';
    element.style.top = (rect.top + win.scrollY - state.pos2) + 'px';
    element.style.margin = 'unset';
    setSize(element, 'height', state.height);
    setSize(element, 'width', state.width);
}

function isResizeCorner(element: HTMLElement, e: MouseEvent): boolean {
    const rect = element.getBoundingClientRect();
    const resizeMargin = 16;
    return e.clientX > rect.right - resizeMargin && e.clientY > rect.bottom - resizeMargin;
}

function createDragHandlers(element: HTMLElement, state: DragState, deps: DragControllerDeps): () => void {
    const { events, elmntName, header, document: doc } = deps;
    const observer = createStyleObserver(element, state, deps);

    function notifyResize(): void {
        if (state.actionType === 'resize') {
            events.emit('resizeUI', elmntName);
        }
    }

    function elementDrag(e: MouseEvent): void {
        e.preventDefault();
        state.pos1 = state.pos3 - e.clientX;
        state.pos2 = state.pos4 - e.clientY;
        state.pos3 = e.clientX;
        state.pos4 = e.clientY;
        moveDraggedElement(element, state, deps);
    }

    function closeDragElement(): void {
        state.isMouseDown = false;
        state.actionType = null;
        doc.removeEventListener('mouseup', closeDragElement);
        doc.removeEventListener('mousemove', elementDrag);
        element.setAttribute('data-dragged', 'false');
        observer.disconnect();
        notifyResize();
    }

    function dragMouseDown(e: MouseEvent): void {
        startDrag(state, e);
        doc.addEventListener('mouseup', closeDragElement);
        doc.addEventListener('mousemove', elementDrag);
    }

    function onHeaderDown(e: MouseEvent): void {
        if ((e.target as Element | null)?.classList?.contains('drag-grabber')) {
            observer.observe(element, { attributes: true, attributeFilter: ['style'] });
            dragMouseDown(e);
        }
    }

    function onElementDown(e: MouseEvent): void {
        if (isResizeCorner(element, e)) {
            state.actionType = 'resize';
            state.isMouseDown = true;
            state.resizeChanged = false;
            observer.observe(element, { attributes: true, attributeFilter: ['style'] });
        }
    }

    function onElementUp(): void {
        if (state.resizeChanged) {
            notifyResize();
        }
        state.isMouseDown = false;
        state.actionType = null;
        observer.disconnect();
    }

    header?.addEventListener('mousedown', onHeaderDown);
    element.addEventListener('mousedown', onElementDown);
    element.addEventListener('mouseup', onElementUp);

    return function cleanup() {
        header?.removeEventListener('mousedown', onHeaderDown);
        element.removeEventListener('mousedown', onElementDown);
        element.removeEventListener('mouseup', onElementUp);
        doc.removeEventListener('mouseup', closeDragElement);
        doc.removeEventListener('mousemove', elementDrag);
        observer.disconnect();
    };
}

export function createDragController(deps: DragControllerDeps): () => void {
    const state = createDragState();
    deps.dragCleanups?.get(deps.element)?.();
    const cleanup = createDragHandlers(deps.element, state, deps);
    deps.dragCleanups?.set(deps.element, cleanup);
    return cleanup;
}

function createDragState(): DragState {
    return {
        actionType: null,
        isMouseDown: false,
        resizeChanged: false,
        pos1: 0,
        pos2: 0,
        pos3: 0,
        pos4: 0,
        height: undefined,
        width: undefined,
        top: undefined,
        left: undefined,
        maxX: undefined,
        maxY: undefined,
        winHeight: undefined,
        winWidth: undefined,
    };
}

const dragCleanups = new WeakMap<HTMLElement, () => void>();

export function dragElementWithController(element: HTMLElement, controller: () => void): void {
    dragCleanups.get(element)?.();
    dragCleanups.set(element, controller);
}
