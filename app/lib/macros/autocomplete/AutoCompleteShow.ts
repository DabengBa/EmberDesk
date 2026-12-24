/** @import { AutoComplete } from './AutoComplete.ts' */
import { escapeRegex } from '../../utils/index.ts';
import { BlankAutoCompleteOption } from './BlankAutoCompleteOption.ts';
import { AutoCompleteSecondaryNameResult } from './AutoCompleteSecondaryNameResult.ts';
import { sortAutocompleteResults } from './autocomplete-ranking.ts';

/**
 * Show the autocomplete. Kept as a standalone function so prototype-based
 * collaborators can share the behaviour without private-field receivers.
 * @param {AutoComplete} self
 * @param {[boolean?, boolean?, boolean?]} args
 */
export async function showAutoComplete(self: any, args: any) {
    const [isInput = false, isForced = false, isSelect = false] = args ?? [];
    if (!await prepareShow(self, isForced)) return;
    resolveNameContext(self, isInput, isForced, isSelect);
    computeResults(self, isForced);
    finalizeResults(self, isInput, isForced);
}

async function prepareShow(self: any, isForced: any) {
    self.text = self.inputValue;
    const request = { text: self.text, position: self.inputSelectionStart, snapshot: self.adapter?.getSnapshot() };
    self.completionRequest = request;
    self.isReplaceable = false;
    self.isShowForced = isForced; // Store forced state for checkIfActivate to access

    if (document.activeElement != self.textarea) {
        // only show if textarea in focus
        self.hide();
        return false;
    }
    if (!self.checkIfActivate()) {
        // only show if provider wants to
        self.hide();
        return false;
    }

    // disable force-hide if trigger was forced
    if (isForced) self.isForceHidden = false;

    // request provider to get name result (potentially "incomplete", i.e. not an actual existing name) for
    // cursor position
    const parserResult = await self.getNameAt(request.text, request.position);
    const current = self.adapter?.getSnapshot();
    if (self.completionRequest !== request || document.activeElement !== self.textarea
        || self.inputValue !== request.text || self.inputSelectionStart !== request.position
        || (current && (current.contextKey !== request.snapshot.contextKey || current.revision !== request.snapshot.revision))) return false;
    self.completionSnapshot = request;
    self.parserResult = parserResult;
    self.secondaryParserResult = null;

    if (!self.parserResult) {
        // don't show if no name result found, e.g., cursor's area is not a command
        self.hide();
        return false;
    }
    resolveName(self);
    applyQuoteState(self);
    return true;
}

function resolveName(self: any) {
    // use lowercase name for matching
    self.name = self.parserResult.name.toLowerCase() ?? '';
}

function applyQuoteState(self: any) {
    // need to know if name can be inside quotes, and then check if quotes are already there
    if (self.parserResult.canBeQuoted) {
        self.startQuote = self.text[self.parserResult.start] == '"';
        self.endQuote = self.startQuote && self.text[self.parserResult.start + self.parserResult.name.length + 1] == '"';
    } else {
        self.startQuote = false;
        self.endQuote = false;
    }
}

function resolveNameContext(self: any, isInput: any, isForced: any, isSelect: any) {
    const isCursorInNamePart = self.inputSelectionStart >= self.parserResult.start && self.inputSelectionStart <= self.parserResult.start + self.parserResult.name.length + (self.startQuote ? 1 : 0);
    if (isForced || isInput || isSelect) {
        // if forced (ctrl+space) or user input or just selected an option...
        if (isCursorInNamePart) {
            // ...and cursor is somewhere in the name part (including right behind the final char)
            // -> show autocomplete for the (partial if cursor in the middle) name
            self.name = self.name.slice(0, self.inputSelectionStart - (self.parserResult.start) - (self.startQuote ? 1 : 0));
            self.parserResult.name = self.name;
            self.isReplaceable = true;
            self.isForceHidden = false;
            self.canBeAutoHidden = false;
        } else {
            self.isReplaceable = false;
            self.canBeAutoHidden = self.basicAutoHideCheck();
        }
    } else {
        // if not forced and no user input -> just show details
        self.isReplaceable = false;
        self.canBeAutoHidden = self.basicAutoHideCheck();
    }

    if (isForced || isInput || isSelect) {
        // is forced or user input or just selected autocomplete option...
        if (!isCursorInNamePart) {
            // ...and cursor is not somwehere in the main name part -> check for secondary options (e.g., named arguments)
            const result = self.parserResult.getSecondaryNameAt(self.text, self.inputSelectionStart, isSelect);
            if (result && (isForced || result.isRequired)) {
                self.secondaryParserResult = result;
                self.name = self.secondaryParserResult.name;
                self.isReplaceable = isForced || self.secondaryParserResult.isRequired;
                self.isForceHidden = false;
                self.canBeAutoHidden = false;
            } else {
                self.isReplaceable = false;
                self.canBeAutoHidden = self.basicAutoHideCheck();
            }
        }
    }
}

function computeResults(self: any, isForced: any) {
    if (self.matchType == 'fuzzy') {
        // only build the fuzzy regex if match type is set to fuzzy
        self.fuzzyRegex = new RegExp(`^(.*?)${self.name.split('').map((char: any) => `(${escapeRegex(char)})`).join('(.*?)')}(.*?)$`, 'i');
    }

    const matchers = {
        'strict': (name: any) => name.toLowerCase().startsWith(self.name),
        'includes': (name: any) => name.toLowerCase().includes(self.name),
        'fuzzy': (name: any) => self.fuzzyRegex.test(name),
    };

    self.result = self.effectiveParserResult.optionList
        // filter the list of options by the partial name according to the matching type
        .filter((it: any) => self.isReplaceable || it.name == '' ? (it.matchProvider ? it.matchProvider(self.name) : (matchers as Record<string, any>)[self.matchType](it.name)) : it.name.toLowerCase() == self.name)
        // remove aliases
        .filter((it: any, idx: any, list: any) => list.findIndex((opt: any) => opt.value == it.value) == idx);

    if (self.result.length == 0 && self.effectiveParserResult != self.parserResult && isForced) {
        // no matching secondary results and forced trigger -> show current command details
        self.secondaryParserResult = null;
        self.result = [self.effectiveParserResult.optionList.find((it: any) => it.name == self.effectiveParserResult.name)];
        self.name = self.effectiveParserResult.name;
        self.fuzzyRegex = /(.*)(.*)(.*)/;
    }

    const resultOptions = self.result
        // update remaining options
        .map((option: any) => {
            // build element
            option.dom = self.makeItem(option);
            // update replacer and add quotes if necessary
            const optionName = option.valueProvider ? option.valueProvider(self.name) : option.name;
            if (self.effectiveParserResult.canBeQuoted) {
                option.replacer = optionName.includes(' ') || self.startQuote || self.endQuote ? `"${optionName.replace(/"/g, '\\"')}"` : `${optionName}`;
            } else {
                option.replacer = optionName;
            }
            // calculate fuzzy score if matching is fuzzy
            if (self.matchType == 'fuzzy') self.fuzzyScore(option);
            // update the name to highlight the matched chars
            self.updateName(option);
            return option;
        });

    self.result = sortAutocompleteResults(resultOptions, {
        query: self.name,
        matchType: self.matchType,
        fuzzyCompare: self.fuzzyScoreCompare.bind(self),
    });
}

function finalizeResults(self: any, isInput: any, isForced: any) {
    if (self.isForceHidden) {
        // hidden with escape
        return self.hide();
    }
    if (self.autoHide && self.canBeAutoHidden && !isForced && self.effectiveParserResult == self.parserResult && self.result.length == 1) {
        // auto hide user setting enabled and somewhere after name part and would usually show command details
        return self.hide();
    }
    if (self.result.length == 0) {
        if (!isInput) {
            // no result and no input? hide autocomplete
            return self.hide();
        }
        if (self.effectiveParserResult instanceof AutoCompleteSecondaryNameResult && !self.effectiveParserResult.forceMatch) {
            // no result and matching is no forced? hide autocomplete
            return self.hide();
        }
        // otherwise add "no match" notice
        const option = new BlankAutoCompleteOption(
            self.name.length ?
                self.effectiveParserResult.makeNoMatchText()
                : self.effectiveParserResult.makeNoOptionsText()
            ,
        );
        self.result.push(option);
    } else if (self.result.length == 1 && self.effectiveParserResult && self.effectiveParserResult != self.secondaryParserResult && self.result[0].name == self.effectiveParserResult.name) {
        // only one result that is exactly the current value? just show hint, no autocomplete
        self.isReplaceable = false;
        self.isShowingDetails = false;
    } else if (!self.isReplaceable && self.result.length > 1) {
        return self.hide();
    }
    self.selectedItem = self.selectDefaultItem(self.result);
    self.isActive = true;
    self.wasForced = isForced;
    self.renderDebounced();
}
