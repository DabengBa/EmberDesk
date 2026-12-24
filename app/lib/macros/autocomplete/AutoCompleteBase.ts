/**
 * Shared state, fuzzy matching, and initialization for autocomplete widgets.
 * Kept in a separate module so AutoComplete.js only owns interaction behavior.
 */

import { debounce } from '../../utils/index.ts';
import { AutoCompleteFuzzyScore } from './AutoCompleteFuzzyScore.ts';

export class AutoCompleteBase {
    [key: string]: any;
    /**@type {HTMLTextAreaElement|HTMLInputElement}*/ textarea: any;
    /**@type {boolean}*/ isFloating = false;
    /**@type {()=>boolean}*/ checkIfActivate: any;
    /**@type {(text:string, index:number) => Promise<AutoCompleteNameResult>}*/ getNameAt: any;

    /**@type {boolean}*/ isActive = false;
    /**@type {boolean}*/ isReplaceable = false;
    /**@type {boolean}*/ isShowingDetails = false;
    /**@type {boolean}*/ wasForced = false;
    /**@type {boolean}*/ isForceHidden = false;
    /**@type {boolean}*/ canBeAutoHidden = false;

    /**@type {string}*/ text: any;
    /**@type {AutoCompleteNameResult}*/ parserResult: any;
    /**@type {AutoCompleteSecondaryNameResult}*/ secondaryParserResult: any;
    get effectiveParserResult() { return this.secondaryParserResult ?? this.parserResult; }
    /**@type {string}*/ name: any;

    /**@type {boolean}*/ startQuote: any;
    /**@type {boolean}*/ endQuote: any;
    /**@type {number}*/ selectionStart: any;

    /**@type {RegExp}*/ fuzzyRegex: any;

    /**@type {AutoCompleteOption[]}*/ result: any[] = [];
    /**@type {AutoCompleteOption}*/ selectedItem: any = null;

    /**@type {HTMLElement}*/ clone: any;
    /**@type {HTMLElement}*/ domWrap: any;
    /**@type {HTMLElement}*/ dom: any;
    /**@type {HTMLElement}*/ detailsWrap: any;
    /**@type {HTMLElement}*/ detailsDom: any;

    /**@type {function}*/ renderDebounced: any;
    /**@type {function}*/ renderDetailsDebounced: any;
    /**@type {function}*/ updatePositionDebounced: any;
    /**@type {function}*/ updateDetailsPositionDebounced: any;
    /**@type {function}*/ updateFloatingPositionDebounced: any;

    /**@type {(item:AutoCompleteOption)=>any}*/ onSelect: any;

    get matchType(): string {
        // Fixed since the stscript matching setting was retired.
        return 'fuzzy';
    }

    adapter: any;
    details: any;
    detailsShown = false;
    completionRequest: any = null;
    completionSnapshot: any = null;
    selectedIndex = -1;
    unsubscribeAdapter: any = null;
    get autoHide() {
        return false;
    }


    /**
     * @param {HTMLTextAreaElement|HTMLInputElement} textarea The textarea to receive autocomplete.
     * @param {() => boolean} checkIfActivate Function should return true only if under the current conditions, autocomplete should display (e.g., for slash commands: autoComplete.text[0] == '/')
     * @param {(text: string, index: number) => Promise<AutoCompleteNameResult>} getNameAt Function should return (unfiltered, matching against input is done in AutoComplete) information about name options at index in text.
     * @param {boolean} isFloating Whether autocomplete should float at the keyboard cursor.
     * @param {{getSnapshot:()=>{value:string, selectionStart:number, composing:boolean}, subscribe:(listener:()=>void)=>()=>void, set:(value:string, options:{selectionStart:number, selectionEnd:number})=>boolean}|null} adapter Optional state owner for the main chat composer.
     */
    constructor(textarea: any, checkIfActivate: any, getNameAt: any, isFloating = false, adapter: any = null) {
        this.textarea = textarea;
        this.adapter = adapter;
        this.checkIfActivate = checkIfActivate;
        this.getNameAt = getNameAt;
        this.isFloating = isFloating;

        this.domWrap = document.createElement('div'); {
            this.domWrap.classList.add('autoComplete-wrap');
            if (isFloating) this.domWrap.classList.add('isFloating');
        }
        this.dom = document.createElement('ul'); {
            this.dom.classList.add('autoComplete');
            this.domWrap.append(this.dom);
        }
        this.detailsWrap = document.createElement('div'); {
            this.detailsWrap.classList.add('autoComplete-detailsWrap');
            if (isFloating) this.detailsWrap.classList.add('isFloating');
        }
        this.detailsDom = document.createElement('div'); {
            this.detailsDom.classList.add('autoComplete-details');
            this.detailsWrap.append(this.detailsDom);
        }

        this.renderDebounced = debounce(this.render.bind(this), 10);
        this.renderDetailsDebounced = debounce(this.renderDetails.bind(this), 10);
        this.updatePositionDebounced = debounce(this.updatePosition.bind(this), 10);
        this.updateDetailsPositionDebounced = debounce(this.updateDetailsPosition.bind(this), 10);
        this.updateFloatingPositionDebounced = debounce(this.updateFloatingPosition.bind(this), 10);

        const onInput = () => {
            if (this.text != this.inputValue) {
                this.selectionStart = this.inputSelectionStart;
                this.show(true, this.wasForced);
            } else if (!this.adapter) {
                this.selectionStart = this.inputSelectionStart;
            }
        };
        if (adapter) adapter.subscribe(onInput);
        else textarea.addEventListener('input', onInput);
        textarea.addEventListener('keydown', (evt: any) => this.handleKeyDown(evt));
        textarea.addEventListener('click', () => {
            this.selectionStart = this.inputSelectionStart;
            if (this.isActive) this.show();
        });
        textarea.addEventListener('blur', () => this.hide());
        if (isFloating) {
            textarea.addEventListener('scroll', () => this.updateFloatingPositionDebounced());
        }
        window.addEventListener('resize', () => this.updatePositionDebounced());
    }

    get inputValue() { return this.adapter ? this.adapter.getSnapshot().value : this.textarea.value; }
    get inputSelectionStart() { return this.adapter ? this.adapter.getSnapshot().selectionStart : this.textarea.selectionStart; }

    /**
     *
     * @param {AutoCompleteOption} option
     */
    makeItem(option: any) {
        const li = option.renderItem();
        // gotta listen to pointerdown (happens before textarea-blur)
        li.addEventListener('pointerdown', (evt: any) => {
            evt.preventDefault();
            this.selectedItem = this.result.find(it => it.name == li.getAttribute('data-name'));
            this.select();
        });
        return li;
    }


    /**
     *
     * @param {AutoCompleteOption} item
     */
    updateName(item: any) {
        const chars: any[] = Array.from(item.dom.querySelector('.name').children);
        if (item.forceFullNameMatch) {
            chars.forEach((c: any) => c.classList.toggle('matched', true));
            return;
        }
        switch (this.matchType) {
            case 'strict': {
                chars.forEach((it: any, idx: any) => {
                    if (idx + item.nameOffset < item.name.length) {
                        it.classList.add('matched');
                    } else {
                        it.classList.remove('matched');
                    }
                });
                break;
            }
            case 'includes': {
                const start = item.name.toLowerCase().search(this.name);
                chars.forEach((it: any, idx: any) => {
                    if (idx + item.nameOffset < start) {
                        it.classList.remove('matched');
                    } else if (idx + item.nameOffset < start + item.name.length) {
                        it.classList.add('matched');
                    } else {
                        it.classList.remove('matched');
                    }
                });
                break;
            }
            case 'fuzzy': {
                item.name.replace(this.fuzzyRegex, (_: any, ...parts: any[]) => {
                    parts.splice(-2, 2);
                    if (parts.length == 2) {
                        chars.forEach((c: any) => c.classList.remove('matched'));
                    } else {
                        let cIdx = item.nameOffset;
                        parts.forEach((it: any, idx: any) => {
                            if (it === null || it.length == 0) return '';
                            if (idx % 2 == 1) {
                                chars.slice(cIdx, cIdx + it.length).forEach((c: any) => c.classList.add('matched'));
                            } else {
                                chars.slice(cIdx, cIdx + it.length).forEach((c: any) => c.classList.remove('matched'));
                            }
                            cIdx += it.length;
                        });
                    }
                    return '';
                });
            }
        }
        return item;
    }

    /**
     * Calculate score for the fuzzy match.
     * @param {AutoCompleteOption} option
     * @returns The option.
     */
    fuzzyScore(option: any) {
        // might have been matched by the options matchProvider function instead
        if (!this.fuzzyRegex.test(option.name)) {
            option.score = new AutoCompleteFuzzyScore(Number.MAX_SAFE_INTEGER, -1);
            return option;
        }
        const parts = this.fuzzyRegex.exec(option.name).slice(1, -1);
        let start: any = null;
        let consecutive = [];
        let current = '';
        let offset = 0;
        parts.forEach((part: any, idx: any) => {
            if (idx % 2 == 0) {
                if (part.length > 0) {
                    if (current.length > 0) {
                        consecutive.push(current);
                    }
                    current = '';
                }
            } else {
                if (start === null) {
                    start = offset;
                }
                current += part;
            }
            offset += part.length;
        });
        if (current.length > 0) {
            consecutive.push(current);
        }
        consecutive.sort((a, b) => b.length - a.length);
        option.score = new AutoCompleteFuzzyScore(start, consecutive[0]?.length ?? 0);
        return option;
    }

    /**
     * Compare two auto complete options by their fuzzy score.
     * @param {AutoCompleteOption} a
     * @param {AutoCompleteOption} b
     */
    fuzzyScoreCompare(a: any, b: any) {
        if (a.score.start < b.score.start) return -1;
        if (a.score.start > b.score.start) return 1;
        if (a.score.longestConsecutive > b.score.longestConsecutive) return -1;
        if (a.score.longestConsecutive < b.score.longestConsecutive) return 1;
        return a.name.localeCompare(b.name);
    }

    basicAutoHideCheck() {
        // auto hide only if at least one char has been typed after the name + space
        return this.inputSelectionStart > this.parserResult.start
            + this.parserResult.name.length
            + (this.startQuote ? 1 : 0)
            + (this.endQuote ? 1 : 0)
            + 1;
    }
}
