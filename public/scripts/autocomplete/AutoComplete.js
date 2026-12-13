/** @import { AutoCompleteOption } from './AutoCompleteOption.js' */
/** @import { AutoCompleteNameResult } from './AutoCompleteNameResult.js' */
import { AUTOCOMPLETE_WIDTH, updateAutoCompleteDetailsPosition, updateAutoCompleteFloatingDetailsPosition, updateAutoCompleteFloatingPosition, updateAutoCompletePosition } from './AutoCompletePositioning.js';
import { showAutoComplete } from './AutoCompleteShow.js';
import { AutoCompleteBase } from './AutoCompleteBase.js';

export { AUTOCOMPLETE_WIDTH };

/**@readonly*/
/**@enum {Number}*/
export const AUTOCOMPLETE_SELECT_KEY = {
    'TAB': 1, // 2^0
    'ENTER': 2, // 2^1
};

/** @readonly */
/** @enum {Number} */
export const AUTOCOMPLETE_STATE = {
    DISABLED: 0,
    MIN_LENGTH: 1,
    ALWAYS: 2,
};

export class AutoComplete extends AutoCompleteBase {
    /**
     * Show the autocomplete.
     * @param {boolean} isInput Whether triggered by input.
     * @param {boolean} isForced Whether force-showing (ctrl+space).
     * @param {boolean} isSelect Whether an autocomplete option was just selected.
     */
    async show(...args) {
        return showAutoComplete(this, args);
    }

    /**
     * Hide autocomplete.
     */
    hide() {
        this.completionRequest = null;
        this.isReplaceable = false;
        this.domWrap?.remove();
        this.detailsWrap?.remove();
        this.isActive = false;
        this.isShowingDetails = false;
        this.wasForced = false;
    }


    /**
     * Create updated DOM.
     */
    render() {
        if (!this.isActive) return this.domWrap.remove();
        if (this.isReplaceable) {
            this.dom.innerHTML = '';
            const frag = document.createDocumentFragment();
            for (const item of this.result) {
                if (item == this.selectedItem) {
                    item.dom.classList.add('selected');
                } else {
                    item.dom.classList.remove('selected');
                }
                if (!item.isSelectable) {
                    item.dom.classList.add('not-selectable');
                }
                frag.append(item.dom);
            }
            this.dom.append(frag);
            this.updatePosition();
            this.getLayer().append(this.domWrap);
        } else {
            this.domWrap.remove();
        }
        this.renderDetailsDebounced();
    }

    /**
     * Create updated DOM for details.
     */
    renderDetails() {
        if (!this.isActive) return this.detailsWrap.remove();
        if (!this.isShowingDetails && this.isReplaceable) return this.detailsWrap.remove();
        this.detailsDom.innerHTML = '';
        this.detailsDom.append(this.selectedItem?.renderDetails() ?? 'NO ITEM');
        this.getLayer().append(this.detailsWrap);
        this.updateDetailsPositionDebounced();
    }

    /**
     * @returns {HTMLElement} closest ancestor dialog or body
     */
    getLayer() {
        return this.textarea.closest('dialog, body');
    }


    /**
     * Update position of DOM.
     */
    updatePosition() {
        if (this.isFloating) return this.updateFloatingPosition();
        updateAutoCompletePosition(this);
    }

    /**
     * Update position of details DOM.
     */
    updateDetailsPosition() {
        if (this.isShowingDetails || !this.isReplaceable) {
            return this.isFloating
                ? this.updateFloatingDetailsPosition()
                : updateAutoCompleteDetailsPosition(this);
        }
    }


    /**
     * Update position of floating autocomplete.
     */
    updateFloatingPosition() {
        updateAutoCompleteFloatingPosition(this);
    }

    updateFloatingDetailsPosition(location = null) {
        updateAutoCompleteFloatingDetailsPosition(this, location);
    }

    /**
     * Calculate (keyboard) cursor coordinates within textarea.
     * @returns {{left:number, top:number, bottom:number}}
     */
    getCursorPosition() {
        const inputRect = this.textarea.getBoundingClientRect();
        const style = window.getComputedStyle(this.textarea);
        if (!this.clone) {
            this.clone = document.createElement('div');
            for (const key of style) {
                this.clone.style[key] = style[key];
            }
            this.clone.style.position = 'fixed';
            this.clone.style.visibility = 'hidden';
            document.body.append(this.clone);
            const mo = new MutationObserver(muts => {
                if (muts.find(it => Array.from(it.removedNodes).includes(this.textarea))) {
                    this.clone.remove();
                }
            });
            mo.observe(this.textarea.parentElement, { childList: true });
        }
        this.clone.style.height = `${inputRect.height}px`;
        this.clone.style.left = `${inputRect.left}px`;
        this.clone.style.top = `${inputRect.top}px`;
        this.clone.style.whiteSpace = style.whiteSpace;
        this.clone.style.tabSize = style.tabSize;
        const text = this.inputValue;
        const before = text.slice(0, this.inputSelectionStart);
        this.clone.textContent = before;
        const locator = document.createElement('span');
        locator.textContent = text[this.inputSelectionStart];
        this.clone.append(locator);
        this.clone.append(text.slice(this.inputSelectionStart + 1));
        this.clone.scrollTop = this.textarea.scrollTop;
        this.clone.scrollLeft = this.textarea.scrollLeft;
        const locatorRect = locator.getBoundingClientRect();
        const location = {
            left: locatorRect.left,
            top: locatorRect.top,
            bottom: locatorRect.bottom,
        };
        return location;
    }


    /**
     * Toggle details view alongside autocomplete list.
     */
    toggleDetails() {
        this.isShowingDetails = !this.isShowingDetails;
        this.renderDetailsDebounced();
        this.updatePosition();
    }


    /**
     * Select an item for autocomplete and put text into textarea.
     */
    async select() {
        const parsed = this.completionSnapshot;
        const current = this.adapter?.getSnapshot();
        if (parsed && (parsed.text !== this.inputValue || parsed.position !== this.inputSelectionStart
            || (current && (current.contextKey !== parsed.snapshot.contextKey || current.revision !== parsed.snapshot.revision)))) {
            this.hide();
            return;
        }
        if (this.isReplaceable && this.selectedItem.value !== null) {
            // Apply per-option replacement offset (e.g., for closing tags that need to replace leading whitespace)
            const effectiveStart = this.effectiveParserResult.start + (this.selectedItem.replacementStartOffset ?? 0);
            const value = `${this.text.slice(0, effectiveStart)}${this.selectedItem.replacer}${this.text.slice(this.effectiveParserResult.start + this.effectiveParserResult.name.length + (this.startQuote ? 1 : 0) + (this.endQuote ? 1 : 0))}`;
            const position = effectiveStart + this.selectedItem.replacer.length;
            if (this.adapter) {
                this.selectionStart = position;
                this.adapter.set(value, { expected: current, selectionStart: position, selectionEnd: position });
            } else {
                this.textarea.value = value;
                this.textarea.selectionStart = position;
                this.textarea.selectionEnd = position;
            }
            this.show(false, false, true);
        } else if (!this.adapter) {
            const selectionStart = this.textarea.selectionStart;
            const selectionEnd = this.textarea.selectionDirection;
            this.textarea.selectionStart = selectionStart;
            this.textarea.selectionDirection = selectionEnd;
        }
        this.wasForced = false;
        if (!this.adapter) this.textarea.dispatchEvent(new Event('input', { bubbles: true }));
        this.onSelect?.(this.selectedItem);
    }


    /**
     * Select the default item for the autocomplete list.
     * Selects the first selectable item if any is present, or falls back to the last item.
     * (To preserve context of where we are with multiple non-selectable options, if they are present for info)
     * @param {AutoCompleteOption[]} result The list of autocomplete options.
     * @returns {AutoCompleteOption} The item to select.
     */
    selectDefaultItem(result) {
        if (result.length === 0) return null;

        // Find first selectable item
        const firstSelectable = result.find(it => it.isSelectable);
        if (firstSelectable) return firstSelectable;

        // Fall back to last item
        return result[result.length - 1];
    }

    /**
     * Mark the item at newIdx in the autocomplete list as selected.
     * @param {number} newIdx
     */
    selectItemAtIndex(newIdx) {
        this.selectedItem.dom.classList.remove('selected');
        this.selectedItem = this.result[newIdx];
        this.selectedItem.dom.classList.add('selected');
        const rect = this.selectedItem.dom.children[0].getBoundingClientRect();
        const rectParent = this.dom.getBoundingClientRect();
        if (rect.top < rectParent.top || rect.bottom > rectParent.bottom) {
            this.dom.scrollTop += rect.top < rectParent.top ? rect.top - rectParent.top : rect.bottom - rectParent.bottom;
        }
        this.renderDetailsDebounced();
    }

    /**
     * Handle keyboard events.
     * @param {KeyboardEvent} evt The event.
     */
    async handleKeyDown(evt) {
        if (evt.isComposing || evt.keyCode === 229 || this.adapter?.getSnapshot().composing) return;
        // autocomplete is shown and cursor at end of current command name (or inside name and typed or forced)
        if (this.isActive && this.isReplaceable) {
            // actions in the list
            switch (evt.key) {
                case 'ArrowUp': {
                    // select previous item
                    if (evt.ctrlKey || evt.altKey || evt.shiftKey) return;
                    evt.preventDefault();
                    evt.stopPropagation();
                    const idx = this.result.indexOf(this.selectedItem);
                    let newIdx;
                    if (idx == 0) newIdx = this.result.length - 1;
                    else newIdx = idx - 1;
                    this.selectItemAtIndex(newIdx);
                    return;
                }
                case 'ArrowDown': {
                    // select next item
                    if (evt.ctrlKey || evt.altKey || evt.shiftKey) return;
                    evt.preventDefault();
                    evt.stopPropagation();
                    const idx = this.result.indexOf(this.selectedItem);
                    const newIdx = (idx + 1) % this.result.length;
                    this.selectItemAtIndex(newIdx);
                    return;
                }
                case 'Enter': {
                    // pick the selected item to autocomplete
                    if (evt.ctrlKey || evt.altKey || evt.shiftKey || this.selectedItem.value == '') break;
                    if (this.selectedItem.name == this.name) break;
                    if (!this.selectedItem.isSelectable) break;
                    evt.preventDefault();
                    evt.stopImmediatePropagation();
                    this.select();
                    return;
                }
                case 'Tab': {
                    // pick the selected item to autocomplete
                    if (evt.ctrlKey || evt.altKey || evt.shiftKey || this.selectedItem.value == '') break;
                    evt.preventDefault();
                    evt.stopImmediatePropagation();
                    if (!this.selectedItem.isSelectable) break;
                    this.select();
                    return;
                }
            }
        }
        // details are shown, cursor can be anywhere
        if (this.isActive) {
            switch (evt.key) {
                case 'Escape': {
                    // close autocomplete
                    if (evt.ctrlKey || evt.altKey || evt.shiftKey) return;
                    evt.preventDefault();
                    evt.stopPropagation();
                    this.isForceHidden = true;
                    this.wasForced = false;
                    this.hide();
                    return;
                }
                case 'Enter': {
                    // hide autocomplete on enter (send, execute, ...)
                    if (!evt.shiftKey) {
                        this.hide();
                        return;
                    }
                    break;
                }
            }
        }
        // autocomplete shown or not, cursor anywhere
        switch (evt.key) {
            // The first is a non-breaking space, the second is a regular space.
            case ' ':
            case ' ': {
                if (evt.ctrlKey || evt.altKey) {
                    if (this.isActive && this.isReplaceable) {
                        // ctrl-space to toggle details for selected item
                        this.toggleDetails();
                    } else {
                        // ctrl-space to force show autocomplete
                        this.show(false, true);
                    }
                    evt.preventDefault();
                    evt.stopPropagation();
                    return;
                }
                break;
            }
        }
        if (['Control', 'Shift', 'Alt'].includes(evt.key)) {
            // ignore keydown on modifier keys
            return;
        }
        // await keyup to see if cursor position or text has changed
        const oldText = this.inputValue;
        await new Promise(resolve => {
            window.addEventListener('keyup', resolve, { once: true });
        });
        if (this.selectionStart != this.inputSelectionStart) {
            this.selectionStart = this.inputSelectionStart;
            this.show(this.isReplaceable || oldText != this.inputValue);
        } else if (this.isActive) {
            if (this.text != this.inputValue) this.show(this.isReplaceable);
        }
    }
}
