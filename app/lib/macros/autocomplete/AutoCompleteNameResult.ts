import { AutoCompleteNameResultBase } from './AutoCompleteNameResultBase.ts';
/** @import { AutoCompleteSecondaryNameResult } from './AutoCompleteSecondaryNameResult.ts' */


export class AutoCompleteNameResult extends AutoCompleteNameResultBase {
    /**
     *
     * @param {string} text The whole text
     * @param {number} index Cursor index within text
     * @param {boolean} isSelect Whether autocomplete was triggered by selecting an autocomplete option
     * @returns {AutoCompleteSecondaryNameResult}
     */
    getSecondaryNameAt(_text: any, _index: any, _isSelect: any) {
        return null;
    }
}
