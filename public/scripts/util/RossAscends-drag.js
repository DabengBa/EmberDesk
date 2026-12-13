// jQuery width/height use content-box dimensions, regardless of box-sizing.
function getBoxEdges(axis) {
    return axis === 'width' ? ['Left', 'Right'] : ['Top', 'Bottom'];
}

function measureContent(target, axis, adjust) {
    const style = getComputedStyle(target);
    let value = parseFloat(style[axis]) || 0;
    if (style.boxSizing === 'border-box') {
        for (const edge of getBoxEdges(axis)) {
            value = adjust(value, (parseFloat(style[`padding${edge}`]) || 0) + (parseFloat(style[`border${edge}Width`]) || 0));
        }
    }
    return value;
}

export function getContentSize(target, axis) {
    if (!target) return 0;
    return measureContent(target, axis, (value, extra) => value - extra);
}

export function setContentSize(target, axis, value) {
    if (value == null || !Number.isFinite(value)) return;
    const style = getComputedStyle(target);
    const current = parseFloat(style[axis]) || 0;
    let adjusted = current;
    if (style.boxSizing === 'border-box') {
        for (const edge of getBoxEdges(axis)) {
            adjusted += (parseFloat(style[`padding${edge}`]) || 0) + (parseFloat(style[`border${edge}Width`]) || 0);
        }
    }
    target.style[axis] = `${Math.max(0, adjusted + value - current)}px`;
}

function refreshDragMetrics(element, state, deps) {
    const { getComputedStyle, window } = deps;
    const style = getComputedStyle(element);
    state.height = parseInt(style.height);
    state.width = parseInt(style.width);
    state.top = parseInt(style.top);
    state.left = parseInt(style.left);
    state.maxX = state.width + state.left;
    state.maxY = state.height + state.top;
    state.winWidth = window.innerWidth;
    state.winHeight = window.innerHeight;
}

function clampToViewport(element, state) {
    const { top, left, maxX, maxY, winHeight, winWidth } = state;
    if (top <= 0) element.style.top = '0px';
    else if (maxY >= winHeight) element.style.top = winHeight - maxY + top - 1 + 'px';
    if (left <= 0) element.style.left = '0px';
    else if (maxX >= winWidth) element.style.left = winWidth - maxX + left - 1 + 'px';
}

function resizeZoomedAvatar(element, state, deps) {
    const { height, width, top, left, winHeight, winWidth } = state;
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

function resizePlainElement(element, state, deps) {
    const { top, left, winHeight, winWidth } = state;
    const { size, setSize } = deps;
    if (top + size(element, 'height') >= winHeight) {
        setSize(element, 'height', winHeight - top - 1);
    }
    if (left + size(element, 'width') >= winWidth) {
        setSize(element, 'width', winWidth - left - 1);
    }
}

function resizeDraggedElement(element, state, deps) {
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

function clampDraggedElement(element, state, deps) {
    const { setSize } = deps;
    if (state.actionType === 'drag') {
        clampToViewport(element, state);
        setSize(element, 'height', state.height);
        setSize(element, 'width', state.width);
    }
}

function createStyleObserver(element, state, deps) {
    const { isVisible, isMobile, size } = deps;
    let observer;
    observer = new MutationObserver((mutations) => {
        const target = mutations[0].target;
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

function startDrag(state, e) {
    if (!e) return;
    state.actionType = 'drag';
    state.isMouseDown = true;
    e.preventDefault();
    state.pos3 = e.clientX;
    state.pos4 = e.clientY;
}

function moveDraggedElement(element, state, deps) {
    const { window, setSize } = deps;
    element.setAttribute('data-dragged', 'true');
    const rect = element.getBoundingClientRect();
    element.style.left = (rect.left + window.scrollX - state.pos1) + 'px';
    element.style.top = (rect.top + window.scrollY - state.pos2) + 'px';
    element.style.margin = 'unset';
    setSize(element, 'height', state.height);
    setSize(element, 'width', state.width);
}

function isResizeCorner(element, e) {
    const rect = element.getBoundingClientRect();
    const resizeMargin = 16;
    return e.clientX > rect.right - resizeMargin && e.clientY > rect.bottom - resizeMargin;
}

function createDragHandlers(element, state, deps) {
    const { eventSource, elmntName, header, document } = deps;
    const observer = createStyleObserver(element, state, deps);

    function notifyResize() {
        if (state.actionType === 'resize') {
            eventSource.emit('resizeUI', elmntName);
        }
    }

    function elementDrag(e) {
        e.preventDefault();
        state.pos1 = state.pos3 - e.clientX;
        state.pos2 = state.pos4 - e.clientY;
        state.pos3 = e.clientX;
        state.pos4 = e.clientY;
        moveDraggedElement(element, state, deps);
    }

    function closeDragElement() {
        state.isMouseDown = false;
        state.actionType = null;
        document.removeEventListener('mouseup', closeDragElement);
        document.removeEventListener('mousemove', elementDrag);
        element.setAttribute('data-dragged', 'false');
        observer.disconnect();
        notifyResize();
    }

    function dragMouseDown(e) {
        startDrag(state, e);
        document.addEventListener('mouseup', closeDragElement);
        document.addEventListener('mousemove', elementDrag);
    }

    function onHeaderDown(e) {
        if (e.target.classList.contains('drag-grabber')) {
            observer.observe(element, { attributes: true, attributeFilter: ['style'] });
            dragMouseDown(e);
        }
    }

    function onElementDown(e) {
        if (isResizeCorner(element, e)) {
            state.actionType = 'resize';
            state.isMouseDown = true;
            state.resizeChanged = false;
            observer.observe(element, { attributes: true, attributeFilter: ['style'] });
        }
    }

    function onElementUp() {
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
        document.removeEventListener('mouseup', closeDragElement);
        document.removeEventListener('mousemove', elementDrag);
        observer.disconnect();
    };
}

export function createDragController(deps) {
    const state = createDragState();
    deps.dragCleanups?.get(deps.element)?.();
    deps.dragCleanups?.set(deps.element, () => {});
    return createDragHandlers(deps.element, state, deps);
}

function createDragState() {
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

const dragCleanups = new WeakMap();

export function dragElementWithController(element, controller) {
    dragCleanups.get(element)?.();
    dragCleanups.set(element, controller);
}
