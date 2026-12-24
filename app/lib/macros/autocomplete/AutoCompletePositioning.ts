/** @import { AutoComplete } from './AutoComplete.ts' */
/** @typedef {{left:number, top:number, bottom:number}} CursorLocation */

const AUTOCOMPLETE_WIDTH = {
    INPUT: 0,
    CHAT: 1,
    FULL: 2,
};

/**
 * Collect the rectangles used for non-floating autocomplete positioning.
 * @param {AutoComplete} owner
 */
function getRects(owner: any) {
    return {
        [AUTOCOMPLETE_WIDTH.INPUT]: owner.textarea.getBoundingClientRect(),
        [AUTOCOMPLETE_WIDTH.CHAT]: document.querySelector('#sheld')!.getBoundingClientRect(),
        [AUTOCOMPLETE_WIDTH.FULL]: owner.getLayer().getBoundingClientRect(),
    };
}

/**
 * Position the non-floating autocomplete list.
 * @param {AutoComplete} owner
 */
export function updateAutoCompletePosition(owner: any) {
    const rect = getRects(owner);
    const bottom = `${window.innerHeight - rect[AUTOCOMPLETE_WIDTH.INPUT].top}px`;
    owner.domWrap.style.setProperty('--bottom', bottom);
    owner.dom.style.setProperty('--bottom', bottom);
    owner.domWrap.style.bottom = bottom;
    if (owner.isShowingDetails) {
        owner.domWrap.style.setProperty('--leftOffset', '1vw');
        owner.domWrap.style.setProperty('--leftOffset', `max(1vw, ${rect[AUTOCOMPLETE_WIDTH.CHAT].left}px)`);
        owner.domWrap.style.setProperty('--rightOffset', `calc(100vw - min(${rect[AUTOCOMPLETE_WIDTH.CHAT].right}px, ${owner.isShowingDetails ? 74 : 0}vw)`);
    } else {
        owner.domWrap.style.setProperty('--leftOffset', `max(1vw, ${rect[AUTOCOMPLETE_WIDTH.CHAT].left}px)`);
        owner.domWrap.style.setProperty('--rightOffset', `calc(100vw - min(99vw, ${rect[AUTOCOMPLETE_WIDTH.CHAT].right}px)`);
    }
    if (owner.isShowingDetails || !owner.isReplaceable) updateAutoCompleteDetailsPosition(owner);
}

/**
 * Position the non-floating details panel.
 * @param {AutoComplete} owner
 */
export function updateAutoCompleteDetailsPosition(owner: any) {
    if (!owner.isShowingDetails && owner.isReplaceable) return;
    const rect = getRects(owner);
    if (owner.isReplaceable) {
        owner.detailsWrap.classList.remove('full');
        const selRect = owner.selectedItem.dom.children[0].getBoundingClientRect();
        owner.detailsWrap.style.setProperty('--targetOffset', `${selRect.top}`);
        owner.detailsWrap.style.setProperty('--rightOffset', '1vw');
        owner.detailsWrap.style.setProperty('--bottomOffset', `calc(100vh - ${rect[AUTOCOMPLETE_WIDTH.INPUT].top}px)`);
        owner.detailsWrap.style.setProperty('--leftOffset', `calc(100vw - ${owner.domWrap.style.getPropertyValue('--rightOffset')}`);
    } else {
        owner.detailsWrap.classList.add('full');
        owner.detailsWrap.style.setProperty('--targetOffset', `${rect[AUTOCOMPLETE_WIDTH.INPUT].top}`);
        owner.detailsWrap.style.setProperty('--bottomOffset', `calc(100vh - ${rect[AUTOCOMPLETE_WIDTH.INPUT].top}px)`);
        owner.detailsWrap.style.setProperty('--leftOffset', `${rect[AUTOCOMPLETE_WIDTH.CHAT].left}px`);
        owner.detailsWrap.style.setProperty('--rightOffset', `calc(100vw - ${rect[AUTOCOMPLETE_WIDTH.CHAT].right}px)`);
    }
}

/**
 * @param {AutoComplete} owner
 * @param {CursorLocation} location
 * @param {HTMLElement} element
 */
function setVerticalPosition(owner: any, location: any, element: any) {
    if (location!.top <= window.innerHeight / 2) {
        element.style.top = `${location!.bottom}px`;
        element.style.bottom = 'auto';
        element.style.maxHeight = `calc(${location!.bottom}px - ${owner.textarea.closest('dialog') ? '0' : '1vh'})`;
    } else {
        element.style.top = 'auto';
        element.style.bottom = `calc(${owner.getLayer().getBoundingClientRect().height}px - ${location!.top}px)`;
        element.style.maxHeight = `calc(${location!.top}px - ${owner.textarea.closest('dialog') ? '0' : '1vh'})`;
    }
}

/**
 * @param {AutoComplete} owner
 * @param {CursorLocation} location
 * @param {DOMRect} rect
 * @returns {boolean}
 */
function isCursorOutside(owner: any, location: any, rect: any) {
    return location!.bottom < rect.top || location!.top > rect.bottom || location!.left < rect.left || location!.left > rect.right;
}

/**
 * Position the floating autocomplete list.
 * @param {AutoComplete} owner
 */
export function updateAutoCompleteFloatingPosition(owner: any) {
    const location = owner.getCursorPosition();
    const rect = owner.textarea.getBoundingClientRect();
    if (isCursorOutside(owner, location, rect)) return owner.hide();
    const layerRect = owner.getLayer().getBoundingClientRect();
    const left = Math.max(rect.left, location!.left) - layerRect.left;
    owner.domWrap.style.setProperty('--targetOffset', `${left}`);
    /** @type {HTMLElement} */
    const element = owner.domWrap;
    const relativeLocation = {
        left: location!.left - layerRect.left,
        top: location!.top - layerRect.top,
        bottom: location!.bottom - layerRect.top,
    };
    setVerticalPosition(owner, relativeLocation, element);
}

/**
 * Position the floating details panel.
 * @param {AutoComplete} owner
 * @param {CursorLocation} [location]
 */
export function updateAutoCompleteFloatingDetailsPosition(owner: any, location: any = null) {
    if (!location) location = owner.getCursorPosition() as any;
    const rect = owner.textarea.getBoundingClientRect();
    if (isCursorOutside(owner, location, rect)) return owner.hide();
    const layerRect = owner.getLayer().getBoundingClientRect();
    let left = Math.max(rect.left, location!.left) - layerRect.left;

    // If the list was pushed left by the viewport edge, align the details panel with it.
    if (owner.isReplaceable) {
        const listRect = owner.dom.getBoundingClientRect();
        const listActualLeft = listRect.left - layerRect.left;
        if (listActualLeft < left - 5) left = listActualLeft;
    }

    owner.detailsWrap.style.setProperty('--targetOffset', `${left}`);
    if (owner.isReplaceable) {
        owner.detailsWrap.classList.remove('full');
        if (left < window.innerWidth / 4) {
            owner.detailsWrap.classList.add('right');
            owner.detailsWrap.classList.remove('left');
        } else {
            owner.detailsWrap.classList.remove('right');
            owner.detailsWrap.classList.add('left');
        }
    } else {
        owner.detailsWrap.classList.remove('left', 'right');
        owner.detailsWrap.classList.add('full');
    }
    const relativeLocation = {
        left: location!.left - layerRect.left,
        top: location!.top - layerRect.top,
        bottom: location!.bottom - layerRect.top,
    };
    setVerticalPosition(owner, relativeLocation, owner.detailsWrap);
}
